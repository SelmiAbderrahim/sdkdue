// "Step N of M" is fixed per account before a guide starts, from facts, never from page state.
import { describe, expect, it } from "vitest";
import { LIVE_GUIDES } from "./catalogue";
import { liveGuideButtonsOf, liveGuideNumbering, liveGuidePausedCount, liveGuideReduce, liveGuideStepCount, type LiveGuideRun } from "./engine";
import { stepFactHolds, type GuideFacts } from "./facts";
import type { LiveGuideTarget } from "./targets";
import type { LiveGuide } from "./types";

const PORTFOLIOS = { empty: 0, filled: 3 } as const;
const guides = Object.values(LIVE_GUIDES) as LiveGuide[];
const numberingFor = (guide: LiveGuide, facts: GuideFacts) => liveGuideNumbering(guide, (fact) => stepFactHolds(fact, facts));

/** The steps a run shows, in order: a step whose fact does not hold is passed; a shown ending step is the last. */
function shownSteps(guide: LiveGuide, facts: GuideFacts): number[] {
	const out: number[] = [];
	for (const [index, step] of guide.steps.entries()) {
		if (step.shownWhen && stepFactHolds(step.shownWhen, facts) !== true) continue;
		out.push(index);
		if (step.shownWhen && step.endsWhenShown) break;
	}
	return out;
}

describe("the step numbering of every guide", () => {
	for (const guide of guides) {
			for (const [portfolio, listings] of Object.entries(PORTFOLIOS)) {
				it(`${guide.id}, ${portfolio}: one total on every card, never counting back, last card N of N`, () => {
					const facts = { listings };
					const numbering = numberingFor(guide, facts);
					expect(numbering.numbers).toHaveLength(guide.steps.length);
					const shown = shownSteps(guide, facts);
					const counts = shown.map((step) => liveGuideStepCount(guide, { step, absent: [] }, numbering));
					expect(new Set(counts.map((count) => count.total))).toEqual(new Set([numbering.total]));
					counts.forEach((count, at) => {
						expect(count.n).toBeGreaterThanOrEqual(1);
						expect(count.n).toBeLessThanOrEqual(count.total);
						if (at > 0) expect(count.n).toBeGreaterThanOrEqual(counts[at - 1]!.n);
					});
					expect(counts.at(-1)!.n).toBe(numbering.total);
					// Absent page parts never move the numbers once the run has them.
					expect(liveGuideStepCount(guide, { step: shown.at(-1)!, absent: shown.slice(0, -1) }, numbering)).toEqual(counts.at(-1));
				});
			}
	}

	it("counts the reminders guide as eight steps, the save bar sharing the stages' number", () => {
		const guide = LIVE_GUIDES["set-reminder-stages-and-a-channel"]!;
		const numbering = numberingFor(guide, { listings: 2 });
		const at = (id: string) => numbering.numbers[guide.steps.findIndex((step) => step.id === id)];
		expect(at("save")).toBe(at("stages"));
		expect(numbering.total).toBe(8);
	});

	it("ends the portfolio guides on the empty portfolio, and leaves that step out of a filled one", () => {
		const guide = LIVE_GUIDES["record-an-extension"]!;
		expect(numberingFor(guide, { listings: 0 }).total).toBe(1);
		const filled = numberingFor(guide, { listings: 9 });
		expect(filled.total).toBe(6);
		expect(filled.numbers.at(-1)).toBe(6);
	});

	it("counts a step whose fact is unknown as not shown", () => {
		const guide = LIVE_GUIDES["record-an-extension"]!;
		expect(numberingFor(guide, {})).toEqual(numberingFor(guide, { listings: 4 }));
	});

	it("gives the paused card the run's figures", () => {
		const numbering = { numbers: [1, 2, 3, 3, 4], total: 4 };
		expect(liveGuidePausedCount(numbering, { at: 3, skipped: [3, 4] })).toEqual({ done: 2, total: 4, n: 3 });
		expect(liveGuidePausedCount(numbering, { at: 1 })).toEqual({ done: 3, total: 4, n: 2 });
	});
});

