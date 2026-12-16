/**
 * The calculator of `/deadline-check`: up to `CHECK_APPS_MAX` rows of form factor and target API level, answered
 * as they are typed by the engine (`checkApp`) on the published rule set (`usePublicRules`). Nothing typed leaves
 * the page: no request carries it and nothing is stored, until the person chooses to save the apps to an account
 * (`SavePanel`, `sessionStorage` only).
 *
 * @module components/deadline-check/deadline-calculator
 */

import { Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { API_LEVEL_MAX, API_LEVEL_MIN, FORM_FACTORS, TITLE_MAX, type FormFactor } from "@sdkdue/db/listing-constants";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCalendarDate } from "@/lib/date-format";
import { CHECK_APPS_MAX } from "@/lib/public-rules/check";
import { localToday, RULE_SOURCES, usePublicRules } from "@/lib/public-rules";

import { CheckResult } from "./check-result";
import { checkRows, hasLevelError, newRow, type CheckedRow, type CheckRow } from "./check-rows";
import { FIELD_CLASS } from "./fields";
import { SavePanel } from "./save-panel";

/** The source pages: Google's three, then any other page a rule names. */
export function ruleSources(sourceUrls: readonly string[]): string[] {
	return [...new Set<string>([...RULE_SOURCES, ...sourceUrls])];
}

