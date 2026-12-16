/**
 * The closed lists of the in-app live guide ("Guide me") and the how-to guide:
 * topic ids (English slugs), the ids that have a live guide and where a guide
 * can be started from.
 *
 * Eight topics, each with a live guide and a public page.
 *
 * Pure and import-free: the server validates the completion procedure with
 * these ids, and the web app's registry is held equal to them by a test.
 *
 * @module @sdkdue/db/guide-ids
 */

/** Every topic of the how-to guide, by its English slug, in the order the index lists them. */
export const GUIDE_TOPIC_IDS = [
	"add-your-first-listing",
	"import-a-portfolio-from-csv",
	"read-a-deadline-status",
	"record-an-extension",
	"add-upgrade-evidence",
	"set-reminder-stages-and-a-channel",
	"push-from-ci-with-an-api-key",
	"export-the-exception-register",
] as const;
export type GuideTopicId = (typeof GUIDE_TOPIC_IDS)[number];

/** The topics without a live guide, each with its reason. Every other topic has one. */
export const GUIDE_TOPICS_WITHOUT_LIVE_GUIDE: Readonly<Partial<Record<GuideTopicId, string>>> = {};

/** The topics that have a live guide, in the index's order. */
export const LIVE_GUIDE_IDS: readonly GuideTopicId[] = GUIDE_TOPIC_IDS.filter((id) => !(id in GUIDE_TOPICS_WITHOUT_LIVE_GUIDE));
export type LiveGuideId = GuideTopicId;

/** Where a live guide was started from. */
export const GUIDE_START_SOURCES = ["picker", "suggestion", "checklist", "search", "deep_link", "next", "resume", "help"] as const;
export type GuideStartSource = (typeof GUIDE_START_SOURCES)[number];

/** The query parameter of the deep link `/dashboard?guide=<id>`. */
export const GUIDE_QUERY_PARAM = "guide";

export function isGuideTopicId(value: unknown): value is GuideTopicId {
	return typeof value === "string" && (GUIDE_TOPIC_IDS as readonly string[]).includes(value);
}

export function isLiveGuideId(value: unknown): value is LiveGuideId {
	return typeof value === "string" && (LIVE_GUIDE_IDS as readonly string[]).includes(value);
}

/**
 * Whether a value has the shape of a guide id (a short kebab-case slug): what a
 * link's parameter is kept by, before `isLiveGuideId` says whether it is one.
 */
export function hasGuideIdShape(value: unknown): value is string {
	return typeof value === "string" && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
