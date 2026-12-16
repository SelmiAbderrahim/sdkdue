// What the public `/guide` pages read of the registry: addresses, the page a topic starts on, and the
// filter's matching. Pure and router-free, so the pages prerender under `renderToStaticMarkup`.
import { LIVE_GUIDE_IDS, type GuideTopicId } from "@sdkdue/db/guide-ids";
import { guideSearchMatch, type GuideSearchOptions } from "./search";
import type { GuideTopic } from "./topics";

export const GUIDE_INDEX_PATH = "/guide";

export function guideTopicPath(id: GuideTopicId): string {
	return `${GUIDE_INDEX_PATH}/${id}`;
}

/** The public guide's address in the interface language: English bare, the others with `?lng=` (public SEO rules). */
export function publicGuideHref(language: string, topic?: string): string {
	const path = topic ? guideTopicPath(topic as GuideTopicId) : GUIDE_INDEX_PATH;
	const lng = language.split("-")[0];
	return lng && lng !== "en" && ["ar", "fr", "de", "es"].includes(lng) ? `${path}?lng=${lng}` : path;
}

/** The deep link that starts a topic's live guide. Never carries `lng`: the app keeps its own language. */
export function guideShowMeHref(id: GuideTopicId): string | null {
	return (LIVE_GUIDE_IDS as readonly string[]).includes(id) ? `/dashboard?guide=${id}` : null;
}

/** The label key of the page a topic starts on, as the navigation prints it ("Open {page} in the app"). */
const START_PAGE_KEYS: Readonly<Record<string, string>> = {
	"/dashboard": "common:nav.portfolio",
	"/dashboard/import": "common:nav.import",
	"/dashboard/developer-accounts": "common:nav.developerAccounts",
	"/dashboard/settings/reminders": "common:nav.reminders",
	"/dashboard/settings/channels": "common:nav.channels",
	"/dashboard/channels": "common:nav.channels",
	"/dashboard/api-keys": "common:nav.apiKeys",
	"/dashboard/api-docs": "common:nav.apiDocs",
};

export function guideStartPageKey(start: string): string | null {
	return START_PAGE_KEYS[start] ?? START_PAGE_KEYS[start.split("?")[0]!] ?? null;
}

/**
 * Whether a topic row matches the filter: the guides' one matcher (`search.ts`) over its title and its summary and
 * keywords, the reader's filler words left out.
 */
export function guideTopicMatches(query: string, title: string, rest: readonly string[], options: GuideSearchOptions = {}): boolean {
	return guideSearchMatch(query, title, rest, options) !== null;
}

/** A topic's "If something does not work" entry as a description list item: the first sentence, then the rest. */
export function guideTroubleParts(text: string): { problem: string; fix: string } | null {
	const at = text.search(/[.!?؟。]\s/);
	if (at < 0) return null;
	return { problem: text.slice(0, at + 1).trim(), fix: text.slice(at + 2).trim() };
}

export type { GuideTopic };
