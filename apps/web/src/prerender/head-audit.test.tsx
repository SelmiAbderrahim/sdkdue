// @vitest-environment node
/**
 * Head and structured-data audit for every prerendered route in every
 * supported language, rendered exactly like the build-time prerender. Enforces
 * the document contract: one title
 * (30–60 characters, brand last, no stale year), one description (110–160),
 * one h1, all unique within the language and translated; self-canonical,
 * reciprocal hreflang and complete social tags; and JSON-LD that is valid,
 * localized, canonical-only, free of merchant-listing shapes and invented
 * ratings, with FAQ questions that are visible on the page.
 *
 * `make seo-check` crawls the built site for the same rules (plus delivery).
 */
import { describe, expect, it } from "vitest";

const { PRERENDER_ROUTES, localeResources } = await import("./routes");
const { GUIDE_TOPIC_IDS } = await import("@sdkdue/db/guide-ids");
const { renderRoute } = await import("./render-route");
const { SITE_URL } = await import("@/lib/site");
const { SUPPORTED_LANGUAGES } = await import("@/lib/locales");
const { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN, TITLE_MAX, TITLE_MIN } = await import("@/lib/seo");
const TITLE_RANGE = [TITLE_MIN, TITLE_MAX] as const;
const DESCRIPTION_RANGE = [META_DESCRIPTION_MIN, META_DESCRIPTION_MAX] as const;

const decode = (value: string) => value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const all = (source: string, pattern: RegExp) => [...source.matchAll(pattern)].map(match => decode(match[1] ?? ""));
const text = (html: string) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const url = (path: string, language: string) => `${SITE_URL}${path}${language === "en" ? "" : `?lng=${language}`}`;

const pages = PRERENDER_ROUTES.flatMap(route => {
	const resources = localeResources(route.namespaces);
	return SUPPORTED_LANGUAGES.map(language => {
		const { html, head } = renderRoute(route.element, { namespaces: route.namespaces, defaultNS: route.defaultNS, language, resources, path: route.path });
		const meta = (key: string) => all(head, new RegExp(`<meta[^>]+(?:name|property)="${key}"[^>]+content="([^"]*)"`, "g"));
		return {
			id: `${route.path} [${language}]`, path: route.path, language, html, head,
			titles: [...all(head, /<title[^>]*>([^<]*)<\/title>/g), ...all(html, /<title[^>]*>([^<]*)<\/title>/g)],
			descriptions: meta("description"),
			h1: all(html, /<h1[^>]*>([\s\S]*?)<\/h1>/g).map(value => text(value)),
			canonicals: all(head, /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/g),
			hreflang: [...head.matchAll(/<link[^>]+rel="alternate"[^>]+hreflang="([^"]+)"[^>]+href="([^"]+)"/g)].map(match => [match[1], decode(match[2]!)]),
			meta,
			jsonLd: all(head, /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
			visible: text(html).toLowerCase(),
		};
	});
});
const byId = new Map(pages.map(page => [`${page.path} [${page.language}]`, page]));
const year = new Date().getUTCFullYear();

describe("prerendered heads, every route in every language", () => {
	it("covers every route in all five languages", () => {
		expect(PRERENDER_ROUTES.map(route => route.path)).toEqual(["/", "/deadline-check", "/requirements", "/requirements/phone-tablet", "/requirements/wear-os", "/requirements/android-tv", "/requirements/automotive", "/requirements/xr", "/guide", ...GUIDE_TOPIC_IDS.map(id => `/guide/${id}`), "/terms", "/privacy", "/cookies"]);
		expect(pages).toHaveLength(PRERENDER_ROUTES.length * SUPPORTED_LANGUAGES.length);
	});

	it.each(pages.map(page => [page.id, page] as const))("%s has one title, description and h1 within the limits", (id, page) => {
		expect(page.titles, `${id} <title> elements (SVG included)`).toHaveLength(1);
		const title = page.titles[0]!;
		expect(title.length, `${id} title "${title}"`).toBeGreaterThanOrEqual(TITLE_RANGE[0]);
		expect(title.length, `${id} title "${title}"`).toBeLessThanOrEqual(TITLE_RANGE[1]);
		expect(title, `${id} brand last`).toMatch(/SDKDue$/);
		for (const match of title.matchAll(/\b(19|20)\d\d\b/g)) expect(Number(match[0]), `${id} year in title`).toBe(year);
		expect(page.descriptions, `${id} descriptions`).toHaveLength(1);
		const description = page.descriptions[0]!;
		expect(description.length, `${id} description "${description}"`).toBeGreaterThanOrEqual(DESCRIPTION_RANGE[0]);
		expect(description.length, `${id} description "${description}"`).toBeLessThanOrEqual(DESCRIPTION_RANGE[1]);
		expect(page.h1, `${id} h1`).toHaveLength(1);
		expect(page.h1[0], `${id} h1 text`).not.toBe("");
	});

	it.each(pages.map(page => [page.id, page] as const))("%s declares its own canonical, the hreflang set and social tags", (id, page) => {
		const canonical = url(page.path, page.language);
		expect(page.canonicals, id).toEqual([canonical]);
		expect(page.hreflang, id).toEqual([...SUPPORTED_LANGUAGES.map(code => [code, url(page.path, code)]), ["x-default", url(page.path, "en")]]);
		for (const key of ["og:type", "og:site_name", "og:title", "og:description", "og:image", "og:image:width", "og:image:height", "og:image:alt", "og:locale", "twitter:card", "twitter:title", "twitter:description", "twitter:image"]) {
			expect(page.meta(key)[0], `${id} ${key}`).toBeTruthy();
		}
		expect(page.meta("og:url"), id).toEqual([canonical]);
	});

	it.each(SUPPORTED_LANGUAGES.map(language => [language] as const))("titles, descriptions and h1 are unique within %s", (language) => {
		const own = pages.filter(page => page.language === language);
		for (const field of ["titles", "descriptions", "h1"] as const) {
			const values = own.map(page => page[field][0]);
			expect(values.filter((value, index) => values.indexOf(value) !== index), `${language} duplicate ${field}`).toEqual([]);
		}
	});

	it.each(pages.filter(page => page.language !== "en").map(page => [page.id, page] as const))("%s is translated", (id, page) => {
		const english = byId.get(`${page.path} [en]`)!;
		expect(page.titles[0], `${id} title`).not.toBe(english.titles[0]);
		expect(page.descriptions[0], `${id} description`).not.toBe(english.descriptions[0]);
		expect(page.h1[0], `${id} h1`).not.toBe(english.h1[0]);
	});
});

const MERCHANT = new Set(["Product", "ProductGroup", "IndividualProduct", "ProductModel", "SomeProducts"]);
function nodes(value: unknown, out: Record<string, any>[] = []): Record<string, any>[] {
	if (Array.isArray(value)) for (const item of value) nodes(item, out);
	else if (value && typeof value === "object") {
		if ((value as Record<string, unknown>)["@type"]) out.push(value as Record<string, any>);
		for (const child of Object.values(value)) nodes(child, out);
	}
	return out;
}
function urls(value: unknown, out: string[] = []): string[] {
	if (Array.isArray(value)) for (const item of value) urls(item, out);
	else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) {
		if (["url", "item", "@id"].includes(key) && typeof child === "string" && child.startsWith(SITE_URL)) out.push(child.split("#")[0]!);
		else urls(child, out);
	}
	return out;
}
const canonicalUrls = new Set(pages.map(page => url(page.path, page.language)));

