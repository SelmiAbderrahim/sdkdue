/**
 * Build-time sitemap.xml generator.
 *
 * Lists exactly the indexable canonical URLs: every manifest route in every
 * supported language (English at the bare path, the others with `?lng=`),
 * each with `xhtml:link` alternates identical to the page's hreflang set.
 * Each language version is its own prerendered document with a self-canonical
 * (see `docker/web.nginx.conf`), so listing them is truthful. No `lastmod`:
 * there is no real content-change date per URL, and a build time is not one.
 *
 * @module prerender/sitemap
 */

import { SUPPORTED_LANGUAGES } from "@/lib/locales";
import { hreflangAlternates, localizedPageUrl } from "@/lib/seo";
import type { PrerenderRoute } from "./routes";

const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildSitemap(routes: Pick<PrerenderRoute, "path" | "changefreq" | "priority">[], siteUrl: string): string {
	const blocks: string[] = [];
	for (const route of routes) {
		const alternates = hreflangAlternates(route.path, siteUrl)
			.map((link) => `    <xhtml:link rel="alternate" hreflang="${link.hrefLang}" href="${escapeXml(link.href)}"/>`);
		for (const language of SUPPORTED_LANGUAGES) {
			blocks.push([
				"  <url>",
				`    <loc>${escapeXml(localizedPageUrl(route.path, language, siteUrl))}</loc>`,
				...alternates,
				`    <changefreq>${route.changefreq}</changefreq>`,
				`    <priority>${route.priority.toFixed(1)}</priority>`,
				"  </url>",
			].join("\n"));
		}
	}
	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
		blocks.join("\n"),
		"</urlset>",
		"",
	].join("\n");
}
