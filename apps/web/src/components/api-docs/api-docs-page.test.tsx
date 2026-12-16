import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { SITE_URL } from "@/lib/site";

import { DEADLINE_STATUSES, FORM_FACTORS, TARGET_SOURCES } from "@sdkdue/db/listing-constants";
import type { ExampleContext } from "@sdkdue/db/api-examples";

import { API_DOC_SECTION_IDS, API_ROUTES, API_V1_BASE, LISTING_FIELDS, TARGET_FIELDS, apiErrorExample, ciSnippet, routeExample } from "./api-reference";
import { ApiDocsPage } from "./api-docs-page";

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, params, ...rest }: { children?: React.ReactNode; to: string; params?: unknown }) => {
		void params;
		return <a href={to} {...rest}>{children}</a>;
	},
}));

// A test rule set (example.com source): the samples take their levels and dates from it.
const RULE = { policyRuleId: "rule-1", version: 2, cycle: "2026", formFactor: "phone_tablet" as const, newUpdateMinApi: 30, existingMinApi: 29, effectiveDate: "2026-01-10", extensionUntil: "2026-06-30", state: "published" as const, sourceUrl: "https://example.com/rules", checkedAt: "2026-01-02", note: null };
const rules = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/hooks/portfolio/usePortfolio", () => ({ usePolicyRules: () => rules }));
vi.mock("@/components/account-timezone", () => ({ useAccountTimezone: () => "UTC" }));
const ERROR_SAMPLE = apiErrorExample({ message: "docs.errors.sample.message", field: "docs.errors.sample.field" });
const routeSample = (id: string) => routeExample(API_ROUTES.find((route) => route.id === id)!, { today: new Date().toISOString().slice(0, 10), rules: [RULE] });

