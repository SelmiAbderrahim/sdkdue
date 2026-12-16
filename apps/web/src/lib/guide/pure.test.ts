import { describe, expect, it, vi } from "vitest";
import { GUIDE_QUERY_PARAM, GUIDE_START_SOURCES, GUIDE_TOPIC_IDS, GUIDE_TOPICS_WITHOUT_LIVE_GUIDE, LIVE_GUIDE_IDS, hasGuideIdShape, isLiveGuideId } from "@sdkdue/db/guide-ids";
import { GUIDE_ATTRIBUTE, GUIDE_LINK_PARAM, guideDid, guideLinkValue, guideNavTarget, guideTarget, listenToGuideSignals } from "./entry";
import { guideAddressIsSafe, guideAddressOf, guideRouteIsAddress, guideRouteIsValid, guideRouteMatches } from "./location";
import { liveGuideIssues, liveGuideStepButtons, liveGuideTargetNameIssues } from "./rules";
import { LIVE_GUIDE_TARGETS, liveGuideSelector } from "./targets";
import { firstControl, guidePlainText, guideUiKeys, parseGuideText } from "./text";
import type { LiveGuide, LiveGuideStep } from "./types";
import { FIXTURE_GUIDES } from "@/test/guide-fixtures/guides";
import { target } from "@/test/guide-fixtures/targets";
import { fixtureId } from "@/test/guide-fixtures/ids";

vi.mock("@/lib/guide/targets", async (original) => (await import("@/test/guide-fixtures/targets")).mockTargets(await original()));

const loc = (pathname: string, panel: string | null = null, tab: string | null = null) => ({ pathname, panel, tab });

describe("guide ids", () => {
	it("lists every topic once, and every live guide is a topic", () => {
		expect(new Set(GUIDE_TOPIC_IDS).size).toBe(GUIDE_TOPIC_IDS.length);
		for (const id of LIVE_GUIDE_IDS) expect(GUIDE_TOPIC_IDS).toContain(id);
	});

	it("gives every topic either a live guide or a reason, never both", () => {
		for (const id of GUIDE_TOPIC_IDS) {
			const without = Object.prototype.hasOwnProperty.call(GUIDE_TOPICS_WITHOUT_LIVE_GUIDE, id);
			expect(without !== (LIVE_GUIDE_IDS as readonly string[]).includes(id), id).toBe(true);
		}
	});

	it("keeps the link parameter and the start sources closed", () => {
		expect(GUIDE_LINK_PARAM).toBe(GUIDE_QUERY_PARAM);
		expect(GUIDE_START_SOURCES).toEqual(["picker", "suggestion", "checklist", "search", "deep_link", "next", "resume", "help"]);
		expect(isLiveGuideId("not-a-guide")).toBe(false);
		expect(hasGuideIdShape("add-an-item")).toBe(true);
		expect(hasGuideIdShape("x".repeat(81))).toBe(false);
	});
});

describe("the entry helpers", () => {
	it("write the typed attribute", () => {
		expect(guideTarget("api-keys.create")).toEqual({ [GUIDE_ATTRIBUTE]: "api-keys.create" });
		expect(guideNavTarget("channels")).toEqual({ "data-guide": "nav.channels" });
		expect(liveGuideSelector("api-keys.create")).toBe('[data-guide="api-keys.create"]');
	});

	it("keep a link value by its shape only", () => {
		expect(guideLinkValue("add-an-item")).toBe("add-an-item");
		for (const bad of ["/dashboard", "https://x.test", "Add", "a--b", "", 5, null, "a".repeat(81)]) expect(guideLinkValue(bad)).toBeUndefined();
	});

	it("passes a signal to the one listener, and to none once it stops", () => {
		const heard: string[] = [];
		listenToGuideSignals((signal) => heard.push(signal));
		guideDid("api-key-created");
		listenToGuideSignals(null);
		guideDid("support-sent");
		expect(heard).toEqual(["api-key-created"]);
	});
});

