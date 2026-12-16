import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { privateTitleResources } from "../../private-metadata";

const source = readFileSync(resolve(process.cwd(), "locale-bootstrap.js"), "utf8");
let replaced: string | null = null;
function visit(url: string, { prerendered = false, languages = ["en-US"] }: { prerendered?: boolean; languages?: string[] } = {}) {
	history.replaceState({}, "", url);
	vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
	vi.spyOn(navigator, "language", "get").mockReturnValue(languages[0] ?? "en");
	if (prerendered) document.documentElement.setAttribute("data-prerendered", "");
	else document.documentElement.removeAttribute("data-prerendered");
}
/** Run with a stand-in `location` that records `replace()` (jsdom's is not configurable). */
function run() {
	const real = window.location;
	(window as unknown as { __testLocation: unknown }).__testLocation = { pathname: real.pathname, search: real.search, hash: real.hash, replace: (next: string) => { replaced = next; } };
	window.eval(`(function (location) { ${source} })(window.__testLocation)`);
}

describe("locale before first application paint", () => {
	beforeEach(() => {
		localStorage.clear();
		replaced = null;
		document.documentElement.lang = "en";
		document.documentElement.dir = "ltr";
		delete document.documentElement.dataset.localePending;
		vi.restoreAllMocks();
		document.getElementById("sdkdue-private-titles")?.remove();
		document.title = "Prerendered title | SDKDue";
	});

	describe("public pages: the URL decides", () => {
		it.each(["ar", "fr", "de", "es"])("renders ?lng=%s in that language and never touches the title", language => {
			localStorage.setItem("i18nextLng", "en");
			visit(`/guide?lng=${language}`, { prerendered: true, languages: ["en-US"] });
			run();
			expect(replaced).toBeNull();
			expect(document.documentElement.lang).toBe(language);
			expect(document.documentElement.dir).toBe(language === "ar" ? "rtl" : "ltr");
			expect(document.documentElement.hasAttribute("data-locale-pending")).toBe(false);
			expect(document.title).toBe("Prerendered title | SDKDue");
		});

		it("treats regions, case variants and unknown codes as English (the document nginx serves)", () => {
			for (const value of ["ar-EG", "DE", "xx", "en"]) {
				localStorage.setItem("i18nextLng", "fr");
				visit(`/?lng=${value}`, { prerendered: true });
				run();
				expect(replaced, value).toBeNull();
				expect(document.documentElement.lang, value).toBe("en");
			}
		});

		it("sends a visitor without lng to their stored language before paint, keeping parameters and hash", () => {
			localStorage.setItem("i18nextLng", "de");
			visit("/?ref=nav&utm_source=news#faq", { prerendered: true });
			run();
			expect(replaced).toBe("/?ref=nav&utm_source=news&lng=de#faq");
		});

		it("uses the browser language when nothing is stored", () => {
			visit("/privacy", { prerendered: true, languages: ["es-MX", "en"] });
			run();
			expect(replaced).toBe("/privacy?lng=es");
		});

		it("keeps a stored English choice: no redirect back to the browser language", () => {
			localStorage.setItem("i18nextLng", "en");
			visit("/guide", { prerendered: true, languages: ["de-DE"] });
			run();
			expect(replaced).toBeNull();
			expect(document.documentElement.lang).toBe("en");
		});

		it("serves crawlers (English or no language) the bare URL in English", () => {
			visit("/terms", { prerendered: true, languages: [] });
			run();
			expect(replaced).toBeNull();
			expect(document.documentElement.lang).toBe("en");
		});

		it("works when storage is unavailable", () => {
			vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Storage blocked"); });
			visit("/?lng=es", { prerendered: true });
			expect(() => run()).not.toThrow();
			expect(document.documentElement.lang).toBe("es");
		});
	});

	describe("app pages: URL, stored preference, then browser", () => {
		it.each(["en", "ar", "fr", "de", "es"])("resolves %s before resources load and holds the shell", language => {
			localStorage.setItem("i18nextLng", language);
			visit("/login");
			run();
			expect(replaced).toBeNull();
			expect(document.documentElement.lang).toBe(language);
			expect(document.documentElement.dir).toBe(language === "ar" ? "rtl" : "ltr");
			expect(document.documentElement.hasAttribute("data-locale-pending")).toBe(true);
		});

		it("honors a supported query over the stored preference and normalizes regions", () => {
			localStorage.setItem("i18nextLng", "de");
			visit("/dashboard?lng=ar-EG");
			run();
			expect(document.documentElement.lang).toBe("ar");
		});

		it("never assigns a literal title", () => {
			expect(source).not.toMatch(/document\.title\s*=\s*['"]/);
		});

		it.each(["en", "ar", "fr", "de", "es"])("sets translated private metadata before the %s SPA bundle loads", language => {
			const resources = privateTitleResources(process.cwd());
			const script = document.createElement("script"); script.id = "sdkdue-private-titles";
			script.type = "application/json"; script.textContent = JSON.stringify(resources); document.head.append(script);
			localStorage.setItem("i18nextLng", language);
			const labels = resources[language]!;
			for (const [route, title] of [
				["/dashboard", labels.nav.portfolio],
				["/dashboard/channels", labels.nav.channels],
				["/dashboard/api-keys", labels.nav.apiKeys],
				["/dashboard/help", labels.help],
			]) {
				visit(route!); run();
				expect(document.title).toBe(`${title} | SDKDue`);
				expect(document.title).not.toMatch(/^[a-z]+(\.[a-zA-Z]+)+$/);
			}
		});
	});

	it("mirrors the shared public-path list", async () => {
		const { isPublicPath } = await import("@sdkdue/db/public-paths");
		const listed = /\[('\/'[^\]]+)\]\.indexOf\(path\)/.exec(source)?.[1]?.split(",").map(value => value.trim().replace(/'/g, "")) ?? [];
		for (const path of listed) expect(isPublicPath(path), path).toBe(true);
		const { PUBLIC_PATHS } = await import("@sdkdue/db/public-paths");
		expect([...listed].sort()).toEqual([...PUBLIC_PATHS].sort());
		for (const path of ["/demos", "/alternatives", "/dashboard", "/login", "/guide/not-a-topic", "/guidebook", "/guide-shots/en/x.webp"]) expect(isPublicPath(path), path).toBe(false);
		// The how-to guide: its index and every topic of the registry, nothing else under `/guide/`.
		const { GUIDE_TOPIC_IDS } = await import("@sdkdue/db/guide-ids");
		for (const path of ["/guide", ...GUIDE_TOPIC_IDS.map(id => `/guide/${id}`)]) expect(isPublicPath(path), path).toBe(true);
	});
});