const displayUrl = (href: string) => href.replace(/^https:\/\//, "");

function RowFields({ row, position, idPrefix, canRemove, onChange, onRemove }: {
	row: CheckRow;
	position: number;
	idPrefix: string;
	canRemove: boolean;
	onChange: (patch: Partial<CheckRow>) => void;
	onRemove: () => void;
}) {
	const { t } = useTranslation("deadlineCheck");
	const id = (field: string) => `${idPrefix}-${row.id}-${field}`;
	const levelError = hasLevelError(row);
	return (
		<fieldset className="flex flex-col gap-4 border-b border-border pb-6 last:border-b-0 last:pb-0" data-row>
			<legend className="sr-only">{t("form.app", { index: position })}</legend>
			<div className="flex min-h-11 items-center justify-between gap-3">
				<p className="text-base font-semibold" aria-hidden="true">{t("form.app", { index: position })}</p>
				{canRemove ? (
					<button type="button" onClick={onRemove} className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t("form.removeLabel", { index: position })}>
						<X className="size-4" aria-hidden="true" />
						{t("form.remove")}
					</button>
				) : null}
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1.5 sm:col-span-2">
					<label htmlFor={id("name")} className="text-sm font-medium">{t("form.name")}</label>
					<input id={id("name")} type="text" autoComplete="off" maxLength={TITLE_MAX} value={row.name} onChange={(event) => onChange({ name: event.target.value })} className={FIELD_CLASS} />
				</div>
				{/* From 1024 px the form sits in half the page; the form factor takes the full row there. */}
				<div className="pp-check-form-factor flex flex-col gap-1.5">
					<label htmlFor={id("formFactor")} className="text-sm font-medium">{t("form.formFactor")}</label>
					<Select value={row.formFactor} onValueChange={(value) => onChange({ formFactor: value as FormFactor })}>
						<SelectTrigger id={id("formFactor")} className="h-11"><SelectValue /></SelectTrigger>
						<SelectContent>
							{FORM_FACTORS.map((formFactor) => (
								<SelectItem key={formFactor} value={formFactor}>{t(`common:formFactor.${formFactor}`)}</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="flex flex-col gap-1.5">
					<label htmlFor={id("level")} className="text-sm font-medium">{t("form.level")}</label>
					<input
						id={id("level")}
						type="text"
						inputMode="numeric"
						autoComplete="off"
						dir="ltr"
						maxLength={3}
						value={row.level}
						onChange={(event) => onChange({ level: event.target.value })}
						aria-invalid={levelError ? true : undefined}
						aria-describedby={[id("level-hint"), levelError ? id("level-error") : null].filter(Boolean).join(" ")}
						className={`${FIELD_CLASS} data`}
					/>
					<p id={id("level-hint")} className="text-xs text-muted-foreground">{t("form.levelHint")}</p>
					{levelError ? <p id={id("level-error")} className="text-sm text-destructive">{t("form.levelError", { min: API_LEVEL_MIN, max: API_LEVEL_MAX })}</p> : null}
				</div>
			</div>
		</fieldset>
	);
}

export function DeadlineCalculator({ navigate }: { navigate?: (href: string) => void }) {
	const { t, i18n } = useTranslation("deadlineCheck");
	const idPrefix = useId().replace(/:/g, "");
	const { rules, checkedOn } = usePublicRules();
	const nextId = useRef(2);
	const [rows, setRows] = useState<CheckRow[]>(() => [newRow("r1")]);
	const [focusTarget, setFocusTarget] = useState<string | null>(null);
	const addButton = useRef<HTMLButtonElement>(null);
	const today = localToday();
	const verifying = rules.length === 0;
	const checked = checkRows(rows, rules, today);

	useEffect(() => {
		if (!focusTarget) return;
		if (focusTarget === "add") addButton.current?.focus();
		else document.getElementById(focusTarget)?.focus();
		setFocusTarget(null);
	}, [focusTarget]);

	const update = (rowId: string, patch: Partial<CheckRow>) => setRows((current) => current.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
	const add = () => {
		if (rows.length >= CHECK_APPS_MAX) return;
		const id = `r${nextId.current++}`;
		setRows((current) => [...current, newRow(id)]);
		setFocusTarget(`${idPrefix}-${id}-name`);
	};
	const remove = (rowId: string) => {
		setRows((current) => current.filter((row) => row.id !== rowId));
		setFocusTarget("add");
	};
	const appTitle = (item: Pick<CheckedRow, "row" | "position">) => item.row.name.trim() || t("form.app", { index: item.position });
	const resultsId = `${idPrefix}-results`;

	return (
		<div className="flex flex-col gap-8">
			<div className="grid items-start gap-8 lg:grid-cols-2">
				<section aria-labelledby={`${idPrefix}-form`} className="pp-card flex flex-col gap-6 p-4 sm:p-6">
					<div className="flex flex-col gap-1">
						<h2 id={`${idPrefix}-form`} className="text-xl font-semibold tracking-tight">{t("form.title")}</h2>
						<p className="text-sm text-muted-foreground">{t("form.intro", { count: CHECK_APPS_MAX })}</p>
					</div>
					<form noValidate onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-6">
						{rows.map((row, index) => (
							<RowFields key={row.id} row={row} position={index + 1} idPrefix={idPrefix} canRemove={rows.length > 1} onChange={(patch) => update(row.id, patch)} onRemove={() => remove(row.id)} />
						))}
					</form>
					{rows.length < CHECK_APPS_MAX ? (
						<div>
							<button ref={addButton} type="button" onClick={add} className="pp-btn">
								<Plus className="size-4" aria-hidden="true" />
								{t("form.add")}
							</button>
						</div>
					) : (
						<p className="text-sm text-muted-foreground" data-limit>{t("form.limit", { count: CHECK_APPS_MAX })}</p>
					)}
				</section>

				<section aria-labelledby={resultsId} className="flex flex-col gap-4">
					<h2 id={resultsId} className="text-xl font-semibold tracking-tight">{t("results.title")}</h2>
					<div aria-live="polite" className="flex flex-col gap-4" data-results>
						{verifying ? (
							<p className="pp-card p-4 text-sm" data-verifying>{t("rules.verifying")}</p>
						) : checked.length ? (
							<ul className="flex flex-col gap-4">
								{checked.map((item) => (
									<CheckResult key={item.row.id} title={appTitle(item)} formFactor={item.row.formFactor} result={item.result} rules={rules} today={today} />
								))}
							</ul>
						) : (
							<p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("results.empty")}</p>
						)}
					</div>
					<div className="flex flex-col gap-2 text-sm">
						{checkedOn ? <p data-checked-on>{t("rules.checkedOn", { date: formatCalendarDate(checkedOn, i18n.language) })}</p> : null}
						<p className="text-muted-foreground">{t("rules.basis")}</p>
						<h3 className="mt-2 font-semibold">{t("rules.sources")}</h3>
						<ul className="flex flex-col" data-sources>
							{ruleSources(rules.map((rule) => rule.sourceUrl)).map((href) => (
								<li key={href}>
									<a href={href} rel="noopener noreferrer" className="inline-flex min-h-11 items-center break-all text-primary underline underline-offset-4" dir="ltr">
										{displayUrl(href)}
									</a>
								</li>
							))}
						</ul>
					</div>
				</section>
			</div>

			{verifying ? null : <SavePanel checked={checked} idPrefix={idPrefix} appTitle={appTitle} onPackageChange={(rowId, packageName) => update(rowId, { packageName })} navigate={navigate} />}
		</div>
	);
}
