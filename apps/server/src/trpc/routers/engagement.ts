import { accountPreference, db } from "@sdkdue/db";
import { isLiveGuideId } from "@sdkdue/db/guide-ids";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { deleteOwnAccount } from "../../services/engagement/delete-account";
import { readSetupProgress } from "../../services/engagement/setup-progress";
import { protectedProcedure, router } from "../trpc";

// ---------------------------------------------------------------------------
// engagement.* — preferences of the signed-in account (setup checklist, locale,
// live guides). Every statement is keyed by `ctx.user.id`; inputs are strict
// Zod objects and responses are hand-listed fields (never the raw row).
// ---------------------------------------------------------------------------

const empty = z.object({}).strict().optional();
const guideId = z.object({ id: z.string().max(80).refine(isLiveGuideId) }).strict();

export async function readAccountPreference(userId: string) {
	const row = await db.query.accountPreference.findFirst({ where: eq(accountPreference.userId, userId) });
	return {
		setupChecklistDismissed: Boolean(row?.setupChecklistDismissedAt),
		locale: row?.locale ?? null,
		/** The "Guide me" button shows (default on). */
		guideLauncher: row?.guideLauncher ?? true,
		/** Live guides finished at least once, current ids only. */
		guidesCompleted: (row?.guidesCompleted ?? []).filter(isLiveGuideId),
	};
}

export const engagementRouter = router({
	preferences: protectedProcedure.query(({ ctx }) => readAccountPreference(ctx.user.id)),
	/** Delete the signed-in account and everything it owns, confirmed with the account password. */
	deleteAccount: protectedProcedure
		.input(z.object({ password: z.string().min(1).max(256) }).strict())
		.mutation(({ ctx, input }) => deleteOwnAccount(ctx.user.id, input.password, ctx.t)),
	/** The setup checklist's steps, from the account's own rows (one statement; never the preferences read). */
	setupProgress: protectedProcedure.input(empty).query(({ ctx }) => readSetupProgress(ctx.user.id)),
	dismissSetupChecklist: protectedProcedure.input(empty).mutation(async ({ ctx }) => {
		const now = new Date();
		await db.insert(accountPreference)
			.values({ userId: ctx.user.id, setupChecklistDismissedAt: now.toISOString(), updatedAt: now })
			.onConflictDoUpdate({ target: accountPreference.userId, set: { setupChecklistDismissedAt: now.toISOString(), updatedAt: now } });
		return readAccountPreference(ctx.user.id);
	}),
	/** The app's language for account email; one of the five supported locales. */
	syncLocale: protectedProcedure.input(z.object({ locale: z.enum(["en", "ar", "fr", "de", "es"]) }).strict()).mutation(async ({ ctx, input }) => {
		const now = new Date();
		await db.insert(accountPreference).values({ userId: ctx.user.id, locale: input.locale, updatedAt: now })
			.onConflictDoUpdate({ target: accountPreference.userId, set: { locale: input.locale, updatedAt: now } });
		return { locale: input.locale };
	}),
	/** Shows or hides the "Guide me" button for this account (every device). */
	setGuideLauncher: protectedProcedure.input(z.object({ shown: z.boolean() }).strict()).mutation(async ({ ctx, input }) => {
		const now = new Date();
		await db.insert(accountPreference).values({ userId: ctx.user.id, guideLauncher: input.shown, updatedAt: now })
			.onConflictDoUpdate({ target: accountPreference.userId, set: { guideLauncher: input.shown, updatedAt: now } });
		return readAccountPreference(ctx.user.id);
	}),
	/** Records one live guide as finished; append-only. */
	completeGuide: protectedProcedure.input(guideId).mutation(async ({ ctx, input }) => {
		const now = new Date();
		await db.insert(accountPreference).values({ userId: ctx.user.id, guidesCompleted: [input.id], updatedAt: now }).onConflictDoUpdate({
			target: accountPreference.userId,
			set: { guidesCompleted: sql`(select array_agg(distinct value order by value) from unnest(array_append(${accountPreference.guidesCompleted}, ${input.id}::text)) as value)`, updatedAt: now },
		});
		return readAccountPreference(ctx.user.id);
	}),
});
