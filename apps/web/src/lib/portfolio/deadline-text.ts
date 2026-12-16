/**
 * How every screen words a deadline (one wording): the same word for a status everywhere,
 * every date with the rule it comes from, and no guess where Google has published nothing. Numbers and dates
 * go through the shared formatters; the engine (`@sdkdue/db/deadline-status`) returns data only.
 *
 * @module lib/portfolio/deadline-text
 */

import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { DeadlineStatus } from "@sdkdue/db/listing-constants";
import { extensionWindowOpen, type StatusReason } from "@sdkdue/db/deadline-status";

import { formatCalendarDate } from "@/lib/date-format";
import type { TargetDeadline } from "@/types/portfolio";

/** "12 days left", "Today", "3 days ago"; null when there is no date. */
export function daysKey(days: number | null | undefined): { key: string; count?: number } | null {
	if (days === null || days === undefined) return null;
	if (days === 0) return { key: "deadline.today" };
	return days > 0 ? { key: "deadline.daysLeft", count: days } : { key: "deadline.daysPast", count: -days };
}

/** Statuses whose information relies on the customer's own confirmation. */
export const CONFIRMATION_REASONS: ReadonlySet<StatusReason> = new Set(["exemption_confirmed", "extension_running", "extension_ended", "extension_denied", "extension_requested"]);

/** The reasons an `unverified` target can have, each with its own advice. */
const UNVERIFIED_ADVICE: ReadonlySet<StatusReason> = new Set(["target_unknown", "no_target", "exemption_unconfirmed", "extension_unconfirmed", "extension_out_of_range", "no_rule"]);

/** An extension window as `extensionWindow` returns it; `undefined` while the rules are still loading. */
export type AdviceWindow = { until: string | null } | null | undefined;

/**
 * The "What to do next" advice for one target: chosen by reason for `unverified` and, for `overdue`, offering
 * an extension only while the governing rule's window is open on `today` (`extensionWindowOpen`). Returns a
 * `common` key and its values; the date is a raw `YYYY-MM-DD` for the caller to format.
 */
export function adviceKey(deadline: { status: DeadlineStatus; reason: StatusReason }, window: AdviceWindow, today: string): { key: string; until?: string } {
	if (deadline.status === "unverified" && UNVERIFIED_ADVICE.has(deadline.reason)) return { key: `deadline.nextStepUnverified.${deadline.reason}` };
	if (deadline.status !== "overdue") return { key: `deadline.nextStep.${deadline.status}` };
	// Still loading, or no published rule to measure a window against: no extension offer either way.
	if (window === undefined || window === null) return { key: "deadline.nextStep.overdue" };
	if (extensionWindowOpen(window, today)) return { key: "deadline.nextStepOverdue.open" };
	return { key: "deadline.nextStepOverdue.closed", until: window.until! };
}

/**
 * The general "What to do next" for overdue on the Help page, which names no listing: the extension is offered only
 * while at least one published rule's window is open, else the latest end date is given.
 */
export function overdueHelpKey(rules: readonly { state: string; extensionUntil?: string | null }[] | undefined, today: string): { key: string; until?: string } {
	const published = (rules ?? []).filter((rule) => rule.state === "published");
	if (published.length === 0) return { key: "deadline.nextStep.overdue" };
	if (published.some((rule) => extensionWindowOpen({ until: rule.extensionUntil ?? null }, today))) return { key: "deadline.nextStepOverdue.helpOpen" };
	return { key: "deadline.nextStepOverdue.helpClosed", until: published.map((rule) => rule.extensionUntil!).sort().at(-1)! };
}

export function useDeadlineText() {
	const { t, i18n } = useTranslation("common");
	const language = i18n.language;
	const date = useCallback((value: string | null | undefined) => formatCalendarDate(value, language), [language]);
	const days = useCallback((value: number | null | undefined) => {
		const key = daysKey(value);
		return key ? t(key.key, key.count === undefined ? undefined : { count: key.count }) : null;
	}, [t]);
	const status = useCallback((value: DeadlineStatus) => t(`deadlineStatus.${value}`), [t]);
	const reason = useCallback((value: StatusReason) => t(`deadline.reason.${value}`), [t]);
	const nextStep = useCallback((value: DeadlineStatus) => t(`deadline.nextStep.${value}`), [t]);
	/** The advice for one target (`adviceKey`), its date formatted. */
	const advice = useCallback(
		(deadline: { status: DeadlineStatus; reason: StatusReason }, window: AdviceWindow, today: string) => {
			const { key, until } = adviceKey(deadline, window, today);
			return t(key, until ? { date: date(until) } : undefined);
		},
		[t, date],
	);
	/** "Rule 2026, version 1", or the plain sentence that no rule is published. */
	const rule = useCallback(
		(deadline: Pick<TargetDeadline, "ruleCycle" | "ruleVersion">) =>
			deadline.ruleCycle && deadline.ruleVersion !== null ? t("deadline.rule", { cycle: deadline.ruleCycle, version: deadline.ruleVersion }) : t("deadline.noRule"),
		[t],
	);
	/** The information-only line about a later rule; when none is published, says exactly that. */
	const next = useCallback(
		(deadline: Pick<TargetDeadline, "next">) => {
			const hint = deadline.next;
			if (!hint) return t("deadline.noNextCycle");
			if (hint.state === "provisional" || hint.newUpdateMinApi === null || !hint.effectiveDate) return t("deadline.provisional", { cycle: hint.cycle });
			return t("deadline.upcoming", { level: hint.newUpdateMinApi, date: date(hint.effectiveDate) });
		},
		[t, date],
	);
	/** "1 item needs confirmation": the note next to a listing headline that outranks its unverified targets. */
	const needsConfirmation = useCallback((count: number) => t("deadline.needsConfirmation", { count }), [t]);
	/** "Counts as Overdue until confirmed.": an unverified target's `underlying` status. */
	const countsAs = useCallback((value: DeadlineStatus) => t("deadline.countsAs", { status: t(`deadlineStatus.${value}`) }), [t]);
	return { date, days, status, reason, nextStep, advice, rule, next, needsConfirmation, countsAs, formFactor: (value: string) => t(`formFactor.${value}`) };
}
