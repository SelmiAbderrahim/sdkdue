// Interface copy uses each language's typographic quotes: no straight double quote in any web
// locale value. A brand-new string with `"` fails here before it reaches a page.
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

const ROOT = "public/locales";
const LANGUAGES = ["en", "ar", "fr", "de", "es"] as const;

function strings(value: unknown, path: string, out: Array<[string, string]>) {
	if (typeof value === "string") out.push([path, value]);
	else if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) strings(child, path ? `${path}.${key}` : key, out);
	return out;
}

it.each(LANGUAGES)("has no straight double quote in any %s value", (language) => {
	const offenders: string[] = [];
	for (const file of readdirSync(`${ROOT}/${language}`).filter((name) => name.endsWith(".json"))) {
		for (const [key, value] of strings(JSON.parse(readFileSync(`${ROOT}/${language}/${file}`, "utf8")), "", [])) {
			if (value.includes('"')) offenders.push(`${file}:${key}`);
		}
	}
	expect(offenders).toEqual([]);
});