const writeText = vi.fn();
const scrollIntoView = vi.fn();
/** `matches` for every media query (true = 640 px and wider). */
function setWide(wide: boolean) {
	window.matchMedia = ((query: string) => ({ matches: wide, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
}
beforeEach(() => {
	vi.clearAllMocks();
	rules.data = [RULE];
	Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
	Element.prototype.scrollIntoView = scrollIntoView;
	window.history.replaceState(null, "", "/dashboard/api-docs");
	writeText.mockResolvedValue(undefined);
});
afterEach(() => {
	Reflect.deleteProperty(window, "matchMedia");
});

describe("api reference", () => {
	it("builds the base URL from the site URL, never a hard-coded host", () => {
		expect(API_V1_BASE).toBe(`${SITE_URL}/api/v1`);
	});

	it("pushes targetSdk and versionCode to the real target route with a placeholder key", () => {
		const snippet = ciSnippet("https://example.test/api/v1");
		expect(snippet).toContain("-X PUT");
		expect(snippet).toContain('"https://example.test/api/v1/listings/$PACKAGE_NAME/targets/phone_tablet"');
		expect(snippet).toContain('-H "Authorization: Bearer $SDKDUE_API_KEY"');
		expect(snippet).toContain('-H "Content-Type: application/json"');
		expect(snippet).toContain('\\"targetSdk\\": $TARGET_SDK');
		expect(snippet).toContain('\\"versionCode\\": $VERSION_CODE');
		expect(snippet).not.toMatch(/sdk_[A-Za-z0-9]/);
		expect(API_ROUTES.find((route) => route.id === "target")).toMatchObject({ method: "PUT", path: "/listings/{packageName}/targets/{formFactor}", access: "full" });
	});

	it("gives every route and the error a valid JSON sample in the server's shape, with the rule set's values", () => {
		const today = "2026-12-14";
		const keys = (value: unknown): string[] => (value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : []);
		for (const context of [{ today, rules: [RULE] }, { today, rules: [] }] satisfies ExampleContext[]) {
			for (const route of API_ROUTES) {
				const sample = routeExample(route, context);
				expect(() => JSON.parse(sample)).not.toThrow();
				expect(sample).not.toMatch(/Listing\b|\.\.\./);
			}
			const listing = JSON.parse(routeExample(API_ROUTES.find((route) => route.id === "listing")!, context)).data;
			// The documented fields are exactly the sample's, in the API's order.
			expect(keys(listing)).toEqual([...LISTING_FIELDS]);
			expect(keys(listing.targets[0])).toEqual([...TARGET_FIELDS]);
		}
		// With a published rule the levels, date and rule come from it and the status from the engine.
		const target = JSON.parse(routeExample(API_ROUTES.find((route) => route.id === "listing")!, { today, rules: [RULE] })).data.targets[0];
		expect(target).toMatchObject({ targetSdk: RULE.newUpdateMinApi - 1, requiredSdk: RULE.newUpdateMinApi, existingMinSdk: RULE.existingMinApi, governingDate: RULE.effectiveDate, status: "update_blocked", rule: { cycle: RULE.cycle, version: RULE.version } });
		// Without one, the API's nulls.
		const bare = JSON.parse(routeExample(API_ROUTES.find((route) => route.id === "listing")!, { today, rules: [] })).data.targets[0];
		expect(bare).toMatchObject({ targetSdk: null, requiredSdk: null, existingMinSdk: null, governingDate: null, rule: null });
		expect(JSON.parse(routeExample(API_ROUTES.find((route) => route.id === "policyRules")!, { today, rules: [RULE] })).data[0]).not.toHaveProperty("policyRuleId");
		expect(JSON.parse(ERROR_SAMPLE)).toEqual({ error: { code: "validation_error", message: "docs.errors.sample.message", details: [{ field: "targetSdk", message: "docs.errors.sample.field" }] } });
	});

	it("describes exactly the routes the server mounts under /api/v1", () => {
		expect(API_ROUTES.map((route) => `${route.method} ${route.path}`)).toEqual([
			"GET /ping",
			"GET /listings",
			"GET /listings/{packageName}",
			"PUT /listings/{packageName}/targets/{formFactor}",
			"GET /policy-rules",
			"GET /register",
		]);
	});
});

describe("ApiDocsPage", () => {
	it("shows the base URL, the auth header, every route and the CI snippet", () => {
		render(<ApiDocsPage />);
		expect(screen.getByRole("heading", { level: 1, name: "docs.title" })).toBeInTheDocument();
		expect(document.title).toBe("docs.title | SDKDue");
		expect(document.querySelector("[data-api-base]")).toHaveTextContent(API_V1_BASE);
		expect(screen.getByText("Authorization: Bearer $SDKDUE_API_KEY")).toHaveAttribute("dir", "ltr");
		for (const route of API_ROUTES) expect(document.querySelector(`[data-api-route="${route.id}"]`)).toHaveTextContent(route.path);
		const target = document.querySelector('[data-api-route="target"]') as HTMLElement;
		expect(within(target).getByText("targetSdk")).toBeInTheDocument();
		expect(within(target).getByText("docs.access.full")).toBeInTheDocument();
		const code = document.querySelector("[data-code-block] pre") as HTMLElement;
		expect(code).toHaveAttribute("dir", "ltr");
		expect(code).toHaveClass("data");
		expect(code.textContent).toBe(ciSnippet());
		expect(screen.getByRole("link", { name: "docs.keysLink" })).toHaveAttribute("href", "/dashboard/api-keys");
		expect(document.querySelector('[data-help-link="ci"]')).not.toBeNull();
		expect(screen.getByText("validation_error")).toBeInTheDocument();
	});

	it("copies the snippet and says so", async () => {
		render(<ApiDocsPage />);
		fireEvent.click(screen.getByRole("button", { name: "copyValue.copy: docs.ci.snippetLabel" }));
		await waitFor(() => expect(writeText).toHaveBeenCalledWith(ciSnippet()));
		expect(await screen.findByRole("button", { name: "copyValue.copy: docs.ci.snippetLabel" })).toHaveTextContent("copyValue.copied");
	});

	it("says when the copy failed", async () => {
		writeText.mockRejectedValueOnce(new Error("denied"));
		render(<ApiDocsPage />);
		fireEvent.click(screen.getByRole("button", { name: "copyValue.copy: docs.ci.snippetLabel" }));
		expect(await screen.findByText("copyValue.failed")).toBeInTheDocument();
	});

	it("links the API keys page from the header", () => {
		render(<ApiDocsPage />);
		expect(screen.getByRole("link", { name: "docs.keysLink" })).toHaveAttribute("href", "/dashboard/api-keys");
	});
});

describe("ApiDocsPage navigation and layout", () => {
	it("lists every section in the table of contents and the jump menu, each with an anchor link", () => {
		render(<ApiDocsPage />);
		const toc = screen.getByRole("navigation", { name: "docs.toc.heading" });
		const hrefs = within(toc).getAllByRole("link").map((link) => link.getAttribute("href"));
		expect(hrefs).toEqual(API_DOC_SECTION_IDS.map((id) => `#${id}`));
		for (const id of API_DOC_SECTION_IDS) {
			const section = document.getElementById(id) as HTMLElement;
			expect(section, id).not.toBeNull();
			expect(section.querySelector("[data-section-heading]")).toHaveAttribute("tabindex", "-1");
			expect(document.querySelector(`[data-section-anchor="${id}"]`)).toHaveAttribute("href", `#${id}`);
		}
		expect(screen.getByLabelText("docs.toc.jump")).toBeInTheDocument();
	});

	it("jumps to a section: scrolls it in, focuses its heading and puts its hash in the address without a new entry", () => {
		render(<ApiDocsPage />);
		const length = window.history.length;
		fireEvent.click(within(screen.getByRole("navigation", { name: "docs.toc.heading" })).getByRole("link", { name: "docs.errors.heading" }));
		expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
		expect(document.activeElement).toHaveAttribute("id", "api-errors-heading");
		expect(window.location.hash).toBe("#errors");
		expect(window.history.length).toBe(length);
		fireEvent.click(document.querySelector('[data-section-anchor="route-target"]') as HTMLElement);
		expect(document.activeElement).toHaveAttribute("id", "api-route-target");
		expect(window.location.hash).toBe("#route-target");
	});

	it("opens at the section an address names, and ignores an unknown hash", () => {
		window.history.replaceState(null, "", "/dashboard/api-docs#listing-fields");
		const { unmount } = render(<ApiDocsPage />);
		expect(scrollIntoView).toHaveBeenCalledTimes(1);
		expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById("listing-fields"));
		unmount();
		scrollIntoView.mockClear();
		window.history.replaceState(null, "", "/dashboard/api-docs#nowhere");
		render(<ApiDocsPage />);
		expect(scrollIntoView).not.toHaveBeenCalled();
	});

	it("has a Copy button for the base URL, the Authorization header and every response", async () => {
		render(<ApiDocsPage />);
		fireEvent.click(screen.getByRole("button", { name: "copyValue.copy: docs.base.baseUrl" }));
		await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(API_V1_BASE));
		fireEvent.click(screen.getByRole("button", { name: "copyValue.copy: docs.base.authLabel" }));
		await waitFor(() => expect(writeText).toHaveBeenLastCalledWith("Authorization: Bearer $SDKDUE_API_KEY"));
		for (const route of API_ROUTES) {
			const button = screen.getByRole("button", { name: `copyValue.copy: docs.response: ${route.method} ${route.path}` });
			fireEvent.click(button);
			await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(routeSample(route.id)));
		}
		fireEvent.click(screen.getByRole("button", { name: "copyValue.copy: docs.errors.shapeLabel" }));
		await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(ERROR_SAMPLE));
	});

	it("shows the error body as its own code block, not inside the paragraph", () => {
		render(<ApiDocsPage />);
		const errors = document.getElementById("errors") as HTMLElement;
		expect(within(errors).getByText("docs.errors.body").querySelector("code")).toBeNull();
		const block = within(errors).getByRole("figure");
		expect(block.querySelector("pre")).toHaveAttribute("dir", "ltr");
		expect(block.querySelector("pre")?.textContent).toBe(ERROR_SAMPLE);
	});

	it("uses tables from 640 px and stacked definition lists below", () => {
		setWide(true);
		const { unmount } = render(<ApiDocsPage />);
		expect(document.querySelectorAll("[data-api-stack]")).toHaveLength(0);
		expect(within(document.querySelector('[data-api-route="target"]') as HTMLElement).getByRole("table")).toBeInTheDocument();
		expect(within(document.getElementById("errors") as HTMLElement).getByRole("table")).toBeInTheDocument();
		unmount();
		setWide(false);
		render(<ApiDocsPage />);
		expect(document.querySelectorAll("table")).toHaveLength(0);
		const params = document.querySelector('[data-api-route="target"] [data-api-stack="params"]') as HTMLElement;
		expect(params.tagName).toBe("DL");
		expect(within(params).getByText("targetSdk").closest("dt")).not.toBeNull();
		// "Required" is a badge beside the name, never glued to the description.
		expect(within(params).getAllByText("docs.requiredBadge")).toHaveLength(3);
		for (const badge of params.querySelectorAll("[data-required]")) expect(badge.closest("dt")).not.toBeNull();
		expect(within(params).getByText("docs.params.packageName").closest("dd")).toHaveTextContent(/^docs\.params\.packageName$/);
		expect(document.querySelectorAll('[data-api-stack="fields"] dl')).toHaveLength(2);
		expect(within(document.querySelector('[data-api-stack="errors"]') as HTMLElement).getByText("validation_error").closest("dt")).toHaveTextContent("422");
	});

	it("renders each accepted value as its own left-to-right code chip", () => {
		render(<ApiDocsPage />);
		const ci = document.querySelector("[data-ci-push] [data-value-chips]") as HTMLElement;
		expect([...ci.querySelectorAll("li code")].map((code) => code.textContent)).toEqual([...FORM_FACTORS]);
		expect(ci).toHaveAccessibleName(/^docs.ci.formFactor/);
		const chips = [...document.querySelectorAll("[data-value-chips]")].map((list) => [...list.querySelectorAll("code")].map((code) => code.textContent));
		expect(chips).toContainEqual([...TARGET_SOURCES]);
		// The status and form factor parameters list their values.
		const listings = document.querySelector('[data-api-route="listings"]') as HTMLElement;
		const paramChips = [...listings.querySelectorAll("[data-value-chips]")].map((list) => [...list.querySelectorAll("code")].map((code) => code.textContent));
		expect(paramChips).toEqual([[...DEADLINE_STATUSES], [...FORM_FACTORS]]);
		for (const code of document.querySelectorAll("[data-value-chips] code")) expect(code).toHaveAttribute("dir", "ltr");
	});
});
