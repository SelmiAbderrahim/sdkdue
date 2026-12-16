// A topic page's pictures: drawn only when the manifest holds
// them, with explicit width and height, loading lazily after the first, translated alt text, a caption and a link to
// the full-size file. A step without a picture draws none.
import type { ReactNode } from "react";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { cleanup, render, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GUIDE_TOPICS } from "@/lib/guide/topics";
import { GuideTopicPage } from "./guide-topic-page";

vi.mock("react-helmet-async", () => ({ Helmet: ({ children }: { children?: ReactNode }) => <>{children}</> }));
vi.mock("@/components/public/public-layout", () => ({ PublicLayout: ({ hero, children }: { hero?: ReactNode; children?: ReactNode }) => <main>{hero}{children}</main> }));
vi.mock("@/components/public/page-hero", () => ({ PageHero: ({ title }: { title: string }) => <header><h1>{title}</h1></header> }));

// The topic with the most pictured steps; the manifest holds every one of them but the last (when it has two or more).
const topic = [...GUIDE_TOPICS].sort((a, b) => b.steps.filter((step) => step.shot).length - a.steps.filter((step) => step.shot).length)[0]!;
const marked = topic.steps.filter((step) => step.shot).map((step) => step.id);
const held = marked.length > 1 ? marked.slice(0, -1) : marked;
// Read when a page draws, after the topic is chosen (the mock factory is hoisted above it).
const manifest = vi.hoisted(() => ({ topic: "", held: [] as string[] }));
manifest.topic = topic.id;
manifest.held = held;
vi.mock("@/lib/guide/shots", () => ({
	guideShot: (lng: string, id: string, step: string) =>
		id === manifest.topic && manifest.held.includes(step) ? { width: 1280, height: 800, bytes: 40_000, hash: "h", src: `/guide-shots/${lng}/${id}/${step}.webp?v=abc` } : null,
}));

const FILES = import.meta.glob("../../../../public/locales/en/*.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const en = Object.fromEntries(Object.entries(FILES).map(([file, words]) => [file.replace(/^.*\/|\.json$/g, ""), words]));
const i18n = i18next.createInstance();
beforeAll(async () => {
	await i18n.use(initReactI18next).init({ lng: "en", resources: { en }, defaultNS: "common", interpolation: { escapeValue: false } });
});
afterEach(cleanup);

describe("a topic page's pictures", () => {
	it("pictures at least one step of some topic", () => {
		expect(marked.length).toBeGreaterThan(0);
		for (const one of GUIDE_TOPICS) expect(one.steps.filter((step) => step.shot).length, one.id).toBeLessThanOrEqual(3);
	});

	it("draws only the pictures the manifest holds, sized, lazy after the first, with alt text, a caption and the full-size link", () => {
		render(<I18nextProvider i18n={i18n}><GuideTopicPage topic={topic} /></I18nextProvider>);
		const figures = [...document.querySelectorAll("figure[data-guide-shot]")];
		expect(figures.map((figure) => figure.getAttribute("data-guide-shot"))).toEqual(held);
		const images = figures.map((figure) => figure.querySelector("img")!);
		images.forEach((img, index) => {
			expect(img).toHaveAttribute("width", "1280");
			expect(img).toHaveAttribute("height", "800");
			expect(img.getAttribute("alt")).toMatch(/^SDKDue at step \d+, “.+”, with the control to use outlined\.$/);
			expect(img.getAttribute("alt")).not.toMatch(/\{\{|<ui>/);
			expect(img).toHaveAttribute("loading", index === 0 ? "eager" : "lazy");
		});
		const caption = figures.at(-1)!.querySelector("figcaption")!;
		expect(caption.textContent).toMatch(/^Step \d+: .+\./);
		expect(within(caption as HTMLElement).getByRole("link", { name: i18n.t("guide:page.topic.fullSize") })).toHaveAttribute("href", `/guide-shots/en/${topic.id}/${held.at(-1)}.webp?v=abc`);
		// A marked step the manifest has no picture for draws none, and the steps stay numbered as written.
		for (const step of marked.filter((id) => !held.includes(id))) expect(document.querySelector(`li#step-${step} figure`)).toBeNull();
	});
});
