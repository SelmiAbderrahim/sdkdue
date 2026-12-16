/**
 * The portfolio's URL state: filters, sort, search and page live in the address with their
 * defaults left out, so a refresh or a shared link shows the same view. Only the validator lives here (the route reads
 * it, so it is in the entry chunk); the page's helpers (`toListInput`, the filter tests) are in `portfolio-view.ts`.
 *
 * @module components/portfolio/portfolio-search
 */

import { DEADLINE_STATUSES, FORM_FACTORS, LABEL_MAX, LISTING_SORTS, PORTFOLIO_IDS_MAX, TITLE_MAX, type DeadlineStatus, type FormFactor, type ListingSort } from "@sdkdue/db/listing-constants";


export const PORTFOLIO_PAGE_SIZE = 50;
export const DEFAULT_SORT: ListingSort = "status";
export const DEFAULT_DIRECTION = "asc" as const;
/** The server accepts offsets up to 100 000. */
const MAX_PAGE = Math.floor(100_000 / PORTFOLIO_PAGE_SIZE) + 1;

export interface PortfolioSearch {
	status?: DeadlineStatus[];
	formFactor?: FormFactor;
	client?: string;
	owner?: string;
	/** Developer account id. */
	account?: string;
	q?: string;
	/** Listing ids from a reminder's link (`?ids=a,b`). */
	ids?: string[];
	archived?: true;
	sort?: ListingSort;
	dir?: "desc";
	/** 1-based; page 1 is left out. */
	page?: number;
}

const text = (value: unknown, max: number) => {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	// The server refuses control characters; a link carrying one falls back to no filter.
	return trimmed && trimmed.length <= max && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : undefined;
};

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined => (typeof value === "string" && (values as readonly string[]).includes(value) ? (value as T) : undefined);

function statuses(value: unknown): DeadlineStatus[] | undefined {
	const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
	const wanted = new Set(raw.map((entry) => oneOf(DEADLINE_STATUSES, entry)).filter(Boolean));
	const ordered = DEADLINE_STATUSES.filter((status) => wanted.has(status));
	return ordered.length ? ordered : undefined;
}

function ids(value: unknown): string[] | undefined {
	const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
	const valid = [...new Set(raw.filter((entry): entry is string => typeof entry === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(entry)))];
	return valid.length && valid.length <= PORTFOLIO_IDS_MAX ? valid : undefined;
}

function page(value: unknown): number | undefined {
	const number = typeof value === "number" ? value : typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : Number.NaN;
	return Number.isInteger(number) && number > 1 && number <= MAX_PAGE ? number : undefined;
}

/** Accepts only known values; anything else is the default (left out). */
export function validatePortfolioSearch(search: Record<string, unknown>): PortfolioSearch {
	const sort = oneOf(LISTING_SORTS, search.sort);
	return {
		status: statuses(search.status),
		formFactor: oneOf(FORM_FACTORS, search.formFactor),
		client: text(search.client, LABEL_MAX),
		owner: text(search.owner, LABEL_MAX),
		account: text(search.account, 64),
		q: text(search.q, TITLE_MAX),
		ids: ids(search.ids),
		archived: search.archived === true || search.archived === "true" ? true : undefined,
		sort: sort === DEFAULT_SORT ? undefined : sort,
		dir: search.dir === "desc" ? "desc" : undefined,
		page: page(search.page),
	};
}

/** Drops defaults and empty values, so the address carries only what differs from the default view. */
export function cleanPortfolioSearch(search: PortfolioSearch): PortfolioSearch {
	return validatePortfolioSearch(search as Record<string, unknown>);
}
