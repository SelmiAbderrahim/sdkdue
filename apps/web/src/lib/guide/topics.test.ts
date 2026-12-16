import { describe, expect, it } from "vitest";
import { GUIDE_TOPIC_IDS } from "@sdkdue/db/guide-ids";
import { guideRouteIsValid } from "./location";
import { GUIDE_GROUPS, GUIDE_TOPICS, guideTopicById } from "./topics";

const STEP_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("the guide's registry", () => {
	it("holds every topic of `@sdkdue/db/guide-ids`, once and in the same order", () => {
		expect(GUIDE_TOPICS.map((topic) => topic.id)).toEqual([...GUIDE_TOPIC_IDS]);
	});

	it("finds a topic by its id, and nothing for any other word", () => {
		for (const id of GUIDE_TOPIC_IDS) expect(guideTopicById(id)?.id).toBe(id);
		expect(guideTopicById("not-a-topic")).toBeUndefined();
	});

	it("gives every topic a group, steps, links to real topics and at most three screenshots", () => {
		for (const topic of GUIDE_TOPICS) {
			expect(GUIDE_GROUPS, topic.id).toContain(topic.group);
			expect(topic.steps.length, topic.id).toBeGreaterThanOrEqual(2);
			const steps = topic.steps.map((step) => step.id);
			expect(new Set(steps).size, topic.id).toBe(steps.length);
			for (const id of steps) expect(id, topic.id).toMatch(STEP_ID);
			expect(topic.steps.filter((step) => step.shot).length, topic.id).toBeLessThanOrEqual(3);
			for (const other of [...topic.before, ...topic.related]) {
				expect(GUIDE_TOPIC_IDS, `${topic.id} → ${other}`).toContain(other);
				expect(other, topic.id).not.toBe(topic.id);
			}
			expect(topic.start === "/signup" || guideRouteIsValid(topic.start), topic.id).toBe(true);
			expect(topic.updatedOn, topic.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		}
	});

	it("leaves no group without topics once there are topics", () => {
		if (GUIDE_TOPICS.length === 0) return;
		for (const group of GUIDE_GROUPS) expect(GUIDE_TOPICS.some((topic) => topic.group === group), group).toBe(true);
	});
});
