/**
 * Prerender entry — renders every manifest route in every supported language
 * into a copy of the built HTML shell, writes the sign-in page shells, and
 * generates `sitemap.xml`, `robots.txt` and `llms.txt` from the same data.
 *
 * Output layout (served by `docker/web.nginx.conf`):
 *   dist/index.html, dist/<path>/index.html       English (bare URL)
 *   dist/index.<lng>.html, dist/<path>/index.<lng>.html
 *                                                 other languages; selected
 *                                                 only by an exact `?lng=`
 *   dist/<auth path>/index.html                   app shell + static head/h1
 *   dist/app.html                                 the SPA shell (internal)
 *
 * Each document carries its language in `<html lang dir>` and is marked
 * `data-prerendered`, so the boot script never hides it. Run after `vite build`
 * via the `prerender` npm script.
 *
 * @module prerender/entry
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createInstance, type Resource } from "i18next";

import { AUTH_PAGES, AUTH_ROBOTS } from "@/lib/auth-seo";
import { RTL_LANGUAGES, SUPPORTED_LANGUAGES, type SupportedLanguage } from "@/lib/locales";
import { SITE_URL } from "@/lib/site";
import { buildLlmsTxt } from "./llms";
import { renderRoute } from "./render-route";
import { buildRobots } from "./robots";
import { localeResources, PRERENDER_ROUTES } from "./routes";
import { buildSitemap } from "./sitemap";
import { prerenderedDocument, appShellDocument, publicStylesheets } from "./template";

const DIST = path.resolve(process.cwd(), "dist");

/** Destination file for a route path and language. */
export function destFor(routePath: string, language: string): string {
	const file = language === "en" ? "index.html" : `index.${language}.html`;
	if (routePath === "/") return path.join(DIST, file);
	return path.join(DIST, routePath.replace(/^\//, ""), file);
}

function write(dest: string, output: string): void {
	mkdirSync(path.dirname(dest), { recursive: true });
	writeFileSync(dest, output, "utf8");
}

/** Built stylesheets, as `/assets/<file>` with their text. */
function builtStylesheets(): { href: string; css: string }[] {
	const dir = path.join(DIST, "assets");
	return readdirSync(dir).filter((file) => file.endsWith(".css")).map((file) => ({ href: `/assets/${file}`, css: readFileSync(path.join(dir, file), "utf8") }));
}

function renderAll(template: string): void {
	const styles = publicStylesheets(template, builtStylesheets());
	if (!styles.length) throw new Error("[prerender] no built stylesheet carries .sdkdue-public");
	console.log(`[prerender] public stylesheets: ${styles.join(", ")}`);
	for (const route of PRERENDER_ROUTES) {
		const resources = localeResources(route.namespaces);
		for (const language of SUPPORTED_LANGUAGES) {
			const { html, head } = renderRoute(route.element, { namespaces: route.namespaces, defaultNS: route.defaultNS, language, resources, path: route.path });
			write(destFor(route.path, language), prerenderedDocument(template, { language, dir: RTL_LANGUAGES.includes(language as SupportedLanguage) ? "rtl" : "ltr", head, html, styles }));
		}
		console.log(`[prerender] ${route.path} × ${SUPPORTED_LANGUAGES.length} languages`);
	}
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Sign-in pages stay app shells (the SPA renders them) with a static English head and heading. */
function renderAuthShells(shell: string): void {
	const i18n = createInstance();
	void i18n.init({ lng: "en", resources: localeResources(["auth"]) as Resource, ns: ["auth"], defaultNS: "auth", initImmediate: false });
	for (const page of AUTH_PAGES) {
		const title = i18n.t(`${page.key}.title`);
		const head = [
			`<title data-rh="true">${escapeHtml(title)} | SDKDue</title>`,
			`<meta data-rh="true" name="description" content="${escapeHtml(i18n.t(`seo.${page.key}.description`))}"/>`,
			`<meta data-rh="true" name="robots" content="${AUTH_ROBOTS}"/>`,
			`<link data-rh="true" rel="canonical" href="${SITE_URL}${page.path}"/>`,
		].join("\n");
		// The heading equals the one the page renders; the shell keeps #root hidden
		// until the app paints, so it never shows twice.
		write(destFor(page.path, "en"), appShellDocument(shell, { head, html: `<h1 class="sr-only">${escapeHtml(title)}</h1>` }));
	}
	console.log(`[prerender] ${AUTH_PAGES.length} sign-in page shells`);
}

function main(): void {
	const distHtml = path.join(DIST, "index.html");
	const template = readFileSync(distHtml, "utf8");

	// Preserve the unrendered SPA shell before index.html becomes marketing HTML.
	const shell = appShellDocument(template, { head: "", html: "" });
	writeFileSync(path.join(DIST, "app.html"), shell, "utf8");
	renderAll(template);
	renderAuthShells(template);

	writeFileSync(path.join(DIST, "sitemap.xml"), buildSitemap(PRERENDER_ROUTES, SITE_URL), "utf8");
	console.log(`[prerender] wrote dist/sitemap.xml (${PRERENDER_ROUTES.length} pages × ${SUPPORTED_LANGUAGES.length} languages)`);

	writeFileSync(path.join(DIST, "robots.txt"), buildRobots(SITE_URL), "utf8");
	console.log(`[prerender] wrote dist/robots.txt (Sitemap: ${SITE_URL}/sitemap.xml)`);

	writeFileSync(path.join(DIST, "llms.txt"), buildLlmsTxt(SITE_URL), "utf8");
	console.log(`[prerender] wrote dist/llms.txt`);
}

main();
