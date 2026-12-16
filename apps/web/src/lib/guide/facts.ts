// What a guide's steps follow about the account, and what the picker suggests now. Both read only
// facts the dashboard already holds, never a new request.
import type { LiveGuideId } from "@sdkdue/db/guide-ids";
import type { LiveGuide, LiveGuideStepFact } from "./types";

export interface GuideFacts {
	/** Active listings, from cached data only (the portfolio list the dashboard already read); undefined when unknown. */
	listings?: number;
}

/**
 * Whether a step's fact holds for the account, the same test the pages use to show the part the
 * step points at: the empty portfolio. Undefined: unknown.
 */
export function stepFactHolds(fact: LiveGuideStepFact, facts: GuideFacts): boolean | undefined {
	switch (fact) {
		case "portfolioEmpty":
			return facts.listings === undefined ? undefined : facts.listings === 0;
	}
}

/**
 * Guides the account is past: a "first item" guide once the account has items. Read from cached facts only; an
 * unknown fact never hides a guide.
 */
export const GUIDE_PAST: Readonly<Partial<Record<LiveGuideId, (facts: GuideFacts) => boolean>>> = {
	"add-your-first-listing": (facts) => facts.listings !== undefined && facts.listings > 0,
};

export const guideIsPast = (id: LiveGuideId, facts: GuideFacts): boolean => GUIDE_PAST[id]?.(facts) ?? false;

const under = (path: string) => (location: { pathname: string }) => location.pathname === path || location.pathname.startsWith(`${path}/`);

/**
 * The guides that fit the screen the person is on: by the route template only, never by
 * the account's own data.
 */
export const GUIDE_ROUTE_SUGGESTIONS: ReadonlyArray<{ match: (location: { pathname: string; panel?: string | null }) => boolean; guides: readonly LiveGuideId[] }> = [
	{ match: (location) => location.pathname === "/dashboard", guides: ["add-your-first-listing", "read-a-deadline-status", "export-the-exception-register"] },
	{ match: under("/dashboard/listings"), guides: ["record-an-extension", "add-upgrade-evidence", "read-a-deadline-status"] },
	{ match: under("/dashboard/import"), guides: ["import-a-portfolio-from-csv"] },
	{ match: (location) => under("/dashboard/settings/reminders")(location) || under("/dashboard/settings/channels")(location), guides: ["set-reminder-stages-and-a-channel"] },
	{ match: (location) => under("/dashboard/api-keys")(location) || under("/dashboard/api-docs")(location), guides: ["push-from-ci-with-an-api-key"] },
];

/** At most three guides that fit where the person is. Never a guide completed, absent or one the account is past. */
export function suggestGuides(facts: GuideFacts, available: Readonly<Partial<Record<LiveGuideId, LiveGuide>>>, completed: readonly LiveGuideId[], location?: { pathname: string; panel?: string | null }, routes = GUIDE_ROUTE_SUGGESTIONS): LiveGuideId[] {
	const out: LiveGuideId[] = [];
	if (!location) return out;
	for (const id of routes.filter((entry) => entry.match(location)).flatMap((entry) => entry.guides)) {
		const guide = available[id];
		if (!guide || completed.includes(id) || out.includes(id) || guideIsPast(id, facts)) continue;
		out.push(id);
		if (out.length === 3) break;
	}
	return out;
}
