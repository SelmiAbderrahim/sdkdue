// The fixture registry the engine, runtime and picker tests run on, apart from SDKDue's own guides, so they keep testing
// every engine path (menus, panels) whatever the real registry holds.
// Tests mock `@sdkdue/db/guide-ids` with it: `vi.mock("@sdkdue/db/guide-ids", async (original) => mockGuideIds(await original()))`.
import type { LiveGuideId } from "@sdkdue/db/guide-ids";

export const FIXTURE_GUIDE_IDS: string[] = [
	"add-an-item",
	"set-a-default-channel",
	"connect-a-channel",
	"close-a-ticket",
	"use-your-own-domain",
	"add-a-badge",
	"read-an-item",
	"tour-the-items-page",
	"change-your-language",
	"post-an-update",
	"subscribe-to-updates",
	"change-a-plan",
];

/** A fixture id typed as a live guide id: the tests run on the fixture registry (`mockGuideIds`), not SDKDue's ids. */
export function fixtureId(id: string): LiveGuideId {
	return id as LiveGuideId;
}

/** Fixture guides keyed by fixture ids, typed as a registry of live guides. */
export function fixtureGuides<T>(guides: Readonly<Record<string, T>>): Readonly<Partial<Record<LiveGuideId, T>>> {
	return guides as Readonly<Partial<Record<LiveGuideId, T>>>;
}

export function mockGuideIds<T extends object>(actual: T, ids: string[] = FIXTURE_GUIDE_IDS) {
	const has = (value: unknown): value is string => typeof value === "string" && ids.includes(value);
	return { ...actual, GUIDE_TOPIC_IDS: ids, LIVE_GUIDE_IDS: ids, isGuideTopicId: has, isLiveGuideId: has };
}
