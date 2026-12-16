/**
 * Listing detail (`/dashboard/listings/$listingId`): header with the headline status and the listing
 * actions (edit, archive or restore, remove), an archived banner, and five tabs kept in the URL: Overview,
 * Evidence, Extensions, History and Reminders. The route owns the URL; this component receives the tab and the
 * history page and reports changes.
 *
 * @module components/listing/listing-detail-page
 */

import { Link } from "@tanstack/react-router";
import { ArchiveRestore, ArrowLeft, Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { PageNotFound } from "@/components/marketing/marketing-not-found";
import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { ListingFormDialog } from "@/components/portfolio/listing-form-dialog";
import { Button } from "@/components/ui/button";
import { PackageName } from "@/components/ui/package-name";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useArchiveListing, useListing, usePolicyRules, useRemoveListing, useRestoreListing } from "@/hooks/portfolio/usePortfolio";
import { usePageTitle } from "@/hooks/useDocumentTitle";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideTarget } from "@/lib/guide/entry";
import type { LiveGuideTarget } from "@/lib/guide/targets";
import { useDeadlineText } from "@/lib/portfolio/deadline-text";
import { toast } from "@/lib/toast";
import type { ListingDetail } from "@/types/portfolio";

import { ListingEvidence } from "./listing-evidence";
import { ListingExtensions } from "./listing-extensions";
import { useListingFormat } from "./listing-format";
import { ListingHistory } from "./listing-history";
import { ListingOverview } from "./listing-overview";
import { ListingReminders } from "./listing-reminders";
import { RemoveListingDialog } from "./remove-listing-dialog";
import { isListingTab, LISTING_TABS, listingSearch, type ListingSearch, type ListingTab } from "./listing-search";

export interface ListingDetailPageProps {
	listingId: string;
	tab: ListingTab;
	/** History page, 1-based. */
	page: number;
	onSearchChange: (search: ListingSearch) => void;
	/** After a removal: the route leaves for the portfolio. */
	onRemoved: () => void;
}

/** The tabs a guide points at, by tab. */
const TAB_TARGETS: Partial<Record<ListingTab, LiveGuideTarget>> = {
	evidence: "listing.tab.evidence", // guide-target
	extensions: "listing.tab.extensions", // guide-target
};

/** A listing that does not exist, was removed or belongs to someone else answers NOT_FOUND; a malformed id, BAD_REQUEST. */
export function isMissingListing(error: unknown): boolean {
	const code = (error as { data?: { code?: unknown } } | null)?.data?.code;
	return code === "NOT_FOUND" || code === "BAD_REQUEST";
}

function BackLink() {
	const { t } = useTranslation("listing");
	return (
		<nav aria-label={t("breadcrumb")}>
			<Link to="/dashboard" className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
				<ArrowLeft className="size-4 shrink-0 rtl:scale-x-[-1]" aria-hidden="true" />
				{t("back")}
			</Link>
		</nav>
	);
}

function DetailSkeleton() {
	const { t } = useTranslation("common");
	return (
		<div role="status" aria-busy="true" data-loading="listing" className="flex app-page flex-col gap-6">
			<span className="sr-only">{t("states.loading")}</span>
			<div className="grid gap-2"><Skeleton className="h-9 w-64 max-w-full" /><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-4 w-80 max-w-full" /></div>
			<Skeleton className="h-11 w-full max-w-xl" />
			<Skeleton className="h-48 w-full rounded-lg" />
			<Skeleton className="h-32 w-full rounded-lg" />
		</div>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex min-w-0 gap-1.5">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="min-w-0 break-words">{children}</dd>
		</div>
	);
}

