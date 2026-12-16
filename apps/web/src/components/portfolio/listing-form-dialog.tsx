/**
 * Add or edit one listing: the listing's fields, one block per form factor with what its last
 * production bundle declares, and the exemption claim with its confirmation. Shared by the portfolio (add) and
 * the listing detail (edit). Follows the SDKDue form conventions: the draft compared with the saved values, an
 * error summary with inline messages, server field errors mapped to their fields, Save disabled while pristine,
 * and the dialog's discard question on close.
 *
 * @module components/portfolio/listing-form-dialog
 */

import { latestCalendarDate } from "@sdkdue/db/deadline-status";
import {
	API_LEVEL_MAX,
	API_LEVEL_MIN,
	FORM_FACTORS,
	LABEL_MAX,
	NOTE_MAX,
	PACKAGE_NAME_MAX,
	TITLE_MAX,
	VERSION_CODE_MAX,
	type FormFactor,
} from "@sdkdue/db/listing-constants";
import { Loader2, Plus, Trash2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormErrorSummary, useFormValidation, type FormIssue } from "@/components/ui/form-validation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCreateListing, useDeveloperAccounts, useRemoveTarget, useUpdateListing, useUpsertTarget } from "@/hooks/portfolio/usePortfolio";
import { useDraftComparison } from "@/hooks/use-draft-comparison";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { toast } from "@/lib/toast";
import type { ListingDetail } from "@/types/portfolio";

export interface ListingFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Absent: add a listing. Present: edit it (fields and its per-form-factor targets). */
	listing?: ListingDetail | null;
	/** Called after a successful create or save with the listing's id. */
	onSaved?: (listingId: string) => void;
	/** The account's today (`YYYY-MM-DD`, from the portfolio read): the last day a bundle date may be. */
	today?: string;
}

export interface TargetDraft {
	formFactor: FormFactor;
	targetSdk: string;
	versionCode: string;
	versionName: string;
	bundleDate: string;
}

export type PolicyWarningAnswer = "unanswered" | "yes" | "no";

export interface ListingDraft {
	title: string;
	packageName: string;
	clientName: string;
	ownerName: string;
	ownerEmail: string;
	developerAccountId: string;
	note: string;
	policyWarningSeen: PolicyWarningAnswer;
	exempt: boolean;
	exemptReason: string;
	exemptConfirmed: boolean;
	targets: TargetDraft[];
}

/** Same rule as `packageNameSchema` in `@sdkdue/db`: two or more segments, each starting with a letter. */
export const PACKAGE_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const NO_ACCOUNT = "__none";

const TARGET_FIELDS = ["targetSdk", "versionCode", "versionName", "bundleDate"] as const;
const emptyTarget = (formFactor: FormFactor): TargetDraft => ({ formFactor, targetSdk: "", versionCode: "", versionName: "", bundleDate: "" });
const text = (value: string | number | null | undefined) => (value === null || value === undefined ? "" : String(value));

export function draftFromListing(listing: ListingDetail | null | undefined): ListingDraft {
	if (!listing) {
		return {
			title: "",
			packageName: "",
			clientName: "",
			ownerName: "",
			ownerEmail: "",
			developerAccountId: "",
			note: "",
			policyWarningSeen: "unanswered",
			exempt: false,
			exemptReason: "",
			exemptConfirmed: false,
			targets: [emptyTarget("phone_tablet")],
		};
	}
	return {
		title: listing.title,
		packageName: listing.packageName,
		clientName: text(listing.clientName),
		ownerName: text(listing.ownerName),
		ownerEmail: text(listing.ownerEmail),
		developerAccountId: text(listing.developerAccountId),
		note: text(listing.note),
		policyWarningSeen: listing.policyWarningSeen === null ? "unanswered" : listing.policyWarningSeen ? "yes" : "no",
		exempt: listing.exempt,
		exemptReason: text(listing.exemptReason),
		exemptConfirmed: listing.exempt && listing.exemptConfirmedAt !== null,
		targets: listing.targets.map((target) => ({
			formFactor: target.formFactor,
			targetSdk: text(target.targetSdk),
			versionCode: text(target.versionCode),
			versionName: text(target.versionName),
			bundleDate: text(target.bundleDate),
		})),
	};
}

const optional = (value: string) => value.trim() || null;
const integer = (value: string) => (value.trim() === "" ? null : Number(value));

