import { describe, expect, it, vi } from "vitest";
import { addABadge as BADGE, addAnItem as GUIDE, closeATicket as TICKET, FIXTURE_GUIDES, readAnItem as READ, setADefaultChannel as DEFAULTS, tourTheItemsPage as TOUR, useYourOwnDomain as DOMAIN } from "@/test/guide-fixtures/guides";
import { target, targets } from "@/test/guide-fixtures/targets";
import {
	LIVE_GUIDE_IDLE,
	liveGuideAwayAction,
	liveGuideButtonsOf,
	liveGuideIsRunning,
	liveGuideLaterDoesNothing,
	liveGuideOpenersOf,
	liveGuideReachByNextAlone,
	liveGuideReduce,
	liveGuideShownTarget,
	liveGuideStartStep,
	liveGuideStepCovered,
	type LiveGuideEffect,
	type LiveGuideEvent,
	type LiveGuideObservation,
	type LiveGuideRun,
	type LiveGuideState,
} from "./engine";
import type { LiveGuide } from "./types";
import { fixtureId } from "@/test/guide-fixtures/ids";

vi.mock("@/lib/guide/targets", async (original) => (await import("@/test/guide-fixtures/targets")).mockTargets(await original()));

const OPEN = 0, URL_STEP = 1, TEST = 2, NAME = 3, ADVANCED = 4, EXPECTED = 5, CREATE = 6, RESULT = 7;

const loc = (pathname: string, panel: string | null = null, tab: string | null = null) => ({ pathname, panel, tab });
const page = (pathname: string, ...present: string[]): LiveGuideObservation => ({ location: loc(pathname), present: targets(...present) });
const BEHIND: string[] = ["nav.portfolio", "items.add", "items.list"];
/** The create dialog over the first page: the page's targets are covered, the dialog's present. */
const dialog = (inWindow: string[], holding: string[] = []): LiveGuideObservation => ({
	location: loc("/dashboard"),
	present: targets(...inWindow),
	covered: targets(...BEHIND),
	inWindow: targets(...inWindow),
	holding: targets(...holding),
});
const LIST = page("/dashboard", "nav.portfolio", "items.add", "items.list");
const GRAPH = page("/dashboard/plans", "nav.portfolio");
const FORM = dialog(["item-form.url", "item-form.test", "item-form.name", "item-form.advanced", "item-form.submit"]);
const FORM_FILLED = dialog(["item-form.url", "item-form.test", "item-form.name", "item-form.advanced", "item-form.submit"], ["item-form.url"]);
const ADVANCED_OPEN = dialog(["item-form.url", "item-form.test", "item-form.name", "item-form.advanced", "item-form.expected", "item-form.submit"], ["item-form.url"]);

function run(events: LiveGuideEvent[], from: LiveGuideState = LIVE_GUIDE_IDLE) {
	let state = from;
	const effects: LiveGuideEffect[] = [];
	for (const event of events) {
		const out = liveGuideReduce(state, event);
		state = out.state;
		effects.push(...out.effects);
	}
	return { state, effects };
}
const start = (observation?: LiveGuideObservation): LiveGuideEvent => ({ type: "start", guide: GUIDE, source: "picker", observation });
const resume = (fromStep: number, observation?: LiveGuideObservation): LiveGuideEvent => ({ type: "start", guide: GUIDE, source: "resume", fromStep, observation });
const observe = (observation: LiveGuideObservation, guide: LiveGuide = GUIDE): LiveGuideEvent => ({ type: "observe", guide, observation });
const next: LiveGuideEvent = { type: "next", guide: GUIDE };
const doIt: LiveGuideEvent = { type: "do", guide: GUIDE };
const stepOf = (state: LiveGuideState) => (liveGuideIsRunning(state) ? state.step : -1);
const at = (step: number, over: Partial<LiveGuideRun> = {}): LiveGuideRun => ({ status: "running", guide: GUIDE.id, step, source: "picker", held: false, seen: [step], ...over });

