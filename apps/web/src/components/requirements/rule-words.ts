/**
 * Shared wording helpers for the requirement pages and the rule table: every level and date is printed from the
 * rule data (through interpolation), never typed into copy.
 *
 * @module components/requirements/rule-words
 */

import { useTranslation } from "react-i18next";
import { extensionWindowOpen } from "@sdkdue/db/deadline-status";

import { formatCalendarDate } from "@/lib/date-format";
import type { PublicRule } from "@/lib/public-rules";

/** Whether a complete published rule is already in force on `today`, or still ahead. */
export function ruleTiming(rule: PublicRule, today: string): "inForce" | "upcoming" {
	return rule.effectiveDate !== null && rule.effectiveDate <= today ? "inForce" : "upcoming";
}

/**
 * Whether the extension window of a rule has ended, is still open, or was not published. One date rule with the
 * engine (`extensionWindowOpen`): on the end date itself the window has ended.
 */
export function extensionTiming(rule: PublicRule, today: string): "ended" | "open" | "none" {
	if (!rule.extensionUntil) return "none";
	return extensionWindowOpen({ until: rule.extensionUntil }, today) ? "open" : "ended";
}

/** A calendar date of the rule table in the page language. */
export function useRuleDate(): (value: string) => string {
	const { i18n } = useTranslation();
	return (value: string) => formatCalendarDate(value, i18n.language);
}
