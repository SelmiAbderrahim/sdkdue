/**
 * The requirement hub and the five form-factor pages, rendered exactly like the prerender (real words, every
 * language) from a fake rule set: heads and one h1, levels and dates printed from the rules (never from copy),
 * the "being verified" state without numbers, provisional rules without invented levels, the English note,
 * localized sibling links and no `Product` structured data.
 */
import { FORM_FACTORS, type FormFactor } from "@sdkdue/db/listing-constants";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicRule } from "@/lib/public-rules";

const state = vi.hoisted(() => ({ rules: [] as PublicRule[], checkedOn: null as string | null }));
vi.mock("@/lib/public-rules", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/public-rules")>();
	return { ...actual, usePublicRules: () => ({ rules: state.rules, source: "live" as const, checkedOn: state.checkedOn }) };
});

// Render the head into the Helmet context as the build does (jsdom would otherwise make Helmet write to `document`).
const { HelmetProvider } = await import("react-helmet-async");
(HelmetProvider as unknown as { canUseDOM: boolean }).canUseDOM = false;
const { renderRoute } = await import("@/prerender/render-route");
const { RULE_SOURCES, FORM_FACTOR_SLUGS } = await import("@/lib/public-rules");
const { SUPPORTED_LANGUAGES } = await import("@/lib/locales");
const { TITLE_MAX, TITLE_MIN, META_DESCRIPTION_MAX, META_DESCRIPTION_MIN } = await import("@/lib/seo");
const { RequirementsHubPage } = await import("./requirements-hub-page");
const { FormFactorRequirementPage } = await import("./form-factor-page");
const { RuleTable } = await import("./rule-table");

const NAMESPACES = ["requirements", "landing", "common"];
const FILES = import.meta.glob("../../../public/locales/*/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const resources = Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language, Object.fromEntries(NAMESPACES.map((namespace) => [namespace, FILES[`../../../public/locales/${language}/${namespace}.json`]]))]));

function rule(overrides: Partial<PublicRule> & Pick<PublicRule, "formFactor">): PublicRule {
	return {
		cycle: "2001",
		newUpdateMinApi: 87,
		existingMinApi: 71,
		effectiveDate: "2001-02-17",
		extensionUntil: "2001-05-03",
		state: "published",
		sourceUrl: "https://example.org/target-api-rules",
		checkedAt: "2002-03-09",
		note: null,
		...overrides,
	};
}

function render(node: React.ReactNode, path: string, language = "en") {
	const { html, head } = renderRoute(node, { namespaces: NAMESPACES, defaultNS: "requirements", language, resources, path });
	const doc = new DOMParser().parseFromString(`<!doctype html><html><head>${head}</head><body>${html}</body></html>`, "text/html");
	return { doc, head, html };
}

const pagePath = (formFactor: FormFactor) => `/requirements/${FORM_FACTOR_SLUGS[formFactor]}`;
const pages: [string, () => React.ReactNode, string][] = [
	["hub", () => <RequirementsHubPage />, "/requirements"],
	...FORM_FACTORS.map((formFactor) => [formFactor, () => <FormFactorRequirementPage formFactor={formFactor} />, pagePath(formFactor)] as [string, () => React.ReactNode, string]),
];

/** Text of `main` without Google's source links (their URLs carry digits of their own). */
function mainTextWithoutSources(doc: Document): string {
	const main = doc.querySelector("main")!.cloneNode(true) as HTMLElement;
	for (const sources of main.querySelectorAll("[data-rule-sources]")) sources.remove();
	return main.textContent ?? "";
}

function jsonLdTypes(doc: Document): string[] {
	const types: string[] = [];
	const visit = (value: unknown) => {
		if (Array.isArray(value)) value.forEach(visit);
		else if (value && typeof value === "object") {
			const type = (value as Record<string, unknown>)["@type"];
			if (type) types.push(...[type].flat().map(String));
			Object.values(value).forEach(visit);
		}
	};
	for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) visit(JSON.parse(script.textContent ?? "{}"));
	return types;
}

beforeEach(() => {
	state.rules = FORM_FACTORS.map((formFactor) => rule({ formFactor }));
	state.checkedOn = "2002-03-09";
});