describe("the live guide engine: the picker", () => {
	it("opens and closes, and never over a running guide", () => {
		const open = liveGuideReduce(LIVE_GUIDE_IDLE, { type: "open-picker" }).state;
		expect(open).toEqual({ status: "picking" });
		expect(liveGuideReduce(open, { type: "close-picker" }).state).toEqual({ status: "idle" });
		const running = run([start(LIST)]).state;
		expect(liveGuideReduce(running, { type: "open-picker" }).state).toBe(running);
	});
});

describe("the live guide engine: start", () => {
	it("starts on the first step and says so", () => {
		const { state, effects } = run([start(LIST)]);
		expect(state).toMatchObject({ status: "running", step: OPEN, source: "picker", held: false, startedPast: 0 });
		expect(effects).toEqual([
			{ type: "started", guide: GUIDE.id, source: "picker" },
			{ type: "step-viewed", guide: GUIDE.id, step: 1 },
		]);
	});

	it("passes the steps whose end the page already shows", () => {
		expect(liveGuideStartStep(GUIDE, LIST)).toEqual({ step: OPEN, held: false });
		// The dialog is already open: the step that opens it is done.
		expect(liveGuideStartStep(GUIDE, FORM)).toEqual({ step: URL_STEP, held: false });
	});

	it("is the away card when the step's screen is another", () => {
		const state = run([start(GRAPH)]).state as LiveGuideRun;
		expect(state.step).toBe(OPEN);
		const settled = liveGuideReduce(state, observe(GRAPH)).state as LiveGuideRun;
		expect(settled).toMatchObject({ status: "away", away: "elsewhere" });
		expect(liveGuideAwayAction(GUIDE, settled)).toEqual({ kind: "go", to: "/dashboard" });
	});
});

describe("the live guide engine: moving", () => {
	it("moves one step when the dialog opens, and no further", () => {
		const steps = [start(LIST), observe(FORM), observe(FORM), observe(FORM)].map((_, index, all) => stepOf(run(all.slice(0, index + 1)).state));
		expect(steps).toEqual([OPEN, URL_STEP, URL_STEP, URL_STEP]);
	});

	it("ends a value step by the person's act, once per act", () => {
		const state = run([start(LIST), observe(FORM)]).state;
		const acted = run([{ type: "acted", guide: GUIDE, step: URL_STEP }, { type: "acted", guide: GUIDE, step: URL_STEP }], state).state;
		expect(stepOf(acted)).toBe(TEST);
	});

	it("goes back to the text step when its text was emptied", () => {
		const state = run([start(LIST), observe(FORM), { type: "acted", guide: GUIDE, step: URL_STEP }]).state;
		expect(stepOf(state)).toBe(TEST);
		expect(stepOf(liveGuideReduce(state, observe(FORM_FILLED)).state)).toBe(TEST);
		expect(stepOf(liveGuideReduce(state, observe(FORM)).state)).toBe(URL_STEP);
	});

	it("returns to the step that opened the dialog when the dialog is cancelled", () => {
		const inForm = run([start(LIST), observe(FORM)]).state;
		expect(stepOf(inForm)).toBe(URL_STEP);
		expect(stepOf(liveGuideReduce(inForm, observe(LIST)).state)).toBe(OPEN);
	});

	it("passes an optional step only when the next one stands", () => {
		const onTest = at(TEST, { inWindow: true });
		expect(stepOf(liveGuideReduce(onTest, { type: "skip", guide: GUIDE }).state)).toBe(NAME);
	});

	it("waits on a commit step until the signal, then holds the next step", () => {
		const onCreate = at(CREATE, { inWindow: true });
		expect(stepOf(liveGuideReduce(onCreate, observe(ADVANCED_OPEN)).state)).toBe(CREATE);
		const signalled = liveGuideReduce(onCreate, { type: "signal", guide: GUIDE, signal: "api-key-created" }).state;
		expect(signalled).toMatchObject({ step: RESULT, held: true, afterSignal: true });
		// Another signal changes nothing.
		expect(liveGuideReduce(onCreate, { type: "signal", guide: GUIDE, signal: "support-sent" }).state).toBe(onCreate);
		// The dialog is still closing: the result step waits, it never falls back.
		expect(stepOf(liveGuideReduce(signalled, observe(ADVANCED_OPEN)).state)).toBe(RESULT);
		expect(liveGuideReduce(signalled, observe(LIST)).state).toMatchObject({ status: "running", step: RESULT });
	});

	it("finishes on the last step's Finish", () => {
		const out = liveGuideReduce(at(RESULT), next);
		expect(out.state).toEqual({ status: "done", guide: GUIDE.id });
		expect(out.effects).toContainEqual({ type: "completed", guide: GUIDE.id });
	});
});

