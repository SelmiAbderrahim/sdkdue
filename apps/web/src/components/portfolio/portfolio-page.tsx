/**
 * The portfolio (`/dashboard`): counts per status (each a filter), the toolbar, the ledger of listings with bulk
 * archive, restore and remove, and the empty and first-run states. Everything that shapes the
 * view is URL state, read and written through `search` / `onSearchChange`.
 *
 * @module components/portfolio/portfolio-page
 */

import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Archive, BellRing, ChevronLeft, ChevronRight, Download, FileUp, LayoutList, Plus, SearchX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ListingSort, DeadlineStatus as Status } from "@sdkdue/db/listing-constants";

import { HelpLink } from "@/components/help/help-link";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useBulkSelection } from "@/hooks/useBulkSelection";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { portfolioKeys } from "@/hooks/portfolio/queryKeys";
import { useBulkArchiveListings, useBulkRemoveListings, useDeveloperAccounts, useListings, useRestoreListing } from "@/hooks/portfolio/usePortfolio";
import { readPortfolioShape, writePortfolioShape, type PortfolioShape } from "@/lib/account-records";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { useSession } from "@/lib/auth-client";
import { guideTarget } from "@/lib/guide/entry";
import { requestConfirmation } from "@/lib/confirmation";
import { formatNumber } from "@/lib/number-format";
import { toast } from "@/lib/toast";
import type { ListingList, ListingRow } from "@/types/portfolio";

import { DeadlineCheckImport } from "./deadline-check-import";
import { ListingFormDialog } from "./listing-form-dialog";
import { BulkListingsToolbar, RemoveListingsDialog } from "./portfolio-bulk";
import { HeaderActions } from "./header-actions";
import { DEFAULT_DIRECTION, DEFAULT_SORT, PORTFOLIO_PAGE_SIZE, type PortfolioSearch } from "./portfolio-search";
import { clearFilters, countsFiltered, hasFilters, toListInput } from "./portfolio-view";
import { PortfolioResultsLine, PortfolioSummary } from "./portfolio-summary";
import { PortfolioTable } from "./portfolio-table";
import { PortfolioToolbar } from "./portfolio-toolbar";
import { REGISTER_EXPORT_BLOCKED_ID, registerExceptionCount, registerExportAvailable } from "@/lib/portfolio/register-export";
import { RegisterExportDialog } from "./register-export-dialog";
import { SetupChecklist } from "./setup-checklist";

export interface PortfolioPageProps {
	search: PortfolioSearch;
	/** The whole next URL state; the route drops defaults and writes it with `replace`. */
	onSearchChange: (next: PortfolioSearch) => void;
}

const listingId = (item: ListingRow) => item.listingId;

function EmptyPanel({ icon: Icon, title, body, children, "data-guide": guide }: { icon: typeof LayoutList; title: string; body: string; children?: ReactNode; "data-guide"?: string }) {
	return (
		<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center" data-guide={guide}>
			<Icon className="size-8 text-muted-foreground" aria-hidden="true" />
			<h2 className="text-base font-semibold">{title}</h2>
			<p className="max-w-md text-sm text-muted-foreground">{body}</p>
			{children && <div className="flex flex-wrap items-center justify-center gap-2">{children}</div>}
		</div>
	);
}