describe("heads and structure", () => {
	it.each(pages.flatMap(([id, node, path]) => SUPPORTED_LANGUAGES.map((language) => [`${id} [${language}]`, node, path, language] as const)))("%s has one title, description and h1, a breadcrumb and no Product", (_id, node, path, language) => {
		const { doc } = render(node(), path, language);
		const titles = doc.querySelectorAll("title");
		expect(titles).toHaveLength(1);
		const title = titles[0]!.textContent ?? "";
		expect(title.length).toBeGreaterThanOrEqual(TITLE_MIN);
		expect(title.length).toBeLessThanOrEqual(TITLE_MAX);
		expect(title).toMatch(/ \| SDKDue$/);
		expect(title).not.toMatch(/\d/);
		const description = doc.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
		expect(description.length).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
		expect(description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
		expect(description).not.toMatch(/\d/);
		expect(doc.querySelectorAll("h1")).toHaveLength(1);
		expect(doc.querySelector("h1")?.textContent?.trim()).not.toBe("");
		const types = jsonLdTypes(doc);
		expect(types).toContain("BreadcrumbList");
		expect(types).not.toContain("Product");
		expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`http://localhost:3620${path}${language === "en" ? "" : `?lng=${language}`}`);
	});

	it.each(SUPPORTED_LANGUAGES.map((language) => [language] as const))("the six pages have distinct titles, descriptions and h1 in %s", (language) => {
		const heads = pages.map(([, node, path]) => {
			const { doc } = render(node(), path, language);
			return { title: doc.querySelector("title")?.textContent, description: doc.querySelector('meta[name="description"]')?.getAttribute("content"), h1: doc.querySelector("h1")?.textContent };
		});
		for (const field of ["title", "description", "h1"] as const) expect(new Set(heads.map((head) => head[field])).size).toBe(6);
	});

	it("the hub is a CollectionPage whose FAQ is visible on the page", () => {
		const { doc } = render(<RequirementsHubPage />, "/requirements");
		const types = jsonLdTypes(doc);
		expect(types).toContain("CollectionPage");
		const faq = [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap((script) => (JSON.parse(script.textContent ?? "{}")["@graph"] as Record<string, any>[]).filter((node) => node["@type"] === "FAQPage"));
		const questions = faq[0]!.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
		expect(questions.length).toBeGreaterThanOrEqual(3);
		expect(questions.length).toBeLessThanOrEqual(5);
		const visible = doc.body.textContent ?? "";
		for (const question of questions) {
			expect(visible).toContain(question.name);
			expect(visible).toContain(question.acceptedAnswer.text);
		}
	});
});

describe("rule data on the pages", () => {
	it("the hub table prints the levels and dates of the rules it is given", () => {
		state.rules = [rule({ formFactor: "wear_os" })];
		const { doc } = render(<RequirementsHubPage />, "/requirements");
		const row = doc.querySelector('[data-rule-table] tr[data-form-factor="wear_os"]')!;
		expect(row.textContent).toContain("API 87");
		expect(row.textContent).toContain("API 71 or higher");
		expect(row.textContent).toContain("Since Feb 17, 2001");
		expect(row.textContent).toContain("Ended May 3, 2001");
		expect(row.textContent).toContain("In force");
		expect(doc.querySelector("[data-rules-checked]")?.textContent).toContain("Mar 9, 2002");
		// Form factors without a rule show no number.
		for (const formFactor of FORM_FACTORS.filter((candidate) => candidate !== "wear_os")) {
			const other = doc.querySelector(`[data-rule-table] tr[data-form-factor="${formFactor}"]`)!;
			expect(other.getAttribute("data-rule-timing")).toBe("verifying");
			expect(other.textContent).not.toMatch(/\d/);
		}
		// The rule's own source joins Google's pages, once.
		const sources = [...doc.querySelectorAll("[data-rule-sources] a")].map((link) => link.getAttribute("href"));
		expect(sources).toEqual([...RULE_SOURCES, "https://example.org/target-api-rules"]);
		expect(doc.querySelector("[data-rule-sources]")?.textContent).toContain("example.org");
	});

	it("the form-factor page states its rule from the data", () => {
		state.rules = [rule({ formFactor: "android_tv", newUpdateMinApi: 93, existingMinApi: 88 })];
		const { doc } = render(<FormFactorRequirementPage formFactor="android_tv" />, pagePath("android_tv"));
		const facts = doc.querySelector("[data-rule-facts]")!.textContent ?? "";
		expect(facts).toContain("API 93");
		expect(facts).toContain("API 88 or higher");
		expect(facts).toContain("Feb 17, 2001");
		expect(facts).toContain("Ended May 3, 2001");
		expect(facts).toContain("Mar 9, 2002");
		expect(doc.querySelector('[data-rule-facts] a[href="https://example.org/target-api-rules"]')?.textContent).toContain("example.org");
		const meaning = doc.querySelector('[data-rule-meaning="inForce"]')!.textContent ?? "";
		expect(meaning).toContain("below 88 are already hidden");
		expect(meaning).toContain("below 93.");
	});

	it("shows a later published rule as next", () => {
		state.rules = [rule({ formFactor: "xr" }), rule({ formFactor: "xr", cycle: "2099", newUpdateMinApi: 97, existingMinApi: 96, effectiveDate: "2099-04-11", extensionUntil: null })];
		const { doc } = render(<FormFactorRequirementPage formFactor="xr" />, pagePath("xr"));
		expect(doc.querySelector("[data-rule-facts]")?.textContent).toContain("API 87");
		const next = doc.querySelector("[data-rule-next]")!.textContent ?? "";
		expect(next).toContain("Apr 11, 2099");
		expect(next).toContain("API 97");
		expect(next).toContain("API 96");
	});

	it("a provisional rule without a level or date shows neither", () => {
		state.rules = [rule({ formFactor: "automotive" }), rule({ formFactor: "automotive", cycle: "2099", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, extensionUntil: null })];
		const { doc } = render(<FormFactorRequirementPage formFactor="automotive" />, pagePath("automotive"));
		const provisional = doc.querySelector("[data-rule-provisional]")!;
		expect(provisional.textContent).not.toMatch(/\d/);
		expect(provisional.textContent).not.toContain("API");
	});

	it("a provisional rule shows only the level it has", () => {
		state.rules = [rule({ formFactor: "automotive", cycle: "2099", state: "provisional", newUpdateMinApi: 79, existingMinApi: null, effectiveDate: null, extensionUntil: null })];
		const { doc } = render(<FormFactorRequirementPage formFactor="automotive" />, pagePath("automotive"));
		const provisional = doc.querySelector("[data-rule-provisional]")!.textContent ?? "";
		expect(provisional).toContain("API 79");
		expect(provisional.replace("79", "")).not.toMatch(/\d/);
		// Not a published rule: no facts, the page says the rules are being verified.
		expect(doc.querySelector("[data-rule-facts]")).toBeNull();
		expect(doc.querySelector("[data-rules-empty]")).not.toBeNull();
	});

	it("renders the rule's note as English under a translated label", () => {
		state.rules = [rule({ formFactor: "android_tv", note: "Google's pages disagree on existing apps; the stricter reading is used." })];
		const { doc } = render(<FormFactorRequirementPage formFactor="android_tv" />, pagePath("android_tv"), "de");
		const note = doc.querySelector('[data-rule-note] [lang="en"]');
		expect(note?.textContent).toBe("Google's pages disagree on existing apps; the stricter reading is used.");
		expect(doc.querySelector("[data-rule-note]")?.textContent).toContain("auf Englisch");
	});
});

describe("an empty rule table", () => {
	beforeEach(() => {
		state.rules = [];
		state.checkedOn = null;
	});

	it.each(pages.map(([id, node, path]) => [id, node, path] as const))("%s shows no number and links Google's pages", (_id, node, path) => {
		for (const language of SUPPORTED_LANGUAGES) {
			const { doc } = render(node(), path, language);
			expect(doc.querySelector("[data-rules-empty]")).not.toBeNull();
			expect(doc.querySelector("[data-rule-table]")).toBeNull();
			expect(doc.querySelector("[data-rule-facts]")).toBeNull();
			expect(mainTextWithoutSources(doc)).not.toMatch(/\d/);
			const sources = [...doc.querySelectorAll("[data-rule-sources] a")].map((link) => link.getAttribute("href"));
			expect(sources).toEqual([...RULE_SOURCES]);
		}
	});
});

describe("links", () => {
	it.each(FORM_FACTORS.map((formFactor) => [formFactor] as const))("the %s page links its siblings, the hub and the calculator in the page language", (formFactor) => {
		const { doc } = render(<FormFactorRequirementPage formFactor={formFactor} />, pagePath(formFactor), "fr");
		const siblings = [...doc.querySelectorAll("[data-other-form-factors] a")].map((link) => link.getAttribute("href"));
		expect(siblings).toEqual(FORM_FACTORS.filter((other) => other !== formFactor).map((other) => `${pagePath(other)}?lng=fr`));
		const hrefs = [...doc.querySelectorAll("main a")].map((link) => link.getAttribute("href"));
		expect(hrefs).toContain("/requirements?lng=fr");
		expect(hrefs).toContain("/?lng=fr");
		expect(hrefs).toContain("/deadline-check?lng=fr");
		expect(hrefs).toContain("/signup");
	});

	it("the hub table links every form factor page in the page language", () => {
		const { doc } = render(<RequirementsHubPage />, "/requirements", "ar");
		const links = [...doc.querySelectorAll("[data-rule-table] tbody a")].map((link) => link.getAttribute("href"));
		expect(links).toEqual(FORM_FACTORS.map((formFactor) => `${pagePath(formFactor)}?lng=ar`));
		expect(doc.querySelector('main a[href="/deadline-check?lng=ar"]')).not.toBeNull();
		// The cards below 1024 px carry the same links.
		const cardLinks = [...doc.querySelectorAll("[data-rule-cards] a")].map((link) => link.getAttribute("href"));
		expect(cardLinks).toEqual(links);
	});
});

describe("RuleTable on its own (as the landing page uses it)", () => {
	it("lists every form factor without links, and reads 'in force' against the given day", () => {
		const rules = [rule({ formFactor: "phone_tablet", effectiveDate: "2050-06-01", extensionUntil: "2050-09-01" })];
		const { doc } = render(<RuleTable rules={rules} today="2050-01-01" />, "/");
		const rows = [...doc.querySelectorAll("[data-rule-table] tbody tr")];
		expect(rows.map((row) => row.getAttribute("data-form-factor"))).toEqual([...FORM_FACTORS]);
		expect(doc.querySelectorAll("[data-rule-table] a")).toHaveLength(0);
		const phone = rows[0]!;
		expect(phone.getAttribute("data-rule-timing")).toBe("upcoming");
		expect(phone.textContent).toContain("From Jun 1, 2050");
		expect(phone.textContent).toContain("Until Sep 1, 2050");
		expect(doc.querySelector("[data-rule-table]")?.classList.contains("ledger-table")).toBe(true);
		expect(doc.querySelector('[role="region"][tabindex="0"] [data-rule-table]')).not.toBeNull();
	});

	it("fits by wrapping from 1024 px and stacks the same content as cards below it, switched by CSS only", () => {
		const rules = [rule({ formFactor: "phone_tablet", effectiveDate: "2050-06-01", extensionUntil: "2050-09-01" })];
		const { doc } = render(<RuleTable rules={rules} today="2050-01-01" />, "/");
		const table = doc.querySelector("[data-rule-table]")!;
		// No fixed minimum width and no cell that refuses to wrap.
		expect(table.className).not.toMatch(/min-w-/);
		expect(table.querySelectorAll(".whitespace-nowrap")).toHaveLength(0);
		expect(table.classList.contains("pp-rule-table")).toBe(true);
		expect(table.closest(".pp-rule-wide")).not.toBeNull();
		const cards = [...doc.querySelectorAll("[data-rule-cards] > li")];
		expect(doc.querySelector("[data-rule-cards]")?.classList.contains("pp-rule-cards")).toBe(true);
		expect(cards.map((card) => card.getAttribute("data-form-factor"))).toEqual([...FORM_FACTORS]);
		const rows = [...table.querySelectorAll("tbody tr")];
		cards.forEach((card, index) => {
			const cellText = [...rows[index]!.querySelectorAll("th, td")].map((cell) => cell.textContent);
			const cardText = [card.querySelector("p")!.textContent, ...[...card.querySelectorAll("dd")].map((value) => value.textContent)];
			expect(cardText).toEqual(cellText);
		});
	});

	it("without any published rule shows the verifying notice and Google's pages", () => {
		const { doc } = render(<RuleTable rules={[]} today="2050-01-01" />, "/");
		expect(doc.querySelector("[data-rule-table]")).toBeNull();
		expect(doc.querySelector("[data-rules-empty]")?.textContent).not.toMatch(/API \d/);
		expect([...doc.querySelectorAll("[data-rule-sources] a")].map((link) => link.getAttribute("href"))).toEqual([...RULE_SOURCES]);
	});
});
