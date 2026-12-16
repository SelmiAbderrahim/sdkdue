// @vitest-environment node
/**
 * The three legal pages rendered as the prerender renders them, in every
 * language: head (title, description, canonical, breadcrumbs), one h1, every
 * section anchored, the operator named when its build settings are set and
 * reported missing when they are not, processors named with conditional wording,
 * and the cookie table in step with the keys the code writes.
 */
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const OPERATOR_ENV = {
	VITE_OPERATOR_NAME: "Example & Sons",
	VITE_OPERATOR_ADDRESS: "1 Example Street, 1000 Exampletown",
	VITE_OPERATOR_COUNTRY: "TN",
	VITE_HOSTING_PROVIDER: "Example Hosting",
	VITE_HOSTING_COUNTRY: "DE",
	VITE_SUPPORT_EMAIL: "help@operator.test",
};
const COUNTRIES: Record<string, [operator: string, host: string]> = { en: ["Tunisia", "Germany"], fr: ["Tunisie", "Allemagne"], de: ["Tunesien", "Deutschland"], es: ["Túnez", "Alemania"], ar: ["تونس", "ألمانيا"] };

const { renderRoute } = await import("@/prerender/render-route");
const { SUPPORTED_LANGUAGES } = await import("@/lib/locales");
const { SITE_URL } = await import("@/lib/site");
const { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN, TITLE_MAX, TITLE_MIN } = await import("@/lib/seo");
const { GUIDE_STORAGE_PREFIX } = await import("@/lib/guide/launcher-storage");
const { PrivacyPage, PRIVACY_SECTION_IDS } = await import("./privacy-page");
const { TermsPage, TERMS_SECTION_IDS } = await import("./terms-page");
const { CookiesPage, COOKIES_SECTION_IDS, COOKIE_ROWS } = await import("./cookies-page");

const NAMESPACES = ["legal", "landing", "common"];
const FILES = import.meta.glob("../../../public/locales/*/{legal,landing,common}.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const resources = Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language, Object.fromEntries(NAMESPACES.map((ns) => [ns, FILES[`../../../public/locales/${language}/${ns}.json`]!]))]));
const legal = (language: string) => resources[language]!.legal as Record<string, any>;

const decode = (value: string) => value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const all = (source: string, pattern: RegExp) => [...source.matchAll(pattern)].map((match) => decode(match[1] ?? ""));
const text = (html: string) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

const IDS = { privacy: PRIVACY_SECTION_IDS, terms: TERMS_SECTION_IDS, cookies: COOKIES_SECTION_IDS } as const;
interface Build {
	renderRoute: typeof renderRoute;
	pages: { slug: keyof typeof IDS; element: ReactElement; ids: readonly string[] }[];
}
const pagesOf = (privacy: ReactElement, terms: ReactElement, cookies: ReactElement): Build["pages"] => [
	{ slug: "privacy", element: privacy, ids: IDS.privacy },
	{ slug: "terms", element: terms, ids: IDS.terms },
	{ slug: "cookies", element: cookies, ids: IDS.cookies },
];
/** The build of a site whose operator set nothing. */
const UNNAMED: Build = { renderRoute, pages: pagesOf(<PrivacyPage />, <TermsPage />, <CookiesPage />) };

/** The same modules, loaded again as a build with these settings loads them. */
async function buildWith(env: Record<string, string>): Promise<Build> {
	vi.resetModules();
	for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
	const [render, privacy, terms, cookies] = await Promise.all([import("@/prerender/render-route"), import("./privacy-page"), import("./terms-page"), import("./cookies-page")]);
	vi.unstubAllEnvs();
	return { renderRoute: render.renderRoute, pages: pagesOf(<privacy.PrivacyPage />, <terms.TermsPage />, <cookies.CookiesPage />) };
}
const NAMED = await buildWith(OPERATOR_ENV);
const MAIL_ONLY = await buildWith({ VITE_SUPPORT_EMAIL: OPERATOR_ENV.VITE_SUPPORT_EMAIL });

function render(build: Build, slug: string, element: ReactElement, language: string) {
	const { html, head } = build.renderRoute(element, { namespaces: NAMESPACES, defaultNS: "legal", language, resources, path: `/${slug}` });
	return {
		html,
		head,
		titles: all(head, /<title[^>]*>([^<]*)<\/title>/g),
		descriptions: all(head, /<meta[^>]+name="description"[^>]+content="([^"]*)"/g),
		h1: all(html, /<h1[^>]*>([\s\S]*?)<\/h1>/g).map(text),
		canonical: all(head, /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/g),
		jsonLd: all(head, /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g).flatMap((block) => {
			const parsed = JSON.parse(block) as Record<string, any>;
			return (parsed["@graph"] as Record<string, any>[] | undefined) ?? [parsed];
		}),
		visible: text(html),
	};
}

