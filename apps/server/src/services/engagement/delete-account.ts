// Self-service account deletion. The signed-in person confirms with their password; the user row is deleted and every
// account-owned table cascades from it. Rows of other accounts are never touched: the only statement is a delete keyed
// by the caller's own id.
//
// A wrong password is refused as a field error on `password`, at most DELETE_ATTEMPTS tries per account in
// DELETE_WINDOW_MS.
import { TRPCError } from "@trpc/server";
import { account, db, user } from "@sdkdue/db";
import { and, eq } from "drizzle-orm";
import { auth } from "../../auth/auth";
import { createClientBuckets } from "../../lib/client-buckets";
import type { Translator } from "../../lib/i18n";
import { FieldValidationError } from "../../trpc/validation-errors";

export const DELETE_ATTEMPTS = 5;
export const DELETE_WINDOW_MS = 15 * 60_000;
const attempts = createClientBuckets({ limit: DELETE_ATTEMPTS, windowMs: DELETE_WINDOW_MS, capacity: 4096 });

export type PasswordCheck = (hash: string, password: string) => Promise<boolean>;
const betterAuthCheck: PasswordCheck = async (hash, password) => (await auth.$context).password.verify({ hash, password });

export async function deleteOwnAccount(userId: string, password: string, t: Translator, verify: PasswordCheck = betterAuthCheck): Promise<{ deleted: true }> {
	// Keyed by the account, not the address: the session already names the person.
	if (!attempts.admit(`account-${userId}`)) {
		throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: t("errors.rateLimited", { retryAfter: Math.ceil(DELETE_WINDOW_MS / 1000) }) });
	}
	const owner = await db.query.user.findFirst({ where: eq(user.id, userId), columns: { id: true } });
	if (!owner) throw new TRPCError({ code: "NOT_FOUND", message: t("errors.accountDeleteFailed") });

	const [credential] = await db
		.select({ password: account.password })
		.from(account)
		.where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
		.limit(1);
	if (!credential?.password || !(await verify(credential.password, password))) {
		throw new TRPCError({ code: "BAD_REQUEST", message: t("errors.accountDeletePassword"), cause: new FieldValidationError("password", "errors.accountDeletePassword") });
	}

	await db.delete(user).where(eq(user.id, userId));
	return { deleted: true };
}
