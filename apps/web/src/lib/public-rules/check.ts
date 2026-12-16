/**
 * The deadline check (`/deadline-check`): the status engine from `@sdkdue/db` run in the browser on the
 * published rule set. Nothing typed leaves the page; nothing is reimplemented here — the rules are mapped to
 * the engine's input and its answer is returned unchanged.
 *
 * @module lib/public-rules/check
 */

import { computeTargetStatus, type StatusRule, type TargetStatus } from "@sdkdue/db/deadline-status";
import { API_LEVEL_MAX, API_LEVEL_MIN, type FormFactor } from "@sdkdue/db/listing-constants";

import type { PublicRule } from "./index";

/** Apps one check holds (the "free three-app snapshot"). */
export const CHECK_APPS_MAX = 3;

export interface CheckEntry {
	formFactor: FormFactor;
	/** Null when not filled in yet. */
	targetSdk: number | null;
}

/** The engine's rule input. Public rules carry no id or version: the cycle and form factor name them. */
export function toStatusRules(rules: readonly PublicRule[]): StatusRule[] {
	return rules.map((rule) => ({
		policyRuleId: `${rule.cycle}:${rule.formFactor}`,
		version: 0,
		cycle: rule.cycle,
		formFactor: rule.formFactor,
		state: rule.state,
		newUpdateMinApi: rule.newUpdateMinApi,
		existingMinApi: rule.existingMinApi,
		effectiveDate: rule.effectiveDate,
		extensionUntil: rule.extensionUntil,
	}));
}

/** A typed API level, or null when it is not a whole number in the accepted range. */
export function parseApiLevel(value: string): number | null {
	const trimmed = value.trim();
	if (!/^\d{1,2}$/.test(trimmed)) return null;
	const level = Number(trimmed);
	return level >= API_LEVEL_MIN && level <= API_LEVEL_MAX ? level : null;
}

/** The status of one app on `today`: no exemption, no extension (a public check claims neither). */
export function checkApp(entry: CheckEntry, rules: readonly PublicRule[], today: string): TargetStatus {
	return computeTargetStatus({
		target: { formFactor: entry.formFactor, targetSdk: entry.targetSdk },
		listing: { exempt: false, exemptConfirmedBy: null, exemptConfirmedAt: null },
		extensions: [],
		rules: toStatusRules(rules),
		today,
	});
}
