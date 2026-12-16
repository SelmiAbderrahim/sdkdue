/**
 * The portfolio as a ruled ledger (`.ledger-table`) or as a list of cards, with the same content and actions: the
 * listing (title over its package name), the status, client, the headline form factor, target and required API, the
 * governing date with its days and the rule it comes from, and the owner. Each row can be selected for the bulk
 * actions; in the archived view each row says so and has its own Restore.
 *
 * The layout follows the width of the list's own container, so an expanded sidebar counts: the full table when
 * every column fits without sideways scroll, else the table with Client and Required API folded into the Listing
 * cell, else the cards. Status is the second column; Listing, Status, Client and Deadline sort the list through the
 * page's `sort` / `dir` URL state (`aria-sort`).
 *
 * @module components/portfolio/portfolio-table
 */

import type { ListingSort } from "@sdkdue/db/listing-constants";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SelectableCheckbox } from "@/components/dashboard/settings/common/SelectableCheckbox";
import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PackageName } from "@/components/ui/package-name";
import { ScrollableTable } from "@/components/ui/scrollable-table";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { guideTarget } from "@/lib/guide/entry";
import { formatNumber } from "@/lib/number-format";
import { CONFIRMATION_REASONS, useDeadlineText } from "@/lib/portfolio/deadline-text";
import { cn } from "@/lib/utils";
import type { ListingRow } from "@/types/portfolio";

export interface TableSelection {
	isSelected: (listingId: string) => boolean;
	toggle: (listingId: string) => void;
	allSelected: boolean;
	someSelected: boolean;
	toggleAll: () => void;
}

const DASH = "—";

export interface TableSorting {
	sort: ListingSort;
	dir: "asc" | "desc";
	/** Choose a sort; choosing the current one turns its direction. */
	onSort: (sort: ListingSort) => void;
}

/** Per-row Restore in the archived view. */
export interface TableRestore {
	onRestore: (listingId: string) => void;
	busy: boolean;
}

export type ListLayout = "table" | "folded" | "cards";
const TABLE_LAYOUTS = ["table", "folded"] as const;

/**
 * Picks the richest layout whose table fits the container without sideways scroll. The container's width is
 * observed; after each render the table is measured, and a layout that overflowed is not tried again until the
 * container is wider than where it overflowed (or the rows change). Without a measured width (no layout engine) the
 * viewport decides, as before: table from `lg`, cards below.
 */
