// @vitest-environment node
// The walk plan. With `GUIDE_PLAN_OUT` set (`make guide-shots`, `make guide-check`) this also writes the
// plan of this build for the browser container; otherwise it only checks that a plan can be built.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildGuidePlan, guideControlLabel, type GuideLocaleFiles } from "./shots-plan";

// The plan of fixture guides, until the product has its own. `GUIDE_PLAN_OUT` writes the real registry's plan.
const fixtures = vi.hoisted(() => !process.env.GUIDE_PLAN_OUT);
vi.mock("@/lib/guide/targets", async (original) => {
	const actual = await original<typeof import("@/lib/guide/targets")>();
	return fixtures ? (await import("@/test/guide-fixtures/targets")).mockTargets(actual) : actual;
});
vi.mock("@sdkdue/db/guide-ids", async (original) => {
	const actual = await original<object>();
	return fixtures ? (await import("@/test/guide-fixtures/ids")).mockGuideIds(actual) : actual;
});
vi.mock("@/lib/guide/catalogue", async (original) => {
	const actual = await original<typeof import("@/lib/guide/catalogue")>();
	if (!fixtures) return actual;
	const { FIXTURE_GUIDES } = await import("@/test/guide-fixtures/guides");
	return { ...actual, LIVE_GUIDES: FIXTURE_GUIDES };
});
vi.mock("@/lib/guide/topics", async (original) => {
	const actual = await original<typeof import("@/lib/guide/topics")>();
	if (!fixtures) return actual;
	const { FIXTURE_GUIDES } = await import("@/test/guide-fixtures/guides");
	const topics = Object.values(FIXTURE_GUIDES).map((guide) => ({
		id: guide.id,
		start: "/dashboard",
		steps: [...new Set(guide.steps.map((step) => step.topicStep))].map((id, at) => ({ id, shot: at < 3 || undefined })),
	}));
	return { ...actual, GUIDE_TOPICS: topics };
});

const LOCALES = import.meta.glob<Record<string, unknown>>("../../../public/locales/*/*.json", { eager: true, import: "default" });
const files: GuideLocaleFiles = {};
for (const [path, words] of Object.entries(LOCALES)) {
	const [, language, namespace] = /locales\/([^/]+)\/([^/]+)\.json$/.exec(path)!;
	(files[language!] ??= {})[namespace!] = words;
}

describe.runIf(fixtures)("the screenshot walk plan", () => {
	it("lists every topic of a build with at most three pictured steps", () => {
		const plan = buildGuidePlan(files);
		expect(plan.topics.map((topic) => topic.id)).toContain("change-a-plan");
		for (const topic of plan.topics) expect(topic.steps.filter((step) => step.shot).length, topic.id).toBeLessThanOrEqual(3);
	});

	it("carries every live guide of the build in inventory order, each step with its target's kind", () => {
		const plan = buildGuidePlan(files);
		expect(plan.guides[0]!.id).toBe("add-an-item");
		const reference = plan.guides.find((guide) => (guide.id as string) === "add-an-item")!;
		expect(reference.steps.find((step) => step.id === "create")).toMatchObject({ target: "item-form.submit", kind: "commit", commit: true, advance: "done" });
		expect(reference.steps.find((step) => step.id === "open")).toMatchObject({ kind: "open", advance: "appear", appear: "item-form.url", nextAction: "click-target" });
	});

	it("prints a control the way the app does, in every language", () => {
		expect(guideControlLabel(files, "en", "common:nav.channels")).toBe((files.en!.common as { nav: { channels: string } }).nav.channels);
		expect(guideControlLabel(files, "en", "common:nav.notAKey")).toBeNull();
		expect(guideControlLabel({ en: { common: { add_one: "Add {{count}} item", add_other: "Add {{count}} items" } } }, "en", "common:add")).toBe("Add {*} items");
	});
});

it.runIf(!fixtures)("writes the plan for the walks", () => {
	const out = process.env.GUIDE_PLAN_OUT!;
	mkdirSync(dirname(out), { recursive: true });
	writeFileSync(out, `${JSON.stringify(buildGuidePlan(files), null, 2)}\n`);
});
