import { describe, expect, it } from "vitest";

import { buildRobots } from "./robots";

const groups = (txt: string) => txt.split(/\n\n+/).filter(block => /User-agent:/.test(block));

describe("buildRobots", () => {
	const txt = buildRobots("https://sdkdue.example");

	it("ends with the absolute sitemap on the deployment origin", () => {
		expect(txt.trim().split("\n").at(-1)).toBe("Sitemap: https://sdkdue.example/sitemap.xml");
	});

	it("disallows the app and the API in every group, including the named crawlers", () => {
		for (const group of groups(txt)) {
			for (const path of ["/dashboard", "/api/"]) expect(group, group.split("\n")[0]).toContain(`Disallow: ${path}`);
		}
		for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Googlebot"]) expect(txt).toContain(`User-agent: ${bot}`);
	});

	it("never blocks pages that rely on noindex, or the files pages need", () => {
		for (const path of ["/login", "/signup", "/forgot-password", "/reset-password", "/share", "/assets", "/locales", "/status"]) {
			expect(txt).not.toMatch(new RegExp(`^Disallow: ${path}`, "m"));
		}
	});

	it("blocks everything on a development origin", () => {
		expect(buildRobots("https://dev.sdkdue.example")).toMatch(/User-agent: \*\nDisallow: \//);
	});
});
