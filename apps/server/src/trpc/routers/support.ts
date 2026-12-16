// ---------------------------------------------------------------------------
// support.* router: one contact form. A request is stored first, then mailed to
// the operator's inbox (SUPPORT_INBOX_ADDRESS). Without an inbox or a mail key
// the form is not offered and a submission is refused.
// ---------------------------------------------------------------------------

import { apiCreateSupportRequest, db, supportRequest } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, count, eq, gte } from "drizzle-orm";
import { deliverSupportEmail, supportDelivery } from "../../services/support/support-service";
import { protectedProcedure, router } from "../trpc";

// Throttle: at most this many submissions per rolling window per user.
const THROTTLE_MAX = 3;
const THROTTLE_WINDOW_MS = 60_000;

/** `support_request.planId` is a required column of an earlier version; every account has the same features now. */
const STORED_PLAN = "free";

export const supportRouter = router({
	/** Whether the contact form can be offered. */
	info: protectedProcedure.query(() => ({ available: supportDelivery() !== null })),

	submit: protectedProcedure.input(apiCreateSupportRequest).mutation(async ({ ctx, input }) => {
		if (!supportDelivery()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: ctx.t("errors.supportUnavailable") });
		const windowStart = new Date(Date.now() - THROTTLE_WINDOW_MS).toISOString();
		const [recent] = await db
			.select({ value: count() })
			.from(supportRequest)
			.where(and(eq(supportRequest.userId, ctx.user.id), gte(supportRequest.createdAt, windowStart)));
		if (recent!.value >= THROTTLE_MAX) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: ctx.t("errors.supportRateLimited") });

		const [row] = await db
			.insert(supportRequest)
			.values({ userId: ctx.user.id, category: input.category, message: input.message, planId: STORED_PLAN })
			.returning({ id: supportRequest.supportRequestId });
		try {
			await deliverSupportEmail({ t: ctx.t, category: input.category, message: input.message, userEmail: ctx.user.email });
		} catch (error) {
			// The request is kept; the person is told it was not sent. Never the address or the message in the log.
			console.error(JSON.stringify({ event: "support.delivery_failed", error: error instanceof Error ? error.name : "unknown" }));
			throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: ctx.t("errors.supportNotSent") });
		}
		await db
			.update(supportRequest)
			.set({ deliveredAt: new Date().toISOString() })
			.where(and(eq(supportRequest.supportRequestId, row!.id), eq(supportRequest.userId, ctx.user.id)));
		return { status: "delivered" as const };
	}),
});
