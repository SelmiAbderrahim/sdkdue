import { describe, expect, it } from "vitest";

import { buildSitemap } from "./sitemap";

describe("buildSitemap", () => {
	const routes = [
		{ path: "/", changefreq: "weekly", priority: 1.0 },
		{ path: "/guide/team", changefreq: "monthly", priority: 0.8 },
		{ path: "/terms", changefreq: "yearly", priority: 0.3 },
	];
	const xml = buildSitemap(routes, "https://sdkdue.example");
	const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(match => match[1]!);

	it("declares the xhtml namespace and no lastmod", () => {
		expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">');
		expect(xml).not.toContain("<lastmod>");
		expect(xml.trimEnd().endsWith("</urlset>")).toBe(true);
	});

	it("lists every language version of every page at its canonical URL", () => {
		expect(urls).toHaveLength(routes.length * 5);
		for (const loc of ["https://sdkdue.example/", "https://sdkdue.example/?lng=ar", "https://sdkdue.example/guide/team", "https://sdkdue.example/guide/team?lng=de", "https://sdkdue.example/terms?lng=es"]) {
			expect(xml).toContain(`<loc>${loc}</loc>`);
		}
		const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]!));
		expect(locs.filter(url => url.pathname !== "/" && url.pathname.endsWith("/")).map(String)).toEqual([]);
	});

	it("repeats the page's hreflang set (five languages + x-default) on every entry", () => {
		for (const entry of urls) {
			const langs = [...entry.matchAll(/hreflang="([^"]+)"/g)].map(match => match[1]);
			expect(langs).toEqual(["en", "ar", "fr", "de", "es", "x-default"]);
		}
		expect(urls[0]).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://sdkdue.example/"/>');
	});
});
