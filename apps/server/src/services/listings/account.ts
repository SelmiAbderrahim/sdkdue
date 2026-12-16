/**
 * Every portfolio write runs through `accountWrite`: one transaction that first
 * locks the account's own row. Writes of one account therefore run one after the
 * other, which makes the listing cap exact and keeps read-compare-write (and its
 * audit event) free of lost updates. Other accounts are not affected.
 */
import { db, type DbExecutor, type DbTransaction, type EventActor, listingEvent, type ListingEventType, playListing, user } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, count, eq, isNull } from "drizzle-orm";
import { ACCOUNT_CAPS } from "../../lib/account-caps";
import type { Translator } from "../../lib/i18n";

/** Who is writing. `label` is what a confirmation is signed with. */
export interface Actor {
	userId: string;
	type: EventActor;
	label: string;
}

export function accountWrite<T>(userId: string, write: (tx: DbTransaction) => Promise<T>): Promise<T> {
	return db.transaction(async (tx) => {
		// NO KEY UPDATE: queues other portfolio writes, not inserts that only reference the user.
		await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update");
		return write(tx);
	});
}

export const notFound = (t: Translator, key: string) => new TRPCError({ code: "NOT_FOUND", message: t(key) });

/** Listings the account holds. Both count against the cap (`ACCOUNT_CAPS.listings`). */
export async function listingUsage(executor: DbExecutor, userId: string): Promise<{ active: number; archived: number }> {
	const [row] = await executor
		.select({ all: count(), archived: count(playListing.archivedAt) })
		.from(playListing)
		.where(eq(playListing.userId, userId));
	return { active: row!.all - row!.archived, archived: row!.archived };
}

/** The account holds as many listings as it may; its own class so `/api/v1` and the CSV import can tell it apart. */
export class ListingLimitError extends TRPCError {}

/** Refuses one more listing once the account holds the cap, archived ones included. */
export function assertWithinListingCap(held: number, t: Translator): void {
	const { max, messageKey } = ACCOUNT_CAPS.listings;
	if (held >= max) throw new ListingLimitError({ code: "BAD_REQUEST", message: t(messageKey, { max }) });
}

/** Call inside `accountWrite`, before a new listing is written. */
export async function assertRoomForListing(tx: DbTransaction, userId: string, t: Translator): Promise<void> {
	const usage = await listingUsage(tx, userId);
	assertWithinListingCap(usage.active + usage.archived, t);
}

export interface EventInput {
	listingId: string;
	type: ListingEventType;
	before: Record<string, unknown> | null;
	after: Record<string, unknown> | null;
}

/** The fields that differ, or null when nothing changed. */
export function changes<T extends object>(before: T, after: T, fields: readonly (keyof T & string)[]): Pick<EventInput, "before" | "after"> | null {
	const changed = fields.filter((field) => before[field] !== after[field]);
	if (!changed.length) return null;
	const pick = (row: T) => Object.fromEntries(changed.map((field) => [field, row[field]]));
	return { before: pick(before), after: pick(after) };
}

/** The fields that hold a value: the snapshot of an added or removed row. */
export function snapshot<T extends object>(row: T, fields: readonly (keyof T & string)[]): Record<string, unknown> {
	return Object.fromEntries(fields.filter((field) => row[field] !== null && row[field] !== undefined).map((field) => [field, row[field]]));
}

export async function writeEvents(tx: DbTransaction, actor: Actor, events: readonly EventInput[]): Promise<void> {
	if (!events.length) return;
	// One millisecond apart within a listing, so the trail keeps the order of one write.
	const now = Date.now();
	const written = new Map<string, number>();
	await tx.insert(listingEvent).values(
		events.map((event) => {
			const position = written.get(event.listingId) ?? 0;
			written.set(event.listingId, position + 1);
			return { ...event, userId: actor.userId, actor: actor.type, at: new Date(now + position).toISOString() };
		}),
	);
}

export function groupBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
	const groups = new Map<K, T[]>();
	for (const item of items) {
		const group = groups.get(key(item));
		if (group) group.push(item);
		else groups.set(key(item), [item]);
	}
	return groups;
}

export const activeListings = (userId: string) => and(eq(playListing.userId, userId), isNull(playListing.archivedAt));
