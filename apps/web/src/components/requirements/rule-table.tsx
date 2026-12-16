/**
 * The target API rule per form factor as a ruled ledger: one row per form factor with the level new apps and
 * updates must target, the level that keeps existing apps visible to new users, the date the rule took (or takes)
 * effect, the extension window and the state. Every number and date comes from `rules` (the public rule set);
 * a form factor without a published rule says so and shows no number. When no form factor has one, the table is
 * replaced by the "being verified" notice and Google's pages.
 *
 * Shared by the requirement hub and the landing page (words: `requirements` namespace). Router-free and
 * query-free, so it prerenders. From 1024 px a table whose headings and cells wrap (no fixed minimum width: every
 * column fits in every language), below it one card per form factor with the same content and links; switched by
 * CSS only (`.pp-rule-wide` / `.pp-rule-cards` in `public.css`).
 *
 * @module components/requirements/rule-table
 */

import { FORM_FACTORS, type FormFactor } from "@sdkdue/db/listing-constants";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ScrollableTable } from "@/components/ui/scrollable-table";
import { currentRule, FORM_FACTOR_SLUGS, upcomingRule, type PublicRule } from "@/lib/public-rules";
import { useLocalizedHref } from "@/lib/seo";
import { cn } from "@/lib/utils";

import { RuleSources } from "./rule-sources";
import { extensionTiming, ruleTiming, useRuleDate } from "./rule-words";

export interface RuleTableProps {
	rules: readonly PublicRule[];
	/** `YYYY-MM-DD`: the day the table is read on (decides "in force" and "ended"). */
	today: string;
	/** Link each form factor name to its requirement page. */
	linkPages?: boolean;
	/** Show Google's pages under the "being verified" notice when nothing is published (default true). */
	showSourcesWhenEmpty?: boolean;
	className?: string;
}

interface Row {
	formFactor: FormFactor;
	rule: PublicRule | null;
	next: PublicRule | null;
}

/** One row per form factor: the rule it is held to now and a later published one, if any. */
export function ruleTableRows(rules: readonly PublicRule[], today: string): Row[] {
	return FORM_FACTORS.map((formFactor) => {
		const rule = currentRule(rules, formFactor, today);
		const upcoming = upcomingRule(rules, formFactor, today);
		return { formFactor, rule, next: upcoming && upcoming !== rule ? upcoming : null };
	});
}

export function RuleTable({ rules, today, linkPages = false, showSourcesWhenEmpty = true, className }: RuleTableProps) {
	const { t } = useTranslation("requirements");
	const localize = useLocalizedHref();
	const day = useRuleDate();
	const rows = ruleTableRows(rules, today);

	if (rows.every((row) => row.rule === null)) {
		return (
			<div className={cn("flex flex-col gap-3 rounded-lg border border-dashed bg-card p-4", className)} data-rules-empty>
				<p className="text-sm leading-6 text-foreground">{t("table.empty")}</p>
				{showSourcesWhenEmpty ? <RuleSources rules={rules} /> : null}
			</div>
		);
	}

	const missing = <span className="text-muted-foreground">{t("table.notPublished")}</span>;
	const level = (value: number | null, key: "table.level" | "table.levelOrHigher"): ReactNode =>
		value === null ? missing : <span className="data">{t(key, { level: value })}</span>;
	const cells = rows.map(({ formFactor, rule, next }) => {
		const timing = rule ? ruleTiming(rule, today) : null;
		const extension = rule ? extensionTiming(rule, today) : "none";
		const label = t(`formFactor.${formFactor}`);
		return {
			formFactor,
			timing,
			name: linkPages ? (
				<a
					href={localize(`/requirements/${FORM_FACTOR_SLUGS[formFactor]}`)}
					className="inline-flex min-h-11 items-center rounded-md text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground"
				>
					{label}
				</a>
			) : (
				label
			),
			newUpdates: rule ? level(rule.newUpdateMinApi, "table.level") : missing,
			existing: rule ? level(rule.existingMinApi, "table.levelOrHigher") : missing,
			effective: rule?.effectiveDate ? t(timing === "inForce" ? "table.since" : "table.from", { date: day(rule.effectiveDate) }) : missing,
			extension: rule?.extensionUntil ? t(extension === "ended" ? "table.extensionEnded" : "table.extensionUntil", { date: day(rule.extensionUntil) }) : missing,
			state: (
				<>
					<span className={timing === "inForce" ? "font-medium text-foreground" : "text-muted-foreground"}>{t(timing ? `table.states.${timing}` : "table.states.verifying")}</span>
					{next?.effectiveDate && next.newUpdateMinApi !== null ? (
						<p className="text-xs text-muted-foreground">{t("table.next", { level: next.newUpdateMinApi, date: day(next.effectiveDate) })}</p>
					) : null}
				</>
			),
		};
	});

	return (
		<div className={className}>
			<ScrollableTable className="pp-rule-wide rounded-lg border bg-card" aria-label={t("table.label")}>
				<table className="ledger-table pp-rule-table" data-rule-table>
					<thead>
						<tr>
							<th scope="col">{t("table.formFactor")}</th>
							<th scope="col">{t("table.newUpdates")}</th>
							<th scope="col">{t("table.existing")}</th>
							<th scope="col">{t("table.effective")}</th>
							<th scope="col">{t("table.extension")}</th>
							<th scope="col">{t("table.state")}</th>
						</tr>
					</thead>
					<tbody>
						{cells.map((cell) => (
							<tr key={cell.formFactor} data-form-factor={cell.formFactor} data-rule-timing={cell.timing ?? "verifying"}>
								<th scope="row" className="text-start font-medium">{cell.name}</th>
								<td>{cell.newUpdates}</td>
								<td>{cell.existing}</td>
								<td>{cell.effective}</td>
								<td>{cell.extension}</td>
								<td>{cell.state}</td>
							</tr>
						))}
					</tbody>
				</table>
			</ScrollableTable>
			<ul className="pp-rule-cards divide-y rounded-lg border bg-card text-card-foreground" aria-label={t("table.label")} data-rule-cards>
				{cells.map((cell) => (
					<li key={cell.formFactor} className="grid gap-3 p-4" data-form-factor={cell.formFactor} data-rule-timing={cell.timing ?? "verifying"}>
						<p className="font-medium">{cell.name}</p>
						<dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
							<div><dt className="text-xs text-muted-foreground">{t("table.newUpdates")}</dt><dd>{cell.newUpdates}</dd></div>
							<div><dt className="text-xs text-muted-foreground">{t("table.existing")}</dt><dd>{cell.existing}</dd></div>
							<div><dt className="text-xs text-muted-foreground">{t("table.effective")}</dt><dd>{cell.effective}</dd></div>
							<div><dt className="text-xs text-muted-foreground">{t("table.extension")}</dt><dd>{cell.extension}</dd></div>
							<div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("table.state")}</dt><dd>{cell.state}</dd></div>
						</dl>
					</li>
				))}
			</ul>
		</div>
	);
}
