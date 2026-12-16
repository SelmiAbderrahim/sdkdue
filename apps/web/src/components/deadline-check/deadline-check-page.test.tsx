// The public deadline check: head and structure, the three-row cap, validation, answers from the real engine on the
// build-time snapshot, the empty-rule state and the hand-off into an account.
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HANDOFF_KEY } from "@/lib/public-rules/handoff";

import { DeadlineCheckPage } from "./deadline-check-page";

/** Choose a form factor in the shared (Radix) select with the keyboard, as a person can. */
function chooseFormFactor(value: string, index = 0) {
	fireEvent.keyDown(screen.getAllByLabelText("form.formFactor")[index]!, { key: "Enter" });
	fireEvent.keyDown(screen.getByRole("option", { name: `common:formFactor.${value}` }), { key: "Enter" });
}

const { state, account } = vi.hoisted(() => ({
	state: { empty: false },
	account: { signedIn: false, dashboard: "/dashboard" },
}));

/** Keys with their options, so assertions can see which value went where. */
function t(key: string, options?: Record<string, unknown>) {
	return options && Object.keys(options).length ? `${key}(${Object.entries(options).map(([name, value]) => `${name}=${String(value)}`).join(",")})` : key;
}
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t, i18n: { language: "en", resolvedLanguage: "en" } }) }));
vi.mock("react-helmet-async", () => ({ Helmet: ({ children }: { children?: ReactNode }) => <>{children}</> }));
vi.mock("@/components/public/public-layout", () => ({ PublicLayout: ({ hero, children }: { hero?: ReactNode; children?: ReactNode }) => <main>{hero}{children}</main> }));
vi.mock("@/components/public/masthead", () => ({ useAccountLinks: () => account }));
vi.mock("@/components/landing/primitives", () => ({ Container: ({ children }: { children?: ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/public-rules", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/public-rules")>();
	return {
		...actual,
		localToday: () => "2026-12-13",
		usePublicRules: () => (state.empty ? { rules: [], source: "live", checkedOn: null } : { rules: actual.SNAPSHOT_RULES, source: "snapshot", checkedOn: actual.rulesCheckedOn(actual.SNAPSHOT_RULES) }),
	};
});

const navigate = vi.fn();
const levelInputs = () => screen.getAllByLabelText("form.level") as HTMLInputElement[];
const typeLevel = (index: number, value: string) => fireEvent.change(levelInputs()[index]!, { target: { value } });
const results = () => document.querySelector<HTMLElement>("[data-results]")!;
function jsonLd(): Record<string, any>[] {
	return Array.from(document.querySelectorAll('script[type="application/ld+json"]')).flatMap((node) => (JSON.parse(node.textContent ?? "{}")["@graph"] as Record<string, any>[]) ?? []);
}

beforeEach(() => {
	vi.clearAllMocks();
	state.empty = false;
	account.signedIn = false;
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	window.sessionStorage.clear();
});

describe("DeadlineCheckPage head and structure", () => {
	it("has one h1, a self-canonical, breadcrumbs and no FAQ or Product", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		expect(document.querySelectorAll("h1")).toHaveLength(1);
		expect(document.querySelector("title")?.textContent).toBe("meta.title");
		expect(document.querySelector('meta[name="description"]')).toHaveAttribute("content", "meta.description");
		expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute("href", "http://localhost:3620/deadline-check");
		const graph = jsonLd();
		const crumbs = graph.find((node) => node["@type"] === "BreadcrumbList");
		expect(crumbs?.itemListElement.map((item: { name: string; item: string }) => [item.name, item.item])).toEqual([
			["breadcrumb.home", "http://localhost:3620/"],
			["breadcrumb.page", "http://localhost:3620/deadline-check"],
		]);
		expect(graph.find((node) => node["@type"] === "FAQPage")).toBeUndefined();
		expect(graph.find((node) => node["@type"] === "Product")).toBeUndefined();
	});

	it("starts with one empty row and a polite live results region, and shows when the rules were checked", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		expect(levelInputs()).toHaveLength(1);
		expect(results()).toHaveAttribute("aria-live", "polite");
		expect(results()).toHaveTextContent("results.empty");
		expect(document.querySelector("[data-checked-on]")?.textContent).toMatch(/^rules\.checkedOn\(date=.+2026\)$/);
		expect(screen.queryByRole("button", { name: "save.open" })).not.toBeInTheDocument();
		const sources = Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-sources] a"), (link) => link.href);
		expect(sources[0]).toBe("https://developer.android.com/google/play/requirements/target-sdk");
		expect(new Set(sources).size).toBe(sources.length);
	});

	it("offers five form factors with translated names", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		const trigger = screen.getByLabelText("form.formFactor");
		expect(trigger).toHaveTextContent("common:formFactor.phone_tablet");
		fireEvent.keyDown(trigger, { key: "Enter" });
		expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
			"common:formFactor.phone_tablet",
			"common:formFactor.wear_os",
			"common:formFactor.android_tv",
			"common:formFactor.automotive",
			"common:formFactor.xr",
		]);
	});
});

