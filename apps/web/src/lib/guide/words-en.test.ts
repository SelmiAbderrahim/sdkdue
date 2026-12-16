// The English words of every topic: the picker's title, summary and keywords, the page's head, intro,
// steps, trouble and result, the live steps' own sentences, and every `<ui>` marker naming a real label. Phase 5
// extends the same checks to the other four languages.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LIVE_GUIDES } from "./catalogue";
import { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN, TITLE_MAX, TITLE_MIN } from "../seo";
import { LIVE_GUIDE_TARGETS, type LiveGuideTarget } from "./targets";
import { GUIDE_OPENER_KEYS, guideUiKeys } from "./text";
import { GUIDE_TOPICS } from "./topics";

type Tree = { [key: string]: string | Tree };
const LOCALES = join(__dirname, "../../../public/locales/en");
const files = new Map<string, Tree>();
function namespace(ns: string): Tree {
	if (!files.has(ns)) files.set(ns, JSON.parse(readFileSync(join(LOCALES, `${ns}.json`), "utf8")) as Tree);
	return files.get(ns)!;
}
function lookup(ns: string, key: string): string | undefined {
	let node: string | Tree | undefined = namespace(ns);
	for (const part of key.split(".")) node = typeof node === "object" ? node[part] : undefined;
	if (typeof node === "string") return node;
	// A plural family resolves through its forms.
	const parent = key.split(".").slice(0, -1).reduce<string | Tree | undefined>((at, part) => (typeof at === "object" ? at[part] : undefined), namespace(ns));
	const last = key.split(".").at(-1)!;
	return typeof parent === "object" && typeof parent[`${last}_other`] === "string" ? (parent[`${last}_other`] as string) : undefined;
}
const guide = namespace("guide") as { topics: Record<string, Record<string, string>>; keywords: Record<string, string> };
const topics = namespace("guideTopics") as Record<string, { metaTitle: string; metaDescription: string; intro: string; before?: string; steps: Record<string, { title: string; text: string }>; live?: Record<string, string>; trouble?: string; result: string }>;

function markersIn(id: string, text: string) {
	for (const key of guideUiKeys(text)) {
		const [ns, path] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
		expect(lookup(ns, path), `${id}: <ui>${key}</ui> names no English label`).toBeTypeOf("string");
	}
	expect(text, `${id}: an unclosed or malformed marker`).not.toMatch(/<ui>(?![A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]+<\/ui>)/);
}

describe("the English words of the guide", () => {
	it("give every topic its title, summary and keywords", () => {
		for (const topic of GUIDE_TOPICS) {
			const words = guide.topics[topic.id];
			expect(words, topic.id).toBeDefined();
			expect(words!.title?.length, `${topic.id}: title`).toBeGreaterThan(5);
			expect(words!.summary?.length, `${topic.id}: summary`).toBeGreaterThan(20);
			expect(words!.keywords?.length, `${topic.id}: keywords`).toBeGreaterThan(3);
		}
	});

	it("give every topic its page: head within the limits, intro, steps, trouble and result", () => {
		const titles = new Set<string>();
		for (const topic of GUIDE_TOPICS) {
			const page = topics[topic.id];
			expect(page, topic.id).toBeDefined();
			expect(page!.metaTitle.length, `${topic.id}: metaTitle "${page!.metaTitle}"`).toBeGreaterThanOrEqual(TITLE_MIN);
			expect(page!.metaTitle.length, `${topic.id}: metaTitle "${page!.metaTitle}"`).toBeLessThanOrEqual(TITLE_MAX);
			expect(page!.metaTitle, topic.id).toMatch(/ \| SDKDue$/);
			expect(titles.has(page!.metaTitle), `${topic.id}: metaTitle used twice`).toBe(false);
			titles.add(page!.metaTitle);
			expect(page!.metaDescription.length, `${topic.id}: metaDescription (${page!.metaDescription.length})`).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
			expect(page!.metaDescription.length, `${topic.id}: metaDescription (${page!.metaDescription.length})`).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
			expect(page!.metaDescription, topic.id).not.toContain("<ui>");
			expect(page!.intro.length, `${topic.id}: intro`).toBeGreaterThan(30);
			expect(page!.result.length, `${topic.id}: result`).toBeGreaterThan(20);
			expect(Object.keys(page!.steps).sort(), `${topic.id}: one entry per written step`).toEqual(topic.steps.map((step) => step.id).sort());
			for (const [step, words] of Object.entries(page!.steps)) {
				expect(words.title.length, `${topic.id}/${step}: title`).toBeGreaterThan(3);
				expect(words.text.length, `${topic.id}/${step}: text`).toBeGreaterThan(15);
				markersIn(`${topic.id}/${step}`, words.text);
			}
			for (const text of [page!.intro, page!.before ?? "", page!.trouble ?? "", page!.result]) markersIn(topic.id, text);
		}
	});

	it("give a live step its own sentence only when it has no written step of its own id", () => {
		for (const [id, page] of Object.entries(topics)) {
			const live = LIVE_GUIDES[id as keyof typeof LIVE_GUIDES];
			for (const [step, text] of Object.entries(page.live ?? {})) {
				// A page-state sentence (`<step>-present` / `-absent`) belongs to a step that declares that variant.
				const ids = live?.steps.flatMap((s) => [s.id, ...(s.variants ? ["present", "absent"].map((variant) => `${s.id}-${variant}`) : [])]);
				expect(ids, `${id}: live.${step} names no live step`).toContain(step);
				markersIn(`${id}/live.${step}`, text);
			}
		}
	});

	it("name every keyword key a guide uses, and every opener", () => {
		for (const live of Object.values(LIVE_GUIDES)) for (const key of live!.keywords) expect(guide.keywords[key], `${live!.id}: keywords.${key}`).toBeTypeOf("string");
		const openers = new Set(Object.values(LIVE_GUIDES).flatMap((live) => live!.steps.map((step) => step.opener).filter(Boolean)));
		for (const opener of openers) expect(GUIDE_OPENER_KEYS[opener as LiveGuideTarget], `opener "${opener}" has no label key`).toBeTypeOf("string");
		for (const [opener, key] of Object.entries(GUIDE_OPENER_KEYS)) markersIn(`opener ${opener}`, `<ui>${key}</ui>`);
		for (const name of Object.keys(GUIDE_OPENER_KEYS)) expect(LIVE_GUIDE_TARGETS, name).toHaveProperty(name);
	});
});
