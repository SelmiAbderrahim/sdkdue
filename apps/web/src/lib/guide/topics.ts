// The how-to guide's one registry: every topic, its group, its ordered steps, the topics to read before
// and after it, the dashboard route the task begins on, and the date it was last checked against the app. It drives
// the public `/guide` pages, the live guides, the picker, the search, the sitemap and `llms.txt`. The ids are held
// equal to `@sdkdue/db/guide-ids` by a test; the words live in the `guide` and `guideTopics` namespaces.
import type { GuideTopicId } from "@sdkdue/db/guide-ids";
import type { HelpTopic } from "@/lib/help-topics";

export const GUIDE_GROUPS = ["start", "portfolio", "reminders", "developers"] as const;
export type GuideGroup = (typeof GUIDE_GROUPS)[number];

export interface GuideTopicStep {
	/** Lower-case kebab-case, unique in its topic: the key of its words and its `#step-<id>` anchor. */
	id: string;
	/** A screenshot in five languages (`/guide-shots/<lng>/<slug>/<step>.webp`); at most three per topic. */
	shot?: true;
}

export interface GuideTopic {
	/** The English slug: `/guide/<id>`. */
	id: GuideTopicId;
	group: GuideGroup;
	steps: readonly GuideTopicStep[];
	/** Topics to read first ("Before you start"). */
	before: readonly GuideTopicId[];
	related: readonly GuideTopicId[];
	/** Where the task begins: a dashboard route without parameters ("Open {page} in the app"), or a public auth page. */
	start: string;
	/** The day the topic was last checked against the app (ISO date). */
	updatedOn: string;
	/** The in-app help page (`/dashboard/help/<topic>`) that explains the subject further. */
	help?: HelpTopic;
}

const UPDATED = "2026-12-13";
/** Step ids; a trailing `*` marks a step pictured on the public page. */
const s = (...ids: string[]): GuideTopicStep[] => ids.map((id) => (id.endsWith("*") ? { id: id.slice(0, -1), shot: true } : { id }));

/** Every topic, in the index's order. */
export const GUIDE_TOPICS: readonly GuideTopic[] = [
	// The index's order is `GUIDE_TOPIC_IDS`'s; the picker and the index group them.
	{ id: "add-your-first-listing", group: "start", steps: s("open*", "details*", "form-factors", "add", "result*"), before: [], related: ["import-a-portfolio-from-csv", "read-a-deadline-status", "set-reminder-stages-and-a-channel"], start: "/dashboard", updatedOn: UPDATED, help: "statuses" },
	{ id: "import-a-portfolio-from-csv", group: "start", steps: s("open", "template", "file*", "preview*", "apply", "result*"), before: [], related: ["add-your-first-listing", "read-a-deadline-status", "export-the-exception-register"], start: "/dashboard/import", updatedOn: UPDATED, help: "csv" },
	{ id: "read-a-deadline-status", group: "start", steps: s("counts*", "column", "open", "header*", "targets*", "help"), before: ["add-your-first-listing"], related: ["record-an-extension", "add-upgrade-evidence", "export-the-exception-register"], start: "/dashboard", updatedOn: UPDATED, help: "statuses" },
	{ id: "record-an-extension", group: "portfolio", steps: s("open", "tab*", "add", "details*", "confirm*", "save"), before: ["read-a-deadline-status"], related: ["add-upgrade-evidence", "export-the-exception-register"], start: "/dashboard", updatedOn: UPDATED, help: "rules" },
	{ id: "add-upgrade-evidence", group: "portfolio", steps: s("open", "tab*", "add", "details*", "save*"), before: ["read-a-deadline-status"], related: ["record-an-extension", "push-from-ci-with-an-api-key", "export-the-exception-register"], start: "/dashboard", updatedOn: UPDATED, help: "statuses" },
	{ id: "set-reminder-stages-and-a-channel", group: "reminders", steps: s("open", "switch", "stages*", "save", "channels", "add*", "details*", "create"), before: ["add-your-first-listing"], related: ["read-a-deadline-status", "push-from-ci-with-an-api-key"], start: "/dashboard/settings/reminders", updatedOn: UPDATED, help: "reminders" },
	{ id: "push-from-ci-with-an-api-key", group: "developers", steps: s("open*", "create*", "copy", "pipeline*"), before: ["add-your-first-listing"], related: ["add-upgrade-evidence", "set-reminder-stages-and-a-channel"], start: "/dashboard/api-keys", updatedOn: UPDATED, help: "ci" },
	{ id: "export-the-exception-register", group: "portfolio", steps: s("filter*", "open", "format*", "prepared-for*", "download"), before: ["read-a-deadline-status"], related: ["record-an-extension", "add-upgrade-evidence"], start: "/dashboard", updatedOn: UPDATED, help: "statuses" },
];

export function guideTopicById(id: string): GuideTopic | undefined {
	return GUIDE_TOPICS.find((topic) => topic.id === id);
}
