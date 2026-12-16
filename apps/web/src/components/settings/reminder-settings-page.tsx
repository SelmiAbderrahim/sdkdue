/**
 * `/dashboard/settings/reminders`: the account's reminder plan. Stages are days before each listing's governing
 * date (editable chips, sorted, unique, 1..`REMINDER_STAGE_DAYS_MAX`, at most `REMINDER_STAGES_MAX`) plus the fixed
 * "on the date" stage, an on/off switch, reminders after the date while a listing stays overdue (every
 * `overdueEveryDays` days, 1..`OVERDUE_REMINDER_DAYS_MAX`, 0 = off) and "also email each listing's owner". Messages go out at 09:00 in the account time zone. Owner addresses
 * and "send me a sample" act on their own (`reminder-extras.tsx`).
 *
 * @module components/settings/reminder-settings-page
 */

import {
	DEFAULT_OVERDUE_REMINDER_DAYS,
	DEFAULT_REMINDER_STAGES,
	OVERDUE_REMINDER_DAYS_MAX,
	OVERDUE_REMINDER_MAX_AGE_DAYS,
	REMINDER_DAY_OF_STAGE,
	REMINDER_STAGE_DAYS_MAX,
	REMINDER_STAGES_MAX,
} from "@sdkdue/db/listing-constants";
import { Link } from "@tanstack/react-router";
import { Loader2, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { HelpLink } from "@/components/help/help-link";
import { Button } from "@/components/ui/button";
import { FormFooter } from "@/components/ui/form-footer";
import { FormErrorSummary, useFormValidation } from "@/components/ui/form-validation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useDraftComparison } from "@/hooks/use-draft-comparison";
import { useReminderPlan, useUpdateReminderPlan } from "@/hooks/portfolio/usePortfolio";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { formatDate, formatTimezone } from "@/lib/date-format";
import { formatNumber } from "@/lib/number-format";
import { toast } from "@/lib/toast";
import type { ReminderPlan } from "@/types/portfolio";

import { OwnerAddresses, SampleReminder } from "./reminder-extras";

const STAGE_FIELD = "reminder-stage-days";
const OVERDUE_FIELD = "reminder-overdue-days";
/** The hour the reminder job sends at, in the account's zone. */
const SEND_TIME = "2000-01-01T09:00:00Z";

/** Stages are kept as the server stores them: unique, latest first (most days before the date first). */
export const sortStages = (stages: readonly number[]) => [...new Set(stages)].sort((a, b) => b - a);

export function ReminderSettingsPage() {
	const { t } = useTranslation("settings");
	useDocumentTitle(t("reminders.title"));
	const plan = useReminderPlan();

	return (
		<div className="app-page flex flex-col gap-6">
			<header className="flex flex-col gap-2">
				<h1 className="app-title">{t("reminders.title")}</h1>
				<p className="text-sm text-muted-foreground">{t("reminders.description")}</p>
				<div className="flex flex-wrap gap-x-6">
					<HelpLink topic="reminders" />
					<Link
						to="/dashboard/settings/channels"
						className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground"
					>
						{t("reminders.channels")}
					</Link>
				</div>
			</header>

			{plan.error ? (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
					<p className="min-w-0 flex-1 text-sm">{t("reminders.loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void plan.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			) : plan.data ? (
				<>
					<ReminderPlanForm plan={plan.data} />
					<OwnerAddresses />
					<SampleReminder />
				</>
			) : (
				<div className="grid gap-3" aria-hidden="true" data-testid="reminders-skeleton">
					<Skeleton className="h-14" />
					<Skeleton className="h-32" />
					<Skeleton className="h-14" />
				</div>
			)}
		</div>
	);
}

function ReminderPlanForm({ plan }: { plan: ReminderPlan }) {
	const { t, i18n } = useTranslation("settings");
	const locale = i18n.language;
	const timezone = useAccountTimezone();
	const update = useUpdateReminderPlan();
	const validation = useFormValidation();
	const saved = { stagesDays: sortStages(plan.stagesDays), enabled: plan.enabled, includeOwnerEmail: plan.includeOwnerEmail, overdueEveryDays: plan.overdueEveryDays };
	const [stages, setStages] = useState(saved.stagesDays);
	const [enabled, setEnabled] = useState(saved.enabled);
	const [includeOwnerEmail, setIncludeOwnerEmail] = useState(saved.includeOwnerEmail);
	// After the date: the switch and the interval are kept apart, so turning the switch off and on keeps the number.
	const [overdueOn, setOverdueOn] = useState(saved.overdueEveryDays > 0);
	const [overdueDays, setOverdueDays] = useState(String(saved.overdueEveryDays || DEFAULT_OVERDUE_REMINDER_DAYS));
	const [days, setDays] = useState("");
	const [addError, setAddError] = useState<string | null>(null);
	const overdueValue = overdueOn ? (/^\d{1,3}$/.test(overdueDays.trim()) ? Number(overdueDays.trim()) : Number.NaN) : 0;
	const values = { stagesDays: stages, enabled, includeOwnerEmail, overdueEveryDays: overdueValue };
	const draft = useDraftComparison(values, saved);
	/** What Discard returns to: the plan as loaded, then as last saved here. */
	const lastSaved = useRef(saved);
	const dayInput = useRef<HTMLInputElement>(null);
	const removeButtons = useRef(new Map<number, HTMLButtonElement>());

	const min = formatNumber(1, locale) ?? "";
	const max = formatNumber(REMINDER_STAGE_DAYS_MAX, locale) ?? "";
	const limit = formatNumber(REMINDER_STAGES_MAX, locale) ?? "";
	const full = stages.length >= REMINDER_STAGES_MAX;
	const overdueMax = formatNumber(OVERDUE_REMINDER_DAYS_MAX, locale) ?? "";
	const overdueAge = formatNumber(OVERDUE_REMINDER_MAX_AGE_DAYS, locale) ?? "";
	const overdueValid = !overdueOn || (Number.isInteger(overdueValue) && overdueValue >= 1 && overdueValue <= OVERDUE_REMINDER_DAYS_MAX);
	const stageField = validation.field(STAGE_FIELD, addError ? "reminder-stage-error" : full ? "reminder-stage-full" : undefined);

	const addStage = () => {
		const text = days.trim();
		const value = /^\d{1,4}$/.test(text) ? Number(text) : Number.NaN;
		const error = !Number.isInteger(value) || value < 1 || value > REMINDER_STAGE_DAYS_MAX ? t("reminders.stages.errorRange", { min, max }) : stages.includes(value) ? t("reminders.stages.errorDuplicate") : full ? t("reminders.stages.errorFull", { limit }) : null;
		setAddError(error);
		if (error) return;
		setStages(sortStages([...stages, value]));
		setDays("");
		validation.clear(STAGE_FIELD);
		dayInput.current?.focus();
	};

	const removeStage = (value: number) => {
		const next = stages.filter((stage) => stage !== value);
		const index = stages.indexOf(value);
		setStages(next);
		setAddError(null);
		// Keep the keyboard in the list: the next chip, else the previous one, else the field.
		const neighbour = next[index] ?? next[index - 1];
		requestAnimationFrame(() => (neighbour !== undefined ? removeButtons.current.get(neighbour) : dayInput.current)?.focus());
	};

	const discard = () => {
		setStages(lastSaved.current.stagesDays);
		setEnabled(lastSaved.current.enabled);
		setIncludeOwnerEmail(lastSaved.current.includeOwnerEmail);
		setOverdueOn(lastSaved.current.overdueEveryDays > 0);
		setOverdueDays(String(lastSaved.current.overdueEveryDays || DEFAULT_OVERDUE_REMINDER_DAYS));
		validation.clear(OVERDUE_FIELD);
		setDays("");
		setAddError(null);
		validation.clear(STAGE_FIELD);
	};

	const save = async () => {
		const issues = [
			...(stages.length ? [] : [{ id: STAGE_FIELD, message: t("reminders.stages.errorNone") }]),
			...(overdueValid ? [] : [{ id: OVERDUE_FIELD, message: t("reminders.overdue.errorRange", { min, max: overdueMax }) }]),
		];
		if (update.isPending || !validation.validate(issues)) return;
		try {
			await update.mutateAsync({ stagesDays: stages, enabled, includeOwnerEmail, overdueEveryDays: overdueValue });
			guideDid("reminder-plan-saved");
			lastSaved.current = { stagesDays: stages, enabled, includeOwnerEmail, overdueEveryDays: overdueValue };
			draft.accept();
			toast.success(t("reminders.saved"));
		} catch (error) {
			if (!validation.server(error, { stagesDays: STAGE_FIELD, overdueEveryDays: OVERDUE_FIELD })) toast.error(extractErrorMessage(error, t("reminders.saveError")));
		}
	};

	return (
		<form
			ref={validation.formRef}
			{...draft.formProps}
			noValidate
			className="flex flex-col gap-6"
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<FormErrorSummary issues={validation.issues} shown={validation.shown} />

			<section className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-card-foreground" {...guideTarget("reminders.enabled")}>
				<div className="flex min-h-11 items-center justify-between gap-4">
					<Label htmlFor="reminders-enabled" className="cursor-pointer text-base font-semibold">{t("reminders.enabled")}</Label>
					<Switch id="reminders-enabled" checked={enabled} onCheckedChange={setEnabled} aria-describedby="reminders-enabled-hint" />
				</div>
				<p id="reminders-enabled-hint" className="text-sm text-muted-foreground">{t("reminders.enabledHint")}</p>
				<p className="text-sm" data-reminder-schedule>
					{t("reminders.schedule", { time: formatDate(SEND_TIME, locale, "UTC", { timeStyle: "short" }), zone: formatTimezone(timezone, locale) })}
				</p>
			</section>

			<fieldset className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground" aria-describedby="reminder-stages-hint" {...guideTarget("reminders.stages")}>
				<legend className="float-start mb-1 w-full text-base font-semibold">{t("reminders.stages.legend")}</legend>
				<p id="reminder-stages-hint" className="text-sm text-muted-foreground">{t("reminders.stages.hint", { min, max, limit })} {t("reminders.stages.dayOfHint")}</p>
				{stages.length ? (
					<ul className="flex flex-wrap gap-2" aria-label={t("reminders.stages.legend")}>
						{stages.map((stage) => (
							<li key={stage} className="inline-flex min-h-11 items-center rounded-chip border bg-card ps-3 text-sm" data-stage={stage}>
								<span className="whitespace-nowrap">{t("reminders.stages.chip", { count: stage })}</span>
								<button
									type="button"
									ref={(node) => {
										if (node) removeButtons.current.set(stage, node);
										else removeButtons.current.delete(stage);
									}}
									className="inline-flex h-11 w-11 items-center justify-center rounded-chip text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
									aria-label={t("reminders.stages.remove", { count: stage })}
									onClick={() => removeStage(stage)}
								>
									<X className="h-4 w-4" aria-hidden="true" />
								</button>
							</li>
						))}
						{/* "On the date" is part of every plan: shown, never removable. */}
						<li className="inline-flex min-h-11 items-center rounded-chip border border-dashed border-input bg-muted/50 px-3 text-sm" data-stage={REMINDER_DAY_OF_STAGE} data-fixed-stage>
							<span className="whitespace-nowrap">{t("reminders.stages.dayOf")}</span>
						</li>
					</ul>
				) : (
					<p className="text-sm text-muted-foreground">{t("reminders.stages.empty")}</p>
				)}
				<div className="flex flex-col gap-2">
					<Label htmlFor={STAGE_FIELD}>{t("reminders.stages.addLabel")}</Label>
					<div className="flex flex-wrap items-start gap-2">
						<Input
							ref={dayInput}
							id={STAGE_FIELD}
							type="text"
							inputMode="numeric"
							autoComplete="off"
							dir="ltr"
							className="data w-28"
							value={days}
							disabled={full}
							onChange={(event) => {
								setDays(event.target.value);
								setAddError(null);
							}}
							onKeyDown={(event) => {
								if (event.key === "Enter") {
									event.preventDefault();
									addStage();
								}
							}}
							{...stageField}
							aria-invalid={addError ? true : stageField["aria-invalid"]}
						/>
						<Button type="button" variant="outline" className="min-h-11" disabled={full} onClick={addStage}>
							<Plus className="h-4 w-4" aria-hidden="true" />
							{t("reminders.stages.add")}
						</Button>
						<Button type="button" variant="ghost" className="min-h-11" onClick={() => { setStages(sortStages(DEFAULT_REMINDER_STAGES)); setAddError(null); }}>
							{t("reminders.stages.restore")}
						</Button>
					</div>
					{addError && <p id="reminder-stage-error" role="alert" className="text-sm text-destructive">{addError}</p>}
					{full && !addError && <p id="reminder-stage-full" className="text-sm text-muted-foreground">{t("reminders.stages.errorFull", { limit })}</p>}
				</div>
			</fieldset>

			<fieldset className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground" data-overdue-setting>
				<legend className="float-start mb-1 w-full text-base font-semibold">{t("reminders.overdue.legend")}</legend>
				<div className="flex min-h-11 items-center justify-between gap-4">
					<Label htmlFor="reminders-overdue" className="cursor-pointer">{t("reminders.overdue.switch")}</Label>
					<Switch id="reminders-overdue" checked={overdueOn} onCheckedChange={(next) => { setOverdueOn(next); if (!next) validation.clear(OVERDUE_FIELD); }} aria-describedby="reminders-overdue-hint" />
				</div>
				<p id="reminders-overdue-hint" className="text-sm text-muted-foreground">{t("reminders.overdue.hint", { days: overdueAge })}</p>
				{overdueOn && (
					<div className="flex flex-col gap-2">
						<Label htmlFor={OVERDUE_FIELD}>{t("reminders.overdue.every")}</Label>
						<Input
							id={OVERDUE_FIELD}
							type="text"
							inputMode="numeric"
							autoComplete="off"
							dir="ltr"
							className="data w-28"
							value={overdueDays}
							onChange={(event) => setOverdueDays(event.target.value)}
							{...validation.field(OVERDUE_FIELD, "reminders-overdue-range")}
						/>
						<p id="reminders-overdue-range" className="text-sm text-muted-foreground">{t("reminders.overdue.range", { min, max: overdueMax })}</p>
					</div>
				)}
			</fieldset>

			<section className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-card-foreground" data-owner-email-setting="">
				<div className="flex min-h-11 items-center justify-between gap-4">
					<Label htmlFor="reminders-owner-email" className="cursor-pointer text-base font-semibold">{t("reminders.ownerEmail")}</Label>
					<Switch id="reminders-owner-email" checked={includeOwnerEmail} onCheckedChange={setIncludeOwnerEmail} aria-describedby="reminders-owner-email-hint" />
				</div>
				<p id="reminders-owner-email-hint" className="text-sm text-muted-foreground">{t("reminders.ownerEmailHint")}</p>
			</section>

			{/* The save bar shows only while there are changes, sticky at the page's foot. */}
			{draft.dirty && (
				<FormFooter sticky className="sm:justify-between" data-reminder-save-bar>
					<p role="status" className="text-sm font-medium">{t("reminders.unsaved")}</p>
					<div className="flex gap-2">
						<Button type="button" variant="outline" className="min-h-11" disabled={update.isPending} onClick={discard}>{t("common:actions.discard")}</Button>
						<Button type="submit" className="min-h-11" disabled={update.isPending} {...guideTarget("reminders.save")}>
							{update.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
							{update.isPending ? t("reminders.saving") : t("common:actions.save")}
						</Button>
					</div>
				</FormFooter>
			)}
		</form>
	);
}