describe("structured data, every route in every language", () => {
	it.each(pages.map(page => [page.id, page] as const))("%s", (id, page) => {
		expect(page.jsonLd.length, `${id} JSON-LD blocks`).toBeGreaterThan(0);
		const parsed = page.jsonLd.map(block => JSON.parse(block) as unknown);
		const all = parsed.flatMap(value => nodes(value));
		const types = new Set(all.flatMap(node => [node["@type"]].flat()));
		for (const type of types) expect(MERCHANT.has(type), `${id} ${type}`).toBe(false);
		expect(JSON.stringify(parsed), `${id} invented ratings`).not.toMatch(/"(aggregateRating|review|reviews)"/);
		for (const node of all.filter(candidate => "inLanguage" in candidate)) expect(node.inLanguage, `${id} ${node["@type"]} inLanguage`).toBe(page.language);
		expect(all.some(node => node.inLanguage === page.language), `${id} declares its language`).toBe(true);
		if (page.path === "/") for (const type of ["Organization", "WebSite", "SoftwareApplication"]) expect(types.has(type), `${id} ${type}`).toBe(true);
		else expect(types.has("BreadcrumbList"), `${id} BreadcrumbList`).toBe(true);
		for (const target of parsed.flatMap(value => urls(value))) expect(canonicalUrls.has(target), `${id} links ${target}`).toBe(true);
		for (const faq of all.filter(node => node["@type"] === "FAQPage")) {
			for (const question of faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[]) {
				expect(page.visible, `${id} FAQ question "${question.name}" is visible`).toContain(question.name.replace(/\s+/g, " ").trim().toLowerCase());
				expect(page.visible, `${id} FAQ answer is visible`).toContain(question.acceptedAnswer.text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().toLowerCase());
			}
		}
	});
});
