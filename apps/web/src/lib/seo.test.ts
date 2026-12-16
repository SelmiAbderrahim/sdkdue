import { describe, expect, it } from "vitest";

import { SITE_URL } from "@/lib/site";
import { canonicalPath, hreflangAlternates, localizedHref, localizedPageUrl, pageLanguage } from "./seo";

describe("canonical URLs", () => {
	it("never end with a slash except the root", () => {
		expect(canonicalPath("/vs/betterstack/")).toBe("/vs/betterstack");
		expect(canonicalPath("/")).toBe("/");
		expect(canonicalPath("/guide?plan=pro#faq")).toBe("/guide");
	});

	it("put non-English languages on ?lng= and English on the bare path", () => {
		expect(localizedPageUrl("/guide", "en")).toBe(`${SITE_URL}/guide`);
		expect(localizedPageUrl("/guide/", "de")).toBe(`${SITE_URL}/guide?lng=de`);
		expect(localizedPageUrl("/", "ar")).toBe(`${SITE_URL}/?lng=ar`);
		expect(localizedPageUrl("/", "xx")).toBe(`${SITE_URL}/`);
	});

	it("use the configured origin, never a hard-coded one", () => {
		expect(localizedPageUrl("/terms", "fr", "https://status.example.net")).toBe("https://status.example.net/terms?lng=fr");
		expect(hreflangAlternates("/terms", "https://dev.example.net").at(-1)).toEqual({ hrefLang: "x-default", href: "https://dev.example.net/terms" });
	});

	it("accept only exact language codes", () => {
		expect(pageLanguage("de")).toBe("de");
		expect(pageLanguage("DE")).toBe("en");
		expect(pageLanguage("de-AT")).toBe("en");
		expect(pageLanguage(undefined)).toBe("en");
	});
});

describe("localizedHref", () => {
	it("keeps public links in the page language, before the hash and alongside other parameters", () => {
		expect(localizedHref("/guide", "de")).toBe("/guide?lng=de");
		expect(localizedHref("/#features", "fr")).toBe("/?lng=fr#features");
		expect(localizedHref("/guide/?ref=x", "es")).toBe("/guide?ref=x&lng=es");
	});

	it("leaves English, app, auth and external links unchanged", () => {
		expect(localizedHref("/guide", "en")).toBe("/guide");
		for (const href of ["/signup?x=1", "/login", "/dashboard", "https://example.org/x", "//cdn.example", "mailto:a@b.c", "#faq"]) {
			expect(localizedHref(href, "ar")).toBe(href);
		}
	});
});
