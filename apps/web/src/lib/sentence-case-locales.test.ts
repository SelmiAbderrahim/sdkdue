import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dictionary = (locale: string, namespace: string) => JSON.parse(readFileSync(`public/locales/${locale}/${namespace}.json`, "utf8"));
const value = (data: Record<string, unknown>, key: string) => key.split(".").reduce<unknown>((entry, segment) => (entry as Record<string, unknown>)[segment], data);
// Audited display copy only: plural families have their own locale regressions.
const expected = {
  en: {
    common: { "nav.apiKeys": "API keys", "notFound.help": "Go to help", "nav.import": "Import CSV", "nav.developerAccounts": "Developer accounts" },
    apiKeys: { title: "API keys", "create.button": "Create API key" },
    channels: { add: "Add channel", "test.button": "Send test" },
  },
  es: {
    common: { "notFound.help": "Ir a ayuda" },
  },
} as const;

describe("sentence-case product copy", () => {
  for (const [locale, namespaces] of Object.entries(expected)) {
    for (const [namespace, entries] of Object.entries(namespaces)) {
      it(`${locale}/${namespace} uses the reviewed sentence-case labels`, () => {
        const data = dictionary(locale, namespace);
        for (const [key, text] of Object.entries(entries)) expect(value(data, key), key).toBe(text);
      });
    }
  }

  it.each(["en", "ar", "fr", "de", "es"])("keeps proper names intact in %s", locale => {
    const data = dictionary(locale, "channels");
    expect(value(data, "types.slack")).toBe("Slack");
    expect(value(data, "types.discord")).toBe("Discord");
  });
});

// The words themselves, which component tests (keys only) cannot see.
describe("reviewed wording of the live-site test", () => {
  it.each([
    ["en", "Edit developer account"],
    ["ar", "تعديل حساب المطوّر"],
    ["fr", "Modifier le compte développeur"],
    ["de", "Entwicklerkonto bearbeiten"],
    ["es", "Editar cuenta de desarrollador"],
  ])("names the account window in %s", (locale, editTitle) => {
    expect(value(dictionary(locale, "settings"), "developerAccounts.form.editTitle")).toBe(editTitle);
  });

  it("writes \"time zone\" as two words in every English text", () => {
    const texts = (entry: unknown): string[] => typeof entry === "string" ? [entry] : entry && typeof entry === "object" ? Object.values(entry).flatMap(texts) : [];
    const files = readdirSync("public/locales/en").filter(name => name.endsWith(".json"));
    const all = files.flatMap(name => texts(dictionary("en", name.replace(/\.json$/, ""))));
    expect(all.some(text => /time zone/i.test(text))).toBe(true);
    // Names of variables and of controls (`<ui>ns:key</ui>`) are not read by a person.
    expect(all.filter(text => /time-?zone/i.test(text.replace(/\{\{[^}]*\}\}|<ui>[^<]*<\/ui>/g, "")))).toEqual([]);
  });
});