describe("the live guide engine: the card's buttons", () => {
	it("offers exactly one action per step kind", () => {
		expect(liveGuideButtonsOf(GUIDE, at(OPEN))).toEqual({ back: false, forward: "do", skip: false, later: false });
		// A step the person must do still has a way forward (Skip goes to the next step that does not need it).
		expect(liveGuideButtonsOf(GUIDE, at(URL_STEP))).toEqual({ back: true, forward: null, skip: true, later: false });
		expect(liveGuideButtonsOf(GUIDE, at(URL_STEP, { valueHolds: true }))).toEqual({ back: true, forward: "next", skip: false, later: false });
		expect(liveGuideButtonsOf(GUIDE, at(TEST))).toEqual({ back: true, forward: null, skip: true, later: false });
		expect(liveGuideButtonsOf(GUIDE, at(EXPECTED))).toEqual({ back: true, forward: "next", skip: false, later: false });
		expect(liveGuideButtonsOf(GUIDE, at(CREATE))).toEqual({ back: true, forward: null, skip: false, later: true });
		expect(liveGuideButtonsOf(GUIDE, at(RESULT))).toEqual({ back: true, forward: "finish", skip: false, later: false });
	});

	it("does a doable step for the person by selecting its target only", () => {
		const out = liveGuideReduce(at(OPEN), doIt);
		expect(out.effects).toContainEqual({ type: "do", action: "click-target", target: "items.add" });
		expect(liveGuideReduce(at(ADVANCED), doIt).effects).toContainEqual({ type: "do", action: "click-target", target: "item-form.advanced" });
	});

	it("never passes a commit step by Next, Do it for me or Skip", () => {
		expect(liveGuideReachByNextAlone(GUIDE)).toBe(CREATE);
		for (const type of ["next", "do", "skip"] as const) {
			const out = liveGuideReduce(at(CREATE, { held: true, endTrue: true, valueHolds: true }), { type, guide: GUIDE });
			expect(stepOf(out.state)).toBe(CREATE);
			expect(out.effects).toEqual([]);
		}
	});

	it("ends I'll do it later on the last step that needs nothing undone in a paused end, never a completion", () => {
		// The result step needs the create step: with create left for later nothing is left, so the end is paused.
		const out = liveGuideReduce(at(CREATE), { type: "later", guide: GUIDE });
		expect(out.state).toEqual({ status: "done", guide: GUIDE.id, paused: { at: CREATE, done: GUIDE.steps.length - 2, total: GUIDE.steps.length, wrote: false, skipped: expect.any(Array) } });
		expect(out.effects).toContainEqual({ type: "stopped", guide: GUIDE.id, step: CREATE + 1, paused: true });
		expect(out.effects.some((effect) => effect.type === "completed")).toBe(false);
		expect(out.effects.some((effect) => effect.type === "do" || effect.type === "go")).toBe(false);
		expect(liveGuideLaterDoesNothing(GUIDE)).toBe(true);
	});

	it("goes on from Skip to the next step that does not need the skipped one", () => {
		const skipped = liveGuideReduce(at(URL_STEP), { type: "skip", guide: GUIDE }).state as LiveGuideRun;
		expect(skipped).toMatchObject({ status: "running", step: TEST, skipped: [URL_STEP] });
		// Create needs the address: Next on the expected status passes create and the result, and the end is paused at the address.
		const out = liveGuideReduce({ ...at(EXPECTED), skipped: [URL_STEP] }, next);
		expect(out.state).toMatchObject({ status: "done", paused: { at: URL_STEP, done: GUIDE.steps.length - 3 } });
		expect(out.effects.some((effect) => effect.type === "completed")).toBe(false);
	});

	it("counts a skipped step done once the person comes back and does it", () => {
		const back = { ...at(URL_STEP), skipped: [URL_STEP] };
		const done = liveGuideReduce(back, { type: "acted", guide: GUIDE, step: URL_STEP }).state as LiveGuideRun;
		expect(done.skipped).toEqual([]);
	});

	it("says a write of this run in the paused end", () => {
		const out = liveGuideReduce({ ...at(RESULT), skipped: [URL_STEP], wrote: true }, next);
		expect(out.state).toMatchObject({ status: "done", paused: { at: URL_STEP, wrote: true } });
	});

	it("never offers a skipped optional step as undone", () => {
		const out = liveGuideReduce(at(TEST), { type: "skip", guide: GUIDE }).state as LiveGuideRun;
		expect(out.skipped ?? []).toEqual([]);
	});
});

