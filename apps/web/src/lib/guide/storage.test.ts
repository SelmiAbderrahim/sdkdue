import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE_PENDING_KEY, clearGuideStorage, guideIsPending, guideRunIsStored, guideStorageKey, keepGuideSavedPrefs, keepPendingGuide, readGuideLauncherShown } from "./launcher-storage";
import { GUIDE_DEFAULT_PREFS, readGuidePrefs, readGuideRun, readGuideStopped, readGuideStoppedAddresses, takePendingGuide, writeGuidePrefs, writeGuideRun, writeGuideStopped } from "./storage";
import { fixtureId } from "@/test/guide-fixtures/ids";

vi.mock("@sdkdue/db/guide-ids", async (original) => (await import("@/test/guide-fixtures/ids")).mockGuideIds(await original<object>()));

const USER = "user-1";
const OTHER = "user-2";

afterEach(() => {
	localStorage.clear();
	sessionStorage.clear();
});

describe("the live guide's device storage", () => {
	it("keeps the run, a stopped place, the preferences and a pending link, per account", () => {
		writeGuideRun(USER, { guide: fixtureId("add-an-item"), step: 3, source: "picker" });
		writeGuideStopped(USER, fixtureId("connect-a-channel"), 2);
		writeGuidePrefs(USER, { launcher: false, completed: [fixtureId("add-an-item")] });
		keepPendingGuide("add-an-item");
		expect(readGuideRun(USER)).toEqual({ guide: "add-an-item", step: 3, source: "picker" });
		expect(readGuideRun(OTHER)).toBeNull();
		expect(guideRunIsStored(USER)).toBe(true);
		expect(guideRunIsStored(OTHER)).toBe(false);
		expect(readGuideStopped(USER)).toEqual({ "connect-a-channel": 2 });
		expect(readGuidePrefs(USER)).toEqual({ launcher: false, completed: ["add-an-item"] });
		expect(readGuideLauncherShown(USER)).toBe(false);
		expect(readGuideLauncherShown(OTHER)).toBe(true);
		expect(guideIsPending()).toBe(true);
		expect(takePendingGuide()).toBe("add-an-item");
		expect(takePendingGuide()).toBeNull();
		writeGuideRun(USER, null);
		writeGuideStopped(USER, fixtureId("connect-a-channel"), null);
		expect(readGuideRun(USER)).toBeNull();
		expect(readGuideStopped(USER)).toEqual({});
		expect(localStorage.getItem(guideStorageKey(USER, "stopped"))).toBeNull();
	});

	it("keeps only dashboard addresses with panel and tab", () => {
		writeGuideRun(USER, { guide: fixtureId("add-an-item"), step: 3, source: "picker", addresses: { 1: "/dashboard?panel=templates", 3: "/dashboard/items/m1?tab=alerts", 4: "/dashboard?q=secret", 5: "//evil.test" } });
		expect(readGuideRun(USER)?.addresses).toEqual({ 1: "/dashboard?panel=templates", 3: "/dashboard/items/m1?tab=alerts" });
		writeGuideStopped(USER, fixtureId("add-an-item"), 3, { 3: "/dashboard/items/m1" });
		expect(readGuideStoppedAddresses(USER, fixtureId("add-an-item"))).toEqual({ 3: "/dashboard/items/m1" });
	});

	it("ignores malformed values, unknown ids and refused storage", () => {
		localStorage.setItem(guideStorageKey(USER, "run"), "{not json");
		expect(readGuideRun(USER)).toBeNull();
		localStorage.setItem(guideStorageKey(USER, "run"), JSON.stringify({ guide: "unknown-guide", step: 1 }));
		expect(readGuideRun(USER)).toBeNull();
		localStorage.setItem(guideStorageKey(USER, "run"), JSON.stringify({ guide: "add-an-item", step: 9999 }));
		expect(readGuideRun(USER)).toBeNull();
		localStorage.setItem(guideStorageKey(USER, "run"), JSON.stringify({ guide: "add-an-item", step: 1, source: "elsewhere" }));
		expect(readGuideRun(USER)).toEqual({ guide: "add-an-item", step: 1, source: "resume" });
		localStorage.setItem(guideStorageKey(USER, "prefs"), JSON.stringify({ launcher: "no", completed: ["gone", "add-an-item", 4] }));
		expect(readGuidePrefs(USER)).toEqual({ launcher: true, completed: ["add-an-item"] });
		localStorage.setItem(guideStorageKey(USER, "prefs"), "[]");
		expect(readGuidePrefs(USER)).toEqual(GUIDE_DEFAULT_PREFS);
		sessionStorage.setItem(GUIDE_PENDING_KEY, JSON.stringify("create-your-account"));
		expect(takePendingGuide()).toBeNull();
		keepPendingGuide("../dashboard");
		expect(guideIsPending()).toBe(false);
	});

	it("clears one guide's in-progress place and keeps the others (a guide finished outside the tour)", () => {
		writeGuideStopped("u1", fixtureId("add-an-item"), 3);
		writeGuideStopped("u1", fixtureId("read-an-item"), 1);
		writeGuideStopped("u1", fixtureId("add-an-item"), null);
		expect(readGuideStopped("u1")).toEqual({ [fixtureId("read-an-item")]: 1 });
		writeGuideStopped("u1", fixtureId("read-an-item"), null);
		expect(readGuideStopped("u1")).toEqual({});
	});

	it("writes ids, steps and dashboard paths only", () => {
		keepGuideSavedPrefs(USER, true, ["add-an-item", { name: "My shop" }]);
		writeGuideRun(USER, { guide: fixtureId("add-an-item"), step: 2, source: "deep_link", addresses: { 2: "/dashboard/items/m1?tab=history" } });
		const stored = Object.keys(localStorage).map((key) => `${key}=${localStorage.getItem(key)}`).join("\n");
		expect(stored).not.toMatch(/My shop|https?:/);
		expect(Object.keys(localStorage).every((key) => key.startsWith(`sdkdue:guide:${USER}:`))).toBe(true);
	});

	it("clears every account's records and the pending link on sign-out, and nothing else", () => {
		writeGuideRun(USER, { guide: fixtureId("add-an-item"), step: 1, source: "picker" });
		writeGuidePrefs(OTHER, { launcher: false, completed: [] });
		keepPendingGuide("add-an-item");
		localStorage.setItem("sdkdue:graph-labels", "1");
		clearGuideStorage();
		expect(Object.keys(localStorage)).toEqual(["sdkdue:graph-labels"]);
		expect(guideIsPending()).toBe(false);
	});
});
