/**
 * The in-app help pages (`/dashboard/help/$topic`). Screens link to them with `HelpLink`; the help
 * route renders a topic only when it is in this list (anything else is the shared not-found page).
 *
 * @module lib/help-topics
 */

/** Every topic, in index order. */
export const HELP_TOPICS = ["statuses", "rules", "csv", "ci", "reminders", "extensions", "evidence", "exemptions"] as const;
export type HelpTopic = (typeof HELP_TOPICS)[number];

export function isHelpTopic(value: unknown): value is HelpTopic {
	return typeof value === "string" && (HELP_TOPICS as readonly string[]).includes(value);
}
