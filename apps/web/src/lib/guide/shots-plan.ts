// The plan the screenshot walks follow: every topic of a build with its steps in order, which steps are
// pictured, and, per language, the labels of the controls each step's text names, so a walk can prove they were on
// screen. Built from the registry and the locale files; written as JSON for the browser container (no TypeScript
// there) by `shots-plan.test.ts` when `GUIDE_PLAN_OUT` is set.
import { LIVE_GUIDE_IDS, type LiveGuideId } from "@sdkdue/db/guide-ids";
import { LIVE_GUIDES } from "./catalogue";
import { GUIDE_SHOTS_PER_TOPIC } from "./shots";
import { LIVE_GUIDE_TARGETS } from "./targets";
import type { LiveGuideTargetKind } from "./types";
import { guideUiKeys } from "./text";
import { GUIDE_TOPICS } from "./topics";

export const GUIDE_SHOT_LANGUAGES = ["en", "ar", "fr", "de", "es"] as const;
export type GuideShotLanguage = (typeof GUIDE_SHOT_LANGUAGES)[number];

export interface GuidePlanStep {
	id: string;
	shot: boolean;
	/** Per language, the labels of the controls the step's text names (`<ui>ns:key</ui>`). */
	controls: Record<GuideShotLanguage, string[]>;
}
export interface GuidePlanTopic {
	id: string;
	start: string;
	steps: GuidePlanStep[];
}
/** A live guide's step as a browser walk drives it. */
export interface GuidePlanLiveStep {
	id: string;
	topicStep: string;
	target: string | null;
	kind: LiveGuideTargetKind | null;
	opener: string | null;
	commit: boolean;
	optional: boolean;
	/** Passed when its target is not on the page (the account does not have it). */
	passWhenAbsent: boolean;
	/** The steps it needs: passed when one of them was skipped or postponed. */
	needs: readonly string[];
	/** Passed while this target shows: the step's work exists already. */
	doneWhen: string | null;
	advance: string;
	appear: string | null;
	nextAction: string | null;
}
export interface GuidePlanLiveGuide {
	id: LiveGuideId;
	start: string;
	steps: GuidePlanLiveStep[];
}
export interface GuidePlan {
	/** The live guides of this build, in inventory order. */
	guides: GuidePlanLiveGuide[];
	languages: readonly GuideShotLanguage[];
	topics: GuidePlanTopic[];
	/** Per language, every control key the topics name, with its label: a walk finds controls by what they print. */
	labels: Record<GuideShotLanguage, Record<string, string>>;
}

type Words = Record<string, unknown>;
/** `files[lng][namespace]` is a locale file's JSON. */
export type GuideLocaleFiles = Record<string, Record<string, Words | undefined> | undefined>;

function read(words: Words | undefined, path: string): unknown {
	let at: unknown = words;
	for (const part of path.split(".")) {
		if (!at || typeof at !== "object") return undefined;
		at = (at as Record<string, unknown>)[part];
	}
	return at;
}

/** A control's label as i18next would print it (a plural key reads its `_other` form). */
/** Stands for an interpolated value in a control label of the plan. */
export const GUIDE_LABEL_WILDCARD = "{*}";

export function guideControlLabel(files: GuideLocaleFiles, language: string, key: string): string | null {
	const [namespace, path] = key.split(/:(.*)/s) as [string, string];
	const words = files[language]?.[namespace];
	const value = read(words, path) ?? read(words, `${path}_other`);
	// A variable (a count, a name) becomes `{*}`: the screen check reads it as "any text", so "Add {{count}} items"
	// matches "Add 2 items".
	return typeof value === "string" ? value.replace(/\{\{[^}]+\}\}/g, GUIDE_LABEL_WILDCARD).replace(/\s+/g, " ").trim() : null;
}

export function buildGuidePlan(files: GuideLocaleFiles): GuidePlan {
	const topics = GUIDE_TOPICS.map((topic) => {
		const shots = topic.steps.filter((step) => step.shot).length;
		if (shots > GUIDE_SHOTS_PER_TOPIC) throw new Error(`${topic.id}: ${shots} pictured steps (at most ${GUIDE_SHOTS_PER_TOPIC})`);
		return {
			id: topic.id,
			start: topic.start,
			steps: topic.steps.map((step) => {
				const text = read(files.en?.guideTopics, `${topic.id}.steps.${step.id}.text`);
				const keys = typeof text === "string" ? guideUiKeys(text) : [];
				const controls = Object.fromEntries(GUIDE_SHOT_LANGUAGES.map((language) => [language, keys.map((key) => guideControlLabel(files, language, key) ?? key)])) as GuidePlanStep["controls"];
				return { id: step.id, shot: Boolean(step.shot), controls };
			}),
		};
	});
	const keys = [...new Set(JSON.stringify(files.en?.guideTopics ?? {}).match(/<ui>[^<>]+<\/ui>/g)?.flatMap((marker) => guideUiKeys(marker)) ?? [])].sort();
	const labels = Object.fromEntries(GUIDE_SHOT_LANGUAGES.map((language) => [language, Object.fromEntries(keys.map((key) => [key, guideControlLabel(files, language, key) ?? key]))])) as GuidePlan["labels"];
	const starts = new Map(topics.map((topic) => [topic.id, topic.start]));
	const guides = LIVE_GUIDE_IDS.flatMap((id) => (LIVE_GUIDES[id] ? [LIVE_GUIDES[id]!] : [])).map((guide) => ({
		id: guide.id,
		start: starts.get(guide.id) ?? "/dashboard",
		steps: guide.steps.map((step) => ({
			id: step.id,
			topicStep: step.topicStep,
			target: step.target ?? null,
			kind: step.target ? LIVE_GUIDE_TARGETS[step.target] : null,
			opener: step.opener ?? null,
			commit: Boolean(step.commit),
			optional: Boolean(step.optional),
			passWhenAbsent: Boolean(step.passWhenAbsent),
			needs: step.needs ?? [],
			doneWhen: step.doneWhen ?? null,
			advance: step.advanceOn.type,
			appear: step.advanceOn.type === "appear" ? step.advanceOn.target : null,
			nextAction: "nextAction" in step && step.nextAction ? step.nextAction : null,
		})),
	}));
	return { guides, languages: GUIDE_SHOT_LANGUAGES, topics, labels };
}
