// @vitest-environment node
// The public guide in the prerender manifest, the sitemap and llms.txt: the index and every
// topic of the registry, in the guide's namespaces plus every namespace a control marker names. nginx serves the screenshots as static files with a plain-text 404.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { GUIDE_TOPIC_IDS } from "@sdkdue/db/guide-ids";

async function load() {
	vi.resetModules();
	const { PRERENDER_ROUTES } = await import("./routes");
	const { buildSitemap } = await import("./sitemap");
	const { buildLlmsTxt } = await import("./llms");
	return { routes: PRERENDER_ROUTES, sitemap: buildSitemap(PRERENDER_ROUTES, "https://sdkdue.test"), llms: buildLlmsTxt("https://sdkdue.test") };
}

describe("the guide in the prerender manifest", () => {
	it("prerenders the index and every topic of the build", async () => {
		const { routes, sitemap, llms } = await load();
		const paths = routes.map((route) => route.path);
		expect(paths).toContain("/guide");
		expect(sitemap).toContain("<loc>https://sdkdue.test/guide</loc>");
		expect(llms).toContain("(https://sdkdue.test/guide)");
		for (const id of GUIDE_TOPIC_IDS) {
			expect(paths.includes(`/guide/${id}`), id).toBe(true);
			expect(sitemap.includes(`<loc>https://sdkdue.test/guide/${id}</loc>`), id).toBe(true);
			// Every language version is an alternate of the same page.
			expect(sitemap).toContain(`hreflang="ar" href="https://sdkdue.test/guide/${id}?lng=ar"`);
			expect(llms.includes(`(https://sdkdue.test/guide/${id})`), id).toBe(true);
		}
	});

	it("loads the guide's namespaces, the public chrome and the namespaces its control markers name, never NAMESPACES only", async () => {
		const { routes } = await load();
		const english = JSON.stringify(JSON.parse(readFileSync(path.resolve(process.cwd(), "public/locales/en/guideTopics.json"), "utf8")));
		const named = [...new Set([...english.matchAll(/<ui>([A-Za-z][A-Za-z0-9_-]*):/g)].map((match) => match[1]!))];
		for (const route of routes.filter((entry) => entry.path === "/guide" || entry.path.startsWith("/guide/"))) {
			expect(route.namespaces).toEqual(expect.arrayContaining(["guide", "guideTopics", "landing", "common", ...named]));
		}
		const { NAMESPACES } = await import("@/i18n");
		expect(NAMESPACES as readonly string[]).not.toContain("guide");
		expect(NAMESPACES as readonly string[]).not.toContain("guideTopics");
	});
});

describe("nginx and the guide", () => {
	const nginx = readFileSync(path.resolve(process.cwd(), "../../docker/web.nginx.conf"), "utf8");
	it("serves /guide-shots/ as static files whose miss is a plain-text 404", () => {
		const block = /location \^~ \/guide-shots\/ \{([\s\S]*?)\}/.exec(nginx)?.[1] ?? "";
		expect(block).toContain("error_page 404 @missing_file;");
		expect(block).toContain("try_files $uri =404;");
	});
	it("keeps /guide out of the app-shell paths: an unknown topic is a real 404", () => {
		const spa = /map \$uri \$spa_route \{([\s\S]*?)\n\}/.exec(nginx)?.[1] ?? "";
		expect(spa).not.toMatch(/guide/);
	});
});