describe("step routes: path, panel and tab only", () => {
	it("matches the path, the panel and the named tab", () => {
		expect(guideRouteMatches("/dashboard", loc("/dashboard"))).toBe(true);
		// A panel is a screen over the page: a template without one does not match while one is open.
		expect(guideRouteMatches("/dashboard", loc("/dashboard", "settings"))).toBe(false);
		expect(guideRouteMatches("/dashboard?panel=settings", loc("/dashboard", "settings"))).toBe(true);
		expect(guideRouteMatches("/dashboard/items/:itemId", loc("/dashboard/items/m1", null, "history"))).toBe(true);
		expect(guideRouteMatches("/dashboard/items/:itemId?tab=alerts", loc("/dashboard/items/m1", null, "alerts"))).toBe(true);
		expect(guideRouteMatches("/dashboard/items/:itemId?tab=alerts", loc("/dashboard/items/m1", null, "overview"))).toBe(false);
		expect(guideRouteMatches("/dashboard/items/:itemId", loc("/dashboard/items"))).toBe(false);
	});

	it("refuses any other parameter", () => {
		expect(guideRouteIsValid("/dashboard?q=secret")).toBe(false);
		expect(guideRouteIsValid("/dashboard?panel=settings&tab=x")).toBe(true);
		expect(guideRouteIsValid("/share/abc")).toBe(false);
		expect(guideRouteMatches("/dashboard?q=x", loc("/dashboard"))).toBe(false);
		expect(guideRouteIsAddress("/dashboard?panel=settings")).toBe(true);
		expect(guideRouteIsAddress("/dashboard/items/:itemId?tab=alerts")).toBe(false);
	});

	it("keeps only the path, the panel and the tab of an address", () => {
		expect(guideAddressOf(loc("/dashboard/items/m1", null, "alerts"))).toBe("/dashboard/items/m1?tab=alerts");
		expect(guideAddressOf(loc("/dashboard"))).toBe("/dashboard");
		expect(guideAddressIsSafe("/dashboard/items/m1?tab=alerts")).toBe(true);
		for (const bad of ["//evil.test", "/login", "/dashboard?q=name", "/dashboard#x", "https://x.test/dashboard", "/dashboard/a b", "/dashboard\\x"]) expect(guideAddressIsSafe(bad)).toBe(false);
	});
});

describe("the sentence marker", () => {
	it("cuts a sentence into text and control keys", () => {
		expect(parseGuideText("Select <ui>common:nav.addChannel</ui>, then <ui>bad key</ui>.")).toEqual([
			{ kind: "text", text: "Select " },
			{ kind: "key", key: "common:nav.addChannel" },
			{ kind: "text", text: ", then " },
			{ kind: "text", text: "<ui>bad key</ui>" },
			{ kind: "text", text: "." },
		]);
		expect(guideUiKeys("<ui>a:b</ui> and <ui>c:d.e</ui>")).toEqual(["a:b", "c:d.e"]);
		expect(firstControl("No control.")).toBeNull();
		expect(guidePlainText("Select <ui>common:nav.channels</ui>.", () => "Channels")).toBe("Select Channels.");
	});
});

describe("guide definitions", () => {
	it("holds every fixture guide to the step rules", () => {
		for (const definition of Object.values(FIXTURE_GUIDES)) expect(liveGuideIssues(definition), definition.id).toEqual([]);
	});

	const step = (over: Partial<LiveGuideStep>): LiveGuideStep => ({ id: "a", topicStep: "a", advanceOn: { type: "manual" }, ...over }) as LiveGuideStep;
	const guide = (...steps: LiveGuideStep[]): LiveGuide => ({ id: fixtureId("add-an-item"), keywords: [], steps });

	it("names every target `<area>.<meaning>`", () => {
		expect(liveGuideTargetNameIssues()).toEqual([]);
		expect(Object.keys(LIVE_GUIDE_TARGETS).length).toBeGreaterThan(0);
	});

	it("refuses a commit target outside a commit step, a commit step that Next or a click ends, and Do it for me on a field", () => {
		expect(liveGuideIssues(guide(step({ target: target("item-form.submit"), advanceOn: { type: "click" } })))).toContain("add-an-item/a: a commit target in a step that is not commit: true");
		expect(liveGuideIssues(guide(step({ target: target("item-form.submit"), commit: true, advanceOn: { type: "manual" } } as Partial<LiveGuideStep>)))).toContain('add-an-item/a: a commit step cannot end by "Next"');
		expect(liveGuideIssues(guide(step({ target: target("item-form.submit"), commit: true, advanceOn: { type: "click" } } as Partial<LiveGuideStep>))).join()).toContain("ends only by a success target or a signal");
		expect(liveGuideIssues(guide(step({ target: target("item-form.url"), nextAction: "click-target", advanceOn: { type: "value", valid: "filled" } })))).toContain('add-an-item/a: nextAction "click-target" on a target that is not nav, tab or open');
		expect(liveGuideIssues(guide(step({ route: "/dashboard?q=x" }))).join()).toContain("only panel/tab");
		expect(liveGuideIssues(guide(step({}), step({})))).toContain("add-an-item/a: the step id is used twice");
	});

	it("shows Next on an information step and I'll do it later on a commit step", () => {
		const context = { first: false, last: false, held: false, endTrue: false, valueHolds: false };
		expect(liveGuideStepButtons(step({}), context)).toEqual({ back: true, forward: "next", skip: false, later: false });
		expect(liveGuideStepButtons(step({ target: target("item-form.submit"), commit: true, advanceOn: { type: "done", signal: "api-key-created" } } as Partial<LiveGuideStep>), context)).toEqual({ back: true, forward: null, skip: false, later: true });
	});
});
