// ---------------------------------------------------------------------------
// channel.* router: the account's notification channels. All procedures are
// protected and scoped by `ctx.user.id`; reads are masked.
// ---------------------------------------------------------------------------

import { apiChannelId, apiConfirmChannelRecipient, apiCreateChannel, apiUpdateChannel } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { PUBLIC_WEB_URL } from "../../lib/auth-config";
import { createClientBuckets } from "../../lib/client-buckets";
import {
	confirmRecipient,
	createChannel,
	listChannels,
	removeChannel,
	requireChannel,
	sendChannelMessage,
	sendConfirmations,
	updateChannel,
} from "../../services/channels";
import { protectedProcedure, router } from "../trpc";

/** Test sends reach third parties: 5 per account per 10 minutes. */
export const testSends = createClientBuckets({ limit: 5, windowMs: 10 * 60_000, capacity: 4096 });

export const channelRouter = router({
	list: protectedProcedure.query(({ ctx }) => listChannels(ctx.user.id)),

	create: protectedProcedure.input(apiCreateChannel).mutation(async ({ ctx, input }) => {
		const { pending, ...created } = await createChannel(ctx.user.id, input, ctx.t);
		await sendConfirmations(ctx.user.id, pending, ctx.user.name, ctx.language);
		return created;
	}),

	update: protectedProcedure.input(apiUpdateChannel).mutation(async ({ ctx, input }) => {
		const pending = await updateChannel(ctx.user.id, input, ctx.t);
		await sendConfirmations(ctx.user.id, pending, ctx.user.name, ctx.language);
		return { success: true };
	}),

	remove: protectedProcedure.input(apiChannelId).mutation(async ({ ctx, input }) => {
		await removeChannel(ctx.user.id, input.channelId, ctx.t);
		return { success: true };
	}),

	test: protectedProcedure.input(apiChannelId).mutation(async ({ ctx, input }) => {
		const channel = await requireChannel(ctx.user.id, input.channelId, ctx.t);
		if (!testSends.admit(ctx.user.id)) {
			throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: ctx.t("errors.channelTestLimit") });
		}
		return sendChannelMessage(
			channel,
			{
				subject: ctx.t("channelTest.subject"),
				title: ctx.t("channelTest.title"),
				lines: [ctx.t("channelTest.line", { name: channel.name })],
				link: new URL("/dashboard/channels", PUBLIC_WEB_URL).toString(),
				locale: ctx.language,
			},
			{ retryDelaysMs: [] },
		);
	}),

	/**
	 * Confirmation for a signed-in recipient. People without an account use the
	 * link's own page (`/api/channels/confirm`): the token is the authority in both.
	 */
	confirmRecipient: protectedProcedure.input(apiConfirmChannelRecipient).mutation(async ({ ctx, input }) => {
		if (!(await confirmRecipient(input.token))) {
			throw new TRPCError({ code: "NOT_FOUND", message: ctx.t("errors.channelConfirmInvalid") });
		}
		return { success: true };
	}),
});
