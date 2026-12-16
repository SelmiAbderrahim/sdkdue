import { describe, expect, it } from "vitest";

import { cleanPortfolioSearch, PORTFOLIO_PAGE_SIZE, validatePortfolioSearch } from "./portfolio-search";
import { activeFilterCount, clearFilters, hasFilters, toListInput } from "./portfolio-view";

describe("validatePortfolioSearch", () => {
	it("leaves every default out", () => {
		const search = validatePortfolioSearch({});
		expect(Object.values(search).every((value) => value === undefined)).toBe(true);
		expect(validatePortfolioSearch({ sort: "status", dir: "asc", page: 1, archived: false })).toEqual(validatePortfolioSearch({}));
	});

	it("keeps known values and drops unknown ones", () => {
		expect(
			validatePortfolioSearch({ status: ["due", "bogus", "overdue", "due"], formFactor: "wear_os", client: " Acme ", owner: "Sam", account: "a1", q: "notes", archived: "true", sort: "date", dir: "desc", page: "3" }),
		).toEqual({ status: ["overdue", "due"], formFactor: "wear_os", client: "Acme", owner: "Sam", account: "a1", q: "notes", archived: true, sort: "date", dir: "desc", page: 3 });
		expect(validatePortfolioSearch({ status: "due,compliant" }).status).toEqual(["due", "compliant"]);
		for (const value of [{ formFactor: "watch" }, { sort: "random" }, { dir: "up" }, { page: 0 }, { page: "x" }, { page: 2.5 }, { page: 999_999 }, { q: "a\u0001b" }, { client: "x".repeat(121) }, { status: [] }]) {
			const result = validatePortfolioSearch(value);
			expect(Object.values(result).every((entry) => entry === undefined), JSON.stringify(value)).toBe(true);
		}
	});

	it("cleans a next state the same way", () => {
		expect(cleanPortfolioSearch({ status: [], sort: "status", page: 1, q: "" })).toEqual(validatePortfolioSearch({}));
	});
});

describe("toListInput", () => {
	it("maps the URL to the listing.list input with page size and offset", () => {
		expect(toListInput({})).toEqual({ archived: false, sort: "status", direction: "asc", limit: PORTFOLIO_PAGE_SIZE, offset: 0 });
		expect(toListInput({ status: ["due"], formFactor: "xr", client: "Acme", owner: "Sam", account: "a1", q: "x", archived: true, sort: "title", dir: "desc", page: 3 })).toEqual({
			status: ["due"],
			formFactor: "xr",
			clientName: "Acme",
			ownerName: "Sam",
			developerAccountId: "a1",
			search: "x",
			archived: true,
			sort: "title",
			direction: "desc",
			limit: 50,
			offset: 100,
		});
	});
});

describe("filters", () => {
	it("counts panel filters and knows when anything narrows the list", () => {
		expect(activeFilterCount({ formFactor: "xr", client: "A", status: ["due"], q: "x" })).toBe(2);
		expect(hasFilters({ archived: true, sort: "title" })).toBe(false);
		expect(hasFilters({ status: ["due"] })).toBe(true);
		expect(hasFilters({ q: "x" })).toBe(true);
		expect(clearFilters({ status: ["due"], q: "x", client: "A", archived: true, sort: "date", dir: "desc", page: 4 })).toEqual({ archived: true, sort: "date", dir: "desc" });
	});
});