describe("the live guide engine: back, resume, lost and stop", () => {
	it("holds the earlier step after Back until its end becomes true again", () => {
		const onUrl = run([start(LIST), observe(FORM)]).state;
		const back = liveGuideReduce(onUrl, { type: "back", guide: GUIDE, observation: FORM }).state;
		// The dialog is open (the end of step 1 is true) but the person came back: the step is kept.
		expect(back).toMatchObject({ step: OPEN, held: true });
		expect(liveGuideButtonsOf(GUIDE, back as LiveGuideRun).forward).toBe("next");
		expect(stepOf(liveGuideReduce(back, observe(FORM)).state)).toBe(OPEN);
		// Closed, then opened again: its end became true.
		const closed = liveGuideReduce(back, observe(LIST)).state;
		expect(stepOf(liveGuideReduce(closed, observe(FORM)).state)).toBe(URL_STEP);
	});

	it("goes back to the step that set a value the resumed step needs, once that value is gone", () => {
		const out = run([resume(CREATE, FORM), observe(FORM)]).state;
		expect(stepOf(out)).toBe(URL_STEP);
	});

	it("leaves a resumed step that cannot stand for the nearest earlier step that does", () => {
		const out = run([resume(EXPECTED, LIST), observe(LIST)]).state;
		expect(stepOf(out)).toBe(OPEN);
		expect(out).toMatchObject({ status: "running" });
	});

	it("stops going in circles: the second swing between two steps shows the loop card", () => {
		// The text was typed and emptied again twice: the guide swung from the test step back to the address.
		const once = liveGuideReduce(at(TEST, { inWindow: true }), observe(FORM)).state as LiveGuideRun;
		expect(once).toMatchObject({ status: "running", step: URL_STEP, trail: [`${TEST}:card`, `${URL_STEP}:card`] });
		const swinging = at(TEST, { inWindow: true, trail: [`${TEST}:card`, `${URL_STEP}:card`, `${TEST}:card`] });
		const out = liveGuideReduce(swinging, observe(FORM)).state as LiveGuideRun;
		expect(out).toMatchObject({ status: "away", away: "loop" });
		// It stays until the person chooses.
		expect(liveGuideReduce(out, observe(ADVANCED_OPEN)).state).toBe(out);
		expect(liveGuideAwayAction(GUIDE, out)?.kind).toBe("back");
	});

	it("shows the steps the page showed done again from the first", () => {
		const started = run([start(FORM)]).state as LiveGuideRun;
		expect(started.startedPast).toBe(1);
		const review = liveGuideReduce(started, { type: "review-past", guide: GUIDE }).state;
		expect(review).toMatchObject({ status: "running", step: OPEN, held: true });
		// Nothing to show again on a run that started at the first step.
		const fresh = at(URL_STEP);
		expect(liveGuideReduce(fresh, { type: "review-past", guide: GUIDE }).state).toBe(fresh);
	});

	it("starts at the first step a page does not show done, never at the step whose screen is open", () => {
		const onPanel: LiveGuideObservation = { location: loc("/dashboard"), present: targets("nav.portfolio", "items.add", "items.list") };
		expect(liveGuideStartStep(GUIDE, onPanel).step).toBe(OPEN);
	});

	it("resumes a stored step as the person left it", () => {
		const resumed = run([resume(EXPECTED, ADVANCED_OPEN)]).state;
		expect(resumed).toMatchObject({ step: EXPECTED, held: true, source: "resume" });
	});

	it("says a target is missing only when told so, and stop reports the step", () => {
		const lost = liveGuideReduce(at(URL_STEP), { type: "lost" });
		expect(lost.state).toMatchObject({ status: "away", away: "missing" });
		const stopped = liveGuideReduce(at(NAME), { type: "stop" });
		expect(stopped.state).toBe(LIVE_GUIDE_IDLE);
		expect(stopped.effects).toEqual([{ type: "stopped", guide: GUIDE.id, step: NAME + 1 }]);
	});

	it("offers a way back from the first step's lost card: the first step shown again", () => {
		const lost = liveGuideReduce(at(0), { type: "lost" }).state as LiveGuideRun;
		expect(lost).toMatchObject({ status: "away", away: "missing", step: 0 });
		expect(liveGuideAwayAction(GUIDE, lost)).toEqual({ kind: "back", step: 0, to: null });
		expect(liveGuideReduce(lost, { type: "go-back", guide: GUIDE, step: 0 }).state).toMatchObject({ status: "running", step: 0 });
		// While the step runs, "back" to itself is no move.
		const running = at(0);
		expect(liveGuideReduce(running, { type: "go-back", guide: GUIDE, step: 0 }).state).toBe(running);
	});

	it("counts a step as covered when its control is in a closed menu whose button a window covers", () => {
		const step = { id: "manage", topicStep: "save-view", target: target("views.save-new"), opener: target("views.manage"), route: "/dashboard", advanceOn: { type: "manual" } } as const;
		const behindSheet: LiveGuideObservation = { location: loc("/dashboard"), present: targets("filters.panel"), covered: targets("views.manage") };
		expect(liveGuideStepCovered(step, behindSheet)).toBe(true);
		// The menu button on screen: the step stands, nothing covers it.
		expect(liveGuideStepCovered(step, { location: loc("/dashboard"), present: targets("views.manage") })).toBe(false);
		// Neither on screen nor behind a window: missing, not covered.
		expect(liveGuideStepCovered(step, { location: loc("/dashboard"), present: targets() })).toBe(false);
	});

	it("ignores events for another guide", () => {
		const other: LiveGuide = { ...GUIDE, id: fixtureId("search-your-account") };
		const state = at(EXPECTED);
		expect(liveGuideReduce(state, { type: "next", guide: other }).state).toBe(state);
	});
});