describe("rows", () => {
	it("holds at most three apps, and removing one brings Add back with focus", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		const add = screen.getByRole("button", { name: "form.add" });
		fireEvent.click(add);
		expect(document.activeElement).toBe(screen.getAllByLabelText("form.name")[1]);
		fireEvent.click(screen.getByRole("button", { name: "form.add" }));
		expect(levelInputs()).toHaveLength(3);
		expect(screen.queryByRole("button", { name: "form.add" })).not.toBeInTheDocument();
		expect(document.querySelector("[data-limit]")).toHaveTextContent("form.limit(count=3)");
		expect(screen.getAllByRole("group")).toHaveLength(3);
		fireEvent.click(screen.getByRole("button", { name: "form.removeLabel(index=2)" }));
		expect(levelInputs()).toHaveLength(2);
		expect(document.activeElement).toBe(screen.getByRole("button", { name: "form.add" }));
	});

	it("explains a level it cannot use, linked to the field, and shows no result for it", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		for (const bad of ["abc", "0", "100", "3.5"]) {
			typeLevel(0, bad);
			const input = levelInputs()[0]!;
			expect(input, bad).toHaveAttribute("aria-invalid", "true");
			const errorId = input.getAttribute("aria-describedby")!.split(" ").find((id) => id.endsWith("level-error"))!;
			expect(document.getElementById(errorId)).toHaveTextContent("form.levelError(min=1,max=99)");
			expect(results().querySelector("li")).toBeNull();
		}
		typeLevel(0, "36");
		expect(levelInputs()[0]).not.toHaveAttribute("aria-invalid");
		expect(results().querySelectorAll("li")).toHaveLength(1);
	});
});

describe("results from the engine", () => {
	it("answers each complete row with status, both levels, date, days and meaning", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		typeLevel(0, "34");
		const card = within(results().querySelector("li")!);
		expect(results().querySelector("[data-status]")).toHaveAttribute("data-status", "overdue");
		expect(card.getByText("results.level(level=36)")).toBeInTheDocument();
		expect(card.getByText("results.level(level=35)")).toBeInTheDocument();
		expect(card.getByText("results.inForceSince")).toBeInTheDocument();
		expect(card.getByText("common:deadline.daysPast(count=104)")).toBeInTheDocument();
		expect(card.getByText(/^results\.meaning\.overdue\(level=36,/)).toBeInTheDocument();
		expect(card.getByText("form.app(index=1)")).toBeInTheDocument();

		chooseFormFactor("wear_os");
		expect(results().querySelector("[data-status]")).toHaveAttribute("data-status", "update_blocked");

		fireEvent.change(screen.getByLabelText("form.name"), { target: { value: "Shop" } });
		typeLevel(0, "35");
		expect(results().querySelector("[data-status]")).toHaveAttribute("data-status", "compliant");
		expect(within(results()).getByText("Shop")).toBeInTheDocument();
		expect(within(results()).getByText("results.meaning.compliant(level=35,date=—)")).toBeInTheDocument();
		expect(results().querySelector("[data-days]")).toBeNull();
	});

	it("says the rules are being verified, with the sources, when the table is empty", () => {
		state.empty = true;
		render(<DeadlineCheckPage navigate={navigate} />);
		typeLevel(0, "34");
		expect(results().querySelector("[data-verifying]")).toHaveTextContent("rules.verifying");
		expect(results().querySelector("li")).toBeNull();
		expect(document.querySelector("[data-checked-on]")).toBeNull();
		expect(Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-sources] a"), (link) => link.href)).toEqual([
			"https://developer.android.com/google/play/requirements/target-sdk",
			"https://support.google.com/googleplay/android-developer/answer/11926878",
			"https://support.google.com/googleplay/android-developer/answer/16561298",
		]);
		expect(screen.queryByRole("button", { name: "save.open" })).not.toBeInTheDocument();
	});
});

