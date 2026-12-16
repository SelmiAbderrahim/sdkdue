// @vitest-environment node
/**
 * The landing page rendered as the prerender renders it (static markup, real locale files): one h1, the head
 * contract, the home JSON-LD, the sections in order, FAQPage only for questions and answers on the page, and links
 * that keep the page language.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: null, isPending: false }), signOut: vi.fn() }));

const { LandingPage } = await import("./landing-page");
const { renderRoute } = await import("@/prerender/render-route");
const { SUPPORTED_LANGUAGES } = await import("@/lib/locales");
const { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN, TITLE_MAX, TITLE_MIN } = await import("@/lib/seo");

const NAMESPACES = ["landing", "common", "requirements"];
const FILES = import.meta.glob("../../../public/locales/*/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const resources = Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language, Object.fromEntries(NAMESPACES.map((ns) => [ns, FILES[`../../../public/locales/${language}/${ns}.json`] ?? {}]))]));
const landing = (language: string) => resources[language]!.landing as { meta: { title: string; description: string }; faq: { items: Record<string, { q: string }> } };

const decode = (value: string) => value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const text = (html: string) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function render(language = "en") {
	const { html, head } = renderRoute(<LandingPage />, { namespaces: NAMESPACES, defaultNS: "landing", language, resources, path: "/" });
	const graph = [...head.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((match) => {
		const parsed = JSON.parse(decode(match[1]!)) as { "@graph"?: Record<string, any>[] };
		return parsed["@graph"] ?? [parsed];
	});
	return { html, head, graph, visible: text(html) };
}

describe("landing page", () => {
	it.each(SUPPORTED_LANGUAGES.map((language) => [language] as const))("has one h1 and a head within the limits in %s", (language) => {
		const { html, head } = render(language);
		expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
		const title = decode(/<title[^>]*>([^<]*)<\/title>/.exec(head)![1]!);
		expect(title).toBe(landing(language).meta.title);
		expect(title.length).toBeGreaterThanOrEqual(TITLE_MIN);
		expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
		expect(title).toMatch(/ \| SDKDue$/);
		const description = landing(language).meta.description;
		expect(description.length).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
		expect(description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
		if (language !== "en") {
			expect(title).not.toBe(landing("en").meta.title);
			expect(description).not.toBe(landing("en").meta.description);
		}
	});

	it("targets the target API level deadline query in English", () => {
		expect(landing("en").meta.title).toMatch(/^Google Play target API level deadline/);
	});

	it("renders the sections in order, each reporting its catalogue id", () => {
		const { html } = render();
		const ids = [...html.matchAll(/<section[^>]*\bid="([^"]+)"/g)].map((match) => match[1]);
		expect(ids).toEqual(["rule", "how-it-works", "sample", "audience", "deadline-check", "faq", "start"]);
		expect(html).toContain("data-register-sample");
		expect(html).toContain("data-rule-table");
	});

	it("leads to the deadline check first and to sign-up second", () => {
		const { html } = render();
		const main = html.slice(html.indexOf("<main"));
		expect(main.indexOf('href="/deadline-check"')).toBeGreaterThan(-1);
		expect(main.indexOf('href="/signup"')).toBeGreaterThan(main.indexOf('href="/deadline-check"'));
		expect(html).toContain('href="/requirements"');
	});

	it.each(["ar", "de"])("keeps the page language on public links in %s", (language) => {
		const { html } = render(language);
		expect(html).toContain(`href="/deadline-check?lng=${language}"`);
		expect(html).toContain(`href="/requirements?lng=${language}"`);
		expect(html).not.toMatch(/href="\/signup\?lng=/);
	});

	it("declares WebSite, Organization and SoftwareApplication, with no offer", () => {
		const { graph } = render();
		const types = graph.map((node) => node["@type"]);
		for (const type of ["WebSite", "Organization", "SoftwareApplication", "FAQPage"]) expect(types).toContain(type);
		expect(types).not.toContain("Product");
		const software = graph.find((node) => node["@type"] === "SoftwareApplication")!;
		expect(software.offers).toBeUndefined();
	});

	it.each(SUPPORTED_LANGUAGES.map((language) => [language] as const))("puts in FAQPage only questions and answers shown on the page (%s)", (language) => {
		const { graph, visible } = render(language);
		const faq = graph.find((node) => node["@type"] === "FAQPage")!;
		const questions = faq.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
		expect(questions.length).toBeGreaterThanOrEqual(5);
		expect(questions.length).toBeLessThanOrEqual(7);
		for (const question of questions) {
			expect(visible).toContain(question.name);
			expect(visible).toContain(question.acceptedAnswer.text);
		}
	});

	it("shows no unfilled placeholder", () => {
		const { visible } = render();
		expect(visible).not.toContain("{{");
	});

	it("is prerendered with every namespace it reads, so the rule table shows words, not keys", async () => {
		const { PRERENDER_ROUTES } = await import("@/prerender/routes");
		const route = PRERENDER_ROUTES.find((candidate) => candidate.path === "/")!;
		expect([...route.namespaces].sort()).toEqual([...NAMESPACES].sort());
		expect(render().visible).not.toMatch(/\btable\.(formFactor|newUpdates|existing|state)\b/);
	});

	it("writes no API level or date into the landing copy", () => {
		for (const language of SUPPORTED_LANGUAGES) {
			const copy = JSON.stringify(resources[language]!.landing);
			expect(copy, language).not.toMatch(/API (level )?\d{2}\b|\b20\d\d-\d\d-\d\d\b|\b(19|20)\d\d\b(?!\}\})/);
		}
	});
});
