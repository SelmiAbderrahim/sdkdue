/**
 * The rule set the public pages show.
 *
 * The prerender embeds `snapshot.json` — the output of `policy.public.rules` when the site was built
 * (`make rules-snapshot`) — so every API level and date on a public page comes from the rule table, never
 * from copy. After the page loads, `usePublicRules` asks the server again and shows its answer. An empty
 * table is shown as "being verified", never filled in from anything else.
 *
 * No React Query and no tRPC client here: public pages ship no signed-in code, and the prerender renders
 * without providers. One plain GET of the public procedure, validated by hand.
 *
 * @module lib/public-rules
 */

import { useEffect, useState } from "react";
import { FORM_FACTORS, type FormFactor, type PolicyRuleState } from "@sdkdue/db/listing-constants";
import { FORM_FACTOR_SLUGS } from "@sdkdue/db/public-paths";

import snapshot from "./snapshot.json";

/** What `policy.public.rules` returns for one rule (`toPublicRule` on the server). */
export interface PublicRule {
	cycle: string;
	formFactor: FormFactor;
	newUpdateMinApi: number | null;
	existingMinApi: number | null;
	/** `YYYY-MM-DD`. */
	effectiveDate: string | null;
	extensionUntil: string | null;
	state: Exclude<PolicyRuleState, "retired">;
	sourceUrl: string;
	checkedAt: string;
	note: string | null;
}

export { FORM_FACTOR_SLUGS };
export type FormFactorSlug = (typeof FORM_FACTOR_SLUGS)[FormFactor];

/** Google's pages the rules are read from. Shown even when the table is empty. */
export const RULE_SOURCES = [
	"https://developer.android.com/google/play/requirements/target-sdk",
	"https://support.google.com/googleplay/android-developer/answer/11926878",
	"https://support.google.com/googleplay/android-developer/answer/16561298",
] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isLevel = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 99);
const isDate = (value: unknown): value is string | null => value === null || (typeof value === "string" && DATE.test(value));

/** A rule from the network or the snapshot, or null when any field is not what the server sends. */
export function parsePublicRule(value: unknown): PublicRule | null {
	if (!value || typeof value !== "object") return null;
	const rule = value as Record<string, unknown>;
	if (typeof rule.cycle !== "string" || !/^\d{4}$/.test(rule.cycle)) return null;
	if (!(FORM_FACTORS as readonly unknown[]).includes(rule.formFactor)) return null;
	if (rule.state !== "published" && rule.state !== "provisional") return null;
	if (!isLevel(rule.newUpdateMinApi) || !isLevel(rule.existingMinApi)) return null;
	if (!isDate(rule.effectiveDate) || !isDate(rule.extensionUntil)) return null;
	if (typeof rule.checkedAt !== "string" || !DATE.test(rule.checkedAt)) return null;
	if (typeof rule.sourceUrl !== "string" || !rule.sourceUrl.startsWith("https://")) return null;
	if (rule.note !== null && typeof rule.note !== "string") return null;
	return {
		cycle: rule.cycle,
		formFactor: rule.formFactor as FormFactor,
		newUpdateMinApi: rule.newUpdateMinApi,
		existingMinApi: rule.existingMinApi,
		effectiveDate: rule.effectiveDate,
		extensionUntil: rule.extensionUntil,
		state: rule.state,
		sourceUrl: rule.sourceUrl,
		checkedAt: rule.checkedAt,
		note: rule.note,
	};
}

/** Every valid rule of a list; null when the list itself is malformed or holds an invalid rule. */
export function parsePublicRules(value: unknown): PublicRule[] | null {
	if (!Array.isArray(value)) return null;
	const rules = value.map(parsePublicRule);
	return rules.every((rule): rule is PublicRule => rule !== null) ? rules : null;
}

/** The rule set embedded at build time. */
export const SNAPSHOT_RULES: readonly PublicRule[] = parsePublicRules((snapshot as { rules: unknown }).rules) ?? [];

