import { z } from "./zod";
import {
	API_LEVEL_MAX,
	API_LEVEL_MIN,
	DEADLINE_STATUSES,
	EVIDENCE_KINDS,
	EXTENSION_STATES,
	FORM_FACTORS,
	isPlayDeveloperId,
	LABEL_MAX,
	LISTING_BULK_MAX,
	LISTING_SORTS,
	NOTE_MAX,
	PACKAGE_NAME_MAX,
	PORTFOLIO_IDS_MAX,
	REGISTER_PREPARED_FOR_MAX,
	OVERDUE_REMINDER_DAYS_MAX,
	REMINDER_STAGE_DAYS_MAX,
	REMINDER_STAGES_MAX,
	TITLE_MAX,
	URL_MAX,
	VERSION_CODE_MAX,
} from "./listing-constants";

// ---------------------------------------------------------------------------
// Zod contracts of the portfolio: tRPC, REST and CSV all validate with these.
// A custom message is a translation key the server resolves (an allow-list in
// trpc/validation-errors.ts); it never carries the submitted value.
// ---------------------------------------------------------------------------

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const id = z.string().min(1).max(64);

/** A single line: no control characters, line breaks included. */
const line = (max: number) => z.string().trim().max(max).refine((value) => !/[\u0000-\u001f\u007f]/.test(value));
/** An optional text field; an empty string clears it. */
const optionalLine = (max: number) => line(max).transform((value) => value || null).nullable();
const optionalText = (max: number) => z.string().trim().max(max).refine((value) => !CONTROL.test(value)).transform((value) => value || null).nullable();

/** Android application id: two or more segments, each starting with a letter. */
export const packageNameSchema = z
	.string()
	.trim()
	.max(PACKAGE_NAME_MAX, "validation.packageName")
	.regex(/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/, "validation.packageName");

export const apiLevelSchema = z.number("validation.apiLevel").int("validation.apiLevel").min(API_LEVEL_MIN, "validation.apiLevel").max(API_LEVEL_MAX, "validation.apiLevel");

/** A real calendar date, `YYYY-MM-DD`, from Google Play's first year on. */
export const isoDateSchema = z.string().refine((value) => {
	if (!/^20\d{2}-\d{2}-\d{2}$/.test(value) || value < "2008-01-01") return false;
	const at = Date.parse(`${value}T00:00:00Z`);
	return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value;
}, "validation.date");

/** Stored as text and shown as a link; the server never opens it. */
export const httpsUrlSchema = z
	.string()
	.trim()
	.max(URL_MAX, "validation.httpsUrl")
	.refine((value) => {
		try {
			const url = new URL(value);
			return /^https:\/\//i.test(value) && url.protocol === "https:" && !url.username && !url.password;
		} catch {
			return false;
		}
	}, "validation.httpsUrl");

export const formFactorSchema = z.enum(FORM_FACTORS);

const versionCode = z.number().int().min(1).max(VERSION_CODE_MAX);
const ownerEmail = z.union([z.literal("").transform(() => null), z.string().trim().toLowerCase().email().max(254)]).nullable();

const listingFields = {
	packageName: packageNameSchema,
	title: line(TITLE_MAX).pipe(z.string().min(1)),
	developerAccountId: id.nullable().optional(),
	clientName: optionalLine(LABEL_MAX).optional(),
	ownerName: optionalLine(LABEL_MAX).optional(),
	ownerEmail: ownerEmail.optional(),
	note: optionalText(NOTE_MAX).optional(),
	exempt: z.boolean().optional(),
	exemptReason: optionalText(NOTE_MAX).optional(),
	/** "I confirm this": stamps who and when. Leaving it out never confirms anything. */
	exemptConfirmed: z.boolean().optional(),
	policyWarningSeen: z.boolean().nullable().optional(),
};

/** Fields left out keep their value; `null` clears one. */
export const targetFields = {
	targetSdk: apiLevelSchema.nullable().optional(),
	versionCode: versionCode.nullable().optional(),
	versionName: optionalLine(LABEL_MAX).optional(),
	bundleDate: isoDateSchema.nullable().optional(),
};

export const apiListingId = z.object({ listingId: id }).strict();

export const apiCreateListing = z
	.object({
		...listingFields,
		targets: z
			.array(z.object({ formFactor: formFactorSchema, ...targetFields }).strict())
			.max(FORM_FACTORS.length)
			.refine((targets) => new Set(targets.map((target) => target.formFactor)).size === targets.length)
			.default([]),
	})
	.strict();

