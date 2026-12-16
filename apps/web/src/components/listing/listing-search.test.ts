import { describe, expect, it } from "vitest";

import { isListingTab, listingSearch, validateListingSearch } from "./listing-search";

describe("listing search", () => {
	it("keeps only known tabs and leaves the Overview default out", () => {
		expect(validateListingSearch({})).toEqual({ tab: undefined, page: undefined });
		expect(validateListingSearch({ tab: "overview" })).toEqual({ tab: undefined, page: undefined });
		expect(validateListingSearch({ tab: "evidence" })).toEqual({ tab: "evidence", page: undefined });
		expect(validateListingSearch({ tab: "nope" })).toEqual({ tab: undefined, page: undefined });
		expect(isListingTab("reminders")).toBe(true);
		expect(isListingTab(3)).toBe(false);
	});

	it("keeps a history page above 1 and drops it anywhere else", () => {
		expect(validateListingSearch({ tab: "history", page: 2 })).toEqual({ tab: "history", page: 2 });
		expect(validateListingSearch({ tab: "history", page: "4" })).toEqual({ tab: "history", page: 4 });
		expect(validateListingSearch({ tab: "history", page: 1 })).toEqual({ tab: "history", page: undefined });
		expect(validateListingSearch({ tab: "history", page: 2.5 })).toEqual({ tab: "history", page: undefined });
		expect(validateListingSearch({ tab: "history", page: 100_001 })).toEqual({ tab: "history", page: undefined });
		expect(validateListingSearch({ tab: "evidence", page: 2 })).toEqual({ tab: "evidence", page: undefined });
	});

	it("builds the search for a tab and a page", () => {
		expect(listingSearch("overview")).toEqual({ tab: undefined, page: undefined });
		expect(listingSearch("history", 1)).toEqual({ tab: "history", page: undefined });
		expect(listingSearch("history", 3)).toEqual({ tab: "history", page: 3 });
	});
});