/** The listing's own fields as the API takes them; an empty field clears its value. */
export function listingInput(draft: ListingDraft) {
	return {
		title: draft.title.trim(),
		packageName: draft.packageName.trim(),
		clientName: optional(draft.clientName),
		ownerName: optional(draft.ownerName),
		ownerEmail: optional(draft.ownerEmail),
		developerAccountId: draft.developerAccountId || null,
		note: optional(draft.note),
		policyWarningSeen: draft.policyWarningSeen === "unanswered" ? null : draft.policyWarningSeen === "yes",
		exempt: draft.exempt,
		exemptReason: draft.exempt ? optional(draft.exemptReason) : null,
		exemptConfirmed: draft.exempt && draft.exemptConfirmed,
	};
}

export function targetInput(target: TargetDraft) {
	return {
		formFactor: target.formFactor,
		targetSdk: integer(target.targetSdk),
		versionCode: integer(target.versionCode),
		versionName: optional(target.versionName),
		bundleDate: target.bundleDate || null,
	};
}

const ids = {
	title: "listing-title",
	packageName: "listing-package",
	clientName: "listing-client",
	ownerName: "listing-owner",
	ownerEmail: "listing-owner-email",
	developerAccountId: "listing-account",
	policyWarningSeen: "listing-policy-warning",
	note: "listing-note",
	exempt: "listing-exempt",
	exemptReason: "listing-exempt-reason",
	exemptConfirmed: "listing-exempt-confirmed",
	target: (formFactor: FormFactor, field: (typeof TARGET_FIELDS)[number]) => `target-${formFactor}-${field}`,
};

export function ListingFormDialog({ open, onOpenChange, listing, onSaved, today }: ListingFormDialogProps) {
	// Mounted only while open, so every opening starts from the saved values.
	return open ? <ListingForm listing={listing ?? null} onOpenChange={onOpenChange} onSaved={onSaved} today={today ?? listing?.today} /> : null;
}

