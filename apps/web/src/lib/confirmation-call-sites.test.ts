import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isRepeatedConfirmationText } from "./confirmation-text";

/**
 * Every confirmation (and discard guard) names its action in the title
 * and adds the consequence in the description, in every shipped locale.
 */
const LOCALES = ["en", "ar", "fr", "de", "es"] as const;

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap(name => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
	});
}

const dictionaries = new Map<string, Record<string, unknown>>();
function dictionary(locale: string, namespace: string) {
	const id = `${locale}/${namespace}`;
	if (!dictionaries.has(id)) dictionaries.set(id, JSON.parse(readFileSync(`public/locales/${locale}/${namespace}.json`, "utf8")));
	return dictionaries.get(id)!;
}
const PLURALS = ["", "_zero", "_one", "_two", "_few", "_many", "_other"];
/** Every plural variant of a key; i18next resolves one of them by count. */
function lookup(locale: string, ref: string, defaultNamespace: string): string[] {
	const [namespace, path] = (ref.includes(":") ? ref.split(":") : [defaultNamespace, ref]) as [string, string];
	const segments = path.split(".");
	const last = segments.pop()!;
	const parent = segments.reduce<unknown>((entry, segment) => (entry as Record<string, unknown> | undefined)?.[segment], dictionary(locale, namespace)) as Record<string, unknown> | undefined;
	return PLURALS.map(suffix => parent?.[`${last}${suffix}`]).filter((value): value is string => typeof value === "string");
}
const filled = (text: string) => text.replace(/\{\{[^}]+\}\}/g, "X");

type Site = { file: string; namespace: string; description: string; title: string };
function callSites(): Site[] {
	const sites: Site[] = [];
	for (const file of sources("src")) {
		if (file.endsWith("lib/confirmation.ts")) continue;
		const text = readFileSync(file, "utf8");
		const namespace = /useTranslation\("(\w+)"/.exec(text)?.[1] ?? "common";
		for (const match of text.matchAll(/requestConfirmation\(/g)) {
			const window = text.slice(match.index, match.index + 800);
			const title = /title:\s*t\(\s*["`]([^"`]+)["`]/.exec(window)?.[1];
			const description = /^requestConfirmation\(\s*t\(\s*["`]([^"`]+)["`]/.exec(window)?.[1];
			sites.push({ file, namespace, title: title ?? "", description: description ?? "" });
		}
	}
	// requestDiscardConfirmation() composes these two keys itself.
	sites.push({ file: "lib/confirmation.ts (discard)", namespace: "common", description: "common:nav.discard", title: "common:actions.discard" });
	return sites;
}

describe("confirmation call sites", () => {
	const sites = callSites();

	it("finds every call site and statically resolves both strings", () => {
		expect(sites.length).toBeGreaterThanOrEqual(4);
		for (const site of sites) {
			expect(site.title, `${site.file} title`).not.toBe("");
			expect(site.description, `${site.file} description`).not.toBe("");
		}
	});

	it.each(LOCALES)("gives every dialog a distinct title and description in %s", locale => {
		for (const site of sites) {
			const titles = lookup(locale, site.title, site.namespace);
			const descriptions = lookup(locale, site.description, site.namespace);
			expect(titles.length, `${site.file}: ${site.title} missing in ${locale}`).toBeGreaterThan(0);
			expect(descriptions.length, `${site.file}: ${site.description} missing in ${locale}`).toBeGreaterThan(0);
			for (const title of titles) for (const description of descriptions) {
				expect(isRepeatedConfirmationText(filled(title), filled(description)), `${site.file}: "${title}" repeats its description in ${locale}`).toBe(false);
			}
		}
	});

	// The button that stays reads "Keep editing", so no discard question tells the reader to press Cancel.
	it.each(LOCALES)("words the discard questions for a \"Keep editing\" button in %s", locale => {
		const word = (key: string) => lookup(locale, key, "common")[0]!.toLocaleLowerCase(locale);
		const cancel = word("actions.cancel");
		expect(word("actions.keepEditing")).not.toBe(cancel);
		for (const key of ["nav.discard", "nav.leaveDescription"]) expect(word(key), key).not.toContain(cancel);
	});
});
