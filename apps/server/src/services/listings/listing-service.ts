/** Owner-scoped portfolio writes. A foreign or missing id is the same NOT_FOUND. */
import {
	type AddEvidenceInput,
	type AddExtensionInput,
	type CreateListingInput,
	type DbTransaction,
	developerAccount,
	type FormFactor,
	listingEvidence,
	listingExtension,
	listingTarget,
	type ListingTargetRow,
	playListing,
	type PlayListingRow,
	policyRule,
	type RestTargetBody,
	type TargetSource,
	type UpdateEvidenceInput,
	type UpdateExtensionInput,
	type UpdateListingInput,
	type UpsertTargetInput,
} from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { readSetupProgress } from "../engagement/setup-progress";
import { assertBelowCap } from "../../lib/account-caps";
import type { Translator } from "../../lib/i18n";
import { FieldValidationError } from "../../trpc/validation-errors";
import { formatMessageDate } from "../reminders/message";
import { accountWrite, type Actor, assertRoomForListing, changes, type EventInput, notFound, snapshot, writeEvents } from "./account";
import {
	EXTENSION_FIELDS,
	type ExtensionValues,
	LISTING_FIELDS,
	type ListingInput,
	type ListingValues,
	NEW_LISTING,
	NEW_TARGET,
	resolveExtension,
	resolveListing,
	resolveTarget,
	TARGET_FIELDS,
	type TargetInput,
	type TargetValues,
	bundleDateNotBegun,
	extensionWindowIssue,
} from "./resolve";

const isoNow = () => new Date().toISOString();

const ownedListing = (userId: string, listingId: string) => and(eq(playListing.userId, userId), eq(playListing.listingId, listingId));

async function requireListing(tx: DbTransaction, userId: string, listingId: string, t: Translator): Promise<PlayListingRow> {
	const [row] = await tx.select().from(playListing).where(ownedListing(userId, listingId));
	if (!row) throw notFound(t, "errors.listingNotFound");
	return row;
}

async function requireTarget(tx: DbTransaction, userId: string, listingTargetId: string, t: Translator): Promise<ListingTargetRow> {
	const [row] = await tx
		.select()
		.from(listingTarget)
		.where(and(eq(listingTarget.userId, userId), eq(listingTarget.listingTargetId, listingTargetId)));
	if (!row) throw notFound(t, "errors.targetNotFound");
	return row;
}

async function assertOwnAccount(tx: DbTransaction, userId: string, developerAccountId: string | null | undefined, t: Translator): Promise<void> {
	if (!developerAccountId) return;
	const [row] = await tx
		.select({ id: developerAccount.developerAccountId })
		.from(developerAccount)
		.where(and(eq(developerAccount.userId, userId), eq(developerAccount.developerAccountId, developerAccountId)));
	if (!row) throw notFound(t, "errors.developerAccountNotFound");
}

async function assertFreePackage(tx: DbTransaction, userId: string, packageName: string, t: Translator): Promise<void> {
	const [row] = await tx
		.select({ archivedAt: playListing.archivedAt })
		.from(playListing)
		.where(and(eq(playListing.userId, userId), eq(playListing.packageName, packageName)));
	if (!row) return;
	const key = row.archivedAt === null ? "errors.listingExists" : "errors.listingExistsArchived";
	throw new TRPCError({ code: "CONFLICT", message: t(key), cause: new FieldValidationError("packageName", key) });
}

/** The typed field error of a bundle date that has not begun anywhere yet. */
export function bundleDateError(field: string, t: Translator): TRPCError {
	return new TRPCError({ code: "BAD_REQUEST", message: t("validation.bundleDateFuture"), cause: new FieldValidationError(field, "validation.bundleDateFuture") });
}

/** The typed field error of an extension end date outside the window Google allows for its rule. */
export function extensionWindowError(window: { from: string; until: string | null }, t: Translator): TRPCError {
	const language = t.language ?? "en";
	const vars = { from: formatMessageDate(window.from, language), ...(window.until ? { until: formatMessageDate(window.until, language) } : {}) };
	const key = window.until ? "validation.extensionWindow" : "validation.extensionAfter";
	return new TRPCError({ code: "BAD_REQUEST", message: t(key, vars), cause: new FieldValidationError("approvedUntil", key, vars) });
}

/**
 * Insert or change one form factor; null when the input changes nothing. Every target write passes here (form,
 * edit, CI push), so the bundle-date rule is checked once for all of them; CSV applies the same pure check.
 */
