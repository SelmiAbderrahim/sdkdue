import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SITE_URL } from "@/lib/site";
import { MarketingSeo } from "./marketing-seo";

let language = "en";
vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: language, language } }),
}));
// Stub Helmet so the head tags + JSON-LD render into the DOM without a provider.
vi.mock("react-helmet-async", () => ({
	Helmet: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

afterEach(() => { cleanup(); language = "en"; });

function graph(): Record<string, any>[] {
	const blocks = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => JSON.parse(s.textContent ?? "{}") as Record<string, any>);
	expect(blocks).toHaveLength(1);
	return blocks[0]!["@graph"] as Record<string, any>[];
}
const byType = (type: string) => graph().find((node) => node["@type"] === type);
const meta = (key: string) => document.querySelector(`meta[name="${key}"], meta[property="${key}"]`)?.getAttribute("content");

function renderPage() {
	render(
		<MarketingSeo
			path="/privacy"
			title="Privacy Policy for target API tracking | SDKDue"
			description="How SDKDue handles data."
			breadcrumbs={[{ name: "Home", path: "/" }, { name: "Privacy", path: "/privacy" }]}
			faq={[{ q: "Is SDKDue hosted?", a: "Yes." }]}
		/>,
	);
}

describe("MarketingSeo", () => {
	it("renders a self-canonical, reciprocal hreflang and a complete social card", () => {
		renderPage();
		expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute("href", `${SITE_URL}/privacy`);
		expect(Array.from(document.querySelectorAll('link[rel="alternate"]')).map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")])).toEqual([
			["en", `${SITE_URL}/privacy`],
			["ar", `${SITE_URL}/privacy?lng=ar`],
			["fr", `${SITE_URL}/privacy?lng=fr`],
			["de", `${SITE_URL}/privacy?lng=de`],
			["es", `${SITE_URL}/privacy?lng=es`],
			["x-default", `${SITE_URL}/privacy`],
		]);
		for (const key of ["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt", "og:locale", "twitter:card", "twitter:title", "twitter:description", "twitter:image"]) {
			expect(meta(key), key).toBeTruthy();
		}
		expect(meta("og:url")).toBe(`${SITE_URL}/privacy`);
	});

	it("emits one graph: WebPage in the page language, its breadcrumb and the visible FAQ, never a Product", () => {
		renderPage();
		expect(byType("WebPage")).toMatchObject({ url: `${SITE_URL}/privacy`, inLanguage: "en" });
		expect(byType("BreadcrumbList")?.itemListElement.map((item: { item: string }) => item.item)).toEqual([`${SITE_URL}/`, `${SITE_URL}/privacy`]);
		expect(byType("FAQPage")?.mainEntity[0].name).toBe("Is SDKDue hosted?");
		expect(graph().some((node) => node["@type"] === "Product")).toBe(false);
	});

	it("localizes every URL for the rendered language", () => {
		language = "de";
		renderPage();
		expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute("href", `${SITE_URL}/privacy?lng=de`);
		expect(meta("og:locale")).toBe("de_DE");
		expect(byType("WebPage")).toMatchObject({ url: `${SITE_URL}/privacy?lng=de`, inLanguage: "de" });
		expect(byType("BreadcrumbList")?.itemListElement[0].item).toBe(`${SITE_URL}/?lng=de`);
	});
});
