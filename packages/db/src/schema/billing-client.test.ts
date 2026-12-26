import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
	channelEmailRecipient,
	customer,
	db,
	notificationChannel,
	order,
	subscription,
	user,
	webhookEvent,
} from "../index";

// ---------------------------------------------------------------------------
// Exercises the kept billing tables against the provisioned Postgres:
//   * UNIQUE (provider, eventId) on webhook_event (idempotency backbone).
//   * Partial UNIQUE on subscription enforcing one active sub per user.
//   * Cascade delete from `user` removes customer / subscription / channel rows.
//   * Relations + default-value functions (nanoid, ISO timestamps).
// ---------------------------------------------------------------------------

/** Drizzle reports the failed query; the message of PostgreSQL is in its `cause`. */
const refusedBy = (constraint: string) => ({ cause: { message: expect.stringMatching(new RegExp(`${constraint}|duplicate key`)) } });

async function makeUser(suffix: string) {
	const id = `billing_${suffix}`;
	await db
		.insert(user)
		.values({ id, name: suffix, email: `${suffix}@sdkdue.test` });
	return id;
}

describe("billing schema (DB-level)", () => {
	afterEach(async () => {
		// Truncate everything we touch so re-runs against a persistent test DB
		// stay isolated. `user` cascades into billing and channel rows.
		await db.execute(sql.raw('TRUNCATE TABLE "user" RESTART IDENTITY CASCADE'));
		await db.execute(
			sql.raw('TRUNCATE TABLE "webhook_event" RESTART IDENTITY CASCADE'),
		);
	});

	it("rejects a duplicate (provider, eventId) on webhook_event", async () => {
		const base = {
			provider: "polar" as const,
			eventId: "evt_dup",
			eventType: "subscription.created",
			payload: { foo: "bar" },
			headers: { "webhook-id": "evt_dup" },
		};
		const [first] = await db.insert(webhookEvent).values(base).returning();
		expect(first?.webhookEventId).toMatch(/.+/);
		expect(first?.status).toBe("pending");

		await expect(db.insert(webhookEvent).values(base)).rejects.toMatchObject(refusedBy("webhook_event_provider_event_uq"));
	});

	it("allows the same eventId across different providers", async () => {
		// Defensive: if/when a second provider is added, the unique is on the
		// pair (provider, eventId). We can't exercise a second provider value
		// today (enum has only "polar"), but we *can* verify that two distinct
		// eventIds on the same provider both insert cleanly.
		await db.insert(webhookEvent).values({
			provider: "polar",
			eventId: "evt_a",
			eventType: "subscription.created",
			payload: {},
			headers: {},
		});
		await db.insert(webhookEvent).values({
			provider: "polar",
			eventId: "evt_b",
			eventType: "subscription.updated",
			payload: {},
			headers: {},
		});
		const rows = await db.query.webhookEvent.findMany();
		expect(rows).toHaveLength(2);
	});

	it("enforces one active subscription per user", async () => {
		const userId = await makeUser("solo");
		const row = { userId, provider: "polar" as const };
		await db.insert(subscription).values({ ...row, plan: "portfolio_monthly", status: "active", providerSubscriptionId: "sub_1" });

		await expect(
			db.insert(subscription).values({ ...row, plan: "portfolio_yearly", status: "trialing", providerSubscriptionId: "sub_2" }),
		).rejects.toMatchObject(refusedBy("subscription_one_active_per_user_uq"));

		// A canceled sub for the same user is allowed (status not in the partial).
		await expect(
			db.insert(subscription).values({ ...row, plan: "portfolio_monthly", status: "canceled", providerSubscriptionId: "sub_3" }),
		).resolves.toBeDefined();
	});

	it("cascades user delete into customer, subscription and channel rows, with their relations", async () => {
		const userId = await makeUser("cascade");
		await db.insert(customer).values({ userId, provider: "polar", providerCustomerId: "cus_x" });
		await db.insert(subscription).values({ userId, plan: "portfolio_monthly", status: "active", provider: "polar", providerSubscriptionId: "sub_cascade" });
		await db.insert(order).values({ userId, provider: "polar", providerOrderId: "ord_1", status: "paid" });
		const [channel] = await db.insert(notificationChannel).values({ userId, type: "email", name: "Ops", config: "sealed" }).returning();
		expect(channel?.enabled).toBe(true);
		const [recipient] = await db.insert(channelEmailRecipient).values({ userId, channelId: channel!.channelId, email: "a@example.com" }).returning();
		expect(recipient?.confirmedAt).toBeNull();
		await expect(
			db.insert(channelEmailRecipient).values({ userId, channelId: channel!.channelId, email: "a@example.com" }),
		).rejects.toMatchObject(refusedBy("channel_email_recipient_channel_email_uq"));

		const loaded = await db.query.notificationChannel.findFirst({ with: { recipients: true, user: true } });
		expect([loaded?.user?.id, loaded?.recipients.length]).toEqual([userId, 1]);
		expect((await db.query.channelEmailRecipient.findFirst({ with: { channel: true } }))?.channel?.name).toBe("Ops");
		expect((await db.query.customer.findFirst({ with: { user: true } }))?.user?.id).toBe(userId);
		expect((await db.query.subscription.findFirst({ with: { user: true } }))?.user?.id).toBe(userId);
		expect((await db.query.order.findFirst({ with: { user: true } }))?.user?.id).toBe(userId);

		await db.delete(user).where(sql`"id" = ${userId}`);

		for (const rows of await Promise.all([
			db.query.customer.findMany(),
			db.query.subscription.findMany(),
			db.query.order.findMany(),
			db.query.notificationChannel.findMany(),
			db.query.channelEmailRecipient.findMany(),
		])) expect(rows).toHaveLength(0);
	});
});
