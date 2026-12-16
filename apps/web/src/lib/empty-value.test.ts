import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// An empty value reads "—" everywhere, in the table, the listing header and History, in five locales.
describe("empty value", () => {
	it.each(["en", "ar", "fr", "de", "es"])("is a dash in %s", (locale) => {
		const listing = JSON.parse(readFileSync(`public/locales/${locale}/listing.json`, "utf8"));
		expect(listing.value.none).toBe("—");
	});
});

// An empty target API is allowed and the field says what it means, with the status's own word.
describe("target API hint", () => {
	it.each(["en", "ar", "fr", "de", "es"])("names the Unverified status in %s", (locale) => {
		const portfolio = JSON.parse(readFileSync(`public/locales/${locale}/portfolio.json`, "utf8"));
		const common = JSON.parse(readFileSync(`public/locales/${locale}/common.json`, "utf8"));
		expect(portfolio.form.targetSdkHint).toContain(common.deadlineStatus.unverified);
	});
});
