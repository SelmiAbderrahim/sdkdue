// ---------------------------------------------------------------------------
// listing.*, developerAccount.*, reminderPlan.* and import.*: the account's
// portfolio. All procedures are protected; every statement below them filters by
// `ctx.user.id`, so a foreign id answers the same NOT_FOUND as a missing one.
// ---------------------------------------------------------------------------

import {
	apiAddEvidence,
	apiAddExtension,
	apiBulkListings,
	apiCreateDeveloperAccount,
	apiCreateListing,
	apiDeveloperAccountId,
	apiEvidenceId,
	apiUpdateEvidence,
	apiExtensionId,
	apiImportApply,
	apiImportPreview,
	apiOwnerEmail,
	apiListingEvents,
	apiListingId,
	apiListListings,
	apiTargetId,
	apiUpdateDeveloperAccount,
	apiUpdateExtension,
	apiUpdateListing,
	apiUpdateReminderPlan,
	apiUpsertTarget,
} from "@sdkdue/db";
import type { Actor } from "../../services/listings/account";
import { createDeveloperAccount, listDeveloperAccounts, removeDeveloperAccount, updateDeveloperAccount } from "../../services/listings/developer-accounts";
import { applyImport, importTemplate, previewImport } from "../../services/listings/import-service";
import {
	addEvidence,
	addExtension,
	archiveListing,
	archiveListings,
	createListing,
	removeEvidence,
	updateEvidence,
	removeExtension,
	removeListing,
	removeListings,
	removeTarget,
	restoreListing,
	updateExtension,
	updateListing,
	upsertTarget,
} from "../../services/listings/listing-service";
import { getListing, listEvents, listListings } from "../../services/listings/portfolio";
import { getReminderPlan, updateReminderPlan } from "../../services/listings/reminder-plan";
import { listOwners, requestOwnerConfirmation, revokeOwner, sendOwnerConfirmation } from "../../services/reminders/owners";
import { getListingReminders, sendSampleReminder } from "../../services/reminders/views";
import { accountPreference, db, user } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { getEffectiveLanguage } from "../../lib/i18n";
import { protectedProcedure, router } from "../trpc";

const actor = (ctx: { user: { id: string; email: string } }, type: Actor["type"] = "user"): Actor => ({ userId: ctx.user.id, type, label: ctx.user.email });
const success = { success: true } as const;

export const listingRouter = router({
	list: protectedProcedure.input(apiListListings).query(({ ctx, input }) => listListings(ctx.user.id, input)),
	one: protectedProcedure.input(apiListingId).query(({ ctx, input }) => getListing(ctx.user.id, input.listingId, ctx.t)),
	/** The Reminders tab: stages sent, skipped and upcoming. */
	reminders: protectedProcedure.input(apiListingId).query(({ ctx, input }) => getListingReminders(ctx.user.id, input.listingId, ctx.t)),
	events: protectedProcedure.input(apiListingEvents).query(({ ctx, input }) => listEvents(ctx.user.id, input, ctx.t)),
	create: protectedProcedure.input(apiCreateListing).mutation(({ ctx, input }) => createListing(actor(ctx), input, ctx.t)),
	update: protectedProcedure.input(apiUpdateListing).mutation(({ ctx, input }) => updateListing(actor(ctx), input, ctx.t)),
	archive: protectedProcedure.input(apiListingId).mutation(({ ctx, input }) => archiveListing(actor(ctx), input.listingId, ctx.t)),
	restore: protectedProcedure.input(apiListingId).mutation(({ ctx, input }) => restoreListing(actor(ctx), input.listingId, ctx.t)),
	remove: protectedProcedure.input(apiListingId).mutation(async ({ ctx, input }) => {
		await removeListing(actor(ctx), input.listingId, ctx.t);
		return success;
	}),
	/** Ids that are unknown, foreign or already archived are left out of the answer. */
	bulkArchive: protectedProcedure.input(apiBulkListings).mutation(async ({ ctx, input }) => ({ listingIds: await archiveListings(actor(ctx), input.listingIds) })),
	bulkRemove: protectedProcedure.input(apiBulkListings).mutation(async ({ ctx, input }) => ({ listingIds: await removeListings(actor(ctx), input.listingIds) })),

	target: router({
		upsert: protectedProcedure.input(apiUpsertTarget).mutation(({ ctx, input }) => upsertTarget(actor(ctx), input, ctx.t)),
		remove: protectedProcedure.input(apiTargetId).mutation(async ({ ctx, input }) => {
			await removeTarget(actor(ctx), input.listingTargetId, ctx.t);
			return success;
		}),
	}),
	extension: router({
		add: protectedProcedure.input(apiAddExtension).mutation(({ ctx, input }) => addExtension(actor(ctx), input, ctx.t)),
		update: protectedProcedure.input(apiUpdateExtension).mutation(({ ctx, input }) => updateExtension(actor(ctx), input, ctx.t)),
		remove: protectedProcedure.input(apiExtensionId).mutation(async ({ ctx, input }) => {
			await removeExtension(actor(ctx), input.extensionId, ctx.t);
			return success;
		}),
	}),
	evidence: router({
		add: protectedProcedure.input(apiAddEvidence).mutation(({ ctx, input }) => addEvidence(actor(ctx), input, ctx.t)),
		update: protectedProcedure.input(apiUpdateEvidence).mutation(({ ctx, input }) => updateEvidence(actor(ctx), input, ctx.t)),
		remove: protectedProcedure.input(apiEvidenceId).mutation(async ({ ctx, input }) => {
			await removeEvidence(actor(ctx), input.evidenceId, ctx.t);
			return success;
		}),
	}),
});

