import { describe, expect, it } from "vitest";
import { SUPPORTED_LANGUAGES } from "./locales";
import {
	LANDING_LOCALES,
	localeUrl,
	LOGO_URL,
	normalizeOrigin,
	OG_IMAGE_URL,
	SITE_URL,
} from "./site";

describe("site constants", () => {
	it("exposes canonical site metadata", () => {
		// SITE_URL is env-driven (VITE_APP_URL); assert it is derived correctly
		// rather than a fixed domain, and carries no trailing slash.
		expect(SITE_URL).toBe(
			normalizeOrigin(import.meta.env.VITE_APP_URL as string | undefined),
		);
		expect(SITE_URL).not.toMatch(/\/$/);
		// PNG, not SVG — social platforms will not render an SVG og:image.
		expect(OG_IMAGE_URL).toBe(`${SITE_URL}/og-image.png`);
		expect(LOGO_URL).toBe(`${SITE_URL}/logo-512.png`);
		// The org logo must not be the wide social banner.
		expect(LOGO_URL).not.toBe(OG_IMAGE_URL);
	});

	it("derives landing locales from the supported languages", () => {
		expect(LANDING_LOCALES).toBe(SUPPORTED_LANGUAGES);
	});
});

describe("normalizeOrigin()", () => {
	it("passes a clean origin through unchanged", () => {
		expect(normalizeOrigin("https://app.example.com")).toBe(
			"https://app.example.com",
		);
	});

	it("strips trailing slashes", () => {
		expect(normalizeOrigin("https://app.example.com/")).toBe(
			"https://app.example.com",
		);
		expect(normalizeOrigin("https://app.example.com///")).toBe(
			"https://app.example.com",
		);
	});

	it("trims surrounding whitespace", () => {
		expect(normalizeOrigin("  https://ex.com/  ")).toBe("https://ex.com");
	});

	it("falls back to the default origin for empty or undefined input", () => {
		expect(normalizeOrigin("")).toBe("http://localhost:3620");
		expect(normalizeOrigin("   ")).toBe("http://localhost:3620");
		expect(normalizeOrigin(undefined)).toBe("http://localhost:3620");
	});
});

describe("localeUrl()", () => {
	it("returns the bare origin for English (default)", () => {
		expect(localeUrl("en")).toBe(`${SITE_URL}/`);
	});

	it("appends the ?lng= query for non-English locales", () => {
		expect(localeUrl("ar")).toBe(`${SITE_URL}/?lng=ar`);
		expect(localeUrl("fr")).toBe(`${SITE_URL}/?lng=fr`);
	});
});
