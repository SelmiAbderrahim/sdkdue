// The portfolio (`/dashboard`): its header buttons, the status counts, the filters, the first row of the list (table
// from `lg`, cards below: both renderings carry the same names on their first row), the first-run panel, the add
// listing dialog and the register export dialog.
import type { LiveGuideTargetKind } from "../types";

export const PORTFOLIO_TARGETS = {
	"portfolio.add": "open",
	"portfolio.export": "open",
	"portfolio.more": "open",
	"portfolio.summary": "region",
	"portfolio.filters": "region",
	"portfolio.row-link": "nav",
	"portfolio.row-status": "region",
	"portfolio.empty": "region",
	"listing-form.title": "field",
	"listing-form.package": "field",
	"listing-form.target-sdk": "field",
	"listing-form.submit": "commit",
	"register.format": "field",
	"register.prepared-for": "field",
	"register.filters": "region",
	"register.submit": "commit",
} as const satisfies Record<string, LiveGuideTargetKind>;

/** The header's "More" menu holds Import and Export when the header has no room for them. */
export const PORTFOLIO_OPENER_KEYS: Partial<Record<keyof typeof PORTFOLIO_TARGETS, string>> = {
	"portfolio.more": "portfolio:actions.more",
};
