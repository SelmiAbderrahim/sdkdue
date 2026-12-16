import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { resetGuideBridge, setGuideBusy, requestGuidePicker, useHideGuideLauncher } from "@/lib/guide/bridge";
import { GUIDE_PENDING_KEY } from "@/lib/guide/launcher-storage";

const navigate = vi.fn();
const ids = vi.hoisted(() => ["add-an-item"]);
vi.mock("@sdkdue/db/guide-ids", async (original) => (await import("@/test/guide-fixtures/ids")).mockGuideIds(await original<object>(), ids));
const preferences: { data?: { guideLauncher: boolean; guidesCompleted?: string[] } } = {};
vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
const completeGuide = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/engagement/useEngagement", () => ({ useAccountPreferences: () => preferences, useCompleteGuide: () => ({ mutate: completeGuide }) }));
// The fixture guide finishes on the import signal (the product map is held equal to the guides in catalogue.test.ts).
vi.mock("@/lib/guide/final-signals", () => ({ guidesFinishedBy: (signal: string) => (signal === "import-applied" ? ["add-an-item"] : []) }));
const warmGuideWords = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("./guide-host", () => ({ default: () => <div data-testid="guide-host" />, warmGuideWords }));

const { GuideMount } = await import("./guide-mount");

const mount = (props: Partial<Parameters<typeof GuideMount>[0]> = {}) =>
	render(<GuideMount userId="u1" pathname="/dashboard" search={{}} {...props} />);
const launcher = () => document.querySelector("[data-guide-launcher]");

beforeEach(() => {
	localStorage.clear();
	sessionStorage.clear();
	preferences.data = { guideLauncher: true };
	navigate.mockReset();
	completeGuide.mockReset();
});
afterEach(() => {
	cleanup();
	resetGuideBridge();
});

describe("the Guide me button", () => {
	it("is a 44 px dialog opener named in full, and keeps its zone at the page's end", () => {
		mount();
		const button = screen.getByRole("button", { name: "guideLauncher.open" });
		expect(button).toHaveAttribute("aria-haspopup", "dialog");
		expect(button.className).toMatch(/h-11/);
		expect(button.className).toMatch(/end-4/);
		expect(button.className).not.toMatch(/animate-|rounded-full|shadow-(md|lg)/);
		expect(document.documentElement).toHaveAttribute("data-guide-launcher-zone");
	});

	it("is not drawn with the preference off, on a hidden route, or while a guide runs", () => {
		preferences.data = { guideLauncher: false };
		mount();
		expect(launcher()).toBeNull();
		expect(document.documentElement).not.toHaveAttribute("data-guide-launcher-zone");
		cleanup();
		preferences.data = { guideLauncher: true };
		// Help has its own entry point: no second button there or on its pages.
		for (const pathname of ["/dashboard/help", "/dashboard/help/channels"]) {
			mount({ pathname });
			expect(launcher(), pathname).toBeNull();
			cleanup();
		}
		mount();
		expect(launcher()).not.toBeNull();
		act(() => setGuideBusy(true));
		expect(launcher()).toBeNull();
		// The zone stays while a guide runs, so the page does not move under it.
		expect(document.documentElement).toHaveAttribute("data-guide-launcher-zone");
	});

	it("is not drawn while the registry holds no live guide", () => {
		ids.length = 0;
		mount();
		expect(launcher()).toBeNull();
		expect(document.documentElement).not.toHaveAttribute("data-guide-launcher-zone");
		ids.push("add-an-item");
	});

	it("steps aside while a bulk selection's toolbar is on screen, and comes back when it clears", () => {
		function Selection({ active }: { active: boolean }) { useHideGuideLauncher(active); return null; }
		const { rerender } = render(<><GuideMount userId="u1" pathname="/dashboard" search={{}} /><Selection active={false} /></>);
		expect(launcher()).not.toBeNull();
		rerender(<><GuideMount userId="u1" pathname="/dashboard" search={{}} /><Selection active /></>);
		expect(launcher()).toBeNull();
		rerender(<><GuideMount userId="u1" pathname="/dashboard" search={{}} /><Selection active={false} /></>);
		expect(launcher()).not.toBeNull();
	});

	it("falls back to this device's copy of the preference before the account's arrives", () => {
		preferences.data = undefined;
		localStorage.setItem("sdkdue:guide:u1:prefs", JSON.stringify({ launcher: false, completed: [] }));
		mount();
		expect(launcher()).toBeNull();
	});
});

describe("loading the guide", () => {
	it("loads nothing until something asks for a guide", async () => {
		mount();
		expect(screen.queryByTestId("guide-host")).toBeNull();
		act(() => requestGuidePicker());
		expect(await screen.findByTestId("guide-host")).toBeInTheDocument();
	});

	it("keeps a deep link's guide for the visit, takes it out of the address and loads the guide", async () => {
		mount({ search: { guide: "add-an-item", panel: "settings" } });
		await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/dashboard", search: { panel: "settings" }, replace: true, resetScroll: false }));
		expect(sessionStorage.getItem(GUIDE_PENDING_KEY)).toBe(JSON.stringify("add-an-item"));
		expect(await screen.findByTestId("guide-host")).toBeInTheDocument();
	});

	it("ignores a link value that is not shaped like a guide id", () => {
		mount({ search: { guide: "../../x" } });
		expect(navigate).not.toHaveBeenCalled();
		expect(sessionStorage.getItem(GUIDE_PENDING_KEY)).toBeNull();
	});
});

describe("the picker's warm-up", () => {
	it("starts loading the picker's chunk and words on pointer-over and focus, without drawing the guide", async () => {
		mount();
		const button = launcher() as HTMLButtonElement;
		fireEvent.pointerEnter(button);
		await waitFor(() => expect(warmGuideWords).toHaveBeenCalled());
		expect(screen.queryByTestId("guide-host")).toBeNull();
		warmGuideWords.mockClear();
		act(() => button.focus());
		await waitFor(() => expect(warmGuideWords).toHaveBeenCalled());
	});
});

describe("a guide finished outside the tour", () => {
	it("is recorded complete and its in-progress place cleared when its last signal comes while it is not running", async () => {
		const { writeGuideStopped, readGuideStopped } = await import("@/lib/guide/storage");
		const { guideDid } = await import("@/lib/guide/entry");
		writeGuideStopped("u1", "add-an-item" as never, 3);
		mount();
		guideDid("import-applied");
		await waitFor(() => expect(completeGuide).toHaveBeenCalledWith("add-an-item"));
		expect(readGuideStopped("u1")).toEqual({});
	});

	it("records nothing for a guide never started, another signal, or the guide that runs", async () => {
		const { writeGuideRun, writeGuideStopped } = await import("@/lib/guide/storage");
		const { guideDid } = await import("@/lib/guide/entry");
		mount();
		guideDid("import-applied");
		guideDid("listing-created");
		writeGuideStopped("u1", "add-an-item" as never, 2);
		writeGuideRun("u1", { guide: "add-an-item" as never, step: 2, source: "picker" });
		guideDid("import-applied");
		await new Promise((done) => setTimeout(done, 20));
		expect(completeGuide).not.toHaveBeenCalled();
	});
});