async function saveTarget(
	tx: DbTransaction,
	actor: Actor,
	listingId: string,
	formFactor: FormFactor,
	input: TargetInput,
	source: TargetSource,
	t: Translator,
	field = "bundleDate",
): Promise<{ targetId: string; event: EventInput | null }> {
	const [current] = await tx
		.select()
		.from(listingTarget)
		.where(and(eq(listingTarget.userId, actor.userId), eq(listingTarget.listingId, listingId), eq(listingTarget.formFactor, formFactor)));
	const next = resolveTarget(current ?? NEW_TARGET, input);
	if (bundleDateNotBegun(current ?? null, next, new Date())) throw bundleDateError(field, t);
	const now = isoNow();
	if (!current) {
		const [row] = await tx
			.insert(listingTarget)
			.values({ userId: actor.userId, listingId, formFactor, ...next, source, sourceUpdatedAt: now })
			.returning({ id: listingTarget.listingTargetId });
		return { targetId: row!.id, event: { listingId, type: "target_added", before: null, after: { formFactor, source, ...snapshot(next, TARGET_FIELDS) } } };
	}
	const changed = changes<TargetValues>(current, next, TARGET_FIELDS);
	if (!changed) return { targetId: current.listingTargetId, event: null };
	await tx
		.update(listingTarget)
		.set({ ...next, source, sourceUpdatedAt: now, updatedAt: now })
		.where(and(eq(listingTarget.userId, actor.userId), eq(listingTarget.listingTargetId, current.listingTargetId)));
	return { targetId: current.listingTargetId, event: { listingId, type: "target_updated", before: { formFactor, ...changed.before }, after: { formFactor, ...changed.after } } };
}

async function insertListing(tx: DbTransaction, actor: Actor, input: ListingInput & { packageName: string; title: string }, t: Translator): Promise<{ listingId: string; event: EventInput }> {
	await assertFreePackage(tx, actor.userId, input.packageName, t);
	await assertOwnAccount(tx, actor.userId, input.developerAccountId, t);
	await assertRoomForListing(tx, actor.userId, t);
	const values = resolveListing({ packageName: input.packageName, title: input.title, ...NEW_LISTING }, input, actor.label, isoNow());
	const [row] = await tx.insert(playListing).values({ userId: actor.userId, ...values }).returning({ id: playListing.listingId });
	// The setup steps this listing completes are stored in the same write, so archiving it later undoes nothing.
	await readSetupProgress(actor.userId, tx);
	return { listingId: row!.id, event: { listingId: row!.id, type: "listing_created", before: null, after: snapshot(values, LISTING_FIELDS) } };
}

export function createListing(actor: Actor, input: CreateListingInput, t: Translator): Promise<{ listingId: string }> {
	return accountWrite(actor.userId, async (tx) => {
		const { targets, ...fields } = input;
		const { listingId, event } = await insertListing(tx, actor, fields, t);
		const events = [event];
		for (const { formFactor, ...values } of targets) {
			const saved = await saveTarget(tx, actor, listingId, formFactor, values, "manual", t, `targets.${formFactor}.bundleDate`);
			events.push(saved.event!);
		}
		await writeEvents(tx, actor, events);
		return { listingId };
	});
}

export function updateListing(actor: Actor, input: UpdateListingInput, t: Translator): Promise<{ changed: boolean }> {
	return accountWrite(actor.userId, async (tx) => {
		const { listingId, ...fields } = input;
		const current = await requireListing(tx, actor.userId, listingId, t);
		const now = isoNow();
		const next = resolveListing(current, fields, actor.label, now);
		const changed = changes<ListingValues>(current, next, LISTING_FIELDS);
		if (!changed) return { changed: false };
		if (next.packageName !== current.packageName) await assertFreePackage(tx, actor.userId, next.packageName, t);
		if (next.developerAccountId !== current.developerAccountId) await assertOwnAccount(tx, actor.userId, next.developerAccountId, t);
		await tx.update(playListing).set({ ...next, updatedAt: now }).where(ownedListing(actor.userId, listingId));
		await writeEvents(tx, actor, [{ listingId, type: "listing_updated", ...changed }]);
		return { changed: true };
	});
}