describe("save to a free account", () => {
	function openSave() {
		typeLevel(0, "34");
		const open = screen.getByRole("button", { name: "save.open" });
		fireEvent.click(open);
		return screen.getByLabelText("save.packageName(app=Shop)") as HTMLInputElement;
	}

	it("asks for a valid, distinct package name per app before keeping anything", () => {
		render(<DeadlineCheckPage navigate={navigate} />);
		fireEvent.change(screen.getByLabelText("form.name"), { target: { value: "Shop" } });
		const field = openSave();
		const submit = screen.getByRole("button", { name: "save.continueSignup" });
		fireEvent.click(submit);
		expect(field).toHaveAttribute("aria-invalid", "true");
		expect(screen.getByText("save.packageError.required")).toBeInTheDocument();
		expect(document.activeElement).toBe(field);
		fireEvent.change(field, { target: { value: "shop" } });
		fireEvent.click(submit);
		expect(screen.getByText("save.packageError.format")).toBeInTheDocument();
		expect(window.sessionStorage.getItem(HANDOFF_KEY)).toBeNull();
		expect(navigate).not.toHaveBeenCalled();
	});

	it("keeps the apps in sessionStorage, never in the URL and goes to sign-up", () => {
		const before = window.location.href;
		render(<DeadlineCheckPage navigate={navigate} />);
		fireEvent.change(screen.getByLabelText("form.name"), { target: { value: "Shop" } });
		const field = openSave();
		fireEvent.change(field, { target: { value: " com.example.shop " } });
		fireEvent.click(screen.getByRole("button", { name: "save.continueSignup" }));
		const stored = JSON.parse(window.sessionStorage.getItem(HANDOFF_KEY)!);
		expect(stored).toMatchObject({ v: 1, apps: [{ title: "Shop", packageName: "com.example.shop", formFactor: "phone_tablet", targetSdk: 34 }] });
		expect(navigate).toHaveBeenCalledWith("/signup");
		expect(window.location.href).toBe(before);
		expect(String(navigate.mock.calls[0]![0])).not.toMatch(/shop|34|\?/);
	});

	it("goes to the dashboard for a signed-in visitor, and refuses the same package twice", () => {
		account.signedIn = true;
		render(<DeadlineCheckPage navigate={navigate} />);
		fireEvent.change(screen.getByLabelText("form.name"), { target: { value: "Shop" } });
		fireEvent.click(screen.getByRole("button", { name: "form.add" }));
		typeLevel(1, "35");
		const field = openSave();
		const second = screen.getByLabelText("save.packageName(app=form.app(index=2))") as HTMLInputElement;
		fireEvent.change(field, { target: { value: "com.example.shop" } });
		fireEvent.change(second, { target: { value: "com.example.shop" } });
		const submit = screen.getByRole("button", { name: "save.continueDashboard" });
		fireEvent.click(submit);
		expect(screen.getByText("save.packageError.duplicate")).toBeInTheDocument();
		fireEvent.change(second, { target: { value: "com.example.watch" } });
		fireEvent.click(submit);
		expect(JSON.parse(window.sessionStorage.getItem(HANDOFF_KEY)!).apps.map((app: { title: string }) => app.title)).toEqual(["Shop", "com.example.watch"]);
		expect(navigate).toHaveBeenCalledWith("/dashboard");
	});
});
