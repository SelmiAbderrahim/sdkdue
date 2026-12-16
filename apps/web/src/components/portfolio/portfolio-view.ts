/**
 * The portfolio page's helpers over its URL state (`portfolio-search.ts`): which filters narrow the list, clearing them,
 * and the `listing.list` input. Kept out of `portfolio-search.ts`, which the route reads and the entry chunk carries.
 *
 * @module components/portfolio/portfolio-view
 */

import type { ListingListInput } from "@/types/portfolio";

import { DEFAULT_DIRECTION, DEFAULT_SORT, PORTFOLIO_PAGE_SIZE, type PortfolioSearch } from "./portfolio-search";

/** Filters that narrow the list (status, search and the panel filters); the archived view and sort are not filters. */
export function activeFilterCount(search: PortfolioSearch): number {
	return [search.formFactor, search.client, search.owner, search.account].filter(Boolean).length;
}

export function hasFilters(search: PortfolioSearch): boolean {
	return activeFilterCount(search) > 0 || Boolean(search.status?.length) || Boolean(search.q) || Boolean(search.ids?.length);
}

/** Whether the status counts are counts of a narrower set than the whole view: a search or a filter other than status. */
export function countsFiltered(search: PortfolioSearch): boolean {
	return activeFilterCount(search) > 0 || Boolean(search.q) || Boolean(search.ids?.length);
}

export function clearFilters(search: PortfolioSearch): PortfolioSearch {
	return { archived: search.archived, sort: search.sort, dir: search.dir };
}

export function toListInput(search: PortfolioSearch): ListingListInput {
	return {
		...(search.status?.length ? { status: search.status } : {}),
		...(search.formFactor ? { formFactor: search.formFactor } : {}),
		...(search.client ? { clientName: search.client } : {}),
		...(search.owner ? { ownerName: search.owner } : {}),
		...(search.account ? { developerAccountId: search.account } : {}),
		...(search.q ? { search: search.q } : {}),
		...(search.ids?.length ? { listingIds: search.ids } : {}),
		archived: Boolean(search.archived),
		sort: search.sort ?? DEFAULT_SORT,
		direction: search.dir ?? DEFAULT_DIRECTION,
		limit: PORTFOLIO_PAGE_SIZE,
		offset: ((search.page ?? 1) - 1) * PORTFOLIO_PAGE_SIZE,
	};
}
