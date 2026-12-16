import { describe, expect, it, vi } from "vitest";
import { FIXTURE_GUIDES } from "@/test/guide-fixtures/guides";
import { FIXTURE_GUIDE_IDS, fixtureId } from "@/test/guide-fixtures/ids";
import { nextGuideAfter } from "./next";

vi.mock("@sdkdue/db/guide-ids", async (original) => (await import("@/test/guide-fixtures/ids")).mockGuideIds(await original<object>()));

describe("the done card's next guide", () => {
	it("never offers a guide the account is past", () => {
		const own = FIXTURE_GUIDES["add-an-item"]!.next!;
		const next = nextGuideAfter(fixtureId("add-an-item"), FIXTURE_GUIDES, [], undefined, (id) => id === own);
		expect(next).not.toBe(own);
		expect(next).not.toBeNull();
	});

	it("follows the guide's own next while it is still to do", () => {
		expect(nextGuideAfter(fixtureId("add-an-item"), FIXTURE_GUIDES, [])).toBe(FIXTURE_GUIDES["add-an-item"]!.next);
	});

	it("walks the whole inventory: finishing each offered guide in turn reaches every live guide", () => {
		const done: string[] = [];
		let at: string | null = FIXTURE_GUIDE_IDS[0]!;
		while (at) {
			done.push(at);
			at = nextGuideAfter(fixtureId(at), FIXTURE_GUIDES, done.map(fixtureId));
		}
		expect([...done].sort()).toEqual(Object.keys(FIXTURE_GUIDES).sort());
	});

	it("never offers a completed guide, and nothing once all are done", () => {
		expect(nextGuideAfter(fixtureId("post-an-update"), FIXTURE_GUIDES, Object.keys(FIXTURE_GUIDES).map(fixtureId))).toBeNull();
		const next = nextGuideAfter(fixtureId("post-an-update"), FIXTURE_GUIDES, [fixtureId("subscribe-to-updates")]);
		expect(next).not.toBe("subscribe-to-updates");
		expect(next).not.toBeNull();
	});
});

describe("the same group first", () => {
	it("offers the next unfinished guide of the finished guide's group before any other", () => {
		const groupOf = (id: string) => (FIXTURE_GUIDE_IDS.indexOf(id) % 3 === 0 ? "one" : "two");
		const ids = Object.keys(FIXTURE_GUIDES);
		for (const id of ids) {
			const sameGroupOpen = ids.filter((other) => other !== id && groupOf(other) === groupOf(id));
			const next = nextGuideAfter(fixtureId(id), FIXTURE_GUIDES, [], groupOf);
			if (sameGroupOpen.length > 0) expect(groupOf(next!), id).toBe(groupOf(id));
			// Once the group is finished, the chain still goes on.
			expect(nextGuideAfter(fixtureId(id), FIXTURE_GUIDES, sameGroupOpen.map(fixtureId), groupOf), id).not.toBeNull();
		}
	});
});
