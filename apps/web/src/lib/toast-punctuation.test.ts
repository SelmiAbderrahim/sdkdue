import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// A toast's title has no full stop, in every language. This finds every translation key a toast
// shows as its title (directly, through `extractErrorMessage`'s fallback, after `??`, or through a `message` /
// `reason` / `head` variable the file passes to a toast) and checks each plural form in the five locales.
const LOCALES = ["en", "ar", "fr", "de", "es"] as const;
const ROOT = "public/locales";
const SRC = "src";

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
	const path = join(dir, name);
	return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});
const dictionaries = new Map<string, Record<string, unknown> | null>();
const dictionary = (locale: string, namespace: string) => {
	const id = `${locale}/${namespace}`;
	if (!dictionaries.has(id)) {
		const path = `${ROOT}/${locale}/${namespace}.json`;
		dictionaries.set(id, existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
	}
	return dictionaries.get(id)!;
};
/** The key's value and its plural forms (`key_one`, `key_other` …). */
function forms(tree: Record<string, unknown> | null, key: string): Array<[string, string]> {
	const parts = key.split(".");
	const last = parts.pop()!;
	let node: unknown = tree;
	for (const part of parts) node = node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined;
	if (!node || typeof node !== "object") return [];
	return Object.entries(node as Record<string, unknown>).filter(([name, value]) => (name === last || name.startsWith(`${last}_`)) && typeof value === "string").map(([name, value]) => [[...parts, name].join("."), value as string]);
}

const CALL = /(?:toast\.(?:success|error|warning|info|message)\(\s*(?:[^;()]*\?\?\s*)?|(?:const|let)\s+(\w+)\s*=\s*(?:[^;]*?\?\s*)?)(?:extractErrorMessage\([^,]+,\s*)?(?:t|translate)\(\s*["`]([^"`$]+)["`]/g;

function toastKeys(): Array<{ file: string; namespace: string; key: string }> {
	const out: Array<{ file: string; namespace: string; key: string }> = [];
	for (const file of files(SRC)) {
		const source = readFileSync(file, "utf8");
		const namespaces = [...source.matchAll(/useTranslation\(\s*(?:\[\s*)?["']([a-zA-Z]+)["']/g)].map((match) => match[1]!);
		for (const match of source.matchAll(CALL)) {
			const variable = match[1];
			if (variable && !new RegExp(`toast\\.\\w+\\(\\s*${variable}\\b`).test(source)) continue;
			const raw = match[2]!;
			const [candidates, key] = raw.includes(":") ? [[raw.split(":")[0]!], raw.slice(raw.indexOf(":") + 1)] : [namespaces.length ? namespaces : ["common"], raw];
			const namespace = candidates.find((name) => forms(dictionary("en", name), key).length > 0);
			if (namespace) out.push({ file: relative(SRC, file), namespace, key });
		}
	}
	return out;
}

describe("toast titles", () => {
	const keys = toastKeys();

	it("finds the toasts of the app", () => {
		expect(keys.length).toBeGreaterThan(60);
		expect(keys).toContainEqual(expect.objectContaining({ namespace: "listing", key: "archive.done" }));
	});

	it("end without a full stop in every language", () => {
		const stops: string[] = [];
		for (const { file, namespace, key } of keys) {
			for (const locale of LOCALES) {
				for (const [name, value] of forms(dictionary(locale, namespace), key)) if (/[.。]\s*$/.test(value)) stops.push(`${locale} ${namespace}:${name} (${file}): ${value}`);
			}
		}
		expect(stops).toEqual([]);
	});
});