describe("the step declarations", () => {
	for (const guide of guides) {
		it(`${guide.id}: every step the page may pass is numbered from facts or shares a number`, () => {
			const ids = new Map(guide.steps.map((step) => [step.id, step]));
			for (const step of guide.steps) {
				if (step.passWhenAbsent) expect(step.shownWhen !== undefined || step.numberWith !== undefined, step.id).toBe(true);
				if (step.endsWhenShown) expect(step.shownWhen, step.id).toBeDefined();
				if (step.numberWith !== undefined) {
					const other = ids.get(step.numberWith);
					expect(other, step.id).toBeDefined();
					expect(other!.numberWith, step.id).toBeUndefined();
					expect(other!.shownWhen, step.id).toBeUndefined();
				}
			}
		});
	}

	it("reads each fact as the pages do", () => {
		expect(stepFactHolds("portfolioEmpty", {})).toBeUndefined();
		expect(stepFactHolds("portfolioEmpty", { listings: 0 })).toBe(true);
		expect(stepFactHolds("portfolioEmpty", { listings: 2 })).toBe(false);
	});
});

describe("a guide that cannot go further on this account", () => {
	const endings = guides.flatMap((guide) => guide.steps.flatMap((step, index) => (step.endsWhenShown ? [{ guide, step, index }] : [])));
	const at = (guide: LiveGuide, step: number): LiveGuideRun => ({ status: "running", guide: guide.id, step, source: "picker", held: false, seen: [step] });

	it("has one ending step in each of the four guides that need a listing", () => {
		expect(endings.map(({ guide, step }) => `${guide.id}:${step.id}`).sort()).toEqual([
			"add-upgrade-evidence:empty",
			"export-the-exception-register:empty",
			"read-a-deadline-status:empty",
			"record-an-extension:empty",
		]);
	});

	for (const { guide, step, index } of endings) {
		it(`${guide.id}: Finish on "${step.id}" ends paused and reports a stop, never a completion`, () => {
			const state = at(guide, index);
			expect(liveGuideButtonsOf(guide, state)).toMatchObject({ forward: "finish", skip: false, later: false });
			const out = liveGuideReduce(state, { type: "next", guide });
			expect(out.state).toMatchObject({ status: "done", paused: { at: index + 1, wrote: false } });
			expect(out.effects.filter((effect) => effect.type === "stopped")).toEqual([{ type: "stopped", guide: guide.id, step: index + 2, paused: true }]);
			expect(out.effects.some((effect) => effect.type === "completed")).toBe(false);
		});

		it(`${guide.id}: Back after "${step.id}" never shows it to an account it is not for`, () => {
			const state = at(guide, index + 1);
			// A guide that begins with the ending step has nothing before the first step it shows.
			expect(liveGuideButtonsOf(guide, state).back).toBe(index > 0);
			const back = liveGuideReduce(state, { type: "back", guide }).state as LiveGuideRun;
			expect(back.step).toBe(index > 0 ? index - 1 : index + 1);
		});
	}

	it("Back passes a step whose part is not on the page: the end date of an extension that is only requested", () => {
		const guide = LIVE_GUIDES["record-an-extension"]!;
		const index = (id: string) => guide.steps.findIndex((step) => step.id === id);
		const form = (...more: LiveGuideTarget[]) => ({ location: { pathname: "/dashboard/listings/l1", panel: null, tab: "extensions" }, present: new Set<LiveGuideTarget>(["extension-form.state", "extension-form.confirmed", "extension-form.submit", ...more]) });
		const back = (observation: ReturnType<typeof form>) => (liveGuideReduce(at(guide, index("confirm")), { type: "back", guide, observation }).state as LiveGuideRun).step;
		expect(back(form())).toBe(index("state"));
		expect(back(form("extension-form.until"))).toBe(index("until"));
	});
});
