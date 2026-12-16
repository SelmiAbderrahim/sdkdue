import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
	accountPreference,
	apiKey,
	channelEmailRecipient,
	closeDb,
	db,
	notificationChannel,
	schema,
	supportRequest,
	user,
} from "./index";

// ---------------------------------------------------------------------------
// Exercises the real Drizzle client (client.ts) against the provisioned
// Postgres: an insert/select round-trip through the account-owned tables, which
// also fires each table's nanoid()/timestamp $defaultFn. Billing tables are
// covered by billing-client.test.ts. closeDb() is verified last (it ends the
// shared pool, so nothing may query afterwards).
// ---------------------------------------------------------------------------

describe("@sdkdue/db client", () => {
	afterAll(async () => {
		await expect(closeDb()).resolves.toBeUndefined();
	});

	it("re-exports the schema object", () => {
		expect(schema.notificationChannel).toBe(notificationChannel);
	});

	it("round-trips the account-owned tables, applying defaults", async () => {
		const userId = "client_test_user";
		await db
			.insert(user)
			.values({ id: userId, name: "Client", email: "client@sdkdue.test" });

		const [channel] = await db
			.insert(notificationChannel)
			.values({ userId, type: "email", name: "Ops", config: "sealed" })
			.returning();
		expect(channel?.channelId).toMatch(/.+/);
		expect(channel?.enabled).toBe(true);
		expect(channel?.createdAt).toMatch(/T/);
		expect(channel?.updatedAt).toMatch(/T/);

		const [recipient] = await db
			.insert(channelEmailRecipient)
			.values({ channelId: channel!.channelId, userId, email: "ops@sdkdue.test" })
			.returning();
		expect(recipient?.recipientId).toMatch(/.+/);
		expect(recipient?.confirmedAt).toBeNull();
		expect(recipient?.createdAt).toMatch(/T/);

		const [key] = await db
			.insert(apiKey)
			.values({ userId, name: "CI", keyPrefix: "sdk_abcd", hashedKey: "hash" })
			.returning();
		expect(key?.apiKeyId).toMatch(/.+/);
		expect(key?.scope).toBe("full");

		const [request] = await db
			.insert(supportRequest)
			.values({ userId, category: "other", message: "Hello there", planId: "free" })
			.returning();
		expect(request?.supportRequestId).toMatch(/.+/);
		expect(request?.isPriority).toBe(false);

		const [preference] = await db.insert(accountPreference).values({ userId }).returning();
		expect(preference?.guideLauncher).toBe(true);
		expect(preference?.guidesCompleted).toEqual([]);

		// Traverse every relation so each relations() callback is invoked.
		const withRecipients = await db.query.notificationChannel.findFirst({ with: { user: true, recipients: true } });
		expect(withRecipients?.recipients).toHaveLength(1);
		expect(withRecipients?.user.id).toBe(userId);
		const back = await db.query.channelEmailRecipient.findFirst({ with: { channel: true } });
		expect(back?.channel.channelId).toBe(channel?.channelId);
		expect((await db.query.apiKey.findFirst({ with: { user: true } }))?.user.id).toBe(userId);
		expect((await db.query.supportRequest.findFirst({ with: { user: true } }))?.user.id).toBe(userId);

		// Deleting the account removes everything it owns.
		await db.delete(user);
		for (const table of [notificationChannel, channelEmailRecipient, apiKey, supportRequest, accountPreference]) {
			expect(await db.$count(table)).toBe(0);
		}
		await db.execute(sql.raw('TRUNCATE TABLE "user" RESTART IDENTITY CASCADE'));
	});
});
