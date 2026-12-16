/**
 * URL state of the listing detail page: `?tab=` (Overview is the default and stays out of the
 * URL) and, on History only, `?page=` (1-based; page 1 stays out of the URL).
 *
 * @module components/listing/listing-search
 */

export const LISTING_TABS = ["overview", "evidence", "extensions", "history", "reminders"] as const;
export type ListingTab = (typeof LISTING_TABS)[number];

export interface ListingSearch {
	tab?: Exclude<ListingTab, "overview">;
	page?: number;
}

const PAGE_MAX = 100_000;

export function isListingTab(value: unknown): value is ListingTab {
	return typeof value === "string" && (LISTING_TABS as readonly string[]).includes(value);
}

export function validateListingSearch(search: Record<string, unknown>): ListingSearch {
	const tab = isListingTab(search.tab) && search.tab !== "overview" ? search.tab : undefined;
	const page = Number(search.page);
	const validPage = tab === "history" && Number.isInteger(page) && page > 1 && page <= PAGE_MAX ? page : undefined;
	return { tab, page: validPage };
}

/** The search for a tab and a history page, defaults left out. */
export function listingSearch(tab: ListingTab, page = 1): ListingSearch {
	return validateListingSearch({ tab, page });
}
