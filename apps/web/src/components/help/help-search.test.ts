import { describe, expect, it } from "vitest";

import { topicBodyText } from "./help-body-text";
import { HELP_QUERY_MAX, matchesHelpQuery, validateHelpSearch } from "./help-search";

describe("validateHelpSearch", () => {
	it("keeps a trimmed term and leaves the default out", () => {
		expect(validateHelpSearch({ q: "  csv   import " })).toEqual({ q: "csv import" });
		expect(validateHelpSearch({ q: "   " })).toEqual({});
		expect(validateHelpSearch({})).toEqual({});
	});

	it("drops anything that is not text and bounds the length", () => {
		expect(validateHelpSearch({ q: 5 })).toEqual({});
		expect(validateHelpSearch({ q: ["a"] })).toEqual({});
		expect(validateHelpSearch({ q: "x".repeat(HELP_QUERY_MAX + 20) }).q).toHaveLength(HELP_QUERY_MAX);
	});
});

describe("matchesHelpQuery", () => {
	it("matches every word in any order, ignoring case and accents", () => {
		expect(matchesHelpQuery("Import a portfolio from CSV", "csv IMPORT")).toBe(true);
		expect(matchesHelpQuery("Règles et sources", "regles")).toBe(true);
		expect(matchesHelpQuery("Import a portfolio from CSV", "csv reminders")).toBe(false);
		expect(matchesHelpQuery("anything", undefined)).toBe(true);
	});
});

// The filter reads the page's own words, in every language.
describe("topicBodyText with the real words", () => {
	const TERMS: Record<string, string> = { en: "extension", ar: "تمديد", fr: "prolongation", de: "verlängerung", es: "prórroga" };
	it.each(Object.keys(TERMS))("finds the Extensions topic by a word of its page in %s", async (locale) => {
		const { readFileSync } = await import("node:fs");
		const help = JSON.parse(readFileSync(`public/locales/${locale}/help.json`, "utf8"));
		expect(matchesHelpQuery(topicBodyText(help.extensions), TERMS[locale])).toBe(true);
		// The markers are gone: no "{{" and no "<ui>" left to match.
		expect(topicBodyText(help.extensions)).not.toMatch(/\{\{|<ui>/);
	});

	it("finds a term that is only in a page's body", async () => {
		const { readFileSync } = await import("node:fs");
		const help = JSON.parse(readFileSync("public/locales/en/help.json", "utf8"));
		const summaries = `${help.index.summary.evidence}`;
		expect(matchesHelpQuery(summaries, "https")).toBe(false);
		expect(matchesHelpQuery(topicBodyText(help.evidence), "https")).toBe(true);
	});
});
