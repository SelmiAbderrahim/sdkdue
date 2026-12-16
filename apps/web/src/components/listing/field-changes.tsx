/**
 * How a change of a listing is written, field by field, before → after: shared by the History tab and the CSV import
 * preview, so the two can never word one change two ways. Values come readable: rules and
 * developer accounts by name (`names`), states, kinds, sources and form factors translated, levels and numbers as
 * data, dates and times in the account's zone, customer text isolated, "—" for no value.
 *
 * @module components/listing/field-changes
 */

import { EVIDENCE_KINDS, EXTENSION_STATES, FORM_FACTORS, TARGET_SOURCES } from "@sdkdue/db/listing-constants";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { isCalendarDate, useListingFormat } from "./listing-format";

/** Fields an event can carry, each with its own label in `listing:history.fields`. */
export const HISTORY_FIELDS = [
	"packageName",
	"title",
	"developerAccountId",
	"clientName",
	"ownerName",
	"ownerEmail",
	"note",
	"exempt",
	"exemptReason",
	"exemptConfirmedBy",
	"exemptConfirmedAt",
	"policyWarningSeen",
	"policyWarningConfirmedBy",
	"policyWarningConfirmedAt",
	"archivedAt",
	"source",
	"targetSdk",
	"versionCode",
	"versionName",
	"bundleDate",
	"policyRuleId",
	"state",
	"approvedUntil",
	"confirmedBy",
	"confirmedAt",
	"kind",
	"url",
	"targetSdkClaimed",
] as const;
const KNOWN_FIELDS: ReadonlySet<string> = new Set(HISTORY_FIELDS);
/** Internal ids: the trail says they changed, never the id itself. */
const ID_FIELDS: ReadonlySet<string> = new Set(["policyRuleId", "developerAccountId"]);
const API_FIELDS: ReadonlySet<string> = new Set(["targetSdk", "targetSdkClaimed"]);
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
export const known = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === "string" && (list as readonly string[]).includes(value);

export type Values = Record<string, unknown> | null;

/** Field names that changed, in a stable order; `formFactor` is context, never a change. */
export function changedFields(before: Values, after: Values): string[] {
	const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
	keys.delete("formFactor");
	const order = (key: string) => (KNOWN_FIELDS.has(key) ? HISTORY_FIELDS.indexOf(key as (typeof HISTORY_FIELDS)[number]) : HISTORY_FIELDS.length);
	return [...keys].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

/** Names for the rule and developer-account keys in the values (`listing.events`, `import.preview`). */
export type ChangeNames = { rules: Record<string, { cycle: string; version: number }>; developerAccounts: Record<string, string> };

export function useValueText(names: ChangeNames | undefined) {
	const { t } = useTranslation("listing");
	const { t: tc } = useTranslation("common");
	const format = useListingFormat();
	const none = <span className="text-muted-foreground">{t("value.none")}</span>;
	return (field: string, value: unknown): ReactNode => {
		if (value === null || value === undefined || value === "") return none;
		if (typeof value === "boolean") return t(value ? "value.yes" : "value.no");
		// A rule or developer account is named as everywhere else; one that no longer resolves shows "—".
		if (field === "policyRuleId" && typeof value === "string") {
			const rule = names?.rules[value];
			return rule ? tc("deadline.rule", { cycle: rule.cycle, version: rule.version }) : none;
		}
		if (field === "developerAccountId" && typeof value === "string") {
			const label = names?.developerAccounts[value];
			return label ? <bdi className="break-words">{label}</bdi> : none;
		}
		if (ID_FIELDS.has(field)) return none;
		if (field === "state" && known(EXTENSION_STATES, value)) return t(`extensions.states.${value}`);
		if (field === "kind" && known(EVIDENCE_KINDS, value)) return t(`evidence.kinds.${value}`);
		if (field === "source" && known(TARGET_SOURCES, value)) return t(`sources.${value}`);
		if (field === "formFactor" && known(FORM_FACTORS, value)) return tc(`formFactor.${value}`);
		if (typeof value === "number") return <span className="data">{API_FIELDS.has(field) ? format.api(value) : format.plain(value)}</span>;
		if (isCalendarDate(value)) return format.day(value);
		if (typeof value === "string" && INSTANT.test(value)) return format.when(value);
		if (typeof value === "string") return <bdi className="break-words">{value}</bdi>;
		return t("value.set");
	};
}

/** The fields that changed, each "label: before → after"; an added row has no before, a removed row no after. */
export function FieldChangeList({ before, after, names }: { before: Values; after: Values; names: ChangeNames | undefined }) {
	const { t } = useTranslation("listing");
	const valueText = useValueText(names);
	const fields = changedFields(before, after);
	if (!fields.length) return null;
	return (
		<dl className="mt-1 grid gap-1">
			{fields.map((field) => {
				const hasBefore = before !== null && field in before;
				const hasAfter = after !== null && field in after;
				return (
					<div key={field} data-field={field} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
						<dt className="text-muted-foreground">{KNOWN_FIELDS.has(field) ? t(`history.fields.${field}`) : <span className="data">{field}</span>}</dt>
						<dd className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
							{hasBefore && <span data-before>{valueText(field, before[field])}</span>}
							{hasBefore && hasAfter && (
								<>
									<ArrowRight className="size-3.5 shrink-0 self-center text-muted-foreground rtl:scale-x-[-1]" aria-hidden="true" />
									<span className="sr-only">{t("history.to")}</span>
								</>
							)}
							{hasAfter && <span data-after>{valueText(field, after[field])}</span>}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}
