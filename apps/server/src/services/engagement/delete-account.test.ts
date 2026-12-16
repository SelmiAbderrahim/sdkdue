// Self-service account deletion: a wrong password is refused; everything the account owns is
// gone afterwards while another account's rows are untouched.
import { describe, expect, it } from "vitest";
import { account, db, notificationChannel, playListing, reminderPlan, session, user } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { getTranslator } from "../../lib/i18n";
import { DELETE_ATTEMPTS, deleteOwnAccount, type PasswordCheck } from "./delete-account";

useCleanDatabase();
const t = getTranslator("en");
const check: PasswordCheck = async (hash, password) => hash === `hash:${password}`;

async function member(password = "correct horse") {
	const row = await createTestUser();
	await db.insert(account).values({ id: `acc_${row.id}`, accountId: row.id, providerId: "credential", userId: row.id, password: `hash:${password}` });
	await db.insert(session).values({ id: `ses_${row.id}`, userId: row.id, token: `tok_${row.id}`, expiresAt: new Date(Date.now() + 3_600_000) });
	await db.insert(playListing).values({ userId: row.id, packageName: `com.example.${row.id.slice(-6).toLowerCase()}`, title: "App" });
	await db.insert(reminderPlan).values({ userId: row.id });
	await db.insert(notificationChannel).values({ userId: row.id, type: "email", name: "Mail", config: "sealed" });
	return row;
}
const count = async (table: typeof playListing | typeof reminderPlan | typeof notificationChannel | typeof session, userId: string) =>
	(await db.select().from(table).where(eq(table.userId, userId))).length;

describe("deleteOwnAccount", () => {
	it("deletes the caller and every row it owns, and nothing of another account", async () => {
		const owner = await member(), other = await member();
		await expect(deleteOwnAccount(owner.id, "correct horse", t, check)).resolves.toEqual({ deleted: true });
		expect(await db.query.user.findFirst({ where: eq(user.id, owner.id) })).toBeUndefined();
		for (const table of [playListing, reminderPlan, notificationChannel, session]) {
			expect(await count(table, owner.id)).toBe(0);
			expect(await count(table, other.id)).toBe(1);
		}
	});

	it("refuses a wrong password as a field error and deletes nothing", async () => {
		const owner = await member();
		await expect(deleteOwnAccount(owner.id, "wrong", t, check)).rejects.toMatchObject({ code: "BAD_REQUEST", message: t("errors.accountDeletePassword") });
		expect(await db.query.user.findFirst({ where: eq(user.id, owner.id) })).toBeDefined();
	});

	it("limits password attempts per account", async () => {
		const owner = await member();
		for (let attempt = 0; attempt < DELETE_ATTEMPTS; attempt += 1) await expect(deleteOwnAccount(owner.id, "wrong", t, check)).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(deleteOwnAccount(owner.id, "correct horse", t, check)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
	});
});