export const apiUpdateListing = z
	.object({ listingId: id, ...listingFields, packageName: packageNameSchema.optional(), title: listingFields.title.optional() })
	.strict();

export const apiListListings = z
	.object({
		status: z.array(z.enum(DEADLINE_STATUSES)).max(DEADLINE_STATUSES.length).optional(),
		formFactor: formFactorSchema.optional(),
		clientName: line(LABEL_MAX).optional(),
		ownerName: line(LABEL_MAX).optional(),
		developerAccountId: id.optional(),
		search: line(TITLE_MAX).optional(),
		/** Only these listings (a reminder's link); unknown and foreign ids match nothing. */
		listingIds: z.array(id).min(1).max(PORTFOLIO_IDS_MAX).optional(),
		archived: z.boolean().default(false),
		sort: z.enum(LISTING_SORTS).default("status"),
		direction: z.enum(["asc", "desc"]).default("asc"),
		limit: z.number().int().min(1).max(100).default(50),
		offset: z.number().int().min(0).max(100_000).default(0),
	})
	.strict();

export const apiBulkListings = z
	.object({ listingIds: z.array(id).min(1).max(LISTING_BULK_MAX).transform((ids) => [...new Set(ids)]) })
	.strict();

export const apiListingEvents = z
	.object({ listingId: id, limit: z.number().int().min(1).max(100).default(25), offset: z.number().int().min(0).max(1_000_000).default(0) })
	.strict();

export const apiUpsertTarget = z.object({ listingId: id, formFactor: formFactorSchema, ...targetFields }).strict();
export const apiTargetId = z.object({ listingTargetId: id }).strict();

const extensionFields = {
	state: z.enum(EXTENSION_STATES),
	/** Required for an approval; ignored otherwise. */
	approvedUntil: isoDateSchema.nullable().optional(),
	/** Left out on an edit, the confirmation stays as long as the claim does not change. */
	confirmed: z.boolean().optional(),
	note: optionalText(NOTE_MAX).optional(),
};
const approvalHasDate = (value: { state: string; approvedUntil?: string | null }) => value.state !== "approved" || Boolean(value.approvedUntil);
const approvalDateIssue = { path: ["approvedUntil"], message: "validation.required" };

export const apiAddExtension = z
	.object({ listingTargetId: id, policyRuleId: id, ...extensionFields })
	.strict()
	.refine(approvalHasDate, approvalDateIssue);
export const apiUpdateExtension = z.object({ extensionId: id, ...extensionFields }).strict().refine(approvalHasDate, approvalDateIssue);
export const apiExtensionId = z.object({ extensionId: id }).strict();

export const apiAddEvidence = z
	.object({
		listingId: id,
		kind: z.enum(EVIDENCE_KINDS),
		url: httpsUrlSchema.nullable().optional(),
		note: optionalText(NOTE_MAX).optional(),
		targetSdkClaimed: apiLevelSchema.nullable().optional(),
		/** The form factor the evidence is about; null or absent = the whole listing. One of the listing's own targets (checked by the service). */
		formFactor: formFactorSchema.nullable().optional(),
	})
	.strict()
	.refine((value) => Boolean(value.url ?? value.note), { path: ["url"], message: "validation.required" });
export const apiEvidenceId = z.object({ evidenceId: id }).strict();
/**
 * Edit of an evidence entry: the whole entry as the Add form sends it, the same field rules; an
 * absent optional field is empty. The entry keeps its `recordedAt`.
 */
export const apiUpdateEvidence = z
	.object({
		evidenceId: id,
		kind: z.enum(EVIDENCE_KINDS),
		url: httpsUrlSchema.nullable().optional(),
		note: optionalText(NOTE_MAX).optional(),
		targetSdkClaimed: apiLevelSchema.nullable().optional(),
		formFactor: formFactorSchema.nullable().optional(),
	})
	.strict()
	.refine((value) => Boolean(value.url ?? value.note), { path: ["url"], message: "validation.required" });

