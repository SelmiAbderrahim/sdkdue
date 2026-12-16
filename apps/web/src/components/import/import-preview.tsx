/**
 * The preview of a CSV import: the counts and one ruled row per line of the file, with what each row changes
 * ("old → new" per field, worded as on the History tab) or why it cannot be imported. Rows over
 * the plan's listing limit are counted and filtered apart from rows with errors. Package names, line numbers
 * and column names are data (mono, Latin digits).
 *
 * @module components/import/import-preview
 */

import { FORM_FACTORS, LISTING_EVENT_TYPES, type FormFactor } from "@sdkdue/db/listing-constants";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { FieldChangeList, known, type ChangeNames, type Values } from "@/components/listing/field-changes";
import { PackageName } from "@/components/ui/package-name";
import { Table } from "@/components/ui/table";
import { formatNumber } from "@/lib/number-format";
import { cn } from "@/lib/utils";
import type { ImportPreview, ImportRow } from "@/types/portfolio";

const ACTIONS = ["create", "update", "unchanged", "error", "over_limit"] as const;
export type ImportCounts = ImportPreview["counts"];

const isFormFactor = (value: string): value is FormFactor => (FORM_FACTORS as readonly string[]).includes(value);

/**
 * The counts of a preview ("To create") or of an applied import ("Created"), as summary tiles. Rows over the
 * plan limit get their own tile, shown only when there are some.
 */
export function ImportCountTiles({ counts, label, applied = false }: { counts: ImportCounts; label: string; applied?: boolean }) {
	const { t, i18n } = useTranslation("imports");
	const shown = ACTIONS.filter((action) => action !== "over_limit" || counts.over_limit > 0);
	return (
		<dl aria-label={label} className={cn("grid grid-cols-2 gap-3", shown.length > 4 ? "md:grid-cols-5" : "md:grid-cols-4")}>
			{shown.map((action) => (
				<div key={action} data-count={action} className="flex flex-col gap-1 rounded-lg border bg-card p-3 text-card-foreground">
					<dt className="text-sm text-muted-foreground">{t(applied ? `countsApplied.${action}` : `counts.${action}`)}</dt>
					<dd className={cn("font-display text-2xl tabular-nums", (action === "error" || action === "over_limit") && counts[action] > 0 && "text-destructive")}>{formatNumber(counts[action], i18n.language)}</dd>
				</div>
			))}
		</dl>
	);
}

/** What one row changes: one block per audit event, named as on the History tab, its fields old → new. */
function RowChanges({ row, names }: { row: ImportRow; names: ChangeNames | undefined }) {
	const { t } = useTranslation("listing");
	return (
		<ul className="flex min-w-[14rem] flex-col gap-2" data-row-changes>
			{row.changes.map((change, index) => (
				<li key={`${change.type}-${index}`} data-change={change.type}>
					<p className="font-medium">{known(LISTING_EVENT_TYPES, change.type) ? t(`history.types.${change.type}`) : change.type}</p>
					<FieldChangeList before={change.before as Values} after={change.after as Values} names={names} />
				</li>
			))}
		</ul>
	);
}

type RowFilter = "all" | "error" | "over_limit";

/**
 * One row of the file per table row. "Only rows with errors" and "Only rows over the plan limit" narrow the table
 * without a new request; a row over the limit is never hidden by the errors filter's absence.
 */
export function ImportRowsTable({ rows, names }: { rows: readonly ImportRow[]; names?: ChangeNames }) {
	const { t } = useTranslation("imports");
	const errors = rows.filter((row) => row.action === "error").length;
	const overLimit = rows.filter((row) => row.action === "over_limit").length;
	const [filter, setFilter] = useState<RowFilter>("all");
	const shown = filter === "all" ? rows : rows.filter((row) => row.action === filter);
	const chip = (value: Exclude<RowFilter, "all">, label: string) => (
		<button type="button" className="filter-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-pressed={filter === value} onClick={() => setFilter((current) => (current === value ? "all" : value))}>
			{label}
		</button>
	);

	return (
		<div className="flex flex-col gap-3">
			{(errors > 0 || overLimit > 0) && (
				<div className="flex flex-wrap gap-2">
					{errors > 0 && chip("error", t("table.onlyErrors"))}
					{overLimit > 0 && chip("over_limit", t("table.onlyOverLimit"))}
				</div>
			)}
			<div className="rounded-lg border bg-card text-card-foreground">
				<Table className="ledger-table" aria-label={t("table.caption")}>
					<thead>
						<tr>
							<th scope="col">{t("table.line")}</th>
							<th scope="col">{t("table.package")}</th>
							<th scope="col">{t("table.formFactor")}</th>
							<th scope="col">{t("table.action")}</th>
							<th scope="col">{t("table.details")}</th>
						</tr>
					</thead>
					<tbody>
						{shown.map((row) => (
							<tr key={row.line} data-row-action={row.action} data-row-reason={row.reason}>
								<td className="data">{row.line}</td>
								<td className="min-w-[10rem]">
									<PackageName value={row.packageName} />
								</td>
								<td>{isFormFactor(row.formFactor) ? t(`common:formFactor.${row.formFactor}`) : <bdi dir="ltr" className="data break-words">{row.formFactor}</bdi>}</td>
								<td className={cn("whitespace-nowrap font-medium", (row.action === "error" || row.action === "over_limit") && "text-destructive")}>{t(`action.${row.action}`)}</td>
								<td>
									{row.errors.length > 0 ? (
										<ul className="flex min-w-[14rem] flex-col gap-1">
											{row.errors.map((error, index) => (
												<li key={`${error.column ?? "row"}-${index}`}>
													{error.column && (
														<>
															<bdi dir="ltr" className="data">{error.column}</bdi>
															{": "}
														</>
													)}
													{error.message}
												</li>
											))}
										</ul>
									) : row.changes.length > 0 ? (
										<RowChanges row={row} names={names} />
									) : null}
								</td>
							</tr>
						))}
					</tbody>
				</Table>
			</div>
		</div>
	);
}
