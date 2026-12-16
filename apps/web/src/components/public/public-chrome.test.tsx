// @vitest-environment node
/**
 * Masthead and footer as the prerender renders them, in every language: the masthead names the deadline check,
 * the requirements and the how-to guide; the footer adds the five requirement pages and the legal pages;
 * every public link keeps the page language; no link points at a page this site does not have; the
 * non-affiliation notice is the same sentence everywhere.
 */
import { describe, expect, it, vi } from "vitest";
import { FORM_FACTOR_SLUGS } from "@sdkdue/db/public-paths";

vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: null, isPending: false }), signOut: vi.fn() }));

/** The modules as a build with these settings loads them. */
async function buildWith(env: Record<string, string>) {
	vi.resetModules();
	for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
	const [{ PublicLayout }, { renderRoute }] = [await import("./public-layout"), await import("@/prerender/render-route")];
	vi.unstubAllEnvs();
	return { PublicLayout, renderRoute };
}
const SOURCE_URL = "https://github.com/example/sdkdue-fork";
const CONTACT = "help@operator.test";
const unset = await buildWith({});
const set = await buildWith({ VITE_SUPPORT_EMAIL: CONTACT, VITE_SOURCE_REPOSITORY_URL: SOURCE_URL });
const { SUPPORTED_LANGUAGES } = await import("@/lib/locales");

/** Spec section 10, word for word. */
const NON_AFFILIATION = "SDKDue is not affiliated with, endorsed by or sponsored by Google. Google Play and Android are trademarks of Google LLC.";
const REQUIREMENT_PAGES = Object.values(FORM_FACTOR_SLUGS).map((slug) => `/requirements/${slug}`);
const PUBLIC_PAGES = ["/", "/deadline-check", "/requirements", ...REQUIREMENT_PAGES, "/guide", "/terms", "/privacy", "/cookies"];
const REMOVED = /^\/(vs|alternatives|status|demos?|docs|compare|self-host)(\/|$|\?)|github\.com/i;

const NAMESPACES = ["landing", "common"];
const FILES = import.meta.glob("../../../public/locales/*/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const resources = Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language, Object.fromEntries(NAMESPACES.map((ns) => [ns, FILES[`../../../public/locales/${language}/${ns}.json`] ?? {}]))]));
const decode = (value: string) => value.replaceAll("&amp;", "&").replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

function render(language: string, path = "/terms", { PublicLayout, renderRoute } = unset) {
	const { html } = renderRoute(<PublicLayout><h1>Page</h1></PublicLayout>, { namespaces: NAMESPACES, defaultNS: "landing", language, resources, path });
	const links = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => decode(match[1]!));
	const region = (tag: "header" | "footer") => new RegExp(`<${tag}[\\s\\S]*?</${tag}>`).exec(html)?.[0] ?? "";
	const hrefs = (markup: string) => [...markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => decode(match[1]!));
	return { html, links, header: hrefs(region("header")), footer: hrefs(region("footer")) };
}

const localized = (path: string, language: string) => (language === "en" ? path : `${path}?lng=${language}`);

describe.each(SUPPORTED_LANGUAGES.map((language) => [language] as const))("public chrome in %s", (language) => {
	const page = render(language);

	it("puts the deadline check, the requirements and the guide in the masthead", () => {
		for (const path of ["/deadline-check", "/requirements", "/guide"]) expect(page.header).toContain(localized(path, language));
	});

	it("lists the product pages, the five requirement pages and the legal pages in the footer", () => {
		for (const path of ["/deadline-check", "/requirements", "/guide", ...REQUIREMENT_PAGES, "/terms", "/privacy", "/cookies"]) expect(page.footer).toContain(localized(path, language));
	});

	it("links a contact address and the source code only where the operator set them", () => {
		const isExtra = (href: string) => !href.startsWith("/");
		expect(page.footer.filter(isExtra)).toEqual([]);
		const named = render(language, "/terms", set);
		expect(named.footer.filter(isExtra)).toEqual([`mailto:${CONTACT}`, SOURCE_URL]);
		expect(decode(named.html)).toContain(`>${(resources[language]!.common as { sourceCode: string }).sourceCode}</a>`);
		expect(named.links.filter((href) => REMOVED.test(href))).toEqual([SOURCE_URL]);
	});

	it("keeps the page language on every public link and links nothing that does not exist", () => {
		const internal = page.links.filter((href) => href.startsWith("/"));
		expect(page.links.filter((href) => REMOVED.test(href))).toEqual([]);
		for (const href of internal) {
			const url = new URL(href, "https://sdkdue.test");
			if (["/login", "/signup", "/dashboard"].includes(url.pathname) || href === "#main") continue;
			expect(PUBLIC_PAGES, href).toContain(url.pathname);
			// The language links are the only public links that may leave the page language.
			if (url.pathname !== "/terms") expect(url.searchParams.get("lng"), href).toBe(language === "en" ? null : language);
		}
	});

	it("carries the non-affiliation notice in the footer", () => {
		expect(page.html).toContain("data-non-affiliation");
		const notice = (resources[language]!.landing as { footer: { nonAffiliation: string } }).footer.nonAffiliation;
		expect(decode(page.html)).toContain(notice);
		if (language === "en") expect(notice).toBe(NON_AFFILIATION);
	});
});

describe("masthead current page", () => {
	it("marks the section a requirement page belongs to", () => {
		const { html } = render("en", "/requirements/wear-os");
		expect(html).toMatch(/<a href="\/requirements" aria-current="page"/);
		expect(html).not.toMatch(/<a href="\/deadline-check" aria-current="page"/);
	});
});
