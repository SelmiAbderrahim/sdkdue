// @vitest-environment node
/** The SEO gate's inputs (scripts/seo-audit.config.json) stay in sync with the app. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { AUTH_PAGES, AUTH_ROBOTS } from "@/lib/auth-seo";
import { DISALLOW } from "./robots";

const { PRERENDER_ROUTES } = await import("./routes");

const config = JSON.parse(readFileSync(path.resolve(process.cwd(), "../../scripts/seo-audit.config.json"), "utf8")) as {
	legacyRedirects: Record<string, string>; indexablePages: string[]; noindexPages: { path: string; robots: string }[]; robotsDisallow: string[];
};

describe("seo-audit.config.json", () => {
	it("probes no legacy redirect: there is none to keep", () => {
		expect(config.legacyRedirects).toEqual({});
	});

	it("lists exactly the prerendered public pages", () => {
		expect([...config.indexablePages].sort()).toEqual(PRERENDER_ROUTES.map(route => route.path).sort());
	});

	it("checks every sign-in page as noindex, follow", () => {
		for (const page of AUTH_PAGES) expect(config.noindexPages).toContainEqual(expect.objectContaining({ path: page.path, robots: AUTH_ROBOTS }));
	});

	it("expects robots.txt to disallow what buildRobots disallows", () => {
		for (const prefix of DISALLOW) expect(config.robotsDisallow.some(probe => probe.startsWith(prefix.replace(/\/$/, ""))), prefix).toBe(true);
	});
});
