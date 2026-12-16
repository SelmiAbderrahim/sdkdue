/** Play developer accounts: labels the user groups listings by. */
import { db, developerAccount, type DeveloperAccountRow, playListing } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq } from "drizzle-orm";
import { assertBelowCap } from "../../lib/account-caps";
import type { Translator } from "../../lib/i18n";
import { FieldValidationError } from "../../trpc/validation-errors";
import { accountWrite, type Actor, changes, notFound, writeEvents } from "./account";

const FIELDS = ["label", "playDeveloperId", "note"] as const;
type Fields = { label: string; playDeveloperId?: string | null; note?: string | null };

const owned = (userId: string, id: string) => and(eq(developerAccount.userId, userId), eq(developerAccount.developerAccountId, id));

/** With the number of listings (archived ones included) that use each label. */
export function listDeveloperAccounts(userId: string) {
	return db
		.select({
			developerAccountId: developerAccount.developerAccountId,
			label: developerAccount.label,
			playDeveloperId: developerAccount.playDeveloperId,
			note: developerAccount.note,
			listings: count(playListing.listingId),
		})
		.from(developerAccount)
		.leftJoin(playListing, and(eq(playListing.developerAccountId, developerAccount.developerAccountId), eq(playListing.userId, userId)))
		.where(eq(developerAccount.userId, userId))
		.groupBy(developerAccount.developerAccountId)
		.orderBy(asc(developerAccount.label));
}

/** Labels are compared without case: "Acme" and "acme" would be one row in a filter. */
function assertFreeLabel(rows: readonly DeveloperAccountRow[], label: string, exceptId: string | null, t: Translator): void {
	if (rows.some((row) => row.developerAccountId !== exceptId && row.label.toLowerCase() === label.toLowerCase())) {
		throw new TRPCError({ code: "CONFLICT", message: t("errors.developerAccountExists"), cause: new FieldValidationError("label", "errors.developerAccountExists") });
	}
}

export function createDeveloperAccount(userId: string, input: Fields, t: Translator): Promise<{ developerAccountId: string }> {
	return accountWrite(userId, async (tx) => {
		const rows = await tx.select().from(developerAccount).where(eq(developerAccount.userId, userId));
		assertFreeLabel(rows, input.label, null, t);
		assertBelowCap(rows.length, "developerAccounts", t);
		const [row] = await tx.insert(developerAccount).values({ userId, ...input }).returning({ id: developerAccount.developerAccountId });
		return { developerAccountId: row!.id };
	});
}

export function updateDeveloperAccount(userId: string, input: Partial<Fields> & { developerAccountId: string }, t: Translator): Promise<{ changed: boolean }> {
	return accountWrite(userId, async (tx) => {
		const { developerAccountId, ...fields } = input;
		const rows = await tx.select().from(developerAccount).where(eq(developerAccount.userId, userId));
		const current = rows.find((row) => row.developerAccountId === developerAccountId);
		if (!current) throw notFound(t, "errors.developerAccountNotFound");
		const given = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<Fields>;
		if (!changes(current, { ...current, ...given }, FIELDS)) return { changed: false };
		if (given.label !== undefined) assertFreeLabel(rows, given.label, developerAccountId, t);
		await tx.update(developerAccount).set({ ...given, updatedAt: new Date().toISOString() }).where(owned(userId, developerAccountId));
		return { changed: true };
	});
}

/** The listings stay and lose the link; each one's audit trail records it. */
export function removeDeveloperAccount(actor: Actor, developerAccountId: string, t: Translator): Promise<void> {
	return accountWrite(actor.userId, async (tx) => {
		const linked = await tx
			.update(playListing)
			.set({ developerAccountId: null, updatedAt: new Date().toISOString() })
			.where(and(eq(playListing.userId, actor.userId), eq(playListing.developerAccountId, developerAccountId)))
			.returning({ id: playListing.listingId });
		const removed = await tx.delete(developerAccount).where(owned(actor.userId, developerAccountId)).returning({ id: developerAccount.developerAccountId });
		if (!removed.length) throw notFound(t, "errors.developerAccountNotFound");
		await writeEvents(tx, actor, linked.map(({ id }) => ({ listingId: id, type: "listing_updated" as const, before: { developerAccountId }, after: { developerAccountId: null } })));
	});
}
