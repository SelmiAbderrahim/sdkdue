/**
 * The first-run setup checklist's progress, read from the account's real data and the steps stored as seen complete
 * (`account_preference.setupStepsDone`, append-only). One statement for any account: a single row of scalar
 * subqueries, every one keyed by the caller's `userId`; plus one conditional upsert only when a step is newly
 * complete. The steps: first listing, three listings, reminder plan saved or
 * channel added (or a sample sent), first register export.
 */
import { accountPreference, db, type DbExecutor, notificationChannel, playListing, registerExport, reminderPlan } from "@sdkdue/db";
import { isSetupStepId, SETUP_STEP_IDS, type SetupStepId } from "@sdkdue/db/listing-constants";
import { and, eq, exists, isNull, sql } from "drizzle-orm";

/** The step "three listings" needs this many; the count is never read past it. */
export const SETUP_LISTINGS_GOAL = 3;

export interface SetupProgress {
	/**
	 * Active (not archived) listings, capped at `SETUP_LISTINGS_GOAL`, but never fewer than a stored step proves
	 * (1 once "listing" is done, the goal once "portfolio" is): the best count reached.
	 */
	listings: number;
	/** A reminder plan was saved, a channel was added or a sample reminder was sent (now or before). */
	remindersReady: boolean;
	/** At least one exception register export. */
	registerExported: boolean;
	/** The steps seen complete at least once, in checklist order. */
	stepsDone: SetupStepId[];
}

/**
 * Appends steps to `account_preference.setupStepsDone` (append-only, sorted, no duplicates) in one conditional
 * upsert: nothing is written when every step is stored already. Run it inside the write that completes a step, or
 * from the progress read.
 */
export async function markSetupSteps(userId: string, steps: readonly SetupStepId[], executor: DbExecutor = db): Promise<void> {
	if (!steps.length) return;
	const wanted = [...new Set(steps)].sort();
	const now = new Date();
	await executor
		.insert(accountPreference)
		.values({ userId, setupStepsDone: wanted, updatedAt: now })
		.onConflictDoUpdate({
			target: accountPreference.userId,
			set: {
				setupStepsDone: sql`(select array_agg(distinct value order by value) from unnest(array_cat(${accountPreference.setupStepsDone}, excluded."setupStepsDone")) as value)`,
				updatedAt: now,
			},
			setWhere: sql`not (${accountPreference.setupStepsDone} @> excluded."setupStepsDone")`,
		});
}

export async function readSetupProgress(userId: string, executor: DbExecutor = db): Promise<SetupProgress> {
	const one = sql`1`;
	const activeListings = executor
		.select({ one })
		.from(playListing)
		.where(and(eq(playListing.userId, userId), isNull(playListing.archivedAt)))
		.limit(SETUP_LISTINGS_GOAL);
	const plan = executor.select({ one }).from(reminderPlan).where(eq(reminderPlan.userId, userId));
	const channel = executor.select({ one }).from(notificationChannel).where(eq(notificationChannel.userId, userId));
	const exported = executor.select({ one }).from(registerExport).where(eq(registerExport.userId, userId));
	const stored = executor.select({ steps: accountPreference.setupStepsDone }).from(accountPreference).where(eq(accountPreference.userId, userId));
	const rows = await executor.execute<{ listings: number | string; remindersReady: boolean; registerExported: boolean; stored: string[] | null }>(sql`
		select
			(select count(*)::int from (${activeListings}) as capped) as "listings",
			(${exists(plan)} or ${exists(channel)}) as "remindersReady",
			${exists(exported)} as "registerExported",
			(${stored}) as "stored"
	`);
	const row = (rows as unknown as Array<Record<string, unknown>>)[0] ?? {};
	const current = Math.min(SETUP_LISTINGS_GOAL, Number(row.listings ?? 0));
	const seen: Record<SetupStepId, boolean> = {
		listing: current >= 1,
		portfolio: current >= SETUP_LISTINGS_GOAL,
		reminders: row.remindersReady === true,
		export: row.registerExported === true,
	};
	// Ids this build does not know (an older build had a `baseline` step) are dropped.
	const storedSteps = new Set((Array.isArray(row.stored) ? row.stored : []).filter(isSetupStepId));
	const fresh = SETUP_STEP_IDS.filter((step) => seen[step] && !storedSteps.has(step));
	if (fresh.length) await markSetupSteps(userId, fresh, executor);
	const done = new Set([...storedSteps, ...fresh]);
	return {
		listings: Math.max(current, done.has("portfolio") ? SETUP_LISTINGS_GOAL : done.has("listing") ? 1 : 0),
		remindersReady: done.has("reminders"),
		registerExported: done.has("export"),
		stepsDone: SETUP_STEP_IDS.filter((step) => done.has(step)),
	};
}
