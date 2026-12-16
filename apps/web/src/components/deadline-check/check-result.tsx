/**
 * One app's answer: the status chip, the two required levels, the date that matters (or the date the rule took
 * effect) with the days left or past, and one plain sentence of what it means. Every level and date comes from
 * the engine's result or the rule it names; none is written into copy.
 *
 * @module components/deadline-check/check-result
 */

import { useTranslation } from "react-i18next";
import type { TargetStatus } from "@sdkdue/db/deadline-status";
import type { FormFactor } from "@sdkdue/db/listing-constants";

import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { formatCalendarDate } from "@/lib/date-format";
import { daysKey } from "@/lib/portfolio/deadline-text";
import type { PublicRule } from "@/lib/public-rules";

export type MeaningKey = "overdue" | "update_blocked" | "due" | "compliant" | "no_rule" | "other";

/** The sentence a result is explained with. */
export function meaningKey(result: Pick<TargetStatus, "status" | "reason">): MeaningKey {
	if (result.reason === "no_rule") return "no_rule";
	if (result.status === "overdue" || result.status === "update_blocked" || result.status === "due" || result.status === "compliant") return result.status;
	return "other";
}

/** The date shown for a result: its deadline, else the date its rule took effect. */
export function resultDate(result: TargetStatus, formFactor: FormFactor, rules: readonly PublicRule[]): string | null {
	if (result.governingDate) return result.governingDate;
	if (!result.ruleCycle) return null;
	return rules.find((rule) => rule.formFactor === formFactor && rule.cycle === result.ruleCycle && rule.state === "published")?.effectiveDate ?? null;
}

export function CheckResult({ title, formFactor, result, rules, today }: { title: string; formFactor: FormFactor; result: TargetStatus; rules: readonly PublicRule[]; today: string }) {
	const { t, i18n } = useTranslation("deadlineCheck");
	const formatDate = (value: string | null) => formatCalendarDate(value, i18n.language);
	const level = (value: number | null) => (value === null ? t("results.notPublished") : t("results.level", { level: value }));
	const date = resultDate(result, formFactor, rules);
	const days = result.governingDate ? daysKey(result.days) : null;
	const next = result.next;

	return (
		<li className="pp-card flex flex-col gap-4 p-4 sm:p-5" data-result={result.status}>
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<div className="min-w-0">
					<h3 className="break-words text-base font-semibold">{title}</h3>
					<p className="text-sm text-muted-foreground">{t(`common:formFactor.${formFactor}`)}</p>
				</div>
				<DeadlineStatus status={result.status} />
			</div>
			<dl className="grid gap-3 text-sm sm:grid-cols-3">
				<div className="flex flex-col gap-0.5">
					<dt className="text-muted-foreground">{t("results.newUpdate")}</dt>
					<dd className="data font-medium">{level(result.newUpdateMinApi)}</dd>
				</div>
				<div className="flex flex-col gap-0.5">
					<dt className="text-muted-foreground">{t("results.existing")}</dt>
					<dd className="data font-medium">{level(result.existingMinApi)}</dd>
				</div>
				<div className="flex flex-col gap-0.5">
					<dt className="text-muted-foreground">{date && date > today ? t("results.takesEffect") : t("results.inForceSince")}</dt>
					<dd className="font-medium">
						<span className="data">{date ? formatDate(date) : t("results.notPublished")}</span>
						{days ? <span className="block text-muted-foreground" data-days>{t(`common:${days.key}`, days.count === undefined ? undefined : { count: days.count })}</span> : null}
					</dd>
				</div>
			</dl>
			<p className="text-sm">{t(`results.meaning.${meaningKey(result)}`, { level: result.newUpdateMinApi ?? "", date: formatDate(result.governingDate) })}</p>
			{next ? (
				<p className="text-sm text-muted-foreground">
					{next.state === "published" && next.newUpdateMinApi !== null && next.effectiveDate
						? t("common:deadline.upcoming", { level: next.newUpdateMinApi, date: formatDate(next.effectiveDate) })
						: t("common:deadline.provisional", { cycle: next.cycle })}
				</p>
			) : null}
		</li>
	);
}
