import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The Contact support examples name nothing a plan may lack (paid channel types) and no plan, in five locales.
const LOCALES = ["en", "ar", "fr", "de", "es"];
const PAID = ["slack", "discord", "telegram", "webhook"];
const PLAN_NAMES: Record<string, string[]> = { en: ["Free", "Portfolio"], ar: ["مجاني", "مجانية", "Portfolio"], fr: ["Gratuit", "Portfolio"], de: ["Kostenlos", "Portfolio"], es: ["Gratis", "Portfolio"] };

describe("Contact support placeholders", () => {
	it.each(LOCALES)("name no paid channel type and no plan in %s", (locale) => {
		const common = JSON.parse(readFileSync(`public/locales/${locale}/common.json`, "utf8"));
		const channels = JSON.parse(readFileSync(`public/locales/${locale}/channels.json`, "utf8"));
		const banned = [...PAID, ...PAID.map((type) => String(channels.types[type])), ...PLAN_NAMES[locale]!];
		for (const text of Object.values(common.support.placeholder) as string[]) {
			for (const word of banned) expect(text.toLowerCase()).not.toContain(word.toLowerCase());
		}
	});
});
