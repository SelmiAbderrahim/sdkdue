/**
 * One count per deadline status, in the listing order. Each count is a toggle filter on that status
 * (`aria-pressed`); the counts follow every other filter, so each can narrow the list it sits above, and while a
 * search or another filter is active the group says it counts the current results. That line
 * (`PortfolioResultsLine`) stands below the search and filters, beside the result count: above them it pushed the search
 * field down while the person typed.
 *
 * @module components/portfolio/portfolio-summary
 */

import { URGENCY_ORDER, type DeadlineStatus as Status } from "@sdkdue/db/listing-constants";
import { useTranslation } from "react-i18next";

import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { Skeleton } from "@/components/ui/skeleton";
import { guideTarget } from "@/lib/guide/entry";
import { formatNumber } from "@/lib/number-format";

/** The chips follow the status sort (`URGENCY_ORDER`): most urgent first, "Exempt" last. */
export const SUMMARY_ORDER: readonly Status[] = URGENCY_ORDER;

export interface SummaryResults {
	/** Listings matching every filter but the status one (the sum of the counts). */
	matching: number;
	/** Listings in this view before any filter. */
	all: number;
}

export function PortfolioSummary({ counts, selected, onToggle, results }: { counts: Record<Status, number> | undefined; selected: readonly Status[]; onToggle: (status: Status) => void; results?: SummaryResults }) {
	const { t, i18n } = useTranslation("portfolio");
	return (
		<div className="grid gap-2">
		<div role="group" aria-label={t("summary.label")} aria-describedby={results ? PORTFOLIO_SUMMARY_RESULTS_ID : undefined} className="flex flex-wrap gap-2" {...guideTarget("portfolio.summary")}>
			{SUMMARY_ORDER.map((status) =>
				counts ? (
					<button
						key={status}
						type="button"
						className="filter-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
						aria-pressed={selected.includes(status)}
						data-summary={status}
						onClick={() => onToggle(status)}
					>
						<DeadlineStatus status={status} />
						<span className="data font-semibold">{formatNumber(counts[status], i18n.language)}</span>
					</button>
				) : (
					<Skeleton key={status} className="h-11 w-28" aria-hidden="true" />
				),
			)}
		</div>
		</div>
	);
}

export const PORTFOLIO_SUMMARY_RESULTS_ID = "portfolio-summary-results";

/** "Counts of the current results: showing n of N listings", the description of the status chips while filtered. */
export function PortfolioResultsLine({ results }: { results: SummaryResults }) {
	const { t, i18n } = useTranslation("portfolio");
	return (
		<p id={PORTFOLIO_SUMMARY_RESULTS_ID} className="text-sm text-muted-foreground" data-summary-results>
			{t("summary.results", { count: results.all, matching: formatNumber(results.matching, i18n.language), all: formatNumber(results.all, i18n.language) })}
		</p>
	);
}