export function useListLayout(phone: boolean, rows: unknown) {
	const container = useRef<HTMLDivElement | null>(null);
	const scroller = useRef<HTMLDivElement | null>(null);
	const [width, setWidth] = useState(0);
	const [tooNarrow, setTooNarrow] = useState<Record<(typeof TABLE_LAYOUTS)[number], number>>({ table: 0, folded: 0 });
	const [seenRows, setSeenRows] = useState(rows);
	if (seenRows !== rows) {
		setSeenRows(rows);
		setTooNarrow({ table: 0, folded: 0 });
	}
	const layout: ListLayout = width <= 0 ? (phone ? "cards" : "table") : (TABLE_LAYOUTS.find((candidate) => width > tooNarrow[candidate]) ?? "cards");

	const setContainer = useCallback((node: HTMLDivElement | null) => {
		container.current = node;
	}, []);
	useLayoutEffect(() => {
		const node = container.current;
		if (!node || typeof ResizeObserver === "undefined") return;
		const read = () => setWidth(Math.round(node.getBoundingClientRect().width));
		read();
		const observer = new ResizeObserver(read);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	useLayoutEffect(() => {
		const node = scroller.current;
		if (width <= 0 || layout === "cards" || !node) return;
		if (node.scrollWidth > node.clientWidth + 1) setTooNarrow((previous) => ({ ...previous, [layout]: Math.max(previous[layout], width) }));
	});
	return { layout, container: setContainer, scroller };
}

/** The values of one row, worded once for both layouts. */
function useRowCells() {
	const { t, i18n } = useTranslation("portfolio");
	const words = useDeadlineText();
	return (item: ListingRow) => {
		const headline = item.headline;
		const target = item.targets.find((entry) => entry.formFactor === headline.formFactor);
		const others = item.targets.length - (target ? 1 : 0);
		const level = (value: number | null | undefined) => (value === null || value === undefined ? null : formatNumber(value, i18n.language));
		return {
			formFactor: headline.formFactor ? (
				<span className="flex flex-col">
					<span>{words.formFactor(headline.formFactor)}</span>
					{others > 0 && <span className="text-xs text-muted-foreground">{t("table.moreFormFactors", { count: others })}</span>}
				</span>
			) : (
				<span className="text-muted-foreground">{t("table.noFormFactor")}</span>
			),
			targetApi: headline.formFactor ? (level(target?.targetSdk) ?? <span className="text-muted-foreground">{t("common:deadline.unknownTarget")}</span>) : DASH,
			requiredApi: level(headline.newUpdateMinApi) ?? DASH,
			date: (
				<span className="flex flex-col gap-0.5">
					{headline.governingDate ? (
						<>
							<span className="data">{words.date(headline.governingDate)}</span>
							<span className={cn("text-xs", (headline.days ?? 1) <= 0 ? "font-semibold text-status-overdue-foreground" : "text-muted-foreground")}>{words.days(headline.days)}</span>
						</>
					) : (
						<span className="text-muted-foreground">{t("table.noDate")}</span>
					)}
					<span className="text-xs text-muted-foreground">{words.rule(headline)}</span>
				</span>
			),
			status: (
				<span className="flex flex-col items-start gap-1">
					<DeadlineStatus status={item.status} needsConfirmation={item.unverifiedCount} />
					{CONFIRMATION_REASONS.has(item.reason) && <span className="text-xs text-muted-foreground">{t("common:deadline.customerConfirmed")}</span>}
				</span>
			),
			client: item.clientName ? <bdi>{item.clientName}</bdi> : DASH,
			owner: item.ownerName ? <bdi>{item.ownerName}</bdi> : DASH,
		};
	};
}

/** The first row of either rendering carries the guide's row targets (first visible row only). */
function ListingName({ item, first }: { item: ListingRow; first: boolean }) {
	return (
		<span className="flex min-w-0 flex-col">
			<Link
				to="/dashboard/listings/$listingId"
				params={{ listingId: item.listingId }}
				{...(first ? guideTarget("portfolio.row-link") : {})}
				className="inline-flex min-h-6 items-center break-words font-medium text-foreground underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
			>
				<bdi>{item.title}</bdi>
			</Link>
			<PackageName value={item.packageName} className="text-xs text-muted-foreground" />
		</span>
	);
}

export function PortfolioTable({ items, selection, footer, sorting, restore }: { items: ListingRow[]; selection: TableSelection; footer?: ReactNode; sorting?: TableSorting; restore?: TableRestore }) {
	const { t } = useTranslation("portfolio");
	const phone = useMediaQuery("(max-width: 1023px)");
	const cells = useRowCells();
	const { layout, container, scroller } = useListLayout(phone, items);
	const selectAll = (
		<SelectableCheckbox checked={selection.allSelected} indeterminate={selection.someSelected} onChange={selection.toggleAll} label={t("table.selectAll")} />
	);
	const archivedBadge = restore ? <Badge variant="outline" className="w-fit rounded-chip" data-archived-badge>{t("table.archivedBadge")}</Badge> : null;
	const restoreButton = (item: ListingRow) =>
		restore ? (
			<Button variant="outline" className="min-h-11" disabled={restore.busy} aria-label={t("table.restoreListing", { name: item.title })} onClick={() => restore.onRestore(item.listingId)} data-row-restore>
				<RotateCcw aria-hidden="true" />
				{t("bulk.restore")}
			</Button>
		) : null;

	if (layout === "cards") {
		return (
			<div ref={container} className="flex flex-col gap-3" data-list-layout="cards">
				<div className="flex items-center gap-2 text-sm">
					{selectAll}
					<span aria-hidden="true">{t("table.selectAll")}</span>
				</div>
				<ul className="flex flex-col gap-3" aria-label={t("table.label")}>
					{items.map((item, index) => {
						const row = cells(item);
						const selected = selection.isSelected(item.listingId);
						return (
							<li key={item.listingId} data-listing={item.listingId} className={cn("flex flex-col gap-3 rounded-lg border bg-card p-3 text-card-foreground", selected && "ring-1 ring-primary")}>
								<div className="flex items-start gap-2">
									<SelectableCheckbox checked={selected} onChange={() => selection.toggle(item.listingId)} label={t("table.select", { name: item.title })} className="-ms-2 -mt-2 shrink-0" />
									<div className="flex min-w-0 flex-1 flex-col gap-1"><ListingName item={item} first={index === 0} />{archivedBadge}</div>
								</div>
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div {...(index === 0 ? guideTarget("portfolio.row-status") : {})}>{row.status}</div>
									<div className="text-sm">{row.date}</div>
								</div>
								<dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
									{(
										[
											["formFactor", row.formFactor],
											["targetApi", <span key="t" className="data">{row.targetApi}</span>],
											["requiredApi", <span key="r" className="data">{row.requiredApi}</span>],
											["client", row.client],
											["owner", row.owner],
										] as const
									).map(([key, value]) => (
										<div key={key} className="min-w-0">
											<dt className="text-xs text-muted-foreground">{t(`table.${key}`)}</dt>
											<dd className="break-words">{value}</dd>
										</div>
									))}
								</dl>
								{restore && <div className="flex justify-end">{restoreButton(item)}</div>}
							</li>
						);
					})}
				</ul>
				{footer}
			</div>
		);
	}

	const folded = layout === "folded";
	/** A column header; columns that match a sort value sort the list. */
	const header = (label: string, sort?: ListingSort, className?: string) => {
		if (!sort || !sorting) return <th scope="col" className={className}>{label}</th>;
		const active = sorting.sort === sort;
		const Icon = !active ? ArrowUpDown : sorting.dir === "desc" ? ArrowDown : ArrowUp;
		return (
			<th scope="col" className={cn("!py-0", className)} aria-sort={active ? (sorting.dir === "desc" ? "descending" : "ascending") : undefined} data-sort-column={sort}>
				<button type="button" className="-mx-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => sorting.onSort(sort)}>
					{label}
					<Icon className={cn("size-3.5", !active && "opacity-60")} aria-hidden="true" />
				</button>
			</th>
		);
	};
	return (
		<div ref={container} className="flex flex-col gap-3" data-list-layout={layout}>
			<ScrollableTable ref={scroller} className="rounded-lg border bg-card" aria-label={t("table.label")}>
				<table className="ledger-table">
					<thead>
						<tr>
							<th scope="col" className="w-12 !px-1">{selectAll}</th>
							{header(t("table.listing"), "title")}
							{header(t("table.status"), "status")}
							{!folded && header(t("table.client"), "client")}
							{header(t("table.formFactor"))}
							{header(t("table.targetApi"))}
							{!folded && header(t("table.requiredApi"))}
							{header(t("table.date"), "date")}
							{header(t("table.owner"))}
							{restore && <th scope="col"><span className="sr-only">{t("table.actions")}</span></th>}
						</tr>
					</thead>
					<tbody>
						{items.map((item, index) => {
							const row = cells(item);
							const selected = selection.isSelected(item.listingId);
							return (
								<tr key={item.listingId} data-listing={item.listingId} data-selected={selected || undefined}>
									<td className="!px-1">
										<SelectableCheckbox checked={selected} onChange={() => selection.toggle(item.listingId)} label={t("table.select", { name: item.title })} />
									</td>
									<td className="min-w-44 max-w-80">
										<span className="flex flex-col gap-1">
											<ListingName item={item} first={index === 0} />
											{archivedBadge}
											{folded && (
												<dl className="grid gap-0.5 text-xs" data-folded>
													{(
														[
															["client", row.client],
															["requiredApi", <span key="r" className="data">{row.requiredApi}</span>],
														] as const
													).map(([key, value]) => (
														<div key={key} className="flex min-w-0 flex-wrap gap-x-1">
															<dt className="text-muted-foreground">{t(`table.${key}`)}</dt>
															<dd className="break-words">{value}</dd>
														</div>
													))}
												</dl>
											)}
										</span>
									</td>
									<td {...(index === 0 ? guideTarget("portfolio.row-status") : {})}>{row.status}</td>
									{!folded && <td className="max-w-48 break-words">{row.client}</td>}
									<td className="min-w-28">{row.formFactor}</td>
									<td className="data">{row.targetApi}</td>
									{!folded && <td className="data">{row.requiredApi}</td>}
									<td className="min-w-32">{row.date}</td>
									<td className="max-w-40 break-words">{row.owner}</td>
									{restore && <td className="text-end">{restoreButton(item)}</td>}
								</tr>
							);
						})}
					</tbody>
				</table>
			</ScrollableTable>
			{footer}
		</div>
	);
}
