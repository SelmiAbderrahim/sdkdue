/**
 * Pure field logic shared by forms, CSV and the REST API: the values a row will
 * hold after an input is applied. No database.
 */
import { type AddExtensionInput, extensionWindow, isDateNotBegun, type ListingExtensionRow, type ListingTargetRow, type PlayListingRow, type StatusRule, targetFields } from "@sdkdue/db";
import type { z } from "zod";

export const LISTING_FIELDS = [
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
] as const;
export type ListingValues = Pick<PlayListingRow, (typeof LISTING_FIELDS)[number]>;

export interface ListingInput {
	packageName?: string;
	title?: string;
	developerAccountId?: string | null;
	clientName?: string | null;
	ownerName?: string | null;
	ownerEmail?: string | null;
	note?: string | null;
	exempt?: boolean;
	exemptReason?: string | null;
	exemptConfirmed?: boolean;
	policyWarningSeen?: boolean | null;
}

export const NEW_LISTING: Omit<ListingValues, "packageName" | "title"> = {
	developerAccountId: null,
	clientName: null,
	ownerName: null,
	ownerEmail: null,
	note: null,
	exempt: false,
	exemptReason: null,
	exemptConfirmedBy: null,
	exemptConfirmedAt: null,
	policyWarningSeen: null,
	policyWarningConfirmedBy: null,
	policyWarningConfirmedAt: null,
};

const keep = <T>(next: T | undefined, current: T): T => (next === undefined ? current : next);

/**
 * A confirmation belongs to the claim it was given for: changing the claim drops
 * it unless the same input confirms again, and confirming twice keeps the first stamp.
 */
function stamp(claimChanged: boolean, confirm: boolean | undefined, current: { by: string | null; at: string | null }, by: string, now: string) {
	const held = !claimChanged && current.at !== null ? current : { by: null, at: null };
	if (confirm === undefined) return held;
	if (!confirm) return { by: null, at: null };
	return held.at === null ? { by, at: now } : held;
}

export function resolveListing(current: ListingValues, input: ListingInput, by: string, now: string): ListingValues {
	const exempt = keep(input.exempt, current.exempt);
	const exemptReason = exempt ? keep(input.exemptReason, current.exemptReason) : null;
	const exemption = exempt
		? stamp(!current.exempt || exemptReason !== current.exemptReason, input.exemptConfirmed, { by: current.exemptConfirmedBy, at: current.exemptConfirmedAt }, by, now)
		: { by: null, at: null };
	const policyWarningSeen = keep(input.policyWarningSeen, current.policyWarningSeen);
	// Answering the question is the confirmation.
	const warning =
		policyWarningSeen === current.policyWarningSeen
			? { by: current.policyWarningConfirmedBy, at: current.policyWarningConfirmedAt }
			: policyWarningSeen === null
				? { by: null, at: null }
				: { by, at: now };
	return {
		packageName: keep(input.packageName, current.packageName),
		title: keep(input.title, current.title),
		developerAccountId: keep(input.developerAccountId, current.developerAccountId),
		clientName: keep(input.clientName, current.clientName),
		ownerName: keep(input.ownerName, current.ownerName),
		ownerEmail: keep(input.ownerEmail, current.ownerEmail),
		note: keep(input.note, current.note),
		exempt,
		exemptReason,
		exemptConfirmedBy: exemption.by,
		exemptConfirmedAt: exemption.at,
		policyWarningSeen,
		policyWarningConfirmedBy: warning.by,
		policyWarningConfirmedAt: warning.at,
	};
}

export const TARGET_FIELDS = ["targetSdk", "versionCode", "versionName", "bundleDate"] as const;
export type TargetValues = Pick<ListingTargetRow, (typeof TARGET_FIELDS)[number]>;
export type TargetInput = { [K in keyof typeof targetFields]?: z.output<(typeof targetFields)[K]> };
export const NEW_TARGET: TargetValues = { targetSdk: null, versionCode: null, versionName: null, bundleDate: null };

export const resolveTarget = (current: TargetValues, input: TargetInput): TargetValues => ({
	targetSdk: keep(input.targetSdk, current.targetSdk),
	versionCode: keep(input.versionCode, current.versionCode),
	versionName: keep(input.versionName, current.versionName),
	bundleDate: keep(input.bundleDate, current.bundleDate),
});

export const EXTENSION_FIELDS = ["policyRuleId", "state", "approvedUntil", "confirmedBy", "confirmedAt", "note"] as const;
export type ExtensionValues = Pick<ListingExtensionRow, (typeof EXTENSION_FIELDS)[number]>;

export function resolveExtension(
	current: ExtensionValues | null,
	input: Pick<AddExtensionInput, "state" | "approvedUntil" | "note"> & { policyRuleId: string; confirmed?: boolean },
	by: string,
	now: string,
): ExtensionValues {
	// Only an approval has an end date.
	const approvedUntil = input.state === "approved" ? (input.approvedUntil ?? null) : null;
	const claimChanged = !current || current.state !== input.state || current.approvedUntil !== approvedUntil || current.policyRuleId !== input.policyRuleId;
	const confirmation = stamp(claimChanged, input.confirmed, { by: current?.confirmedBy ?? null, at: current?.confirmedAt ?? null }, by, now);
	return {
		policyRuleId: input.policyRuleId,
		state: input.state,
		approvedUntil,
		confirmedBy: confirmation.by,
		confirmedAt: confirmation.at,
		note: keep(input.note, current?.note ?? null),
	};
}

/**
 * A bundle date the input sets that has not begun anywhere on Earth yet (decision: one rule for every path). A date
 * already stored is never refused again, so an edit that keeps it goes through; the Overview warns about it.
 */
export function bundleDateNotBegun(current: Pick<TargetValues, "bundleDate"> | null, next: Pick<TargetValues, "bundleDate">, now: Date): boolean {
	return next.bundleDate !== null && next.bundleDate !== (current?.bundleDate ?? null) && isDateNotBegun(next.bundleDate, now);
}

/**
 * Why an approved extension's end date is refused: outside the window Google allows for its cycle (from the earliest
 * effective date of the cycle's published rules to their latest extension limit). Null when it is accepted, when the
 * extension is not an approval, or when the cycle has no published rule. `rules` are one form factor's rules.
 */
export function extensionWindowIssue(values: Pick<ExtensionValues, "state" | "approvedUntil">, cycle: string, rules: readonly StatusRule[]): { from: string; until: string | null } | null {
	if (values.state !== "approved" || values.approvedUntil === null) return null;
	const window = extensionWindow(cycle, rules);
	if (!window) return null;
	return values.approvedUntil < window.from || (window.until !== null && values.approvedUntil > window.until) ? window : null;
}