function ListingForm({ listing, onOpenChange, onSaved, today }: { listing: ListingDetail | null; onOpenChange: (open: boolean) => void; onSaved?: (listingId: string) => void; today?: string }) {
	// The server refuses a day that has not begun anywhere yet; the picker stops at the account's own today.
	const lastBundleDay = today ?? latestCalendarDate(Date.now());
	const { t } = useTranslation("portfolio");
	const accounts = useDeveloperAccounts();
	const create = useCreateListing();
	const update = useUpdateListing();
	const upsert = useUpsertTarget();
	const removeTarget = useRemoveTarget();
	const [initial] = useState(() => draftFromListing(listing));
	const [values, setValues] = useState(initial);
	const [saving, setSaving] = useState(false);
	/** Targets already removed by an earlier, partly failed save of this draft. */
	const removed = useRef(new Set<string>());
	const draft = useDraftComparison(values, initial);
	const validation = useFormValidation(() => {
		const issues: FormIssue[] = [];
		if (values.packageName.trim() && !PACKAGE_NAME_PATTERN.test(values.packageName.trim())) issues.push({ id: ids.packageName, message: t("form.errors.packageName") });
		if (values.exempt && !values.exemptReason.trim()) issues.push({ id: ids.exemptReason, message: t("form.errors.exemptReason") });
		return issues;
	});
	const editing = listing !== null;
	const pending = saving || create.isPending || update.isPending;

	const set = <K extends keyof ListingDraft>(key: K, value: ListingDraft[K]) => setValues((current) => ({ ...current, [key]: value }));
	const field = (key: Exclude<keyof ListingDraft, "targets" | "exempt" | "exemptConfirmed" | "policyWarningSeen">) => ({
		id: ids[key],
		value: values[key],
		onChange: (event: { target: { value: string } }) => set(key, event.target.value),
	});
	const setTarget = (formFactor: FormFactor, patch: Partial<TargetDraft>) =>
		setValues((current) => ({ ...current, targets: current.targets.map((target) => (target.formFactor === formFactor ? { ...target, ...patch } : target)) }));
	// A removed block that held values is kept for the life of the dialog: an Undo row stands in its place and
	// restores it; nothing is sent before Save.
	const [removedBlocks, setRemovedBlocks] = useState<Partial<Record<FormFactor, TargetDraft>>>({});
	const [focusAfter, setFocusAfter] = useState<string | null>(null);
	useEffect(() => {
		if (!focusAfter) return;
		document.querySelector<HTMLElement>(focusAfter)?.focus();
		setFocusAfter(null);
	}, [focusAfter]);
	const holdsValues = (target: TargetDraft) => [target.targetSdk, target.versionCode, target.versionName, target.bundleDate].some((value) => value.trim() !== "");
	const removeBlock = (target: TargetDraft) => {
		setValues((current) => ({ ...current, targets: current.targets.filter((entry) => entry.formFactor !== target.formFactor) }));
		if (holdsValues(target)) {
			setRemovedBlocks((current) => ({ ...current, [target.formFactor]: target }));
			setFocusAfter(`[data-removed-form-factor="${target.formFactor}"] button`);
		}
	};
	const addBlock = (formFactor: FormFactor) => {
		const kept = removedBlocks[formFactor];
		setValues((current) => ({ ...current, targets: [...current.targets, kept ?? emptyTarget(formFactor)].sort((a, b) => FORM_FACTORS.indexOf(a.formFactor) - FORM_FACTORS.indexOf(b.formFactor)) }));
		setRemovedBlocks((current) => {
			const next = { ...current };
			delete next[formFactor];
			return next;
		});
		setFocusAfter(`[data-form-factor="${formFactor}"] [data-remove-form-factor]`);
	};
	const unused = FORM_FACTORS.filter((formFactor) => !values.targets.some((target) => target.formFactor === formFactor) && !removedBlocks[formFactor]);
	type Block = { kind: "target"; target: TargetDraft } | { kind: "removed"; formFactor: FormFactor };
	const blocks = FORM_FACTORS.flatMap((formFactor): Block[] => {
		const target = values.targets.find((entry) => entry.formFactor === formFactor);
		if (target) return [{ kind: "target", target }];
		return removedBlocks[formFactor] ? [{ kind: "removed", formFactor }] : [];
	});

	const issueFor = (id: string) => validation.issues.find((issue) => issue.id === id);
	const described = (id: string, hint?: string) => validation.field(id, [hint, issueFor(id) ? `${id}-error` : undefined].filter(Boolean).join(" ") || undefined);
	const inlineError = (id: string) => {
		const issue = issueFor(id);
		return issue ? <p id={`${id}-error`} className="text-sm text-destructive">{issue.message}</p> : null;
	};

	const close = () => {
		draft.accept();
		onOpenChange(false);
	};

	const serverMapping = (formFactor?: FormFactor) => ({
		title: ids.title,
		packageName: ids.packageName,
		clientName: ids.clientName,
		ownerName: ids.ownerName,
		ownerEmail: ids.ownerEmail,
		developerAccountId: ids.developerAccountId,
		note: ids.note,
		exemptReason: ids.exemptReason,
		policyWarningSeen: ids.policyWarningSeen,
		...(formFactor
			? { targetSdk: ids.target(formFactor, "targetSdk"), versionCode: ids.target(formFactor, "versionCode"), versionName: ids.target(formFactor, "versionName"), bundleDate: ids.target(formFactor, "bundleDate") }
			: {
					...(values.targets[0] ? { targets: ids.target(values.targets[0].formFactor, "targetSdk") } : {}),
					// A create names a target's field by its form factor: `targets.<formFactor>.bundleDate`.
					...Object.fromEntries(values.targets.flatMap((item) => TARGET_FIELDS.map((key) => [`targets.${item.formFactor}.${key}`, ids.target(item.formFactor, key)]))),
				}),
	});

	const failed = (error: unknown, formFactor?: FormFactor) => {
		if (!validation.server(error, serverMapping(formFactor))) toast.error(extractErrorMessage(error, t(editing ? "form.toast.saveError" : "form.toast.createError")));
	};

	const submitCreate = async () => {
		try {
			const result = await create.mutateAsync({ ...listingInput(values), targets: values.targets.map(targetInput) });
			guideDid("listing-created");
			toast.success(t("form.toast.created"));
			onSaved?.(result.listingId);
			close();
		} catch (error) {
			failed(error);
		}
	};

	const submitEdit = async (current: ListingDetail) => {
		setSaving(true);
		let step: FormFactor | undefined;
		try {
			const fields = listingInput(values);
			if (JSON.stringify(fields) !== JSON.stringify(listingInput(initial))) await update.mutateAsync({ listingId: current.listingId, ...fields });
			for (const target of values.targets) {
				const before = initial.targets.find((entry) => entry.formFactor === target.formFactor);
				if (before && JSON.stringify(before) === JSON.stringify(target)) continue;
				step = target.formFactor;
				const { formFactor, ...rest } = targetInput(target);
				await upsert.mutateAsync({ listingId: current.listingId, formFactor, ...rest });
			}
			step = undefined;
			for (const target of current.targets) {
				if (values.targets.some((entry) => entry.formFactor === target.formFactor) || removed.current.has(target.listingTargetId)) continue;
				await removeTarget.mutateAsync(target.listingTargetId);
				removed.current.add(target.listingTargetId);
			}
			toast.success(t("form.toast.saved"));
			onSaved?.(current.listingId);
			close();
		} catch (error) {
			failed(error, step);
		} finally {
			setSaving(false);
		}
	};

	const submit = () => {
		if (pending || !validation.validate()) return;
		void (listing ? submitEdit(listing) : submitCreate());
	};

	const section = (title: string, children: ReactNode, description?: string) => (
		<section className="grid gap-4 border-t pt-4 first:border-t-0 first:pt-0">
			<div className="grid gap-1">
				<h3 className="text-base font-semibold">{title}</h3>
				{description && <p className="text-sm text-muted-foreground">{description}</p>}
			</div>
			{children}
		</section>
	);

	return (
		<Dialog open onOpenChange={(next) => { if (!next && !pending) onOpenChange(false); }}>
		<DialogContent hasUnsavedChanges={draft.dirty} className="sm:max-w-[var(--dialog-large)]">
			<DialogHeader>
				<DialogTitle>{t(editing ? "form.editTitle" : "form.addTitle")}</DialogTitle>
				<DialogDescription>{t("form.description")}</DialogDescription>
			</DialogHeader>
			<form id="listing-form" {...draft.formProps} ref={validation.formRef} noValidate className="grid gap-6" onSubmit={(event) => { event.preventDefault(); submit(); }}>
				<FormErrorSummary issues={validation.issues} shown={validation.shown} />

				{section(
					t("form.sections.listing"),
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="form-field" {...guideTarget("listing-form.title")}>
							<Label htmlFor={ids.title}>{t("form.title")}</Label>
							<Input required maxLength={TITLE_MAX} autoComplete="off" {...field("title")} {...described(ids.title)} />
							{inlineError(ids.title)}
						</div>
						<div className="form-field" {...guideTarget("listing-form.package")}>
							<Label htmlFor={ids.packageName}>{t("form.packageName")}</Label>
							<Input required maxLength={PACKAGE_NAME_MAX} dir="ltr" className="data" autoComplete="off" autoCapitalize="none" spellCheck={false} {...field("packageName")} {...described(ids.packageName, "listing-package-hint")} />
							<p id="listing-package-hint" className="text-sm text-muted-foreground">{t("form.packageNameHint")}</p>
							{inlineError(ids.packageName)}
						</div>
						<div className="form-field">
							<Label htmlFor={ids.developerAccountId} optional>{t("form.developerAccount")}</Label>
							<Select value={values.developerAccountId || NO_ACCOUNT} onValueChange={(value) => set("developerAccountId", value === NO_ACCOUNT ? "" : value)}>
								<SelectTrigger id={ids.developerAccountId}><SelectValue /></SelectTrigger>
								<SelectContent>
									<SelectItem value={NO_ACCOUNT}>{t("form.noAccount")}</SelectItem>
									{(accounts.data ?? []).map((account) => <SelectItem key={account.developerAccountId} value={account.developerAccountId}>{account.label}</SelectItem>)}
								</SelectContent>
							</Select>
						</div>
					</div>,
				)}

				{section(
					t("form.sections.people"),
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="form-field">
							<Label htmlFor={ids.clientName} optional>{t("form.clientName")}</Label>
							<Input maxLength={LABEL_MAX} autoComplete="off" {...field("clientName")} {...described(ids.clientName)} />
							{inlineError(ids.clientName)}
						</div>
						<div className="form-field">
							<Label htmlFor={ids.ownerName} optional>{t("form.ownerName")}</Label>
							<Input maxLength={LABEL_MAX} autoComplete="off" {...field("ownerName")} {...described(ids.ownerName)} />
							{inlineError(ids.ownerName)}
						</div>
						<div className="form-field sm:col-span-2">
							<Label htmlFor={ids.ownerEmail} optional>{t("form.ownerEmail")}</Label>
							<Input type="email" dir="ltr" maxLength={254} autoComplete="off" {...field("ownerEmail")} {...described(ids.ownerEmail, "listing-owner-email-hint")} />
							<p id="listing-owner-email-hint" className="text-sm text-muted-foreground">{t("form.ownerEmailHint")}</p>
							{inlineError(ids.ownerEmail)}
						</div>
					</div>,
				)}

				{section(
					t("form.sections.targets"),
					<div className="grid gap-4">
						{values.targets.length === 0 && <p className="text-sm text-muted-foreground">{t("form.noTargets")}</p>}
						{blocks.map((block) => {
							if (block.kind === "removed") {
								const name = t(`common:formFactor.${block.formFactor}`);
								return (
									<div key={`removed-${block.formFactor}`} data-removed-form-factor={block.formFactor} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-input p-3 sm:p-4">
										<p className="text-sm text-muted-foreground">{t("form.removedFormFactor", { formFactor: name })}</p>
										<Button type="button" variant="outline" className="min-h-11" onClick={() => addBlock(block.formFactor)}>
											<Undo2 aria-hidden="true" className="rtl:scale-x-[-1]" />
											{t("form.undoRemoveFormFactor", { formFactor: name })}
										</Button>
									</div>
								);
							}
							const { target } = block;
							const index = values.targets.indexOf(target);
							const name = t(`common:formFactor.${target.formFactor}`);
							const id = (key: Parameters<typeof ids.target>[1]) => ids.target(target.formFactor, key);
							return (
								<div key={target.formFactor} role="group" aria-labelledby={`${id("targetSdk")}-group`} data-form-factor={target.formFactor} className="grid gap-4 rounded-lg border bg-card p-3 sm:p-4">
									<div className="flex flex-wrap items-center justify-between gap-2">
										<h4 id={`${id("targetSdk")}-group`} className="text-sm font-semibold">{name}</h4>
										<Button type="button" variant="ghost" className="min-h-11 text-destructive hover:text-destructive" data-remove-form-factor onClick={() => removeBlock(target)}>
											<Trash2 aria-hidden="true" />
											{t("form.removeFormFactor", { formFactor: name })}
										</Button>
									</div>
									<div className="grid gap-4 sm:grid-cols-2">
										<div className="form-field" {...(index === 0 ? guideTarget("listing-form.target-sdk") : {})}>
											<Label htmlFor={id("targetSdk")} optional>{t("form.targetSdk")}</Label>
											<Input
												id={id("targetSdk")}
												type="number"
												inputMode="numeric"
												dir="ltr"
												className="data"
												min={API_LEVEL_MIN}
												max={API_LEVEL_MAX}
												step={1}
												value={target.targetSdk}
												onChange={(event) => setTarget(target.formFactor, { targetSdk: event.target.value })}
												{...described(id("targetSdk"), `${id("targetSdk")}-hint`)}
											/>
											<p id={`${id("targetSdk")}-hint`} className="text-sm text-muted-foreground">{t("form.targetSdkHint", { min: API_LEVEL_MIN, max: API_LEVEL_MAX })}</p>
											{inlineError(id("targetSdk"))}
										</div>
										<div className="form-field">
											<Label htmlFor={id("versionCode")} optional>{t("form.versionCode")}</Label>
											<Input
												id={id("versionCode")}
												type="number"
												inputMode="numeric"
												dir="ltr"
												className="data"
												min={1}
												max={VERSION_CODE_MAX}
												step={1}
												value={target.versionCode}
												onChange={(event) => setTarget(target.formFactor, { versionCode: event.target.value })}
												{...described(id("versionCode"))}
											/>
											{inlineError(id("versionCode"))}
										</div>
										<div className="form-field">
											<Label htmlFor={id("versionName")} optional>{t("form.versionName")}</Label>
											<Input id={id("versionName")} dir="ltr" className="data" maxLength={LABEL_MAX} autoComplete="off" value={target.versionName} onChange={(event) => setTarget(target.formFactor, { versionName: event.target.value })} {...described(id("versionName"))} />
											{inlineError(id("versionName"))}
										</div>
										<div className="form-field">
											<Label htmlFor={id("bundleDate")} optional>{t("form.bundleDate")}</Label>
											<DatePicker id={id("bundleDate")} max={lastBundleDay} value={target.bundleDate || undefined} onValueChange={(value) => setTarget(target.formFactor, { bundleDate: value ?? "" })} {...described(id("bundleDate"), `${id("bundleDate")}-hint`)} />
											<p id={`${id("bundleDate")}-hint`} className="text-sm text-muted-foreground">{t("form.bundleDateHint")}</p>
											{inlineError(id("bundleDate"))}
										</div>
									</div>
								</div>
							);
						})}
						{unused.length > 0 && (
							<div className="flex flex-wrap gap-2" role="group" aria-label={t("form.addFormFactor")}>
								{unused.map((formFactor) => (
									<Button key={formFactor} type="button" variant="outline" className="min-h-11" onClick={() => addBlock(formFactor)}>
										<Plus aria-hidden="true" />
										{t("form.addNamedFormFactor", { formFactor: t(`common:formFactor.${formFactor}`) })}
									</Button>
								))}
							</div>
						)}
					</div>,
					t("form.targetsHint"),
				)}

				{section(
					t("form.sections.exemption"),
					<div className="grid gap-4">
						<div className="flex min-h-11 items-center justify-between gap-3">
							<Label htmlFor={ids.exempt} className="cursor-pointer">{t("form.exempt")}</Label>
							<Switch id={ids.exempt} checked={values.exempt} onCheckedChange={(exempt) => set("exempt", exempt)} aria-describedby="listing-exempt-hint" />
						</div>
						<p id="listing-exempt-hint" className="-mt-2 text-sm text-muted-foreground">{t("form.exemptHint")}</p>
						{values.exempt && (
							<>
								<div className="form-field">
									<Label htmlFor={ids.exemptReason}>{t("form.exemptReason")}</Label>
									<Textarea rows={2} maxLength={NOTE_MAX} {...field("exemptReason")} {...described(ids.exemptReason)} />
									{inlineError(ids.exemptReason)}
								</div>
								<div className="flex items-start gap-3">
									<div className="flex min-h-11 items-center">
										<Checkbox id={ids.exemptConfirmed} checked={values.exemptConfirmed} onCheckedChange={(checked) => set("exemptConfirmed", checked === true)} aria-describedby="listing-exempt-confirmed-hint" />
									</div>
									<div className="grid gap-1 py-2.5">
										<Label htmlFor={ids.exemptConfirmed} className="cursor-pointer">{t("form.exemptConfirmed")}</Label>
										<p id="listing-exempt-confirmed-hint" className="text-sm text-muted-foreground">{t("form.exemptConfirmedHint", { status: t("common:deadlineStatus.unverified") })}</p>
									</div>
								</div>
							</>
						)}
					</div>,
					t("form.exemptionHint"),
				)}

				{section(
					t("form.sections.more"),
					<div className="grid gap-4">
						<div className="form-field">
							<Label htmlFor={ids.policyWarningSeen} optional>{t("form.policyWarning")}</Label>
							<Select value={values.policyWarningSeen} onValueChange={(value) => set("policyWarningSeen", value as PolicyWarningAnswer)}>
								<SelectTrigger id={ids.policyWarningSeen} aria-describedby="listing-policy-warning-hint"><SelectValue /></SelectTrigger>
								<SelectContent>
									{(["unanswered", "yes", "no"] as const).map((answer) => <SelectItem key={answer} value={answer}>{t(`form.policyWarningOptions.${answer}`)}</SelectItem>)}
								</SelectContent>
							</Select>
							<p id="listing-policy-warning-hint" className="text-sm text-muted-foreground">{t("form.policyWarningHint")}</p>
						</div>
						<div className="form-field">
							<Label htmlFor={ids.note} optional>{t("form.note")}</Label>
							<Textarea rows={3} maxLength={NOTE_MAX} {...field("note")} {...described(ids.note)} />
							{inlineError(ids.note)}
						</div>
					</div>,
				)}
			</form>
			<DialogFooter>
				<Button variant="outline" data-dialog-discard className="min-h-11" disabled={pending} onClick={() => onOpenChange(false)}>{t("common:actions.cancel")}</Button>
				<Button type="submit" form="listing-form" className="min-h-11" disabled={pending || (editing && !draft.dirty)} {...guideTarget("listing-form.submit")}>
					{pending && <Loader2 className="animate-spin" aria-hidden="true" />}
					{t(editing ? "form.save" : "form.add")}
				</Button>
			</DialogFooter>
		</DialogContent>
		</Dialog>
	);
}