describe.each(SUPPORTED_LANGUAGES)("legal pages [%s]", (language) => {
	const renderAll = (build: Build) => build.pages.map((page) => ({ ...page, ...render(build, page.slug, page.element, language) }));
	const rendered = renderAll(NAMED);

	it.each(rendered.map((page) => [page.slug, page] as const))("/%s has its head, one h1 and every section", (slug, page) => {
		expect(page.titles).toHaveLength(1);
		const title = page.titles[0]!;
		expect(title).toBe(`${legal(language)[slug].meta.title} | SDKDue`);
		expect(title.length).toBeGreaterThanOrEqual(TITLE_MIN);
		expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
		expect(page.descriptions).toHaveLength(1);
		expect(page.descriptions[0]!.length).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
		expect(page.descriptions[0]!.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
		expect(page.canonical).toEqual([`${SITE_URL}/${slug}${language === "en" ? "" : `?lng=${language}`}`]);
		expect(page.h1).toEqual([legal(language)[slug].title]);
		const breadcrumb = page.jsonLd.find((node) => node["@type"] === "BreadcrumbList");
		expect(breadcrumb?.itemListElement).toHaveLength(2);
		expect(page.jsonLd.some((node) => node["@type"] === "Product")).toBe(false);
		for (const id of page.ids) {
			expect(page.html, `${slug}#${id}`).toContain(`<section id="${id}"`);
			expect(page.html, `${slug} toc ${id}`).toContain(`href="#${id}"`);
		}
		const comma = language === "ar" ? "،" : ",";
		expect(page.html).toContain(`href="mailto:${OPERATOR_ENV.VITE_SUPPORT_EMAIL}"`);
		expect(page.visible).toContain([OPERATOR_ENV.VITE_OPERATOR_NAME, OPERATOR_ENV.VITE_OPERATOR_ADDRESS, COUNTRIES[language]![0]].join(`${comma} `));
		expect(page.visible).not.toContain(legal(language).operator.notice);
		expect(page.visible).not.toMatch(/\{\{|undefined/);
	});

	it("says on every page that the operator added no details, and names nobody", () => {
		for (const page of renderAll(UNNAMED)) {
			expect(page.visible, page.slug).toContain(legal(language).operator.notice);
			expect(page.html, page.slug).not.toContain("mailto:");
			expect(page.visible, page.slug).not.toMatch(/\{\{|undefined|null/);
			expect(page.visible, page.slug).not.toMatch(/@sdkdue\.com/);
		}
		const [privacy, terms] = renderAll(UNNAMED);
		expect(privacy!.visible).toContain(legal(language).operator.unnamed.agent);
		expect(privacy!.visible).toContain(legal(language).operator.unnamed.host);
		expect(terms!.visible).toContain(legal(language).operator.unnamed.subject);
	});

	it("shows a contact address even while the other details are missing", () => {
		for (const page of renderAll(MAIL_ONLY)) {
			expect(page.visible, page.slug).toContain(legal(language).operator.notice);
			expect(page.html, page.slug).toContain(`href="mailto:${OPERATOR_ENV.VITE_SUPPORT_EMAIL}"`);
		}
	});

	it("titles, descriptions and h1 differ between the three pages", () => {
		for (const field of ["titles", "descriptions", "h1"] as const) {
			expect(new Set(rendered.map((page) => page[field][0])).size, field).toBe(3);
		}
	});

	it("non-English heads are translated", () => {
		if (language === "en") return;
		for (const page of rendered) {
			const english = legal("en")[page.slug];
			expect(legal(language)[page.slug].meta.title).not.toBe(english.meta.title);
			expect(legal(language)[page.slug].meta.description).not.toBe(english.meta.description);
		}
	});

	it("the privacy page names the mail provider and the hosting provider, and links the cookie page", () => {
		const privacy = rendered.find((page) => page.slug === "privacy")!;
		for (const name of [`Example Hosting (${COUNTRIES[language]![1]})`, "Resend"]) {
			expect(privacy.visible, name).toContain(name);
		}
		expect(privacy.html).toContain(`href="/cookies${language === "en" ? "" : `?lng=${language}`}"`);
	});

	it("the terms page shows the trademarks notice and no owner placeholder", () => {
		const terms = rendered.find((page) => page.slug === "terms")!;
		for (const placeholder of ["Google LLC", "Google Play", "Android"]) {
			expect(terms.visible, placeholder).toContain(placeholder);
		}
		expect(terms.visible).not.toMatch(/\{\{/);
	});

	it("the terms page names the operator's country as the governing law and keeps the code license apart", () => {
		const terms = rendered.find((page) => page.slug === "terms")!;
		expect(terms.visible).toContain(`(${COUNTRIES[language]![0]})`);
		expect(terms.visible).toContain(legal(language).terms.sections.acceptableUse.note);
	});

	it("the cookies page lists every row with its translated purpose", () => {
		const cookies = rendered.find((page) => page.slug === "cookies")!;
		const rows = legal(language).cookies.table.rows as Record<string, { purpose: string; duration: string }>;
		expect(Object.keys(rows).sort()).toEqual(COOKIE_ROWS.map((row) => row.id).sort());
		for (const row of COOKIE_ROWS) {
			expect(cookies.visible, row.id).toContain(decode(row.name));
			expect(cookies.visible, row.id).toContain(rows[row.id]!.purpose);
		}
	});
});

describe("cookie table names", () => {
	const source = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");
	const names: string[] = COOKIE_ROWS.map((row) => row.name);

	it("match the keys the code writes", () => {
		expect(names).toContain(`${GUIDE_STORAGE_PREFIX}…`);
		expect(source("lib/theme.ts")).toContain(`"${COOKIE_ROWS.find((row) => row.id === "theme")!.name}"`);
		expect(source("routes/_app.tsx")).toContain(`"${COOKIE_ROWS.find((row) => row.id === "sidebar")!.name}"`);
		expect(source("components/ui/language-links.tsx")).toContain(`"${COOKIE_ROWS.find((row) => row.id === "language")!.name}"`);
	});
});