function ListingHeader({ listing, onEdit, onRemoved }: { listing: ListingDetail; onEdit: () => void; onRemoved: () => void }) {
	const { t } = useTranslation("listing");
	const text = useDeadlineText();
	const archive = useArchiveListing();
	const restore = useRestoreListing();
	const remove = useRemoveListing();
	const busy = archive.isPending || remove.isPending;
	const { headline } = listing;
	const days = text.days(headline.days);
	const none = <span className="text-muted-foreground">{t("value.none")}</span>;

	const archiveListing = async (): Promise<boolean> => {
		try {
			await archive.mutateAsync(listing.listingId);
			// Undo restores it through the same mutation; a restore past the plan's limit says so.
			toast.success(t("archive.done"), {
				action: {
					label: t("common:actions.undo"),
					onClick: () => void restore.mutateAsync(listing.listingId).then(() => toast.success(t("restore.done")), (error: unknown) => toast.error(extractErrorMessage(error, t("restore.error")))),
				},
			});
			return true;
		} catch (error) {
			toast.error(extractErrorMessage(error, t("archive.error")));
			return false;
		}
	};
	const [removeOpen, setRemoveOpen] = useState(false);
	const removeListing = async () => {
		try {
			await remove.mutateAsync(listing.listingId);
			setRemoveOpen(false);
			toast.success(t("remove.done"));
			onRemoved();
		} catch (error) {
			toast.error(extractErrorMessage(error, t("remove.error")));
		}
	};
	// "Archive instead": the same archive, with its Undo, from the remove window.
	const archiveInstead = async () => {
		if (await archiveListing()) setRemoveOpen(false);
	};

	return (
		<header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
			<div className="grid min-w-0 gap-2" {...guideTarget("listing.header")}>
				<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
					<h1 className="app-title min-w-0"><bdi>{listing.title}</bdi></h1>
					<DeadlineStatus status={listing.status} needsConfirmation={listing.unverifiedCount} />
				</div>
				<p className="text-sm text-muted-foreground"><PackageName value={listing.packageName} /></p>
				<dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
					<Fact label={t("header.client")}>{listing.clientName ? <bdi>{listing.clientName}</bdi> : none}</Fact>
					<Fact label={t("header.owner")}>{listing.ownerName ? <bdi>{listing.ownerName}</bdi> : none}</Fact>
					<Fact label={t("header.developerAccount")}>{listing.developerAccount ? <bdi>{listing.developerAccount}</bdi> : none}</Fact>
				</dl>
				<p className="text-sm" data-headline>
					{headline.formFactor && <span className="font-medium">{t("header.headlineFrom", { formFactor: text.formFactor(headline.formFactor) })} </span>}
					{text.reason(listing.reason)}
					{headline.governingDate && (
						<span className="text-muted-foreground"> {text.date(headline.governingDate)}{days && ` · ${days}`} · {text.rule(headline)}</span>
					)}
				</p>
			</div>
			<div className="flex shrink-0 flex-wrap gap-2" role="group" aria-label={t("header.actions")}>
				<Button variant="outline" className="min-h-11" onClick={onEdit}>{t("actions.edit")}</Button>
				{/* An archived listing is restored from the banner below the header. */}
				{!listing.archivedAt && (
					<Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void archiveListing()}>
						{archive.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
						{t("actions.archive")}
					</Button>
				)}
				<Button variant="outline" className="min-h-11 text-destructive hover:text-destructive" disabled={busy} onClick={() => setRemoveOpen(true)}>
					{t("actions.remove")}
				</Button>
				<RemoveListingDialog
					open={removeOpen}
					onOpenChange={setRemoveOpen}
					title={listing.title}
					packageName={listing.packageName}
					archived={Boolean(listing.archivedAt)}
					pending={remove.isPending ? "remove" : archive.isPending ? "archive" : null}
					onRemove={() => void removeListing()}
					onArchive={() => void archiveInstead()}
				/>
			</div>
		</header>
	);
}