export const developerAccountRouter = router({
	list: protectedProcedure.query(({ ctx }) => listDeveloperAccounts(ctx.user.id)),
	create: protectedProcedure.input(apiCreateDeveloperAccount).mutation(({ ctx, input }) => createDeveloperAccount(ctx.user.id, input, ctx.t)),
	update: protectedProcedure.input(apiUpdateDeveloperAccount).mutation(({ ctx, input }) => updateDeveloperAccount(ctx.user.id, input, ctx.t)),
	remove: protectedProcedure.input(apiDeveloperAccountId).mutation(async ({ ctx, input }) => {
		await removeDeveloperAccount(actor(ctx), input.developerAccountId, ctx.t);
		return success;
	}),
});

export const reminderPlanRouter = router({
	get: protectedProcedure.query(({ ctx }) => getReminderPlan(ctx.user.id)),
	update: protectedProcedure.input(apiUpdateReminderPlan).mutation(({ ctx, input }) => updateReminderPlan(ctx.user.id, input)),
	/** Today's picture to the account address, once per press; at most three an hour. */
	sendSample: protectedProcedure.mutation(({ ctx }) => sendSampleReminder(ctx.user.id, ctx.t)),
	owners: router({
		list: protectedProcedure.query(({ ctx }) => listOwners(ctx.user.id)),
		/** Mails a one-time link (after the write). */
		request: protectedProcedure.input(apiOwnerEmail).mutation(async ({ ctx, input }) => {
			const token = await requestOwnerConfirmation(ctx.user.id, input.email, ctx.t);
			const [account] = await db.select({ name: user.name, locale: accountPreference.locale }).from(user).leftJoin(accountPreference, eq(accountPreference.userId, user.id)).where(eq(user.id, ctx.user.id));
			await sendOwnerConfirmation(input.email, token, account?.name ?? "", getEffectiveLanguage({ userPreference: account?.locale }));
			return success;
		}),
		revoke: protectedProcedure.input(apiOwnerEmail).mutation(async ({ ctx, input }) => {
			await revokeOwner(ctx.user.id, input.email, ctx.t);
			return success;
		}),
	}),
});

/** `preview` and `applyPreview` carry the file (tRPC reserves the name `apply`); index.ts gives this path its own body limit. */
export const importRouter = router({
	template: protectedProcedure.query(() => importTemplate()),
	preview: protectedProcedure.input(apiImportPreview).mutation(({ ctx, input }) => previewImport(actor(ctx, "csv"), input.csv, ctx.t)),
	applyPreview: protectedProcedure.input(apiImportApply).mutation(({ ctx, input }) => applyImport(actor(ctx, "csv"), input.csv, input.token, ctx.t)),
});
