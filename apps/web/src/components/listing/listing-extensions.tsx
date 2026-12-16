/**
 * Extensions tab: per form factor, the extension requests recorded from Play Console (requested, approved, denied),
 * with add, edit and remove. SDKDue cannot see Play Console, so an approval counts only once the customer confirms
 * it and enters the date it runs until; the screen says so wherever it matters.
 *
 * @module components/listing/listing-extensions
 */

import { extensionWindowOpen } from "@sdkdue/db/deadline-status";
import { EXTENSION_STATES, NOTE_MAX, type ExtensionState } from "@sdkdue/db/listing-constants";
import { CalendarClock, Loader2, Plus, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { HelpLink } from "@/components/help/help-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { FormErrorSummary, useFormValidation, type FormIssue } from "@/components/ui/form-validation";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAddExtension, useRemoveExtension, useUpdateExtension } from "@/hooks/portfolio/usePortfolio";
import { useDraftComparison } from "@/hooks/use-draft-comparison";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { requestConfirmation } from "@/lib/confirmation";
import { useDeadlineText } from "@/lib/portfolio/deadline-text";
import { windowFor } from "@/lib/portfolio/extension-window";
import { toast } from "@/lib/toast";
import type { ListingDetail, ListingExtension, ListingTarget, PolicyRule } from "@/types/portfolio";

import { isolate, useListingFormat } from "./listing-format";
import { ConfirmationMark } from "./listing-overview";

const FIELD_IDS = { policyRuleId: "extension-rule", state: "extension-state", approvedUntil: "extension-until", confirmed: "extension-confirmed", note: "extension-note" } as const;

/** Rules an extension can be recorded against: published rules of the target's form factor. */
export function extensionRules(rules: PolicyRule[] | undefined, target: ListingTarget): PolicyRule[] {
	return (rules ?? []).filter((rule) => rule.formFactor === target.formFactor && rule.state === "published");
}

const isConfirmed = (extension: ListingExtension) => extension.confirmedBy !== null && extension.confirmedAt !== null;

/** "Rule 2026, version 1" for the extension's own rule, else the cycle's published rule, else "Rule 2026". */
export function useExtensionRuleName(rules: PolicyRule[] | undefined, target: Pick<ListingTarget, "formFactor">) {
	const { t } = useTranslation("common");
	const text = useDeadlineText();
	return (extension: Pick<ListingExtension, "policyRuleId" | "cycle">) => {
		const rule = rules?.find((item) => item.policyRuleId === extension.policyRuleId)
			?? rules?.filter((item) => item.cycle === extension.cycle && item.formFactor === target.formFactor && item.state === "published").sort((a, b) => b.version - a.version)[0];
		return rule ? text.rule({ ruleCycle: rule.cycle, ruleVersion: rule.version }) : t("deadline.ruleCycle", { cycle: extension.cycle });
	};
}

export function ExtensionDialog({ target, extension, rules, today, onClose }: { target: ListingTarget; extension?: ListingExtension; rules: PolicyRule[] | undefined; today: string; onClose: () => void }) {
	const { t } = useTranslation("listing");
	const text = useDeadlineText();
	const format = useListingFormat();
	const add = useAddExtension();
	const update = useUpdateExtension();
	const pending = add.isPending || update.isPending;
	const options = extensionRules(rules, target);
	const [initial] = useState(() => ({
		policyRuleId: extension?.policyRuleId ?? (options.some((rule) => rule.policyRuleId === target.deadline.ruleId) ? target.deadline.ruleId! : (options[0]?.policyRuleId ?? "")),
		state: (extension?.state ?? "requested") as ExtensionState,
		approvedUntil: extension?.approvedUntil ?? "",
		confirmed: extension ? isConfirmed(extension) : false,
		note: extension?.note ?? "",
	}));
	const [values, setValues] = useState(initial);
	// Rules can arrive after the dialog opened: pick the default once they do.
	const policyRuleId = values.policyRuleId || (options.some((rule) => rule.policyRuleId === target.deadline.ruleId) ? target.deadline.ruleId! : (options[0]?.policyRuleId ?? ""));
	const draft = useDraftComparison({ ...values, policyRuleId }, { ...initial, policyRuleId: initial.policyRuleId || policyRuleId });
	const selectedRule = rules?.find((rule) => rule.policyRuleId === policyRuleId);
	const noRule = !extension && rules !== undefined && options.length === 0;
	const ruleName = useExtensionRuleName(rules, target);
	// The window Google allows for the chosen rule's cycle; re-read whenever the rule changes.
	const window = windowFor(rules, target, extension?.cycle ?? selectedRule?.cycle);
	// Information, not an error: every state can still be saved, and a past approval inside the window is accepted.
	const windowClosed = window !== null && !extensionWindowOpen(window, today);
	const outside = values.state === "approved" && values.approvedUntil !== "" && window !== null && (values.approvedUntil < window.from || (window.until !== null && values.approvedUntil > window.until));

	const issues = (): FormIssue[] => {
		const found: FormIssue[] = [];
		if (!extension && !policyRuleId && !noRule) found.push({ id: FIELD_IDS.policyRuleId, message: t("extensions.form.ruleRequired") });
		if (values.state === "approved" && !values.approvedUntil) found.push({ id: FIELD_IDS.approvedUntil, message: t("extensions.form.untilRequired") });
		if (outside && window) {
			found.push({
				id: FIELD_IDS.approvedUntil,
				message: window.until ? t("extensions.form.untilOutside", { from: format.day(window.from), until: format.day(window.until) }) : t("extensions.form.untilBefore", { from: format.day(window.from) }),
			});
		}
		return found;
	};
	const validation = useFormValidation(issues);

	const submit = async () => {
		if (pending || noRule || !validation.validate()) return;
		const fields = {
			state: values.state,
			approvedUntil: values.state === "approved" ? values.approvedUntil || null : null,
			confirmed: values.confirmed,
			note: values.note.trim() || null,
		};
		try {
			if (extension) await update.mutateAsync({ extensionId: extension.extensionId, ...fields });
			else await add.mutateAsync({ listingTargetId: target.listingTargetId, policyRuleId, ...fields });
			guideDid("extension-saved");
			draft.accept();
			toast.success(t("extensions.form.saved"));
			onClose();
		} catch (error) {
			if (!validation.server(error, FIELD_IDS)) toast.error(extractErrorMessage(error, t("extensions.form.error")));
		}
	};

	return (
		<Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
			<DialogContent hasUnsavedChanges={draft.dirty} className="sm:max-w-[var(--dialog-simple)]">
				<DialogHeader>
					<DialogTitle>{t(extension ? "extensions.form.editTitle" : "extensions.form.addTitle")}</DialogTitle>
					<DialogDescription>{t("extensions.form.description", { formFactor: text.formFactor(target.formFactor) })}</DialogDescription>
				</DialogHeader>
				<form id="extension-form" {...draft.formProps} ref={validation.formRef} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }} className="grid gap-4">
					<FormErrorSummary issues={validation.issues} shown={validation.shown} />
					{noRule ? (
						<p role="status" className="rounded-md border bg-muted/50 p-3 text-sm" data-no-rule>{t("extensions.form.noRule")}</p>
					) : extension ? (
						<div className="grid gap-1">
							<p className="text-sm font-medium">{t("extensions.form.rule")}</p>
							<p className="text-sm">{ruleName(extension)}</p>
						</div>
					) : (
						<FormField className="form-field" {...guideTarget("extension-form.rule")}>
							<Label htmlFor={FIELD_IDS.policyRuleId}>{t("extensions.form.rule")}</Label>
							<Select value={policyRuleId} disabled={rules === undefined} onValueChange={(next) => setValues((current) => ({ ...current, policyRuleId: next }))}>
								<SelectTrigger id={FIELD_IDS.policyRuleId} aria-label={t("extensions.form.rule")} {...validation.field(FIELD_IDS.policyRuleId)}><SelectValue /></SelectTrigger>
								<SelectContent>
									{options.map((rule) => <SelectItem key={rule.policyRuleId} value={rule.policyRuleId}>{text.rule({ ruleCycle: rule.cycle, ruleVersion: rule.version })}</SelectItem>)}
								</SelectContent>
							</Select>
						</FormField>
					)}
					{!noRule && (
						<>
							{windowClosed && window?.until && (
								<p className="rounded-md border bg-muted/50 p-3 text-sm" data-window-closed>{t("extensions.form.windowClosed", { date: format.day(window.until) })}</p>
							)}
							<FormField className="form-field" {...guideTarget("extension-form.state")}>
								<Label htmlFor={FIELD_IDS.state}>{t("extensions.form.state")}</Label>
								<Select value={values.state} onValueChange={(state) => setValues((current) => ({ ...current, state: state as ExtensionState }))}>
									<SelectTrigger id={FIELD_IDS.state} aria-label={t("extensions.form.state")}><SelectValue /></SelectTrigger>
									<SelectContent>
										{EXTENSION_STATES.map((state) => <SelectItem key={state} value={state}>{t(`extensions.states.${state}`)}</SelectItem>)}
									</SelectContent>
								</Select>
								<p className="text-sm text-muted-foreground">{t(`extensions.stateHelp.${values.state}`)}</p>
							</FormField>
							{values.state === "approved" && (
								<FormField className="form-field" {...guideTarget("extension-form.until")}>
									<Label htmlFor={FIELD_IDS.approvedUntil}>{t("extensions.form.until")}</Label>
									<DatePicker
										id={FIELD_IDS.approvedUntil}
										value={values.approvedUntil || undefined}
										min={window?.from}
										max={window?.until ?? undefined}
										{...validation.field(FIELD_IDS.approvedUntil, "extension-until-help")}
										onValueChange={(next) => setValues((current) => ({ ...current, approvedUntil: next ?? "" }))}
									/>
									<p id="extension-until-help" className="text-sm text-muted-foreground">
										{t("extensions.form.untilHelp")}{" "}
										{window?.until ? t("extensions.form.untilLimit", { date: format.day(window.until) }) : window ? t("extensions.form.noLimit") : null}
									</p>
								</FormField>
							)}
							<div className="grid gap-1.5" {...guideTarget("extension-form.confirmed")}>
								<div className="flex min-h-11 items-center gap-3">
									<Checkbox id={FIELD_IDS.confirmed} checked={values.confirmed} aria-describedby="extension-confirmed-help" onCheckedChange={(checked) => setValues((current) => ({ ...current, confirmed: checked === true }))} />
									<Label htmlFor={FIELD_IDS.confirmed} className="cursor-pointer">{t("extensions.form.confirmed")}</Label>
								</div>
								<p id="extension-confirmed-help" className="text-sm text-muted-foreground">{t("extensions.form.confirmedHelp")}</p>
							</div>
							<FormField className="form-field">
								<Label htmlFor={FIELD_IDS.note} optional>{t("extensions.form.note")}</Label>
								<Textarea id={FIELD_IDS.note} rows={3} maxLength={NOTE_MAX} {...validation.field(FIELD_IDS.note)} value={values.note} onChange={(event) => setValues((current) => ({ ...current, note: event.target.value }))} />
							</FormField>
						</>
					)}
				</form>
				<DialogFooter>
					<Button variant="outline" data-dialog-discard className="h-[44px]" onClick={onClose}>{t("common:actions.cancel")}</Button>
					<Button type="submit" form="extension-form" className="h-[44px]" disabled={pending || noRule || (Boolean(extension) && !draft.dirty)} {...guideTarget("extension-form.submit")}>
						{pending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
						{t("extensions.form.submit")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function ExtensionItem({ extension, target, rules, onEdit }: { extension: ListingExtension; target: ListingTarget; rules: PolicyRule[] | undefined; onEdit: () => void }) {
	const { t } = useTranslation("listing");
	const format = useListingFormat();
	const remove = useRemoveExtension();
	const confirmed = isConfirmed(extension);
	const name = useExtensionRuleName(rules, target)(extension);
	const window = windowFor(rules, target, extension.cycle);
	const outside = extension.state === "approved" && extension.approvedUntil !== null && window !== null && (extension.approvedUntil < window.from || (window.until !== null && extension.approvedUntil > window.until));

	const removeExtension = async () => {
		if (!(await requestConfirmation(t("listing:extensions.removeBody"), { title: t("listing:extensions.removeTitle"), action: t("extensions.remove") }))) return;
		try {
			await remove.mutateAsync(extension.extensionId);
			toast.success(t("extensions.removed"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("extensions.removeError")));
		}
	};

	return (
		<li data-extension={extension.extensionId} className="flex flex-col gap-3 border-t pt-3 first:border-t-0 first:pt-0 sm:flex-row sm:items-start sm:justify-between">
			<div className="grid min-w-0 gap-1 text-sm">
				<div className="flex flex-wrap items-center gap-2">
					<span className="font-medium">{name}</span>
					<Badge variant="outline" className="rounded-chip">{t(`extensions.states.${extension.state}`)}</Badge>
				</div>
				{extension.state === "approved" && <p>{extension.approvedUntil ? t("extensions.until", { date: format.day(extension.approvedUntil) }) : t("extensions.noUntil")}</p>}
				{outside && window && (
					<p className="flex items-start gap-1.5 font-medium" data-out-of-range>
						<TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
						{window.until ? t("extensions.outOfRange", { from: format.day(window.from), until: format.day(window.until) }) : t("extensions.beforeRule", { from: format.day(window.from) })}
					</p>
				)}
				{confirmed ? (
					<>
						<p className="text-muted-foreground">{t("extensions.confirmedBy", { by: isolate(extension.confirmedBy), date: format.when(extension.confirmedAt) })}</p>
						<ConfirmationMark />
					</>
				) : extension.state === "approved" ? (
					<p className="flex items-start gap-1.5 font-medium" data-unconfirmed>
						<TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
						{t("extensions.unconfirmedApproval")}
					</p>
				) : (
					<p className="text-muted-foreground">{t("extensions.unconfirmed")}</p>
				)}
				{extension.state !== "approved" && <p className="text-muted-foreground">{t(`extensions.stateHelp.${extension.state}`)}</p>}
				{extension.note && <p className="whitespace-pre-line break-words">{extension.note}</p>}
			</div>
			<div className="flex shrink-0 flex-wrap gap-2">
				<Button variant="ghost" className="min-h-11" aria-label={t("extensions.editNamed", { name })} onClick={onEdit}>{t("common:actions.edit")}</Button>
				<Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" disabled={remove.isPending} aria-label={t("extensions.removeNamed", { name })} onClick={() => void removeExtension()}>
					{remove.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
					{t("extensions.remove")}
				</Button>
			</div>
		</li>
	);
}

type Editing = { target: ListingTarget; extension?: ListingExtension };

export function ListingExtensions({ listing, rules, onEdit }: { listing: ListingDetail; rules: PolicyRule[] | undefined; onEdit: () => void }) {
	const { t } = useTranslation("listing");
	const text = useDeadlineText();
	const headingId = useId();
	const [editing, setEditing] = useState<Editing | null>(null);
	return (
		<section aria-labelledby={headingId} className="grid gap-3">
			<div className="min-w-0">
				<h2 id={headingId} className="text-base font-semibold">{t("extensions.title")}</h2>
				<p className="text-sm text-muted-foreground">{t("extensions.description")}</p>
				<HelpLink topic="extensions" />
			</div>
			{listing.targets.length === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-10 text-center" data-empty="extensions">
					<CalendarClock className="size-8 text-muted-foreground" aria-hidden="true" />
					<p className="font-medium">{t("extensions.noTargets")}</p>
					<Button variant="outline" className="min-h-11" onClick={onEdit}>{t("actions.edit")}</Button>
				</div>
			) : (
				<ul className="grid gap-4">
					{listing.targets.map((target, index) => {
						const formFactor = text.formFactor(target.formFactor);
						return (
							<li key={target.listingTargetId} data-target={target.formFactor} className="rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
								<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
									<h3 className="text-base font-semibold">{formFactor}</h3>
									<Button variant="outline" className="min-h-11 w-full sm:w-auto" aria-label={t("extensions.addFor", { formFactor })} onClick={() => setEditing({ target })} {...(index === 0 ? guideTarget("extensions.add") : {})}>
										<Plus className="h-4 w-4" aria-hidden="true" />
										{t("extensions.add")}
									</Button>
								</div>
								{target.deadline.status === "unverified" && target.deadline.underlying?.status === "compliant" && target.extensions.length > 0 && (
									<p className="mt-3 flex items-start gap-1.5 text-sm font-medium" data-extension-not-needed>
										<TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
										{t("extensions.notNeeded")}
									</p>
								)}
								{target.extensions.length === 0 ? (
									<p className="mt-3 text-sm text-muted-foreground" data-empty="target-extensions">{t("extensions.empty")}</p>
								) : (
									<ul className="mt-4 grid gap-3">
										{target.extensions.map((extension) => <ExtensionItem key={extension.extensionId} extension={extension} target={target} rules={rules} onEdit={() => setEditing({ target, extension })} />)}
									</ul>
								)}
							</li>
						);
					})}
				</ul>
			)}
			{editing && <ExtensionDialog target={editing.target} extension={editing.extension} rules={rules} today={listing.today} onClose={() => setEditing(null)} />}
		</section>
	);
}