function RestoreButton({ listingId, className }: { listingId: string; className?: string }) {
	const { t } = useTranslation("listing");
	const restore = useRestoreListing();
	const archive = useArchiveListing();
	const restoreListing = async () => {
		try {
			await restore.mutateAsync(listingId);
			toast.success(t("restore.done"), {
				action: {
					label: t("common:actions.undo"),
					onClick: () => void archive.mutateAsync(listingId).then(() => toast.success(t("archive.done")), (error: unknown) => toast.error(extractErrorMessage(error, t("archive.error")))),
				},
			});
		} catch (error) {
			toast.error(extractErrorMessage(error, t("restore.error")));
		}
	};
	return (
		<Button variant="outline" className={className ?? "min-h-11"} disabled={restore.isPending} onClick={() => void restoreListing()}>
			{restore.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <ArchiveRestore className="h-4 w-4" aria-hidden="true" />}
			{t("actions.restore")}
		</Button>
	);
}

function ArchivedBanner({ listing }: { listing: ListingDetail }) {
	const { t } = useTranslation("listing");
	const format = useListingFormat();
	return (
		<div data-archived className="flex flex-col gap-3 rounded-lg border bg-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between">
			<div className="min-w-0 text-sm">
				<p className="font-medium">{t("archived.title", { date: format.when(listing.archivedAt) })}</p>
				<p className="text-muted-foreground">{t("archived.body")}</p>
			</div>
			<RestoreButton listingId={listing.listingId} className="min-h-11 w-full shrink-0 sm:w-auto" />
		</div>
	);
}

export function ListingDetailPage({ listingId, tab, page, onSearchChange, onRemoved }: ListingDetailPageProps) {
	const { t } = useTranslation("listing");
	const listing = useListing(listingId);
	const rules = usePolicyRules();
	const [editing, setEditing] = useState(false);
	const missing = Boolean(listing.error && !listing.data && isMissingListing(listing.error));
	// The not-found page sets its own title.
	// "Listing — Tab | SDKDue", Overview included.
	usePageTitle(listing.data?.title ?? (missing ? undefined : t("title")), listing.data ? t(`tabs.${tab}`) : undefined);

	if (listing.isPending) return <DetailSkeleton />;
	if (listing.error && !listing.data) {
		if (missing) return <PageNotFound dashboard signedIn title={t("notFound.title")} description={t("notFound.description")} />;
		return (
			<div className="flex app-page flex-col gap-6">
				<BackLink />
				<h1 className="app-title">{t("title")}</h1>
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
					<p className="min-w-0 flex-1 text-sm">{extractErrorMessage(listing.error, t("loadError"))}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void listing.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			</div>
		);
	}

	const data = listing.data;
	const openEdit = () => setEditing(true);
	return (
		<div className="flex app-page flex-col gap-6">
			<BackLink />
			<ListingHeader listing={data} onEdit={openEdit} onRemoved={onRemoved} />
			{data.archivedAt && <ArchivedBanner listing={data} />}
			<Tabs value={tab} onValueChange={(value) => { if (isListingTab(value)) onSearchChange(listingSearch(value)); }}>
				<TabsList aria-label={t("tabs.label")}>
					{LISTING_TABS.map((value) => {
						const guide = TAB_TARGETS[value];
						return <TabsTrigger key={value} value={value} {...(guide ? guideTarget(guide) : {})}>{t(`tabs.${value}`)}</TabsTrigger>;
					})}
				</TabsList>
				<TabsContent value="overview"><ListingOverview listing={data} rules={rules.data} onEdit={openEdit} /></TabsContent>
				<TabsContent value="evidence"><ListingEvidence listing={data} /></TabsContent>
				<TabsContent value="extensions"><ListingExtensions listing={data} rules={rules.data} onEdit={openEdit} /></TabsContent>
				<TabsContent value="history"><ListingHistory listingId={listingId} page={page} onPageChange={(next) => onSearchChange(listingSearch("history", next))} /></TabsContent>
				<TabsContent value="reminders"><ListingReminders listing={data} /></TabsContent>
			</Tabs>
			<ListingFormDialog open={editing} onOpenChange={setEditing} listing={data} />
		</div>
	);
}
