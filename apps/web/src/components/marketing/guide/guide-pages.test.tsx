// The public how-to guide pages: the index lists every topic of the build by group and its
// filter only hides rows; a topic page has one h1, numbered steps with `#step-<id>` anchors, controls named as the app
// prints them, a `HowTo` whose steps are the page's steps, a breadcrumb, and the ways into the app.
import type { ReactNode } from "react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GUIDE_TOPICS } from "@/lib/guide/topics";
import { guideUiKeys } from "@/lib/guide/text";
import { GuideIndexPage } from "./guide-index-page";
import { GuideTopicPage } from "./guide-topic-page";

vi.mock("react-helmet-async", () => ({ Helmet: ({ children }: { children?: ReactNode }) => <>{children}</> }));
vi.mock("@/components/public/public-layout", () => ({ PublicLayout: ({ hero, children }: { hero?: ReactNode; children?: ReactNode }) => <main>{hero}{children}</main> }));
vi.mock("@/components/public/page-hero", () => ({ PageHero: ({ eyebrow, title, subtitle }: { eyebrow?: ReactNode; title: string; subtitle?: ReactNode }) => <header><p>{eyebrow}</p><h1>{title}</h1><p>{subtitle}</p></header> }));

const FILES = import.meta.glob("../../../../public/locales/en/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const en = Object.fromEntries(Object.entries(FILES).map(([file, words]) => [file.replace(/^.*\/|\.json$/g, ""), words]));

const i18n = i18next.createInstance();
beforeAll(async () => {
	await i18n.use(initReactI18next).init({ lng: "en", resources: { en }, defaultNS: "common", interpolation: { escapeValue: false } });
});
afterEach(cleanup);

const topics = GUIDE_TOPICS;
const show = (node: ReactNode) => render(<I18nextProvider i18n={i18n}>{node}</I18nextProvider>);
function graph(): Record<string, any>[] {
	const script = document.querySelector('script[type="application/ld+json"]');
	return script ? JSON.parse(script.textContent ?? "{}")["@graph"] : [];
}

describe("the public guide index", () => {
	it("has the eight topics of the build", () => {
		expect(topics.length).toBe(8);
	});

	it("lists every topic of this build in its group, and the filter only hides rows", () => {
		show(<GuideIndexPage />);
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		for (const topic of topics) {
			const link = screen.getByRole("link", { name: new RegExp(`^${i18n.t(`guide:topics.${topic.id}.title`).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });
			expect(link).toHaveAttribute("href", `/guide/${topic.id}`);
			expect(link.closest("section")).toHaveAttribute("id", topic.group);
		}
		const first = topics[0]!;
		const link = document.querySelector(`a[href="/guide/${first.id}"]`)!;
		const filter = screen.getByRole("searchbox", { name: i18n.t("guide:page.index.filter") });
		fireEvent.change(filter, { target: { value: i18n.t(`guide:topics.${first.id}.title`) } });
		expect(link.closest("li")).not.toHaveAttribute("hidden");
		fireEvent.change(filter, { target: { value: "zzzzqqq" } });
		expect(link.closest("li")).toHaveAttribute("hidden");
		expect(screen.getByRole("status")).toHaveTextContent(i18n.t("guide:page.index.noMatch", { query: "zzzzqqq" }));
		expect(within(screen.getByRole("status")).getByRole("link")).toHaveAttribute("href", "#guide-groups");
	});

	it("is a CollectionPage with an ItemList of the topics and a breadcrumb, never a Product", () => {
		show(<GuideIndexPage />);
		const nodes = graph();
		expect(nodes.find((node) => node["@type"] === "CollectionPage")).toBeDefined();
		const list = nodes.find((node) => node["@type"] === "ItemList")!;
		expect(list.itemListElement.map((item: { url: string }) => item.url.replace(/^.*\/guide\//, ""))).toEqual(topics.map((topic) => topic.id));
		expect(nodes.find((node) => node["@type"] === "BreadcrumbList")!.itemListElement).toHaveLength(2);
		expect(nodes.some((node) => node["@type"] === "Product")).toBe(false);
	});
});

describe.each(topics.map((topic) => [topic.id, topic] as const))("the public guide topic %s", (id, topic) => {
	it("renders one h1, the steps with anchors, and names controls as the app prints them", () => {
		show(<GuideTopicPage topic={topic} />);
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		const steps = [...document.querySelectorAll("ol > li[id^='step-']")];
		expect(steps.map((step) => step.id)).toEqual(topic.steps.map((step) => `step-${step.id}`));
		expect(document.body.textContent).not.toMatch(/<ui>|\{\{/);
		// Every control a step names is drawn with its own label, in <bdi>.
		topic.steps.forEach((step, index) => {
			const keys = guideUiKeys(i18n.t(`guideTopics:${id}.steps.${step.id}.text`));
			const drawn = [...steps[index]!.querySelectorAll("strong > bdi")].map((node) => node.textContent);
			expect(drawn, `${id}/${step.id}`).toEqual(keys.map((key) => i18n.t(key)));
			for (const label of drawn) expect(label, `${id}/${step.id}`).not.toMatch(/^[a-zA-Z]+:[\w.-]+$/);
		});
	});

	it("has a HowTo whose steps are exactly the page's steps, a breadcrumb and an article type", () => {
		show(<GuideTopicPage topic={topic} />);
		const nodes = graph();
		const howTo = nodes.find((node) => node["@type"] === "HowTo")!;
		const rendered = [...document.querySelectorAll("ol > li[id^='step-'] h3")].map((heading) => heading.textContent);
		expect(howTo.step.map((step: { name: string }) => step.name)).toEqual(rendered);
		for (const step of howTo.step) expect(step.text).not.toContain("<ui>");
		expect(howTo.step[0].url).toMatch(new RegExp(`/guide/${id}#step-${topic.steps[0]!.id}$`));
		expect(howTo.inLanguage).toBe("en");
		expect(nodes.find((node) => node["@type"] === "BreadcrumbList")!.itemListElement).toHaveLength(3);
		expect(nodes.some((node) => ["Product", "FAQPage"].includes(node["@type"]))).toBe(false);
		expect(document.querySelector('meta[property="og:type"]')).toHaveAttribute("content", "article");
	});

	it("offers the live guide, the starting page and sign-up, without carrying the language into the app", () => {
		show(<GuideTopicPage topic={topic} />);
		expect(screen.getByRole("link", { name: i18n.t("guide:page.topic.showMe") })).toHaveAttribute("href", `/dashboard?guide=${id}`);
		const open = [...document.querySelectorAll("a")].find((anchor) => anchor.getAttribute("href") === topic.start);
		expect(open, `${id}: the "Open … in the app" link`).toBeDefined();
		expect(open!.textContent).not.toMatch(/\{\{|common:/);
		const signUp = screen.getByRole("link", { name: i18n.t("guide:page.topic.createOne") });
		expect(signUp).toHaveAttribute("href", "/signup");
		expect(document.body.textContent).toMatch(/Updated \w+ \d{1,2}, \d{4}/);
	});
});

describe("a topic page in another language", () => {
	it("keeps its public links in the page language and the app links without it", async () => {
		const ar = Object.fromEntries(Object.entries(import.meta.glob("../../../../public/locales/ar/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>).map(([file, words]) => [file.replace(/^.*\/|\.json$/g, ""), words]));
		const arabic = i18next.createInstance();
		await arabic.use(initReactI18next).init({ lng: "ar", resources: { ar }, defaultNS: "common", interpolation: { escapeValue: false } });
		const topic = topics.find((entry) => entry.related.length > 0) ?? topics[0]!;
		render(<I18nextProvider i18n={arabic}><GuideTopicPage topic={topic} /></I18nextProvider>);
		// Pages only: a screenshot's full-size link (`/guide-shots/…`) is a file, not a language document.
		for (const anchor of document.querySelectorAll<HTMLAnchorElement>("a[href='/guide'], a[href^='/guide?'], a[href^='/guide/']")) expect(anchor.getAttribute("href"), anchor.textContent ?? "").toMatch(/\?lng=ar$/);
		expect(screen.getByRole("link", { name: arabic.t("guide:page.topic.showMe") })).toHaveAttribute("href", `/dashboard?guide=${topic.id}`);
		expect(document.body.textContent).not.toMatch(/<ui>|\{\{/);
		expect(document.body.textContent).not.toMatch(/[٠-٩]/);
	});
});