const developerAccountFields = {
	label: line(LABEL_MAX).pipe(z.string().min(1)),
	// Digits only, bounded. A stored value that does not match stays readable and is refused on the next edit.
	playDeveloperId: z
		.string()
		.trim()
		.refine(isPlayDeveloperId, { message: "validation.playDeveloperId" })
		.transform((value) => value || null)
		.nullable()
		.optional(),
	note: optionalText(NOTE_MAX).optional(),
};
export const apiCreateDeveloperAccount = z.object(developerAccountFields).strict();
export const apiUpdateDeveloperAccount = z.object({ developerAccountId: id, ...developerAccountFields, label: developerAccountFields.label.optional() }).strict();
export const apiDeveloperAccountId = z.object({ developerAccountId: id }).strict();

export const apiUpdateReminderPlan = z
	.object({
		stagesDays: z
			.array(z.number().int().min(1).max(REMINDER_STAGE_DAYS_MAX))
			.min(1)
			.max(REMINDER_STAGES_MAX)
			.refine((stages) => new Set(stages).size === stages.length)
			.transform((stages) => [...stages].sort((a, b) => b - a))
			.optional(),
		enabled: z.boolean().optional(),
		includeOwnerEmail: z.boolean().optional(),
		/** Days between reminders after the date while a target stays overdue; 0 turns them off. */
		overdueEveryDays: z.number().int().min(0).max(OVERDUE_REMINDER_DAYS_MAX).optional(),
	})
	.strict();

// Bytes are checked on the server; this only bounds what Zod holds.
const csv = z.string().min(1);
export const apiImportPreview = z.object({ csv }).strict();
export const apiImportApply = z.object({ csv, token: z.string().min(1).max(512) }).strict();

/** Body of `PUT /api/v1/listings/{packageName}/targets/{formFactor}`. */
export const apiRestTargetBody = z
	.object({
		targetSdk: apiLevelSchema,
		versionCode: versionCode.nullable().optional(),
		versionName: targetFields.versionName,
		bundleDate: targetFields.bundleDate,
		/** Used only when the listing does not exist yet. */
		title: listingFields.title.optional(),
	})
	.strict();
export const apiRestTargetPath = z.object({ packageName: packageNameSchema, formFactor: formFactorSchema }).strict();

const queryInteger = (min: number, max: number, fallback: number) => z.string().regex(/^\d{1,6}$/).transform(Number).pipe(z.number().int().min(min).max(max)).default(fallback);
const registerFilters = {
	status: z.enum(DEADLINE_STATUSES).optional(),
	formFactor: formFactorSchema.optional(),
	client: line(LABEL_MAX).optional(),
	developerAccountId: id.optional(),
};
export const apiRestListingsQuery = z.object({ ...registerFilters, limit: queryInteger(1, 100, 50), offset: queryInteger(0, 100_000, 0) }).strict();
export const apiRestRegisterQuery = z.object(registerFilters).strict();

/** Register exports (`register.exportCsv` / `register.exportPdf`): the filters of the current portfolio view. */
export const apiRegisterExport = z
	.object({
		statuses: z
			.array(z.enum(DEADLINE_STATUSES))
			.min(1)
			.max(DEADLINE_STATUSES.length)
			.transform((values) => [...new Set(values)])
			.optional(),
		formFactor: formFactorSchema.optional(),
		client: line(LABEL_MAX).optional(),
		developerAccountId: id.optional(),
		preparedFor: optionalLine(REGISTER_PREPARED_FOR_MAX).optional(),
	})
	.strict();

/** A listing owner's address (`reminderPlan.owners.*`). */
export const apiOwnerEmail = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).strict();
export const apiOwnerConfirmToken = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
export const apiOwnerStopLink = z.object({ o: id, s: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
export const apiRestEmptyQuery = z.object({}).strict();

export type CreateListingInput = z.output<typeof apiCreateListing>;
export type UpdateListingInput = z.output<typeof apiUpdateListing>;
export type ListListingsInput = z.output<typeof apiListListings>;
export type UpsertTargetInput = z.output<typeof apiUpsertTarget>;
export type AddExtensionInput = z.output<typeof apiAddExtension>;
export type UpdateExtensionInput = z.output<typeof apiUpdateExtension>;
export type AddEvidenceInput = z.output<typeof apiAddEvidence>;
export type UpdateEvidenceInput = z.output<typeof apiUpdateEvidence>;
export type RestTargetBody = z.output<typeof apiRestTargetBody>;
export type RegisterFilters = z.output<typeof apiRestRegisterQuery> & { statuses?: z.output<typeof apiRegisterExport>["statuses"] };
export type RegisterExportInput = z.output<typeof apiRegisterExport>;
