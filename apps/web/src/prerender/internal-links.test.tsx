// @vitest-environment node
/**
 * Internal link check: every root-relative link on the landing page,
 * the other public pages and the shared masthead/footer resolves to a page that
 * renders — a prerendered route or a known SPA route — and every same-page
 * anchor exists (same-page and landing-page); links to public pages keep the page language. Rendered
 * exactly like the build-time prerender (node, static markup).
 */
import { describe, expect, it } from "vitest";

const { PRERENDER_ROUTES, localeResources } = await import("./routes");
const { renderRoute } = await import("./render-route");

/** SPA routes that render outside the prerender manifest. */
const SPA_ROUTES = ["/login", "/signup", "/forgot-password", "/dashboard"];
// The guide topics open the dashboard page each task begins on ("Open {page} in the app").
const { GUIDE_TOPICS } = await import("@/lib/guide/topics");
const GUIDE_STARTS = GUIDE_TOPICS.map(topic => topic.start.split("?")[0]!);
const KNOWN = new Set([...PRERENDER_ROUTES.map(route => route.path), ...SPA_ROUTES, ...GUIDE_STARTS]);
/** A screenshot the manifest holds: a static file, linked at full size from its topic page. */
const { GUIDE_SHOT_MANIFEST } = await import("@/lib/guide/shots");
const isShot = (pathname: string) => pathname.startsWith("/guide-shots/") && pathname.slice("/guide-shots/".length) in GUIDE_SHOT_MANIFEST.files;

function render(path: string, language = "en"): string {
	const route = PRERENDER_ROUTES.find(candidate => candidate.path === path);
	if (!route) throw new Error(`${path} is not prerendered`);
	return renderRoute(route.element, { namespaces: route.namespaces, defaultNS: route.defaultNS, language, path, resources: localeResources(route.namespaces) }).html;
}

function internalLinks(html: string): string[] {
	return [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(match => match[1]!.replaceAll("&amp;", "&")).filter(href => href.startsWith("/") && !href.startsWith("//"));
}

describe("internal marketing links", () => {
	const pages = PRERENDER_ROUTES.map(route => route.path).map(path => ({ path, html: render(path) }));

	it.each(pages.map(page => [page.path, page] as const))("%s links only to pages that exist", (_path, page) => {
		const links = internalLinks(page.html);
		expect(links.length).toBeGreaterThan(10);
		const broken = links.filter(href => { const pathname = new URL(href, "https://sdkdue.test").pathname; return !KNOWN.has(pathname.replace(/(.)\/$/, "$1")) && !isShot(pathname); });
		expect(broken).toEqual([]);
	});

	it.each(pages.map(page => [page.path, page] as const))("%s resolves every anchor to an element on the page it points at", (path, page) => {
		const anchors = [...page.html.matchAll(/<a\b[^>]*\bhref="(\/?#[^"]*)"/g)].map(match => match[1]!);
		// The skip link is on every public page.
		expect(anchors, path).toContain("#main");
		for (const href of anchors) {
			const target = href.startsWith("/") ? pages[0]!.html : page.html;
			expect(target, `${path} ${href}`).toContain(`id="${href.slice(href.indexOf("#") + 1)}"`);
		}
	});

	it.each(["de", "ar"])("keeps public links in %s and links every language version", (language) => {
		const html = render("/guide", language);
		const publicLinks = internalLinks(html).map(href => new URL(href, "https://sdkdue.test")).filter(url => KNOWN.has(url.pathname) && !["/login", "/signup", "/forgot-password"].includes(url.pathname) && !url.pathname.startsWith("/dashboard"));
		expect(publicLinks.length).toBeGreaterThan(10);
		const switcher = new Set(["/guide", ...["ar", "fr", "de", "es"].map(code => `/guide?lng=${code}`)]);
		const leaving = publicLinks.filter(url => url.searchParams.get("lng") !== language && !switcher.has(`${url.pathname}${url.search}`));
		expect(leaving.map(url => `${url.pathname}${url.search}`)).toEqual([]);
		for (const href of switcher) expect(internalLinks(html), href).toContain(href);
	});
});
