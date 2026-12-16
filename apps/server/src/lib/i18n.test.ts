import { describe, expect, it } from "vitest";
import {
	DEFAULT_LANGUAGE,
	DICTIONARIES,
	getEffectiveLanguage,
	getTranslator,
	parseAcceptLanguage,
	SUPPORTED_LANGUAGES,
	type SupportedLanguage,
} from "./i18n";

describe("SUPPORTED_LANGUAGES", () => {
	it("contains the five supported locales", () => {
		expect([...SUPPORTED_LANGUAGES]).toEqual(["en", "ar", "fr", "de", "es"]);
		expect(DEFAULT_LANGUAGE).toBe("en");
	});
});

describe("parseAcceptLanguage", () => {
	it("returns undefined for missing/empty input", () => {
		expect(parseAcceptLanguage(undefined)).toBeUndefined();
		expect(parseAcceptLanguage(null)).toBeUndefined();
		expect(parseAcceptLanguage("")).toBeUndefined();
	});

	it("picks the first supported language", () => {
		expect(parseAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
	});

	it("honours q-value ordering", () => {
		// de has the highest q-value despite appearing last.
		expect(parseAcceptLanguage("en;q=0.2,ar;q=0.5,de;q=0.9")).toBe("de");
	});

	it("skips unsupported languages and falls through to a supported one", () => {
		expect(parseAcceptLanguage("zh-CN,ja;q=0.9,es;q=0.5")).toBe("es");
	});

	it("returns undefined when no tag is supported", () => {
		expect(parseAcceptLanguage("zh-CN,ja;q=0.9")).toBeUndefined();
	});

	it("treats a malformed q-value as lowest priority", () => {
		// ar has q=NaN -> 0; en defaults to q=1 and wins.
		expect(parseAcceptLanguage("ar;q=abc,en")).toBe("en");
	});

	it("ignores empty segments", () => {
		expect(parseAcceptLanguage(",,fr,")).toBe("fr");
	});
});

describe("getEffectiveLanguage", () => {
	it("prefers a supported user preference", () => {
		expect(
			getEffectiveLanguage({ userPreference: "ar", acceptLanguage: "fr" }),
		).toBe("ar");
	});

	it("ignores an unsupported user preference and uses Accept-Language", () => {
		expect(
			getEffectiveLanguage({ userPreference: "xx", acceptLanguage: "fr" }),
		).toBe("fr");
	});

	it("falls back to the default when nothing matches", () => {
		expect(
			getEffectiveLanguage({ userPreference: null, acceptLanguage: null }),
		).toBe("en");
		expect(getEffectiveLanguage({})).toBe("en");
	});
});

describe("getTranslator", () => {
	it("translates a known key per locale", () => {
		expect(getTranslator("en")("errors.unauthorized")).toBe(
			"You must be signed in to do that",
		);
		expect(getTranslator("fr")("errors.unauthorized")).toBe(
			"Vous devez être connecté pour faire cela",
		);
	});

	it("interpolates variables", () => {
		expect(getTranslator("en")("register.preparedFor", { name: "Acme" })).toBe(
			"Prepared for: Acme",
		);
	});

	it("keeps the placeholder when a variable is missing", () => {
		expect(getTranslator("en")("register.preparedFor", {})).toBe(
			"Prepared for: {{name}}",
		);
	});

	it("returns the template unchanged when no vars are passed", () => {
		expect(getTranslator("en")("errors.internal")).toBe("Something went wrong");
	});

	it("returns the key itself for an unknown key", () => {
		expect(getTranslator("en")("errors.doesNotExist")).toBe(
			"errors.doesNotExist",
		);
	});

	it("falls back to the default dictionary for an unknown locale", () => {
		const t = getTranslator("zz" as SupportedLanguage);
		expect(t("errors.unauthorized")).toBe("You must be signed in to do that");
	});
});

// ---------------------------------------------------------------------------
// Dictionary completeness
// ---------------------------------------------------------------------------

const placeholders = (template: string) => [...template.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!).sort();

describe("backend i18n — dictionary completeness", () => {
	it("has the same keys in every locale", () => {
		for (const lang of SUPPORTED_LANGUAGES) expect(Object.keys(DICTIONARIES[lang]).sort()).toEqual(Object.keys(DICTIONARIES.en).sort());
	});

	it("uses identical interpolation variables and resolves all of them", () => {
		for (const [key, english] of Object.entries(DICTIONARIES.en)) {
			const names = placeholders(english);
			const values = Object.fromEntries(names.map((name) => [name, "x"]));
			for (const lang of SUPPORTED_LANGUAGES) {
				const template = DICTIONARIES[lang][key]!;
				expect(template, `${lang}:${key}`).toBeTruthy();
				expect(placeholders(template), `${lang}:${key}`).toEqual(names);
				expect(getTranslator(lang)(key, values), `${lang}:${key}`).not.toContain("{{");
			}
		}
	});
});
