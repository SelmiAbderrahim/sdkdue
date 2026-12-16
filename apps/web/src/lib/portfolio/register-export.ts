/**
 * When the exception register can be exported: only with at least one active listing, read from the
 * usage the portfolio page already holds. The header's Export and the setup checklist's step use this one predicate
 * and the one reason `portfolio:register.blocked`.
 *
 * @module lib/portfolio/register-export
 */

import type { DeadlineStatus } from "@sdkdue/db/listing-constants";

export const registerExportAvailable = (activeListings: number | undefined): boolean => (activeListings ?? 0) > 0;

/** The id of the reason a disabled export control is described by. */
export const REGISTER_EXPORT_BLOCKED_ID = "register-export-blocked";

/**
 * How many listings in the current view the register would list, or undefined when the view's counts cannot say
 * (a search, owner or archived filter the register does not apply). `counts` are the page's per-status counts, which
 * follow every filter but the status one.
 */
export function registerExceptionCount(counts: Readonly<Record<DeadlineStatus, number>> | undefined, view: { status?: readonly DeadlineStatus[]; q?: string; owner?: string; archived?: boolean }): number | undefined {
	if (!counts || view.q || view.owner || view.archived) return undefined;
	const wanted = view.status?.length ? view.status : undefined;
	return (Object.entries(counts) as [DeadlineStatus, number][]).filter(([status]) => status !== "compliant" && (!wanted || wanted.includes(status))).reduce((sum, [, value]) => sum + value, 0);
}