export function PortfolioPage({ search, onSearchChange }: PortfolioPageProps) {
	const { t, i18n } = useTranslation("portfolio");
	useDocumentTitle(t("title"));
	const input = useMemo(() => toListInput(search), [search]);
	const listings = useListings(input);
	const userId = useSession().data?.user.id;
	const queryClient = useQueryClient();
	const accounts = useDeveloperAccounts();
	const bulkArchive = useBulkArchiveListings();
	const bulkRemove = useBulkRemoveListings();
	const restore = useRestoreListing();
	const [formOpen, setFormOpen] = useState(false);
	const [removeOpen, setRemoveOpen] = useState(false);
	const [checklistOpen, setChecklistOpen] = useState(false);
	const [exportOpen, setExportOpen] = useState(false);
	const [restoring, setRestoring] = useState(false);

	const data = listings.data;
	const items = useMemo(() => data?.items ?? [], [data]);
	const usage = data?.usage;
	const archived = Boolean(search.archived);
	const page = search.page ?? 1;
	const pages = data ? Math.max(1, Math.ceil(data.total / PORTFOLIO_PAGE_SIZE)) : 1;

	const selection = useBulkSelection({ items, getItemId: listingId });
	const { clearSelection } = selection;
	const inputKey = JSON.stringify(input);
	useEffect(() => clearSelection(), [inputKey, clearSelection]);

	const navigate = useCallback((patch: Partial<PortfolioSearch>, keepPage = false) => onSearchChange({ ...search, ...patch, ...(keepPage ? {} : { page: undefined }) }), [onSearchChange, search]);

	// A page that no longer exists (after removing listings, or from an old link) shows the last one.
	useEffect(() => {
		if (data && !items.length && data.total > 0 && page > pages) navigate({ page: pages }, true);
	}, [data, items.length, page, pages, navigate]);

	// A sortable column header: a new column sorts ascending; the current one turns its direction.
	const sortBy = (sort: ListingSort) => {
		const current = search.sort ?? DEFAULT_SORT;
		if (sort === current) navigate({ dir: (search.dir ?? DEFAULT_DIRECTION) === "desc" ? undefined : "desc" });
		else navigate({ sort, dir: undefined });
	};

	const toggleStatus = (status: Status) => {
		const current = search.status ?? [];
		navigate({ status: current.includes(status) ? current.filter((value) => value !== status) : [...current, status] });
	};

	const addListing = () => setFormOpen(true);

	const selectedIds = [...selection.selectedIds];
	const archiveSelected = async () => {
		const count = selectedIds.length;
		const confirmed = await requestConfirmation(t("bulk.archiveBody"), { title: t("bulk.archiveTitle", { count }), action: t("bulk.archive"), destructive: false });
		if (!confirmed) return;
		if (await archiveMany(selectedIds, true)) clearSelection();
	};

	// Archive and restore are each other's Undo: the toast of one offers the other, through the same mutations.
	const undo = (onClick: () => void) => ({ label: t("common:actions.undo"), onClick });
	const archiveMany = async (ids: string[], offerUndo: boolean): Promise<boolean> => {
		const count = ids.length;
		try {
			const result = await bulkArchive.mutateAsync(ids);
			const done = result.listingIds.length;
			const options = offerUndo && done > 0 ? { action: undo(() => void restoreMany(result.listingIds, false)) } : undefined;
			if (done === count) toast.success(t("bulk.archived", { count }), options);
			else toast.warning(t("bulk.archivedPartial", { done: formatNumber(done, i18n.language), total: count }), options);
			return true;
		} catch (error) {
			toast.error(extractErrorMessage(error, t("bulk.archiveError")));
			return false;
		}
	};
	const restoreMany = async (ids: string[], offerUndo: boolean) => {
		const count = ids.length;
		setRestoring(true);
		const restored: string[] = [];
		let failure: unknown;
		// No bulk endpoint: one request per listing, each checked against the plan's limit.
		for (const id of ids) {
			try {
				await restore.mutateAsync(id);
				restored.push(id);
			} catch (error) {
				failure ??= error;
			}
		}
		setRestoring(false);
		const done = restored.length;
		const options = offerUndo && done > 0 ? { action: undo(() => void archiveMany(restored, false)) } : undefined;
		if (done === count) toast.success(t("bulk.restored", { count }), options);
		else if (done > 0) toast.warning(t("bulk.restoredPartial", { done: formatNumber(done, i18n.language), total: count }), options);
		else toast.error(extractErrorMessage(failure, t("bulk.restoreError")));
	};

	const restoreSelected = async () => {
		const ids = selectedIds;
		clearSelection();
		await restoreMany(ids, true);
	};

	const removeSelected = async () => {
		const count = selectedIds.length;
		try {
			const result = await bulkRemove.mutateAsync(selectedIds);
			const done = result.listingIds.length;
			if (done === count) toast.success(t("bulk.removed", { count }));
			else toast.warning(t("bulk.removedPartial", { done: formatNumber(done, i18n.language), total: count }));
			setRemoveOpen(false);
			clearSelection();
		} catch (error) {
			toast.error(extractErrorMessage(error, t("bulk.removeError")));
		}
	};

	const addButton = (
		<Button className="min-h-11" onClick={addListing} {...guideTarget("portfolio.add")}>
			<Plus aria-hidden="true" />
			{t("actions.add")}
		</Button>
	);
	const importButton = (
		<Button asChild variant="outline" className="min-h-11">
			<Link to="/dashboard/import">
				<FileUp aria-hidden="true" />
				{t("actions.import")}
			</Link>
		</Button>
	);

	// One predicate with the setup checklist: no active listing, no export, and the reason is shown.
	const exportAvailable = registerExportAvailable(usage?.active);
	const exportButton = (
		<Button
			variant="outline"
			className="min-h-11"
			disabled={!exportAvailable}
			aria-describedby={exportAvailable ? undefined : REGISTER_EXPORT_BLOCKED_ID}
			onClick={() => setExportOpen(true)}
			{...guideTarget("portfolio.export")}
		>
			<Download aria-hidden="true" />
			{t("actions.export")}
		</Button>
	);

	const filtered = hasFilters(search);
	const firstRun = Boolean(data && !archived && !filtered && data.total === 0 && usage && usage.active === 0 && usage.archived === 0);
	// While the list loads, the page takes the shape it is expected to have: the usage any cached
	// list already carries, else the shape remembered from the last visit, else the empty one (a new account's).
	const expected = useMemo<PortfolioShape>(() => {
		if (data || archived || filtered) return "list";
		const cached = queryClient.getQueriesData<ListingList>({ queryKey: portfolioKeys.listings() }).map(([, value]) => value?.usage).find(Boolean);
		if (cached) return cached.active === 0 && cached.archived === 0 ? "empty" : "list";
		return readPortfolioShape(userId) ?? "empty";
	}, [data, archived, filtered, queryClient, userId]);
	const emptyShape = firstRun || (!data && !listings.isError && expected === "empty");
	useEffect(() => {
		if (data && !archived && !filtered) writePortfolioShape(userId, firstRun ? "empty" : "list");
	}, [data, archived, filtered, firstRun, userId]);
	const busy = bulkArchive.isPending || bulkRemove.isPending || restoring;
	const from = (page - 1) * PORTFOLIO_PAGE_SIZE + 1;

	const content = () => {
		if (!data) {
			if (listings.isError) return null;
			if (emptyShape) return <Skeleton className="h-60 w-full rounded-lg" aria-busy="true" aria-label={t("states.loading")} data-portfolio-skeleton="empty" />;
			return (
				<div className="grid gap-2" aria-busy="true" aria-label={t("states.loading")}>
					{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-16" />)}
				</div>
			);
		}
		if (firstRun && checklistOpen) {
			// The checklist above offers the first steps: the empty state is one line and repeats none of its buttons.
			return <p className="rounded-lg border border-dashed bg-card px-4 py-3 text-sm text-muted-foreground" {...guideTarget("portfolio.empty")}>{t("firstRun.compact")}</p>;
		}
		if (firstRun) {
			return (
				<EmptyPanel icon={LayoutList} title={t("firstRun.title")} body={t("firstRun.body")} {...guideTarget("portfolio.empty")}>
					{addButton}
					{importButton}
					<HelpLink topic="statuses" />
				</EmptyPanel>
			);
		}
		if (!items.length) {
			if (filtered) {
				return (
					<EmptyPanel icon={SearchX} title={t("states.noMatchTitle")} body={t("states.noMatchBody")}>
						<Button variant="outline" className="min-h-11" onClick={() => onSearchChange(clearFilters(search))}>{t("actions.clearFilters")}</Button>
					</EmptyPanel>
				);
			}
			if (archived) {
				return (
					<EmptyPanel icon={Archive} title={t("states.noArchivedTitle")} body={t("states.noArchivedBody")}>
						<Button variant="outline" className="min-h-11" onClick={() => navigate({ archived: undefined })}>{t("actions.showActive")}</Button>
					</EmptyPanel>
				);
			}
			if (data.total === 0) {
				return (
					<EmptyPanel icon={LayoutList} title={t("states.noActiveTitle")} body={t("states.noActiveBody")}>
						{addButton}
						<Button variant="outline" className="min-h-11" onClick={() => navigate({ archived: true })}>{t("actions.showArchived", { count: usage?.archived ?? 0 })}</Button>
					</EmptyPanel>
				);
			}
			// Past the last page: the effect above moves to it.
			return <Skeleton className="h-16" aria-hidden="true" />;
		}
		return (
			<div style={selection.hasSelection ? { paddingBottom: "var(--bulk-toolbar-height, 0px)" } : undefined} data-bulk-active={selection.hasSelection || undefined}>
				<PortfolioTable
					items={items}
					sorting={{ sort: search.sort ?? DEFAULT_SORT, dir: search.dir ?? DEFAULT_DIRECTION, onSort: sortBy }}
					restore={archived ? { onRestore: (listingId) => void restoreMany([listingId], true), busy } : undefined}
					selection={{ isSelected: (id) => selection.selectedIds.has(id), toggle: selection.toggle, allSelected: selection.isAllSelected, someSelected: selection.isPartiallySelected, toggleAll: selection.toggleAll }}
					footer={
						pages > 1 ? (
							<nav aria-label={t("pagination.label")} className="flex flex-wrap items-center justify-between gap-2">
								<p className="text-sm text-muted-foreground">
									{t("pagination.range", { from: formatNumber(from, i18n.language), to: formatNumber(from + items.length - 1, i18n.language), total: data.total })}
								</p>
								<div className="flex gap-2">
									<Button variant="outline" size="icon" aria-label={t("pagination.previous")} disabled={page <= 1} onClick={() => navigate({ page: page - 1 }, true)}>
										<ChevronLeft className="rtl:scale-x-[-1]" aria-hidden="true" />
									</Button>
									<Button variant="outline" size="icon" aria-label={t("pagination.next")} disabled={page >= pages} onClick={() => navigate({ page: page + 1 }, true)}>
										<ChevronRight className="rtl:scale-x-[-1]" aria-hidden="true" />
									</Button>
								</div>
							</nav>
						) : undefined
					}
				/>
			</div>
		);
	};

	return (
		<div className="flex app-page flex-col gap-6">
			<header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h1 className="app-title">{t(archived ? "archivedTitle" : "title")}</h1>
					<p className="text-sm text-muted-foreground">{t(archived ? "archivedDescription" : "description")}</p>
				</div>
				{/* The archived view creates and exports nothing; the header keeps its actions on one line. */}
				{!emptyShape && !archived && (
					<div className="flex flex-col gap-1 sm:items-end">
						<HeaderActions
							actions={[
								{ id: "add", priority: 3, button: addButton, item: null },
								{
									id: "import",
									priority: 1,
									button: importButton,
									item: (
										<DropdownMenuItem asChild className="min-h-11">
											<Link to="/dashboard/import"><FileUp aria-hidden="true" />{t("actions.import")}</Link>
										</DropdownMenuItem>
									),
								},
								{
									id: "export",
									priority: 2,
									button: exportButton,
									item: (
										<DropdownMenuItem className="min-h-11" disabled={!exportAvailable} aria-describedby={exportAvailable ? undefined : REGISTER_EXPORT_BLOCKED_ID} onSelect={() => setExportOpen(true)} {...guideTarget("portfolio.export")}>
											<Download aria-hidden="true" />{t("actions.export")}
										</DropdownMenuItem>
									),
								},
							]}
						/>
						{usage && !exportAvailable && (
							<p id={REGISTER_EXPORT_BLOCKED_ID} className="text-sm text-muted-foreground" data-export-blocked>{t("register.blocked")}</p>
						)}
					</div>
				)}
			</header>

			{!archived && <SetupChecklist onAddListing={addListing} onExport={() => setExportOpen(true)} onOpenChange={setChecklistOpen} activeListings={usage?.active} expectOpen={emptyShape} />}

			{listings.isError && (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/50 bg-card p-3">
					<p className="min-w-0 flex-1 text-sm">{t("states.loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void listings.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			)}

			{!emptyShape && (data || listings.isPending) && (
				<section aria-label={t("summary.section")} className="flex flex-col gap-4">
					<PortfolioSummary counts={data?.counts} selected={search.status ?? []} onToggle={toggleStatus} results={data && countsFiltered(search) ? { matching: data.matching, all: data.all } : undefined} />
					<PortfolioToolbar
						search={search}
						onChange={(patch) => navigate(patch)}
						onClear={() => onSearchChange(clearFilters(search))}
						clients={data?.filters.clients ?? []}
						owners={data?.filters.owners ?? []}
						accounts={accounts.data ?? []}
					/>
					{search.ids?.length ? (
						<div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-1" data-reminder-filter>
							<BellRing className="size-4 text-muted-foreground" aria-hidden="true" />
							<p className="min-w-0 flex-1 text-sm">{t("reminderFilter.label", { listings: search.ids.length })}</p>
							<Button variant="ghost" className="min-h-11" onClick={() => navigate({ ids: undefined })}>
								<X aria-hidden="true" />
								{t("reminderFilter.clear")}
							</Button>
						</div>
					) : null}
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex min-w-0 flex-col gap-1">
							{data && countsFiltered(search) && <PortfolioResultsLine results={{ matching: data.matching, all: data.all }} />}
							{data ? <p className="text-sm text-muted-foreground" aria-live="polite">{t("resultCount", { count: data.total })}</p> : <span />}
						</div>
						<Button variant="ghost" className="min-h-11" onClick={() => navigate({ archived: archived ? undefined : true })}>
							<Archive aria-hidden="true" />
							{archived ? t("actions.showActive") : t("actions.showArchived", { count: usage?.archived ?? 0 })}
						</Button>
					</div>
				</section>
			)}

			{content()}

			<BulkListingsToolbar
				count={selection.selectionCount}
				archived={archived}
				busy={busy}
				onClear={clearSelection}
				onArchive={() => void archiveSelected()}
				onRestore={() => void restoreSelected()}
				onRemove={() => setRemoveOpen(true)}
			/>
			<RemoveListingsDialog
				open={removeOpen}
				onOpenChange={setRemoveOpen}
				items={selection.selectedItems.map((item) => ({ id: item.listingId, name: item.title }))}
				pending={bulkRemove.isPending}
				onConfirm={() => void removeSelected()}
			/>
			<RegisterExportDialog open={exportOpen} onOpenChange={setExportOpen} search={search} accounts={accounts.data ?? []} exceptions={registerExceptionCount(data?.counts, search)} />
			<ListingFormDialog open={formOpen} onOpenChange={setFormOpen} onSaved={() => clearSelection()} today={listings.data?.today} />
			<DeadlineCheckImport />
		</div>
	);
}
