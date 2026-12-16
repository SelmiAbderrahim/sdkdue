// The guide's words in every language (Phase 5): the same topics and steps as English, the same control markers in
// each sentence (and each marker names a label in that language), the same variables, and page heads within the
// public SEO limits, unique within the language. `make translations-check` covers key parity and plurals; this covers
// what only the guide has.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN, TITLE_MAX, TITLE_MIN } from "../seo";
import { guideUiKeys } from "./text";
import { LIVE_GUIDES } from "./catalogue";
import { GUIDE_TOPICS } from "./topics";

type Tree = { [key: string]: string | Tree };
const LANGUAGES = ["en", "ar", "fr", "de", "es"] as const;
const ROOT = join(__dirname, "../../../public/locales");
const cache = new Map<string, Tree>();
function namespace(lng: string, ns: string): Tree {
	const id = `${lng}/${ns}`;
	if (!cache.has(id)) cache.set(id, JSON.parse(readFileSync(join(ROOT, lng, `${ns}.json`), "utf8")) as Tree);
	return cache.get(id)!;
}
function lookup(lng: string, ns: string, key: string): string | undefined {
	let node: string | Tree | undefined = namespace(lng, ns);
	for (const part of key.split(".")) node = typeof node === "object" ? node[part] : undefined;
	if (typeof node === "string") return node;
	const parent = key.split(".").slice(0, -1).reduce<string | Tree | undefined>((at, part) => (typeof at === "object" ? at[part] : undefined), namespace(lng, ns));
	const last = key.split(".").at(-1)!;
	return typeof parent === "object" && typeof parent[`${last}_other`] === "string" ? (parent[`${last}_other`] as string) : undefined;
}
/** Every string leaf, keyed by its path; plural forms fold onto their family so languages compare. */
function leaves(tree: Tree, prefix = "", out = new Map<string, string[]>()): Map<string, string[]> {
	for (const [key, value] of Object.entries(tree)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof value === "string") {
			const family = path.replace(/_(zero|one|two|few|many|other)$/, "");
			out.set(family, [...(out.get(family) ?? []), value]);
		} else leaves(value, path, out);
	}
	return out;
}
const variables = (text: string) => [...new Set([...text.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)].map((match) => match[1]))].sort();

describe.each(LANGUAGES.filter((lng) => lng !== "en"))("the guide's words in %s", (lng) => {
	it.each(["guide", "guideTopics"])("%s: the same sentences as English, with the same markers and variables", (ns) => {
		const english = leaves(namespace("en", ns));
		const local = leaves(namespace(lng, ns));
		expect([...local.keys()].sort()).toEqual([...english.keys()].sort());
		for (const [key, values] of english) {
			const theirs = local.get(key)!;
			for (const value of theirs) {
				expect(guideUiKeys(value), `${lng}/${ns}:${key} markers`).toEqual(guideUiKeys(values[0]!));
				for (const marker of guideUiKeys(value)) {
					const at = marker.indexOf(":");
					expect(lookup(lng, marker.slice(0, at), marker.slice(at + 1)), `${lng}/${ns}:${key}: <ui>${marker}</ui> names no ${lng} label`).toBeTypeOf("string");
				}
				// A plural form may leave out the count (Arabic "one"/"two"), never add a variable English lacks.
				for (const name of variables(value)) expect(variables(values.join(" ")), `${lng}/${ns}:${key} variable ${name}`).toContain(name);
			}
			if (values.length === 1 && theirs.length === 1) expect(variables(theirs[0]!), `${lng}/${ns}:${key} variables`).toEqual(variables(values[0]!));
		}
	});

	it("gives every topic page a head within the limits, unique within the language", () => {
		const topics = namespace(lng, "guideTopics") as Record<string, { metaTitle: string; metaDescription: string }>;
		// The public guide's index page has a head only while the `/guide` pages exist.
		const index = (namespace(lng, "guide") as { page?: { index?: { metaTitle: string; metaDescription: string } } }).page?.index;
		const titles = new Set<string>();
		const descriptions = new Set<string>();
		for (const [id, head] of [...GUIDE_TOPICS.map((topic) => [topic.id, topics[topic.id]!] as const), ...(index ? [["index", index] as const] : [])]) {
			expect(head, `${lng}/${id}`).toBeDefined();
			expect(head.metaTitle.length, `${lng}/${id}: metaTitle "${head.metaTitle}"`).toBeGreaterThanOrEqual(TITLE_MIN);
			expect(head.metaTitle.length, `${lng}/${id}: metaTitle "${head.metaTitle}"`).toBeLessThanOrEqual(TITLE_MAX);
			expect(head.metaTitle, `${lng}/${id}`).toMatch(/ \| SDKDue$/);
			expect(head.metaDescription.length, `${lng}/${id}: metaDescription (${head.metaDescription.length})`).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
			expect(head.metaDescription.length, `${lng}/${id}: metaDescription (${head.metaDescription.length})`).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
			expect(head.metaDescription, `${lng}/${id}`).not.toContain("<ui>");
			expect(titles.has(head.metaTitle), `${lng}/${id}: metaTitle used twice`).toBe(false);
			expect(descriptions.has(head.metaDescription), `${lng}/${id}: metaDescription used twice`).toBe(false);
			titles.add(head.metaTitle);
			descriptions.add(head.metaDescription);
		}
	});

	it("uses Latin digits only", () => {
		for (const ns of ["guide", "guideTopics"]) expect(JSON.stringify(namespace(lng, ns)), `${lng}/${ns}`).not.toMatch(/[٠-٩۰-۹]/);
	});
});

describe("live step titles", () => {
	const guides = LIVE_GUIDES;
	it.each(LANGUAGES)("gives every step of a guide its own title in %s", (lng) => {
		for (const [id, guide] of Object.entries(guides)) {
			if (!guide) continue;
			const titles = guide.steps.map((step) => lookup(lng, "guideTopics", `${id}.liveTitle.${step.id}`) ?? lookup(lng, "guideTopics", `${id}.steps.${step.topicStep}.title`));
			for (const title of titles) expect(title, `${lng}/${id}: a step without a title`).toBeTypeOf("string");
			const repeated = titles.filter((title, at) => titles.indexOf(title) !== at);
			expect(repeated, `${lng}/${id}: repeated step titles`).toEqual([]);
		}
	});
});