describe("the live guide engine: panel and tab", () => {
	const PANEL_GUIDE: LiveGuide = {
		id: fixtureId("connect-a-channel"),
		keywords: [],
		steps: [
			{ id: "open", topicStep: "open", target: "nav.channels", advanceOn: { type: "route", match: "/dashboard?panel=settings" }, nextAction: "navigate" },
			{ id: "list", topicStep: "add", target: target("items.list"), route: "/dashboard?panel=settings", advanceOn: { type: "manual" } },
		],
	};
	it("reads only the panel as a screen of its page", () => {
		const onList = { location: loc("/dashboard"), present: targets("nav.channels", "items.list") };
		const onPanel = { location: loc("/dashboard", "settings"), present: targets("nav.channels", "items.list") };
		expect(liveGuideStartStep(PANEL_GUIDE, onList).step).toBe(0);
		expect(liveGuideStartStep(PANEL_GUIDE, onPanel).step).toBe(1);
		expect(liveGuideReduce(at(0, { guide: PANEL_GUIDE.id }), { type: "do", guide: PANEL_GUIDE }).effects).toContainEqual({ type: "do", action: "navigate", to: "/dashboard?panel=settings" });
	});
});

describe("the live guide engine: openers", () => {
	it("lights the menu button when a navigation item is in the closed drawer", () => {
		const step = GUIDE.steps[OPEN]!;
		const navStep = { ...step, target: "nav.channels" as const, route: undefined };
		expect(liveGuideOpenersOf(navStep)).toEqual(["nav.menu"]);
		expect(liveGuideOpenersOf({ ...step, target: target("account.preferences") })).toEqual(["account.menu", "nav.menu"]);
		const narrow = { location: loc("/dashboard"), present: targets("nav.menu") };
		expect(liveGuideShownTarget(navStep, narrow)).toBe("nav.menu");
		// An item of the drawer's collapsed "Account" group goes through that group first.
		expect(liveGuideOpenersOf({ ...navStep, target: target("nav.plans") })).toEqual(["nav.menu"]);
	});
});

