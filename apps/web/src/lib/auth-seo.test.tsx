import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

import { AUTH_PAGES, AUTH_ROBOTS, AuthPageHead, authPage } from "./auth-seo";

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("react-helmet-async", () => ({ Helmet: ({ children }: { children?: ReactNode }) => <>{children}</> }));

const auth = (lng: string) => JSON.parse(readFileSync(`public/locales/${lng}/auth.json`, "utf8"));

describe("sign-in page heads", () => {
	it("keeps the sign-in pages out of the index while crawlers may follow their links", () => {
		expect(AUTH_ROBOTS).toBe("noindex, follow");
		expect(AUTH_PAGES.map((page) => page.path)).toEqual(["/login", "/signup", "/forgot-password", "/reset-password"]);
	});

	it("matches a page with or without a trailing slash, and nothing else", () => {
		expect(authPage("/signup/")?.key).toBe("signup");
		expect(authPage("/login")?.key).toBe("login");
		expect(authPage("/invite/abc")).toBeUndefined();
		expect(authPage("/")).toBeUndefined();
	});

	it.each(AUTH_PAGES)("writes noindex, follow, a parameter-free canonical and the description for $path", (page) => {
		const { container } = render(<AuthPageHead pathname={`${page.path}/`} />);
		expect(container.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
		expect(container.querySelector('link[rel="canonical"]')).toHaveAttribute("href", `${SITE_URL}${page.path}`);
		expect(container.querySelector('meta[name="description"]')).toHaveAttribute("content", `auth:seo.${page.key}.description`);
	});

	it("renders nothing on a page that is not a sign-in page", () => {
		const { container } = render(<AuthPageHead pathname="/dashboard" />);
		expect(container).toBeEmptyDOMElement();
	});

	it.each(["en", "ar", "fr", "de", "es"])("gives every sign-in page a title and a description of the audited length in %s", (lng) => {
		const dictionary = auth(lng);
		const english = auth("en");
		for (const page of AUTH_PAGES) {
			const title = dictionary[page.key].title as string;
			const description = dictionary.seo[page.key].description as string;
			expect(title.trim()).not.toBe("");
			expect(description.length).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
			expect(description.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
			expect(description).toContain("SDKDue");
			expect(description).not.toMatch(/notification channels|monitor|uptime/i);
			if (lng !== "en") expect(description).not.toBe(english.seo[page.key].description);
		}
	});
});
