import { describe, expect, it } from "vitest";

import { buildLlmsTxt } from "./llms";
import { PRERENDER_ROUTES } from "./routes";

describe("buildLlmsTxt", () => {
	const txt = buildLlmsTxt("https://sdkdue.test");

	it("opens with the llmstxt.org H1 + summary and the non-affiliation sentence", () => {
		expect(txt.startsWith("# SDKDue")).toBe(true);
		expect(txt).toContain("> SDKDue tracks Google Play target API level deadlines");
		expect(txt).toContain("not affiliated with, endorsed by or sponsored by Google");
		expect(txt).not.toMatch(/uptime|open[- ]source|self-host/i);
	});

	it("links the core pages on the deployment origin", () => {
		expect(txt).toContain("(https://sdkdue.test/)");
		expect(buildLlmsTxt("https://other.example")).toContain("(https://other.example/terms)");
	});

	it("links only canonical URLs (no trailing slash, no query)", () => {
		const links = [...txt.matchAll(/\((https:\/\/sdkdue\.test[^)]*)\)/g)].map(([, url]) => url!);
		expect(links.length).toBeGreaterThan(3);
		for (const url of links) expect(url === "https://sdkdue.test/" || !/\/$|\?/.test(url), url).toBe(true);
	});

	// `llms.ts` deliberately does NOT import the route manifest — it inlines
	// LEGAL_PATHS to stay decoupled from the React component graph. That lets the
	// two drift, so the coupling lives here instead.
	it("links every indexable page — no orphans", () => {
		for (const route of PRERENDER_ROUTES) {
			const url = route.path === "/" ? "https://sdkdue.test/" : `https://sdkdue.test${route.path}`;
			expect(txt, `llms.txt is missing prerendered page "${route.path}"`).toContain(`(${url})`);
		}
	});
});
