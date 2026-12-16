import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "./locales";

// ---------------------------------------------------------------------------
// Legal namespace completeness — /terms, /privacy and /cookies source their
// prose from `legal.json`. A key missing from one locale silently falls back to
// another language's legal text, so every key in en/legal.json MUST exist in
// every other locale with the same interpolation placeholders, identical ARRAY
// LENGTHS (body / items / table rows) and no empty strings. The flatten below is
// array-aware so a dropped or added paragraph is caught.
// ---------------------------------------------------------------------------

const LOCALES_ROOT = path.resolve(__dirname, "../../public/locales");

type Bag = Record<string, unknown>;

function loadLegal(lang: SupportedLanguage): Bag {
	const file = path.join(LOCALES_ROOT, lang, "legal.json");
	return JSON.parse(readFileSync(file, "utf-8")) as Bag;
}

// Recurses objects AND arrays. Arrays get numeric-index segments, e.g.
// "terms.sections.service.bodyOpenCore.1" — so array length is part of the key
// set and any length mismatch fails the parity assertion.
function flatten(value: unknown, prefix = ""): Record<string, string> {
	const out: Record<string, string> = {};
	if (Array.isArray(value)) {
		value.forEach((item, index) => {
			Object.assign(
				out,
				flatten(item, prefix ? `${prefix}.${index}` : `${index}`),
			);
		});
	} else if (value !== null && typeof value === "object") {
		for (const [key, child] of Object.entries(value as Bag)) {
			Object.assign(out, flatten(child, prefix ? `${prefix}.${key}` : key));
		}
	} else if (typeof value === "string") {
		out[prefix] = value;
	} else {
		throw new Error(`Unsupported value at "${prefix}": ${typeof value}`);
	}
	return out;
}

function placeholders(template: string): Set<string> {
	const vars = new Set<string>();
	for (const match of template.matchAll(/\{\{(\w+)\}\}/g)) {
		vars.add(match[1] as string);
	}
	return vars;
}

const flat = Object.fromEntries(
	SUPPORTED_LANGUAGES.map((lang) => [lang, flatten(loadLegal(lang))] as const),
) as Record<SupportedLanguage, Record<string, string>>;

const enKeys = Object.keys(flat.en).sort();

describe("legal namespace — five-locale completeness", () => {
	it("English is the reference and contains at least one key", () => {
		expect(enKeys.length).toBeGreaterThan(0);
	});

	for (const lang of SUPPORTED_LANGUAGES) {
		describe(lang, () => {
			it("has the same key set (and array lengths) as English", () => {
				const langKeys = Object.keys(flat[lang]).sort();
				expect(langKeys).toEqual(enKeys);
			});

			it("uses identical interpolation placeholders per key", () => {
				for (const key of enKeys) {
					const enVars = [...placeholders(flat.en[key] ?? "")].sort();
					const langVars = [...placeholders(flat[lang][key] ?? "")].sort();
					expect(
						langVars,
						`placeholder mismatch in "${lang}" for "${key}"`,
					).toEqual(enVars);
				}
			});

			it("never ships an empty string for a translated key", () => {
				for (const key of enKeys) {
					expect(
						flat[lang][key]?.trim(),
						`empty translation in "${lang}" for "${key}"`,
					).toBeTruthy();
				}
			});
		});
	}
});

// ---------------------------------------------------------------------------
// One wording per section: /terms and /privacy read only `body`, so a leftover
// deployment variant would be copy that never renders.
// ---------------------------------------------------------------------------

describe("legal namespace — no copy variants", () => {
	it.each(SUPPORTED_LANGUAGES)("%s ships no deployment-variant keys", (lang) => {
		expect(Object.keys(flat[lang]).filter((key) => /Hosted|OpenCore/.test(key))).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// SDKDue content: the texts name the operator and its host only through
// interpolated build settings, never in a locale file; the processors are named,
// and nothing of the uptime-monitor product this code base came from remains.
// ---------------------------------------------------------------------------

const LITERAL_OPERATOR = /GmbH|@[a-z0-9-]+\.[a-z]{2,}|\[[A-Z ]+\]/;
const PROCESSORS = ["Resend"];
/** Areas this edition does not have: no text may still promise or disclose them. */
const REMOVED = /polar\b|posthog|google analytics|meta pixel|merchant of record|do not track|founding|portfolio plan|free plan|stripe/i;
const FORBIDDEN = /uptime|monitor|agpl|open[ -]?source|self[ -]?host|pulsy|status page|heartbeat|código abierto|code source ouvert|quelloffen|مفتوح المصدر|مراقبة/i;

describe("legal namespace — SDKDue content", () => {
	for (const lang of SUPPORTED_LANGUAGES) {
		const values = Object.entries(flat[lang]);
		const joined = values.map(([, value]) => value).join("\n");

		it(`${lang} takes the operator from the build settings and names none itself`, () => {
			expect(joined).not.toMatch(LITERAL_OPERATOR);
			for (const page of ["terms", "privacy", "cookies"]) {
				expect(flat[lang][`${page}.sections.contact.body.0`], `${page} contact`).toContain("{{operator}}");
			}
			expect(flat[lang]["terms.intro"]).toContain("{{operator}}");
			expect(flat[lang]["privacy.sections.controller.body.0"]).toContain("{{operator}}");
			expect(flat[lang]["terms.sections.liability.body.0"]).toContain("{{operatorName}}");
			expect(flat[lang]["terms.sections.governingLaw.body.0"]).toContain("{{inCountry}}");
		});

		it(`${lang} names every processor in the processor list`, () => {
			const sharing = values.filter(([key]) => key.startsWith("privacy.sections.sharing.items.")).map(([, value]) => value);
			for (const processor of [...PROCESSORS, "{{host}}"]) {
				expect(sharing.filter((item) => item.includes(processor)), processor).toHaveLength(1);
			}
		});

		it(`${lang} has no uptime, monitoring, AGPL or open-source wording`, () => {
			for (const [key, value] of values) expect(value, `${lang} ${key}`).not.toMatch(FORBIDDEN);
		});

		it(`${lang} mentions no plan, payment, analytics or visit count provider`, () => {
			for (const [key, value] of values) expect(value, `${lang} ${key}`).not.toMatch(REMOVED);
		});

		it(`${lang} states the non-affiliation notice and the trademarks`, () => {
			const notice = flat[lang]["terms.sections.trademarks.body.0"] ?? "";
			for (const word of ["SDKDue", "Google", "Google Play", "Android", "Google LLC"]) expect(notice, word).toContain(word);
		});
	}

	// English is the source the translations follow: each optional processor is
	// described with a condition ("where … configured").
	it("English describes each optional processor conditionally", () => {
		const sharing = Object.entries(flat.en).filter(([key]) => key.startsWith("privacy.sections.sharing.items.")).map(([, value]) => value);
		for (const processor of PROCESSORS) {
			const item = sharing.find((value) => value.includes(processor)) ?? "";
			expect(item, processor).toMatch(/where email sending is configured/);
		}
		expect(flat.en["privacy.sections.sharing.body.0"]).toMatch(/only where this deployment uses it/);
	});
});