describe("a read-only guide", () => {
	const events = (list: LiveGuideEvent[]) => list.map((event) => ("guide" in event ? { ...event, guide: TICKET } : event)) as LiveGuideEvent[];
	const index = (id: string) => TICKET.steps.findIndex((step) => step.id === id);
	const tickets = (...present: string[]) => page("/dashboard/tickets", "nav.tickets", ...present);

	it("with nothing to do at all says so, and ends paused, never done", () => {
		const { state, effects } = run(events([start(tickets("tickets.none")), observe(tickets("tickets.none"))]));
		expect(stepOf(state)).toBe(index("none"));
		expect(liveGuideButtonsOf(TICKET, state as LiveGuideRun).forward).toBe("finish");
		const end = run(events([next]), state);
		expect(end.state.status).toBe("done");
		expect((end.state as { paused?: unknown }).paused).toBeTruthy();
		expect([...effects, ...end.effects].some((effect) => effect.type === "completed")).toBe(false);
	});

	it("passes the confirm step of a closed ticket only after saying why, and never while the detail loads", () => {
		const detail = (...present: string[]) => page("/dashboard/tickets", "nav.tickets", "tickets.row-open", "ticket.timeline", "ticket.escalation", ...present);
		const from = { ...at(index("closed")), guide: TICKET.id };
		// Still loading: nothing is passed.
		const loading = run(events([observe({ ...detail(), settled: false })]), from);
		expect(stepOf(loading.state)).toBe(index("closed"));
		// A closed ticket: the "closed" step is shown, then Next passes the absent Confirm to the timeline.
		const shown = run(events([observe(detail("ticket.closed"))]), from);
		expect(stepOf(shown.state)).toBe(index("closed"));
		const after = run(events([next, observe(detail("ticket.closed"))]), shown.state);
		expect(stepOf(after.state)).toBe(index("timeline"));
	});
});

describe("a step whose work already shows (doneWhen)", () => {
	const panel = (...present: string[]): LiveGuideObservation => ({ location: { pathname: "/dashboard", panel: "sites", tab: null }, present: targets(...present) });
	const detail = (...present: string[]): LiveGuideObservation => ({ location: loc("/dashboard/sites/p1"), present: targets(...present) });
	const begin: LiveGuideEvent = { type: "start", guide: DOMAIN, source: "picker", observation: panel("nav.sites", "sites.manage") };

	it("passes the domain steps when the page already has a domain, never going back to the page list", () => {
		const { state } = run([begin, observe(detail("nav.sites", "site-domain.attached", "site-domain.panel"), DOMAIN)]);
		expect(state.status).toBe("running");
		expect(stepOf(state)).toBe(DOMAIN.steps.findIndex((step) => step.id === "dns"));
	});

	it("asks for the domain when none is attached", () => {
		const { state } = run([begin, observe(detail("nav.sites", "site-domain.input", "site-domain.attach", "site-domain.panel"), DOMAIN)]);
		expect(stepOf(state)).toBe(DOMAIN.steps.findIndex((step) => step.id === "domain"));
	});
});

