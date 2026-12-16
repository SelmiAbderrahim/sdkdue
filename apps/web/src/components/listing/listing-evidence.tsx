/**
 * Evidence tab: links (https only) and notes that show a target API was raised, with add, edit and remove. The link is
 * stored as text and only shown; SDKDue never opens it. Evidence may be tied to one of the listing's form factors
 *; when it states an API level above the stored target, the row offers "Update target API to N" through the
 * normal target write, never on its own.
 *
 * @module components/listing/listing-evidence
 */

import { API_LEVEL_MAX, API_LEVEL_MIN, EVIDENCE_KINDS, FORM_FACTORS, NOTE_MAX, URL_MAX, type EvidenceKind, type FormFactor } from "@sdkdue/db/listing-constants";
import { httpsUrlSchema } from "@sdkdue/db/validation-listing";
import { ExternalLink, FileCheck2, Loader2, Pencil, Plus } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { HelpLink } from "@/components/help/help-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { FormErrorSummary, useFormValidation, type FormIssue } from "@/components/ui/form-validation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAddEvidence, useRemoveEvidence, useUpdateEvidence, useUpsertTarget } from "@/hooks/portfolio/usePortfolio";
import { useDraftComparison } from "@/hooks/use-draft-comparison";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { guideDid, guideTarget } from "@/lib/guide/entry";
import { requestConfirmation } from "@/lib/confirmation";
import { toast } from "@/lib/toast";
import { useDeadlineText } from "@/lib/portfolio/deadline-text";
import type { ListingDetail, ListingEvidence as Evidence } from "@/types/portfolio";

import { useListingFormat } from "./listing-format";

const FIELD_IDS = { kind: "evidence-kind", url: "evidence-url", note: "evidence-note", targetSdkClaimed: "evidence-sdk", formFactor: "evidence-form-factor" } as const;
const WHOLE_LISTING = "listing";
const EMPTY = { kind: "pull_request" as EvidenceKind, url: "", note: "", sdk: "", formFactor: WHOLE_LISTING as FormFactor | typeof WHOLE_LISTING };

type TargetLevel = { formFactor: FormFactor; targetSdk: number | null };

/**
 * The target a piece of evidence could raise: the target of its form factor, or the listing's only target when
 * it names none; offered only when the evidence states a higher level than the stored one.
 */
export function targetToRaise(evidence: Pick<Evidence, "formFactor" | "targetSdkClaimed">, targets: readonly TargetLevel[]): TargetLevel | null {
	if (evidence.targetSdkClaimed === null) return null;
	const target = evidence.formFactor ? targets.find((entry) => entry.formFactor === evidence.formFactor) : targets.length === 1 ? targets[0] : undefined;
	if (!target) return null;
	return target.targetSdk === null || evidence.targetSdkClaimed > target.targetSdk ? target : null;
}

/** A whole API level in range, or null when the field is empty; `undefined` when it is not a valid level. */
export function parseApiLevel(value: string): number | null | undefined {
	const trimmed = value.trim();
	if (!trimmed) return null;
	if (!/^\d{1,3}$/.test(trimmed)) return undefined;
	const level = Number(trimmed);
	return level >= API_LEVEL_MIN && level <= API_LEVEL_MAX ? level : undefined;
}

/** The form's values for a stored entry. */
const evidenceValues = (evidence: Evidence): typeof EMPTY => ({
	kind: evidence.kind,
	url: evidence.url ?? "",
	note: evidence.note ?? "",
	sdk: evidence.targetSdkClaimed === null ? "" : String(evidence.targetSdkClaimed),
	formFactor: evidence.formFactor ?? WHOLE_LISTING,
});

