// The catalogue's rules: every topic has a live guide or an exception with a reason, every written
// step is covered by a live step or left out with a reason, every target is carried by a component (and used by a
// guide, once there are guides), every signal a guide waits for is raised by the app, and every guide follows the step
// rules. The registry is empty until the product's guides are written; the rules hold for whatever it gains.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_TOPICS_WITHOUT_LIVE_GUIDE, LIVE_GUIDE_IDS } from "@sdkdue/db/guide-ids";
import { LIVE_GUIDE_FILES, LIVE_GUIDES } from "./catalogue";
import { GUIDE_FINAL_SIGNALS } from "./final-signals";
import { liveGuideOpenersOf } from "./engine";
import { liveGuideIssues, liveGuideTargetNameIssues } from "./rules";
import { LIVE_GUIDE_SUCCESS_TARGETS, LIVE_GUIDE_TARGETS, type LiveGuideTarget } from "./targets";
import { GUIDE_TOPICS, guideTopicById } from "./topics";
import type { LiveGuide } from "./types";

const SRC = join(__dirname, "../..");
const guides = Object.values(LIVE_GUIDES) as LiveGuide[];

/** The app's source files (not tests, not the guide's own library): where targets are carried and signals raised. */
function sourceFiles(dir = SRC): string[] {
	const out: string[] = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			if (name === "test" || name === "__tests__" || relative(SRC, path) === join("lib", "guide")) continue;
			out.push(...sourceFiles(path));
		} else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(path);
	}
	return out;
}
const SOURCE = sourceFiles().map((path) => readFileSync(path, "utf8")).join("\n");
const carried = new Set<string>([
	...[...SOURCE.matchAll(/guideTarget\(\s*["']([^"']+)["']/g)].map((match) => match[1]!),
	...[...SOURCE.matchAll(/guideNavTarget\(\s*["']([^"']+)["']/g)].map((match) => `nav.${match[1]}`),
	// A literal name in a typed map handed to `guideTarget` (`guideTarget(TAB_TARGETS[tab])`): marked by this comment.
	...[...SOURCE.matchAll(/["']([a-z0-9.-]+)["']\s*(?:,|\})\s*\/\/\s*guide-target/g)].map((match) => match[1]!),
]);
const raised = new Set([...SOURCE.matchAll(/guideDid\(\s*["']([^"']+)["']/g)].map((match) => match[1]!));

function targetsOf(guide: LiveGuide): LiveGuideTarget[] {
	return guide.steps.flatMap((step) => [step.target, step.opener, step.advanceOn.type === "appear" ? step.advanceOn.target : undefined, step.doneWhen, ...Object.values(step.variants ?? {})].filter((name): name is LiveGuideTarget => Boolean(name)));
}

describe("the catalogue of live guides", () => {
	it("has one file per guide, named by its id", () => {
		for (const [file, inFile] of Object.entries(LIVE_GUIDE_FILES)) {
			expect(inFile.map((guide) => guide.id), file).toEqual([file]);
		}
	});

	it("has a live guide for every topic but the listed exceptions, each with a reason", () => {
		const exceptions = Object.keys(GUIDE_TOPICS_WITHOUT_LIVE_GUIDE);
		for (const [id, reason] of Object.entries(GUIDE_TOPICS_WITHOUT_LIVE_GUIDE)) expect((reason as string).length, id).toBeGreaterThan(10);
		expect(Object.keys(LIVE_GUIDES).sort()).toEqual([...LIVE_GUIDE_IDS].sort());
		for (const id of exceptions) expect(LIVE_GUIDES, id).not.toHaveProperty(id);
		expect(GUIDE_TOPICS.length).toBe(LIVE_GUIDE_IDS.length + exceptions.length);
	});

	it("keeps every guide to the step rules", () => {
		for (const guide of guides) expect(liveGuideIssues(guide), guide.id).toEqual([]);
		expect(liveGuideTargetNameIssues()).toEqual([]);
	});

	it("covers every written step with a live step, or leaves it out with a reason", () => {
		for (const guide of guides) {
			const topic = guideTopicById(guide.id)!;
			const written = topic.steps.map((step) => step.id);
			const covered = new Set(guide.steps.map((step) => step.topicStep));
			for (const step of guide.steps) expect(written, `${guide.id}/${step.id}`).toContain(step.topicStep);
			const leftOut = guide.leftOut ?? {};
			for (const [step, reason] of Object.entries(leftOut)) {
				expect(written, `${guide.id} leaves out "${step}"`).toContain(step);
				expect(covered.has(step), `${guide.id} leaves out "${step}" and covers it`).toBe(false);
				expect(reason.length, `${guide.id}/${step}: a reason`).toBeGreaterThan(10);
			}
			for (const step of written) expect(covered.has(step) || step in leftOut, `${guide.id}/${step}: covered or left out`).toBe(true);
			// The first step says where the task begins.
			expect(guide.steps[0]!.route ?? guide.steps[0]!.target, `${guide.id}: the first step has a route or a target`).toBeTruthy();
		}
	});

	it("carries every target on a component, and carries no other name", () => {
		// Every problem at once, not only the first.
		const names = Object.keys(LIVE_GUIDE_TARGETS);
		expect(names.filter((name) => !carried.has(name)), "targets carried by no component").toEqual([]);
		expect([...carried].filter((name) => !name.startsWith("nav.") && !(name in LIVE_GUIDE_TARGETS)), "carried names that are not targets").toEqual([]);
	});

	it("uses every target in a guide, once there are guides", () => {
		if (guides.length === 0) return;
		const used = new Set<string>(guides.flatMap(targetsOf));
		// The openers a step goes through on a phone (the menu button, the drawer's Account group) are used by it.
		for (const guide of guides) for (const step of guide.steps) for (const opener of liveGuideOpenersOf(step)) used.add(opener);
		expect(Object.keys(LIVE_GUIDE_TARGETS).filter((name) => !used.has(name)), "targets used by no guide").toEqual([]);
		expect(LIVE_GUIDE_SUCCESS_TARGETS.filter((name) => !used.has(name)), "success targets used by no guide").toEqual([]);
	});

	it("names each guide's last commit signal in the entry-safe map", () => {
		for (const [id, guide] of Object.entries(LIVE_GUIDES) as [string, LiveGuide][]) {
			const last = guide.steps.filter((step) => step.advanceOn.type === "done").at(-1);
			expect(GUIDE_FINAL_SIGNALS[id as keyof typeof GUIDE_FINAL_SIGNALS], id).toBe(last?.advanceOn.type === "done" ? last.advanceOn.signal : undefined);
		}
		expect(Object.keys(GUIDE_FINAL_SIGNALS).every((id) => id in LIVE_GUIDES)).toBe(true);
	});

	it("waits only for signals the app raises", () => {
		for (const guide of guides) for (const step of guide.steps) {
			if (step.advanceOn.type === "done") expect(raised.has(step.advanceOn.signal), `${guide.id}/${step.id}: "${step.advanceOn.signal}" is raised by no mutation`).toBe(true);
		}
	});

	it("offers next guides that exist", () => {
		for (const guide of guides) if (guide.next) expect(LIVE_GUIDES, `${guide.id} → ${guide.next}`).toHaveProperty(guide.next);
	});
});
