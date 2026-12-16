/**
 * The exception register drawn as a real, read-only sample ("the register shown as a real rendered
 * sample"). The listings and clients are fictional and say so; everything else is computed: each row's target
 * is placed relative to the published rule for its form factor (between the two levels, below the
 * level for existing apps, or not entered), and its status, required level and date come from `checkApp`, the
 * status engine of `@sdkdue/db`, on today's date. No level, date or status is written into this file, so the
 * sample can never disagree with the rule table. With no published rule, every row says so (unverified).
 *
 * @module components/landing/register-sample
 */

import { useTranslation } from "react-i18next";
import type { FormFactor } from "@sdkdue/db/listing-constants";
import type { TargetStatus } from "@sdkdue/db/deadline-status";

import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { checkApp } from "@/lib/public-rules/check";
import { currentRule, type PublicRule } from "@/lib/public-rules";
import { formatCalendarDate } from "@/lib/date-format";
import { usePageLanguage } from "@/lib/seo";

/** Where a sample row's target sits against the rule in force for its form factor. */
type Placement = "between" | "belowExisting" | "unknown";

interface SampleSeed {
	packageName: string;
	/** Fictional client letter, shown as "Client A". */
	client: "A" | "B";
	formFactor: FormFactor;
	placement: Placement;
}

/**
 * Fictional listings (`com.example.*` is reserved for examples). The register lists what is not compliant, so no seed
 * meets the rule, and a row the engine still finds compliant (a rule with two equal levels
 * makes "between" compliant) is left out by `buildSampleRows`.
 */
export const SAMPLE_SEEDS: readonly SampleSeed[] = [
	{ packageName: "com.example.fieldnotes", client: "A", formFactor: "phone_tablet", placement: "between" },
	{ packageName: "com.example.fieldnotes", client: "A", formFactor: "wear_os", placement: "belowExisting" },
	{ packageName: "com.example.transit", client: "B", formFactor: "phone_tablet", placement: "belowExisting" },
	{ packageName: "com.example.transit.tv", client: "B", formFactor: "android_tv", placement: "unknown" },
	{ packageName: "com.example.cabin", client: "B", formFactor: "automotive", placement: "between" },
];

export interface SampleRow extends SampleSeed {
	targetSdk: number | null;
	result: TargetStatus;
}

/** The target a placement stands for under `rule`; null when unknown or when no rule is published. */
function placeTarget(placement: Placement, rule: PublicRule | null): number | null {
	if (!rule || placement === "unknown" || rule.newUpdateMinApi === null || rule.existingMinApi === null) return null;
	if (placement === "between") return rule.existingMinApi;
	return rule.existingMinApi - 1;
}

/** The sample rows with the engine's answer for each, on `today`: only the rows the register would list (not compliant). */
export function buildSampleRows(rules: readonly PublicRule[], today: string): SampleRow[] {
	return SAMPLE_SEEDS.map((seed) => {
		const targetSdk = placeTarget(seed.placement, currentRule(rules, seed.formFactor, today));
		return { ...seed, targetSdk, result: checkApp({ formFactor: seed.formFactor, targetSdk }, rules, today) };
	}).filter((row) => row.result.status !== "compliant");
}

export function RegisterSample({ rules, today }: { rules: readonly PublicRule[]; today: string }) {
	const { t } = useTranslation(["landing", "common"]);
	const language = usePageLanguage();
	const rows = buildSampleRows(rules, today);
	const caption = t("landing:sample.caption");
	const level = (value: number | null) => (value === null ? <span className="text-muted-foreground">{t("common:deadline.unknownTarget")}</span> : <span className="data">{value}</span>);

	return (
		<figure className="m-0 overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm" data-register-sample>
			<figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3 text-sm">
				<span className="inline-flex min-h-6 items-center rounded-chip border border-dashed border-muted-foreground px-2 text-xs font-semibold text-muted-foreground">{t("landing:sample.badge")}</span>
				<span className="text-muted-foreground">{caption}</span>
			</figcaption>
			<div role="region" aria-label={caption} tabIndex={0} className="overflow-x-auto">
				<table className="ledger-table min-w-[44rem]">
					<thead>
						<tr>
							<th scope="col">{t("landing:sample.columns.listing")}</th>
							<th scope="col">{t("landing:sample.columns.client")}</th>
							<th scope="col">{t("landing:sample.columns.formFactor")}</th>
							<th scope="col">{t("landing:sample.columns.target")}</th>
							<th scope="col">{t("landing:sample.columns.required")}</th>
							<th scope="col">{t("landing:sample.columns.status")}</th>
							<th scope="col">{t("landing:sample.columns.date")}</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => (
							<tr key={`${row.packageName}:${row.formFactor}`} data-sample-row={row.formFactor}>
								<th scope="row" className="text-start font-normal"><bdi className="data">{row.packageName}</bdi></th>
								<td>{t("landing:sample.client", { name: row.client })}</td>
								<td>{t(`common:formFactor.${row.formFactor}`)}</td>
								<td>{level(row.targetSdk)}</td>
								<td>{level(row.result.newUpdateMinApi)}</td>
								<td><DeadlineStatus status={row.result.status} /></td>
								<td className="data whitespace-nowrap">{formatCalendarDate(row.result.governingDate, language)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</figure>
	);
}
