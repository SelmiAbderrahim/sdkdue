import { protectedProcedure, router } from "../trpc";
import { REQUIRE_EMAIL_VERIFICATION } from "../../lib/auth-config";
import { platformMailConfigured } from "../../lib/platform-mail";
import { db } from "@sdkdue/db";
import { user } from "@sdkdue/db/schema";
import { timezoneSchema } from "@sdkdue/db/timezone";
import { eq } from "drizzle-orm";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Authenticated read-only view of the server's email-verification policy. The
// web app reads this to decide whether to show the verify-email banner. A site
// that cannot send mail never asks for a confirmation it could not mail.
// The server .env remains the single source of truth.
// ---------------------------------------------------------------------------

export const configRouter = router({
	get: protectedProcedure.query(async ({ ctx }) => {
    const account = await db.query.user.findFirst({ where: eq(user.id, ctx.user.id), columns: { timezone: true } });
    return { requireEmailVerification: REQUIRE_EMAIL_VERIFICATION && platformMailConfigured(), timezone: account?.timezone ?? null };
  }),
  setTimezone: protectedProcedure.input(z.object({ timezone: timezoneSchema.nullable() }).strict()).mutation(async ({ ctx, input }) => {
    await db.update(user).set({ timezone: input.timezone, updatedAt: new Date() }).where(eq(user.id, ctx.user.id));
    return { timezone: input.timezone };
  }),
});
