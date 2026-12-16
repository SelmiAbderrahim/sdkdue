/**
 * History tab: the listing's audit trail, newest first, a page at a time (`LISTING_EVENTS_PAGE`, page in the URL).
 * Each entry names what happened, who did it (`EVENT_ACTORS`), when (account time zone) and, field by field, the
 * value before and after in readable form.
 *
 * @module components/listing/listing-history
 */

import { EVENT_ACTORS, FORM_FACTORS, LISTING_EVENT_TYPES } from "@sdkdue/db/listing-constants";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LISTING_EVENTS_PAGE, useListingEvents } from "@/hooks/portfolio/usePortfolio";
import type { ListingEvent, ListingEvents } from "@/types/portfolio";

import { FieldChangeList, known, type Values } from "./field-changes";
import { useListingFormat } from "./listing-format";

export { changedFields, HISTORY_FIELDS } from "./field-changes";

function EventEntry({ event, names }: { event: ListingEvent; names: ListingEvents["names"] | undefined }) {
	const { t } = useTranslation("listing");
	const { t: tc } = useTranslation("common");
	const format = useListingFormat();
	const before = event.before as Values;
	const after = event.after as Values;
	const context = after?.formFactor ?? before?.formFactor;
	return (
		<li data-event={event.eventId} className="grid gap-2 border-b py-3 last:border-b-0 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:gap-4">
			<div className="text-sm">
				<p className="font-medium">{format.when(event.at)}</p>
				<p className="text-muted-foreground">{t("history.by", { actor: known(EVENT_ACTORS, event.actor) ? t(`history.actors.${event.actor}`) : event.actor })}</p>
			</div>
			<div className="min-w-0 text-sm">
				<p className="font-semibold">
					{known(LISTING_EVENT_TYPES, event.type) ? t(`history.types.${event.type}`) : event.type}
					{known(FORM_FACTORS, context) && <span className="font-normal text-muted-foreground"> · {tc(`formFactor.${context}`)}</span>}
				</p>
				<FieldChangeList before={before} after={after} names={names} />
			</div>
		</li>
	);
}

export function ListingHistory({ listingId, page, onPageChange }: { listingId: string; page: number; onPageChange: (page: number) => void }) {
	const { t } = useTranslation("listing");
	const format = useListingFormat();
	const headingId = useId();
	const events = useListingEvents(listingId, Math.max(0, page - 1));
	const total = events.data?.total ?? 0;
	const pages = Math.max(1, Math.ceil(total / LISTING_EVENTS_PAGE));
	const items = events.data?.items ?? [];
	const first = (page - 1) * LISTING_EVENTS_PAGE + 1;

	return (
		<section aria-labelledby={headingId} className="grid gap-3">
			<div className="min-w-0">
				<h2 id={headingId} className="text-base font-semibold">{t("history.title")}</h2>
				<p className="text-sm text-muted-foreground">{t("history.description")}</p>
			</div>
			{events.isPending ? (
				<div role="status" aria-busy="true" className="grid gap-3" data-loading="history">
					<span className="sr-only">{t("common:states.loading")}</span>
					{[0, 1, 2].map((index) => <Skeleton key={index} className="h-14 w-full" />)}
				</div>
			) : events.error && !events.data ? (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
					<p className="min-w-0 flex-1 text-sm">{t("history.loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void events.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			) : total === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-10 text-center" data-empty="history">
					<History className="size-8 text-muted-foreground" aria-hidden="true" />
					<p className="text-sm text-muted-foreground">{t("history.empty")}</p>
				</div>
			) : items.length === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-10 text-center" data-empty="history-page">
					<p className="text-sm text-muted-foreground">{t("history.pastEnd")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => onPageChange(1)}>{t("history.firstPage")}</Button>
				</div>
			) : (
				<>
					<ol aria-busy={events.isPlaceholderData || undefined} className="rounded-lg border bg-card px-4 text-card-foreground shadow-sm">
						{items.map((event) => <EventEntry key={event.eventId} event={event} names={events.data?.names} />)}
					</ol>
					<nav aria-label={t("history.pagination")} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-sm text-muted-foreground" data-range>
							{t("history.range", { from: format.plain(first), to: format.plain(first + items.length - 1), total: format.plain(total) })}
						</p>
						{pages > 1 && (
							<div className="flex flex-wrap items-center gap-2">
								<Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
									<ChevronLeft className="h-4 w-4 rtl:scale-x-[-1]" aria-hidden="true" />
									{t("history.newer")}
								</Button>
								<span className="text-sm">{t("history.page", { page: format.plain(page), pages: format.plain(pages) })}</span>
								<Button variant="outline" className="min-h-11" disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
									{t("history.older")}
									<ChevronRight className="h-4 w-4 rtl:scale-x-[-1]" aria-hidden="true" />
								</Button>
							</div>
						)}
					</nav>
				</>
			)}
		</section>
	);
}