/**
 * The earliest `checkedAt` of a rule set ("rules checked on …"), or null when it is empty: every rule shown was checked
 * on that day or later, so the claim never covers a rule that was read longer ago.
 */
export function rulesCheckedOn(rules: readonly PublicRule[]): string | null {
	return rules.reduce<string | null>((earliest, rule) => (earliest === null || rule.checkedAt < earliest ? rule.checkedAt : earliest), null);
}

const isComplete = (rule: PublicRule): boolean => rule.state === "published" && rule.newUpdateMinApi !== null && rule.existingMinApi !== null && rule.effectiveDate !== null;

/**
 * The published rule a form factor is held to now: the latest cycle whose date has come, else the next
 * published one. Null when nothing is published for it.
 */
export function currentRule(rules: readonly PublicRule[], formFactor: FormFactor, today: string): PublicRule | null {
	const published = rules.filter((rule) => rule.formFactor === formFactor && isComplete(rule));
	const inForce = published.filter((rule) => rule.effectiveDate! <= today).sort((a, b) => (a.effectiveDate! < b.effectiveDate! ? 1 : -1));
	if (inForce[0]) return inForce[0];
	return published.sort((a, b) => (a.effectiveDate! < b.effectiveDate! ? -1 : 1))[0] ?? null;
}

/** A published rule whose date is still ahead (shown as "next"), or null. */
export function upcomingRule(rules: readonly PublicRule[], formFactor: FormFactor, today: string): PublicRule | null {
	return rules.filter((rule) => rule.formFactor === formFactor && isComplete(rule) && rule.effectiveDate! > today).sort((a, b) => (a.effectiveDate! < b.effectiveDate! ? -1 : 1))[0] ?? null;
}

/** A provisional rule for a later cycle (a heads-up only; never a level or date that is not in the table). */
export function provisionalRule(rules: readonly PublicRule[], formFactor: FormFactor): PublicRule | null {
	return rules.filter((rule) => rule.formFactor === formFactor && rule.state === "provisional").sort((a, b) => (a.cycle < b.cycle ? -1 : 1))[0] ?? null;
}

/** The form factor a requirement page slug names, or null. */
export function formFactorFromSlug(slug: string): FormFactor | null {
	const entry = Object.entries(FORM_FACTOR_SLUGS).find(([, value]) => value === slug);
	return entry ? (entry[0] as FormFactor) : null;
}

/** Today's calendar date in the reader's own zone (the calculator's "today"). */
export function localToday(now: Date = new Date()): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Same-origin unless the build points at another server (as `lib/api/trpc` does). */
const SERVER_URL: string = import.meta.env.VITE_SERVER_URL ?? "";

/** One GET of `policy.public.rules`; null on any failure (the snapshot then stays). */
export async function fetchPublicRules(signal?: AbortSignal): Promise<PublicRule[] | null> {
	try {
		const response = await fetch(`${SERVER_URL}/api/trpc/policy.public.rules`, { signal, headers: { Accept: "application/json" }, credentials: "omit" });
		if (!response.ok) return null;
		const body = (await response.json()) as { result?: { data?: { json?: unknown } } };
		return parsePublicRules(body.result?.data?.json);
	} catch {
		return null;
	}
}

export interface PublicRulesState {
	rules: readonly PublicRule[];
	/** `snapshot` until the server answered, then `live`. */
	source: "snapshot" | "live";
	checkedOn: string | null;
}

/** The snapshot first (identical to the prerendered HTML), then the server's current answer. */
export function usePublicRules(): PublicRulesState {
	const [state, setState] = useState<PublicRulesState>(() => ({ rules: SNAPSHOT_RULES, source: "snapshot", checkedOn: rulesCheckedOn(SNAPSHOT_RULES) }));
	useEffect(() => {
		const controller = new AbortController();
		void fetchPublicRules(controller.signal).then((rules) => {
			if (rules && !controller.signal.aborted) setState({ rules, source: "live", checkedOn: rulesCheckedOn(rules) });
		});
		return () => controller.abort();
	}, []);
	return state;
}
