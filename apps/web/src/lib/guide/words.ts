// The guide's words: two namespaces outside `NAMESPACES`, loaded on demand — when the picker first opens,
// when a guide starts, and in the `/guide` routes' loaders. `guide` holds the guide's own interface words, the public
// page frame, the group names and each topic's title, summary and keywords; `guideTopics` each topic's full text.
import type { i18n as I18n, TFunction } from "i18next";
import type { GuideTopicId, LiveGuideId } from "@sdkdue/db/guide-ids";
import type { LiveGuideStep } from "./types";
import type { GuideGroup } from "./topics";
import { guideSearchIgnoreList, type GuideSearchOptions, type GuideUnsupportedId } from "./search";

export const GUIDE_NAMESPACES = ["guide", "guideTopics"] as const;

/** Loads both namespaces for the current language; resolves when they are there. */
export function loadGuideWords(i18n: I18n): Promise<void> {
	return i18n.loadNamespaces([...GUIDE_NAMESPACES]).then(() => undefined);
}

export function guideWordsLoaded(i18n: I18n): boolean {
	const language = i18n.resolvedLanguage ?? i18n.language;
	return GUIDE_NAMESPACES.every((ns) => i18n.hasResourceBundle(language, ns) || i18n.hasResourceBundle("en", ns));
}

export function guideTopicTitle(t: TFunction, id: GuideTopicId): string {
	return t(`guide:topics.${id}.title`);
}

/** The words a topic is found by, besides its title: one comma-separated line per language (`،` in Arabic). */
export function guideTopicKeywords(t: TFunction, id: GuideTopicId): string[] {
	return t(`guide:topics.${id}.keywords`).split(/[,،]/).map((word) => word.trim()).filter(Boolean);
}

export function guideGroupName(t: TFunction, group: GuideGroup): string {
	return t(`guide:groups.${group}`);
}

/**
 * A live step's title and sentence: its written step's, or the live guide's own where the written one does not fit a
 * card — its own title (`guideTopics:<topic>.liveTitle.<step>`: every step of a guide has a title of its own) and its
 * own sentence (`guideTopics:<topic>.live.<step>`), or the sentence for what the page shows now
 * (`live.<step>-present` / `-absent`).
 */
/** "⌘K" on an Apple platform, "Ctrl K" elsewhere: the keys the dashboard's search answers to on this device. */
export function guideSearchShortcut(platform: string = typeof navigator === "undefined" ? "" : ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "")): string {
	return /mac|iphone|ipad|ipod/i.test(platform) ? "⌘K" : "Ctrl K";
}

export function guideStepWords(t: TFunction, i18n: I18n, guide: LiveGuideId, step: LiveGuideStep, variant?: "present" | "absent"): { title: string; text: string } {
	const base = `guideTopics:${guide}.steps.${step.topicStep}`;
	const ownTitle = `guideTopics:${guide}.liveTitle.${step.id}`;
	const own = `guideTopics:${guide}.live.${step.id}`;
	const varied = variant ? `${own}-${variant}` : null;
	// The search shortcut of the person's own platform: never both.
	const values = { shortcut: guideSearchShortcut() };
	const text = varied && i18n.exists(varied) ? t(varied, values) : i18n.exists(own) ? t(own, values) : t(`${base}.text`, values);
	return { title: i18n.exists(ownTitle) ? t(ownTitle) : t(`${base}.title`), text };
}

/** The done card's line: the topic's result sentence. */
export function guideResultLine(t: TFunction, i18n: I18n, guide: LiveGuideId): string | null {
	const key = `guideTopics:${guide}.result`;
	return i18n.exists(key) ? t(key) : null;
}

/** The page names a step's route is known by: the navigation's own labels (`common:nav.*`). */
const SCREEN_KEYS: ReadonlyArray<readonly [RegExp, string]> = [
	[/^\/dashboard\/import/, "<ui>common:nav.import</ui>"],
	[/^\/dashboard\/settings\/reminders/, "<ui>common:nav.reminders</ui>"],
	[/^\/dashboard\/settings\/channels/, "<ui>common:nav.channels</ui>"],
	[/^\/dashboard\/api-keys/, "<ui>common:nav.apiKeys</ui>"],
	[/^\/dashboard\/api-docs/, "<ui>common:nav.apiDocs</ui>"],
	[/^\/dashboard\/billing/, "<ui>common:nav.billing</ui>"],
	[/^\/dashboard\/help/, "<ui>common:nav.help</ui>"],
	[/^\/dashboard\/listings\//, "<ui>common:nav.portfolio</ui>"],
	[/^\/dashboard(\?|$)/, "<ui>common:nav.portfolio</ui>"],
];

/**
 * The name of a step's screen for the away card ("This step is on another page: {screen}"): the
 * navigation label of its page as a control chip.
 */
export function guideScreenName(route: string | undefined): string | null {
	if (!route) return null;
	return SCREEN_KEYS.find(([pattern]) => pattern.test(route))?.[1] ?? null;
}

/** The search's words in the reader's language: its filler words and the terms of what SDKDue does not have. */
export function guideSearchOptions(t: TFunction): GuideSearchOptions & { unsupportedTerms: (id: GuideUnsupportedId) => string[] } {
	return {
		ignore: guideSearchIgnoreList(t("guide:search.ignore")),
		unsupportedTerms: (id) => guideSearchIgnoreList(t(`guide:search.unsupported.${id}.terms`)),
	};
}