/** Add evidence, or edit `evidence` in the same form. */
export function EvidenceDialog({ listingId, formFactors = [], evidence, onClose }: { listingId: string; formFactors?: readonly FormFactor[]; evidence?: Evidence; onClose: () => void }) {
	const { t } = useTranslation("listing");
	const words = useDeadlineText();
	const choices = FORM_FACTORS.filter((formFactor) => formFactors.includes(formFactor) || formFactor === evidence?.formFactor);
	const format = useListingFormat();
	const add = useAddEvidence();
	const update = useUpdateEvidence();
	const pending = add.isPending || update.isPending;
	const [initial] = useState(() => (evidence ? evidenceValues(evidence) : EMPTY));
	const [values, setValues] = useState(initial);
	const draft = useDraftComparison(values, initial);
	const issues = (): FormIssue[] => {
		const found: FormIssue[] = [];
		const url = values.url.trim();
		if (url && !httpsUrlSchema.safeParse(url).success) found.push({ id: FIELD_IDS.url, message: t("evidence.form.urlInvalid") });
		if (!url && !values.note.trim()) found.push({ id: FIELD_IDS.url, message: t("evidence.form.urlOrNote") });
		if (parseApiLevel(values.sdk) === undefined) found.push({ id: FIELD_IDS.targetSdkClaimed, message: t("evidence.form.sdkInvalid", { min: format.plain(API_LEVEL_MIN), max: format.plain(API_LEVEL_MAX) }) });
		return found;
	};
	const validation = useFormValidation(issues);
	const set = (key: "url" | "note" | "sdk") => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [key]: event.target.value }));

	const submit = async () => {
		if (pending || !validation.validate()) return;
		try {
			const fields = {
				kind: values.kind,
				url: values.url.trim() || null,
				note: values.note.trim() || null,
				targetSdkClaimed: parseApiLevel(values.sdk) ?? null,
				formFactor: values.formFactor === WHOLE_LISTING ? null : values.formFactor,
			};
			if (evidence) await update.mutateAsync({ evidenceId: evidence.evidenceId, ...fields });
			else {
				await add.mutateAsync({ listingId, ...fields });
				guideDid("evidence-added");
			}
			draft.accept();
			toast.success(t(evidence ? "evidence.form.saved" : "evidence.form.added"));
			onClose();
		} catch (error) {
			if (!validation.server(error, FIELD_IDS)) toast.error(extractErrorMessage(error, t(evidence ? "evidence.form.saveError" : "evidence.form.error")));
		}
	};

	return (
		<Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
			<DialogContent hasUnsavedChanges={draft.dirty} className="sm:max-w-[var(--dialog-simple)]">
				<DialogHeader>
					<DialogTitle>{t(evidence ? "evidence.form.editTitle" : "evidence.form.title")}</DialogTitle>
					<DialogDescription>{t("evidence.form.description")}</DialogDescription>
				</DialogHeader>
				<form id="evidence-form" {...draft.formProps} ref={validation.formRef} noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }} className="grid gap-4">
					<FormErrorSummary issues={validation.issues} shown={validation.shown} />
					<FormField className="form-field" {...guideTarget("evidence-form.kind")}>
						<Label htmlFor={FIELD_IDS.kind}>{t("evidence.form.kind")}</Label>
						<Select value={values.kind} onValueChange={(kind) => setValues((current) => ({ ...current, kind: kind as EvidenceKind }))}>
							<SelectTrigger id={FIELD_IDS.kind} aria-label={t("evidence.form.kind")}><SelectValue /></SelectTrigger>
							<SelectContent>
								{EVIDENCE_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{t(`evidence.kinds.${kind}`)}</SelectItem>)}
							</SelectContent>
						</Select>
					</FormField>
					<FormField className="form-field" {...guideTarget("evidence-form.url")}>
						<Label htmlFor={FIELD_IDS.url}>{t("evidence.form.url")}</Label>
						<Input id={FIELD_IDS.url} type="url" dir="ltr" inputMode="url" autoComplete="off" spellCheck={false} maxLength={URL_MAX} {...validation.field(FIELD_IDS.url, "evidence-url-help")} value={values.url} onChange={set("url")} />
						<p id="evidence-url-help" className="text-sm text-muted-foreground">{t("evidence.form.urlHelp")}</p>
					</FormField>
					<FormField className="form-field">
						<Label htmlFor={FIELD_IDS.note}>{t("evidence.form.note")}</Label>
						<Textarea id={FIELD_IDS.note} rows={3} maxLength={NOTE_MAX} {...validation.field(FIELD_IDS.note)} value={values.note} onChange={set("note")} />
					</FormField>
					{choices.length > 0 && (
						<FormField className="form-field">
							<Label htmlFor={FIELD_IDS.formFactor} optional>{t("evidence.form.formFactor")}</Label>
							<Select value={values.formFactor} onValueChange={(formFactor) => setValues((current) => ({ ...current, formFactor: formFactor as FormFactor | typeof WHOLE_LISTING }))}>
								<SelectTrigger id={FIELD_IDS.formFactor} aria-describedby="evidence-form-factor-help"><SelectValue /></SelectTrigger>
								<SelectContent>
									<SelectItem value={WHOLE_LISTING}>{t("evidence.form.wholeListing")}</SelectItem>
									{choices.map((formFactor) => <SelectItem key={formFactor} value={formFactor}>{words.formFactor(formFactor)}</SelectItem>)}
								</SelectContent>
							</Select>
							<p id="evidence-form-factor-help" className="text-sm text-muted-foreground">{t("evidence.form.formFactorHelp")}</p>
						</FormField>
					)}
					<FormField className="form-field" {...guideTarget("evidence-form.target-sdk")}>
						<Label htmlFor={FIELD_IDS.targetSdkClaimed} optional>{t("evidence.form.targetSdk")}</Label>
						<Input id={FIELD_IDS.targetSdkClaimed} dir="ltr" inputMode="numeric" autoComplete="off" className="data max-w-32" {...validation.field(FIELD_IDS.targetSdkClaimed, "evidence-sdk-help")} value={values.sdk} onChange={set("sdk")} />
						<p id="evidence-sdk-help" className="text-sm text-muted-foreground">{t("evidence.form.targetSdkHelp")}</p>
					</FormField>
				</form>
				<DialogFooter>
					<Button variant="outline" data-dialog-discard className="h-[44px]" onClick={onClose}>{t("common:actions.cancel")}</Button>
					<Button type="submit" form="evidence-form" className="h-[44px]" disabled={pending || (evidence !== undefined && !draft.dirty)} {...guideTarget("evidence-form.submit")}>
						{pending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
						{evidence ? t("common:actions.save") : t("evidence.form.submit")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function EvidenceItem({ evidence, listingId, targets }: { evidence: Evidence; listingId: string; targets: readonly TargetLevel[] }) {
	const { t } = useTranslation("listing");
	const format = useListingFormat();
	const words = useDeadlineText();
	const remove = useRemoveEvidence();
	const upsert = useUpsertTarget();
	const [editing, setEditing] = useState(false);
	const raise = targetToRaise(evidence, targets);
	const raiseTarget = async () => {
		if (!raise || evidence.targetSdkClaimed === null) return;
		try {
			await upsert.mutateAsync({ listingId, formFactor: raise.formFactor, targetSdk: evidence.targetSdkClaimed });
			toast.success(t("evidence.targetUpdated"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("evidence.targetUpdateError")));
		}
	};
	const kind = t(`evidence.kinds.${evidence.kind}`);
	const safeUrl = evidence.url && /^https:\/\//i.test(evidence.url) ? evidence.url : null;

	const removeEvidence = async () => {
		if (!(await requestConfirmation(t("evidence.removeBody"), { title: t("evidence.removeTitle"), action: t("evidence.remove") }))) return;
		try {
			await remove.mutateAsync(evidence.evidenceId);
			toast.success(t("evidence.removed"));
		} catch (error) {
			toast.error(extractErrorMessage(error, t("evidence.removeError")));
		}
	};

	return (
		<li data-evidence={evidence.evidenceId} className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:flex-row sm:items-start sm:justify-between">
			<div className="grid min-w-0 gap-1">
				<p className="text-sm font-semibold">{kind}</p>
				{safeUrl ? (
					<a href={safeUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm text-primary underline underline-offset-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground">
						<bdi dir="ltr" className="min-w-0 break-all">{safeUrl}</bdi>
						<ExternalLink className="size-4 shrink-0 rtl:scale-x-[-1]" aria-hidden="true" />
						<span className="sr-only">{t("overview.newTab")}</span>
					</a>
				) : evidence.url ? <bdi dir="ltr" className="break-all text-sm">{evidence.url}</bdi> : null}
				{evidence.note && <p className="whitespace-pre-line break-words text-sm">{evidence.note}</p>}
				<p className="text-xs text-muted-foreground">
					{t("evidence.recorded", { date: format.when(evidence.recordedAt) })}
					<span data-evidence-scope> · {evidence.formFactor ? words.formFactor(evidence.formFactor) : t("evidence.form.wholeListing")}</span>
					{evidence.targetSdkClaimed !== null && <> · <span className="data">{t("evidence.claims", { level: format.plain(evidence.targetSdkClaimed) })}</span></>}
				</p>
			</div>
			<div className="flex shrink-0 flex-wrap gap-2 self-start">
				{raise && evidence.targetSdkClaimed !== null && (
					<Button
						variant="outline"
						className="min-h-11"
						disabled={upsert.isPending}
						aria-label={t("evidence.updateTargetFor", { formFactor: words.formFactor(raise.formFactor), level: format.plain(evidence.targetSdkClaimed) })}
						onClick={() => void raiseTarget()}
						data-raise-target
					>
						{upsert.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
						{t("evidence.updateTarget", { level: format.plain(evidence.targetSdkClaimed) })}
					</Button>
				)}
				<Button variant="ghost" className="min-h-11" aria-label={t("evidence.editNamed", { kind })} onClick={() => setEditing(true)} data-edit-evidence>
					<Pencil className="h-4 w-4" aria-hidden="true" />
					{t("common:actions.edit")}
				</Button>
				<Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" disabled={remove.isPending} aria-label={t("evidence.removeNamed", { kind })} onClick={() => void removeEvidence()}>
					{remove.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
					{t("evidence.remove")}
				</Button>
			</div>
			{editing && <EvidenceDialog listingId={listingId} formFactors={targets.map((target) => target.formFactor)} evidence={evidence} onClose={() => setEditing(false)} />}
		</li>
	);
}

export function ListingEvidence({ listing }: { listing: ListingDetail }) {
	const { t } = useTranslation("listing");
	const headingId = useId();
	const [adding, setAdding] = useState(false);
	const addButton = (
		<Button variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => setAdding(true)} {...guideTarget("evidence.add")}>
			<Plus className="h-4 w-4" aria-hidden="true" />
			{t("evidence.add")}
		</Button>
	);
	return (
		<section aria-labelledby={headingId} className="grid gap-3">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h2 id={headingId} className="text-base font-semibold">{t("evidence.title")}</h2>
					<p className="text-sm text-muted-foreground">{t("evidence.description")}</p>
					<HelpLink topic="evidence" />
				</div>
				{listing.evidence.length > 0 && addButton}
			</div>
			{listing.evidence.length === 0 ? (
				<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-10 text-center" data-empty="evidence">
					<FileCheck2 className="size-8 text-muted-foreground" aria-hidden="true" />
					<p className="font-medium">{t("evidence.empty")}</p>
					<p className="max-w-md text-sm text-muted-foreground">{t("evidence.emptyBody")}</p>
					{addButton}
				</div>
			) : (
				<ul className="grid gap-3">
					{listing.evidence.map((evidence) => <EvidenceItem key={evidence.evidenceId} evidence={evidence} listingId={listing.listingId} targets={listing.targets} />)}
				</ul>
			)}
			{adding && <EvidenceDialog listingId={listing.listingId} formFactors={listing.targets.map((target) => target.formFactor)} onClose={() => setAdding(false)} />}
		</section>
	);
}