/** Archiving stops reminders and leaves the register; nothing is deleted. */
export function archiveListings(actor: Actor, listingIds: readonly string[]): Promise<string[]> {
	return accountWrite(actor.userId, async (tx) => {
		const now = isoNow();
		const rows = await tx
			.update(playListing)
			.set({ archivedAt: now, updatedAt: now })
			.where(and(eq(playListing.userId, actor.userId), inArray(playListing.listingId, [...listingIds]), isNull(playListing.archivedAt)))
			.returning({ id: playListing.listingId });
		await writeEvents(tx, actor, rows.map(({ id }) => ({ listingId: id, type: "listing_archived" as const, before: { archivedAt: null }, after: { archivedAt: now } })));
		return rows.map(({ id }) => id);
	});
}

export async function archiveListing(actor: Actor, listingId: string, t: Translator): Promise<{ changed: boolean }> {
	if ((await archiveListings(actor, [listingId])).length) return { changed: true };
	// Nothing changed: already archived, or not this account's listing.
	await accountWrite(actor.userId, (tx) => requireListing(tx, actor.userId, listingId, t));
	return { changed: false };
}

export function restoreListing(actor: Actor, listingId: string, t: Translator): Promise<{ changed: boolean }> {
	return accountWrite(actor.userId, async (tx) => {
		const current = await requireListing(tx, actor.userId, listingId, t);
		if (current.archivedAt === null) return { changed: false };
		await tx.update(playListing).set({ archivedAt: null, updatedAt: isoNow() }).where(ownedListing(actor.userId, listingId));
		await writeEvents(tx, actor, [{ listingId, type: "listing_restored", before: { archivedAt: current.archivedAt }, after: { archivedAt: null } }]);
		return { changed: true };
	});
}

/** Deletes the listings with everything below them, the audit trail included. */
export function removeListings(actor: Actor, listingIds: readonly string[]): Promise<string[]> {
	return accountWrite(actor.userId, async (tx) => {
		const rows = await tx
			.delete(playListing)
			.where(and(eq(playListing.userId, actor.userId), inArray(playListing.listingId, [...listingIds])))
			.returning({ id: playListing.listingId });
		return rows.map(({ id }) => id);
	});
}

export async function removeListing(actor: Actor, listingId: string, t: Translator): Promise<void> {
	if (!(await removeListings(actor, [listingId])).length) throw notFound(t, "errors.listingNotFound");
}

export function upsertTarget(actor: Actor, input: UpsertTargetInput, t: Translator): Promise<{ listingTargetId: string; changed: boolean }> {
	return accountWrite(actor.userId, async (tx) => {
		const { listingId, formFactor, ...values } = input;
		await requireListing(tx, actor.userId, listingId, t);
		const { targetId, event } = await saveTarget(tx, actor, listingId, formFactor, values, "manual", t);
		if (event) await writeEvents(tx, actor, [event]);
		return { listingTargetId: targetId, changed: event !== null };
	});
}

export function removeTarget(actor: Actor, listingTargetId: string, t: Translator): Promise<void> {
	return accountWrite(actor.userId, async (tx) => {
		const target = await requireTarget(tx, actor.userId, listingTargetId, t);
		await tx.delete(listingTarget).where(and(eq(listingTarget.userId, actor.userId), eq(listingTarget.listingTargetId, listingTargetId)));
		await writeEvents(tx, actor, [{ listingId: target.listingId, type: "target_removed", before: { formFactor: target.formFactor, ...snapshot<TargetValues>(target, TARGET_FIELDS) }, after: null }]);
	});
}

/**
 * The CI push. The same body twice changes nothing and writes no second event.
 * An unknown package is created only when the body carries a title.
 */
export function pushTarget(actor: Actor, packageName: string, formFactor: FormFactor, body: RestTargetBody, t: Translator): Promise<{ created: boolean; changed: boolean }> {
	return accountWrite(actor.userId, async (tx) => {
		const { title, ...values } = body;
		const [existing] = await tx
			.select({ id: playListing.listingId })
			.from(playListing)
			.where(and(eq(playListing.userId, actor.userId), eq(playListing.packageName, packageName)));
		const events: EventInput[] = [];
		let listingId = existing?.id;
		if (!listingId) {
			if (!title) throw notFound(t, "errors.apiListingTitleRequired");
			const inserted = await insertListing(tx, actor, { packageName, title }, t);
			listingId = inserted.listingId;
			events.push(inserted.event);
		}
		const saved = await saveTarget(tx, actor, listingId, formFactor, values, "api", t);
		if (saved.event) events.push(saved.event);
		await writeEvents(tx, actor, events);
		return { created: !existing, changed: events.length > 0 };
	});
}