describe("a badge on a draft page", () => {
	const panel = (...present: string[]): LiveGuideObservation => ({ location: { pathname: "/dashboard", panel: "sites", tab: null }, present: targets(...present) });
	const detail = (...present: string[]): LiveGuideObservation => ({ location: loc("/dashboard/sites/p1"), present: targets(...present) });
	const index = (id: string) => BADGE.steps.findIndex((step) => step.id === id);
	const from = { ...at(index("page")), guide: BADGE.id };

	it("passes the page's badge of a draft page once the page settled, never going back to the page list", () => {
		const loading = run([observe({ ...detail("nav.sites", "nav.portfolio"), settled: false }, BADGE)], from);
		expect(stepOf(loading.state)).toBe(index("badge"));
		const draft = run([observe(detail("nav.sites", "nav.portfolio"), BADGE)], loading.state);
		expect(stepOf(draft.state)).toBe(index("items"));
		const later = run([observe(detail("nav.sites", "nav.portfolio"), BADGE), observe(detail("nav.sites", "nav.portfolio"), BADGE)], draft.state);
		expect(stepOf(later.state)).toBe(index("items"));
	});

	it("shows the badge of a published page, and never counts it absent from the page list", () => {
		const listed = run([observe(panel("nav.sites", "sites.manage", "nav.portfolio"), BADGE)], from);
		expect(stepOf(listed.state)).toBe(index("page"));
		expect((listed.state as LiveGuideRun).absent ?? []).not.toContain(index("badge"));
		const published = run([observe(detail("nav.sites", "nav.portfolio", "site.badge"), BADGE)], from);
		expect(stepOf(published.state)).toBe(index("badge"));
	});
});

describe("a panel left open over the next step's page", () => {
	it("is a window over the step, never another screen: the guide does not go back to the panel's steps", () => {
		const item = DEFAULTS.steps.findIndex((step) => step.id === "item");
		const overPanel: LiveGuideObservation = {
			location: { pathname: "/dashboard", panel: "settings", tab: null },
			present: targets("settings.tab.defaults", "settings.add-default"),
			covered: targets("items.row-link", "nav.channels"),
			inWindow: targets("settings.tab.defaults", "settings.add-default"),
		};
		const from: LiveGuideRun = { status: "running", guide: DEFAULTS.id, step: item, source: "picker", held: false, seen: [item] };
		const { state } = run([observe(overPanel, DEFAULTS)], from);
		expect(stepOf(state)).toBe(item);
		expect(state.status === "running" && state.covered).toBe(true);
	});
});

describe("Continue from step N", () => {
	// Imported lazily so the fixtures above stay as they were.
	it("opens step N on its own page, never an earlier step of the page the picker was on", async () => {
		const { liveGuideCanResume, liveGuideResumeAddress } = await import("./engine");
		const kept = { 2: "/dashboard/items/m-1" };
		const out = liveGuideReduce(LIVE_GUIDE_IDLE, { type: "start", guide: READ, source: "resume", fromStep: 2, addresses: kept, observation: LIST });
		expect(out.effects).toContainEqual({ type: "go", to: "/dashboard/items/m-1" });
		expect(stepOf(out.state)).toBe(2);
		expect(liveGuideResumeAddress(READ, 2, kept)).toBe("/dashboard/items/m-1");
		// No address kept for a step that needs an item page: the picker says "Start again" instead.
		expect(liveGuideCanResume(READ, 2, {})).toBe(false);
		expect(liveGuideCanResume(READ, 0, {})).toBe(true);
		// An unsafe kept address is never followed.
		expect(liveGuideResumeAddress(READ, 2, { 2: "//evil.example/x" })).toBeNull();
	});
	it("stays where it is when step N is on this page", () => {
		const out = liveGuideReduce(LIVE_GUIDE_IDLE, resume(OPEN, LIST));
		expect(out.effects.some((effect) => effect.type === "go")).toBe(false);
		expect(stepOf(out.state)).toBe(OPEN);
	});
});