/**
 * The published rules of a rule's cycle and form factor: the window an approval's end date must fall in. A rule that
 * has since been replaced counts as itself when its cycle has no published rule left.
 */
async function cycleRules(tx: DbTransaction, rule: typeof policyRule.$inferSelect) {
	const rows = await tx
		.select()
		.from(policyRule)
		.where(and(eq(policyRule.cycle, rule.cycle), eq(policyRule.formFactor, rule.formFactor), eq(policyRule.state, "published")));
	return rows.length ? rows : [{ ...rule, state: "published" as const }];
}

const extensionSnapshot = (target: Pick<ListingTargetRow, "formFactor">, row: ExtensionValues) => ({ formFactor: target.formFactor, ...snapshot<ExtensionValues>(row, EXTENSION_FIELDS) });

export function addExtension(actor: Actor, input: AddExtensionInput, t: Translator): Promise<{ extensionId: string }> {
	return accountWrite(actor.userId, async (tx) => {
		const target = await requireTarget(tx, actor.userId, input.listingTargetId, t);
		const [rule] = await tx.select().from(policyRule).where(eq(policyRule.policyRuleId, input.policyRuleId));
		if (!rule || rule.state !== "published") throw notFound(t, "errors.policyRuleNotFound");
		if (rule.formFactor !== target.formFactor) throw new TRPCError({ code: "BAD_REQUEST", message: t("errors.policyRuleMismatch") });
		const [held] = await tx.select({ value: count() }).from(listingExtension).where(and(eq(listingExtension.userId, actor.userId), eq(listingExtension.listingTargetId, target.listingTargetId)));
		assertBelowCap(held!.value, "extensionsPerTarget", t);
		const values = resolveExtension(null, input, actor.label, isoNow());
		const outside = extensionWindowIssue(values, rule.cycle, await cycleRules(tx, rule));
		if (outside) throw extensionWindowError(outside, t);
		const [row] = await tx.insert(listingExtension).values({ userId: actor.userId, listingTargetId: target.listingTargetId, ...values }).returning({ id: listingExtension.extensionId });
		await writeEvents(tx, actor, [{ listingId: target.listingId, type: "extension_added", before: null, after: extensionSnapshot(target, values) }]);
		return { extensionId: row!.id };
	});
}

async function requireExtension(tx: DbTransaction, userId: string, extensionId: string, t: Translator) {
	const [row] = await tx
		.select({ extension: listingExtension, listingId: listingTarget.listingId, formFactor: listingTarget.formFactor })
		.from(listingExtension)
		.innerJoin(listingTarget, eq(listingTarget.listingTargetId, listingExtension.listingTargetId))
		.where(and(eq(listingExtension.userId, userId), eq(listingTarget.userId, userId), eq(listingExtension.extensionId, extensionId)));
	if (!row) throw notFound(t, "errors.extensionNotFound");
	return row;
}

const ownedExtension = (userId: string, extensionId: string) => and(eq(listingExtension.userId, userId), eq(listingExtension.extensionId, extensionId));

export function updateExtension(actor: Actor, input: UpdateExtensionInput, t: Translator): Promise<{ changed: boolean }> {
	return accountWrite(actor.userId, async (tx) => {
		const { extension, listingId, formFactor } = await requireExtension(tx, actor.userId, input.extensionId, t);
		const now = isoNow();
		const next = resolveExtension(extension, { ...input, policyRuleId: extension.policyRuleId }, actor.label, now);
		// Checked against the resulting row, so a stored bad date cannot be kept by editing only the note.
		const [rule] = await tx.select().from(policyRule).where(eq(policyRule.policyRuleId, extension.policyRuleId));
		const outside = rule ? extensionWindowIssue(next, rule.cycle, await cycleRules(tx, rule)) : null;
		if (outside) throw extensionWindowError(outside, t);
		const changed = changes<ExtensionValues>(extension, next, EXTENSION_FIELDS);
		if (!changed) return { changed: false };
		await tx.update(listingExtension).set({ ...next, updatedAt: now }).where(ownedExtension(actor.userId, input.extensionId));
		await writeEvents(tx, actor, [{ listingId, type: "extension_updated", before: { formFactor, ...changed.before }, after: { formFactor, ...changed.after } }]);
		return { changed: true };
	});
}

export function removeExtension(actor: Actor, extensionId: string, t: Translator): Promise<void> {
	return accountWrite(actor.userId, async (tx) => {
		const { extension, listingId, formFactor } = await requireExtension(tx, actor.userId, extensionId, t);
		await tx.delete(listingExtension).where(ownedExtension(actor.userId, extensionId));
		await writeEvents(tx, actor, [{ listingId, type: "extension_removed", before: extensionSnapshot({ formFactor }, extension), after: null }]);
	});
}

const EVIDENCE_FIELDS = ["kind", "url", "note", "targetSdkClaimed", "formFactor"] as const;

/** Evidence about one form factor names one of the listing's own targets. */
async function assertEvidenceFormFactor(tx: DbTransaction, userId: string, listingId: string, formFactor: FormFactor | null | undefined, t: Translator) {
	if (!formFactor) return;
	const [target] = await tx
		.select({ id: listingTarget.listingTargetId })
		.from(listingTarget)
		.where(and(eq(listingTarget.userId, userId), eq(listingTarget.listingId, listingId), eq(listingTarget.formFactor, formFactor)));
	if (!target) throw new TRPCError({ code: "BAD_REQUEST", message: t("errors.evidenceFormFactor"), cause: new FieldValidationError("formFactor", "errors.evidenceFormFactor") });
}

export function addEvidence(actor: Actor, input: AddEvidenceInput, t: Translator): Promise<{ evidenceId: string }> {
	return accountWrite(actor.userId, async (tx) => {
		const { listingId, ...fields } = input;
		await requireListing(tx, actor.userId, listingId, t);
		await assertEvidenceFormFactor(tx, actor.userId, listingId, fields.formFactor, t);
		const [held] = await tx.select({ value: count() }).from(listingEvidence).where(and(eq(listingEvidence.userId, actor.userId), eq(listingEvidence.listingId, listingId)));
		assertBelowCap(held!.value, "evidencePerListing", t);
		const [row] = await tx.insert(listingEvidence).values({ userId: actor.userId, listingId, ...fields }).returning();
		await writeEvents(tx, actor, [{ listingId, type: "evidence_added", before: null, after: snapshot(row!, EVIDENCE_FIELDS) }]);
		return { evidenceId: row!.evidenceId };
	});
}

/**
 * Edit an evidence entry. The entry keeps its id and `recordedAt`; no change writes nothing; a
 * change writes the pair `evidence_removed` + `evidence_added` (decision D2: no new event type).
 */
export function updateEvidence(actor: Actor, input: UpdateEvidenceInput, t: Translator): Promise<{ changed: boolean }> {
	return accountWrite(actor.userId, async (tx) => {
		const [stored] = await tx.select().from(listingEvidence).where(and(eq(listingEvidence.userId, actor.userId), eq(listingEvidence.evidenceId, input.evidenceId)));
		if (!stored) throw notFound(t, "errors.evidenceNotFound");
		const next = { kind: input.kind, url: input.url ?? null, note: input.note ?? null, targetSdkClaimed: input.targetSdkClaimed ?? null, formFactor: input.formFactor ?? null };
		if (EVIDENCE_FIELDS.every((field) => stored[field] === next[field])) return { changed: false };
		if (next.formFactor !== stored.formFactor) await assertEvidenceFormFactor(tx, actor.userId, stored.listingId, next.formFactor, t);
		const [row] = await tx
			.update(listingEvidence)
			.set({ ...next, updatedAt: new Date().toISOString() })
			.where(and(eq(listingEvidence.userId, actor.userId), eq(listingEvidence.evidenceId, input.evidenceId)))
			.returning();
		await writeEvents(tx, actor, [
			{ listingId: stored.listingId, type: "evidence_removed", before: snapshot(stored, EVIDENCE_FIELDS), after: null },
			{ listingId: stored.listingId, type: "evidence_added", before: null, after: snapshot(row!, EVIDENCE_FIELDS) },
		]);
		return { changed: true };
	});
}

export function removeEvidence(actor: Actor, evidenceId: string, t: Translator): Promise<void> {
	return accountWrite(actor.userId, async (tx) => {
		const [row] = await tx.delete(listingEvidence).where(and(eq(listingEvidence.userId, actor.userId), eq(listingEvidence.evidenceId, evidenceId))).returning();
		if (!row) throw notFound(t, "errors.evidenceNotFound");
		await writeEvents(tx, actor, [{ listingId: row.listingId, type: "evidence_removed", before: snapshot(row, EVIDENCE_FIELDS), after: null }]);
	});
}