describe("finishing the last step records completion", () => {
	it("Finish on the last step completes and reports no stop", () => {
		const out = run([next], at(RESULT));
		expect(out.state.status).toBe("done");
		expect(out.effects).toContainEqual({ type: "completed", guide: GUIDE.id });
		expect(out.effects.some((effect) => effect.type === "stopped")).toBe(false);
	});
});

describe("Step N of M counts the steps this account reaches", () => {
	it("leaves out a step the page passes, so the tour ends at M of M", async () => {
		const { liveGuideStepCount } = await import("./engine");
		const first = page("/dashboard", "items.counters", "items.list", "items.trends", "items.toolbar");
		let state = liveGuideReduce(LIVE_GUIDE_IDLE, { type: "start", guide: TOUR, source: "picker", observation: first }).state;
		expect(liveGuideIsRunning(state) && liveGuideStepCount(TOUR, state)).toEqual({ n: 1, total: 4 });
		for (let index = 1; index < 4; index += 1) {
			state = liveGuideReduce(state, { type: "next", guide: TOUR }).state;
			state = liveGuideReduce(state, { type: "observe", guide: TOUR, observation: first }).state;
		}
		expect(liveGuideIsRunning(state) && liveGuideStepCount(TOUR, state)).toEqual({ n: 4, total: 4 });
		// With the checklist on the page, all five count.
		const withChecklist = page("/dashboard", "items.counters", "items.list", "items.trends", "items.toolbar", "items.checklist");
		const five = liveGuideReduce(LIVE_GUIDE_IDLE, { type: "start", guide: TOUR, source: "picker", observation: withChecklist }).state;
		expect(liveGuideIsRunning(five) && liveGuideStepCount(TOUR, five)).toEqual({ n: 1, total: 5 });
	});
	it("never counts back when a step's control is used and gone (View closed after its press)", async () => {
		const { liveGuideStepCount } = await import("./engine");
		const openView = page("/dashboard/tickets", "nav.tickets", "tickets.view-closed");
		let state = liveGuideReduce(LIVE_GUIDE_IDLE, { type: "start", guide: TICKET, source: "picker", observation: openView }).state;
		expect(liveGuideIsRunning(state) && TICKET.steps[state.step]!.id).toBe("resolved");
		const before = liveGuideIsRunning(state) ? liveGuideStepCount(TICKET, state) : null;
		// The press: the closed list shows its rows and the button is gone.
		state = liveGuideReduce(state, { type: "next", guide: TICKET }).state;
		state = liveGuideReduce(state, { type: "observe", guide: TICKET, observation: page("/dashboard/tickets", "nav.tickets", "tickets.row-open") }).state;
		expect(liveGuideIsRunning(state) && TICKET.steps[state.step]!.id).toBe("choose");
		const after = liveGuideIsRunning(state) ? liveGuideStepCount(TICKET, state) : null;
		expect(after!.n).toBe(before!.n + 1);
		expect(after!.total).toBe(before!.total);
	});
	it("holds for every guide: the last step a page reaches is M of M", async () => {
		const { liveGuideStepCount } = await import("./engine");
		for (const guide of Object.values(FIXTURE_GUIDES)) {
			const absent = guide.steps.flatMap((step, index) => (step.passWhenAbsent ? [index] : []));
			const lastShown = guide.steps.map((_, index) => index).filter((index) => !absent.includes(index)).pop()!;
			const count = liveGuideStepCount(guide, { step: lastShown, absent });
			expect(count.n, guide.id).toBe(count.total);
		}
	});
});
