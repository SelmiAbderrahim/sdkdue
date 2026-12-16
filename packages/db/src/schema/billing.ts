import { relations, sql } from "drizzle-orm";
import {
	boolean,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { user } from "./auth";

// ---------------------------------------------------------------------------
// Not used by this version. The tables stay because a server start syncs the
// database to this schema: removing one would delete its rows.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const paymentProviderEnum = pgEnum("paymentProvider", [
	"polar",
]);

export const subscriptionStatusEnum = pgEnum("subscriptionStatus", [
	"active",
	"trialing",
	"past_due",
	"canceled",
	"incomplete",
	"paused",
]);

export const webhookStatusEnum = pgEnum("webhookStatus", [
	"pending",
	"processed",
	"failed",
	"skipped",
]);

export const orderStatusEnum = pgEnum("orderStatus", [
	"paid",
	"refunded",
	"partially_refunded",
	"pending",
]);

export const planInvitationGrantDurationEnum = pgEnum(
	"planInvitationGrantDuration",
	["one_month", "one_year"],
);

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/**
 * Customer: a user's record at a payment provider, one row per (userId, provider).
 */
export const customer = pgTable(
	"customer",
	{
		customerId: text("customerId")
			.notNull()
			.primaryKey()
			.$defaultFn(() => nanoid()),
		userId: text("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		provider: paymentProviderEnum("provider").notNull(),
		providerCustomerId: text("providerCustomerId").notNull(),
		createdAt: text("createdAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		// Lookup customer-for-user-on-provider on every checkout / webhook.
		uniqueIndex("customer_user_provider_uq").on(table.userId, table.provider),
		// Webhook reconciliation joins by providerCustomerId.
		uniqueIndex("customer_provider_customer_uq").on(
			table.provider,
			table.providerCustomerId,
		),
	],
);

/**
 * Subscription — one row per active or historical subscription of a user. The
 * partial unique index below enforces "one active subscription per user".
 */
export const subscription = pgTable(
	"subscription",
	{
		subscriptionId: text("subscriptionId")
			.notNull()
			.primaryKey()
			.$defaultFn(() => nanoid()),
		userId: text("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		plan: text("plan").notNull(),
		status: subscriptionStatusEnum("status").notNull(),
		provider: paymentProviderEnum("provider").notNull(),
		providerSubscriptionId: text("providerSubscriptionId").notNull().unique(),
		currentPeriodStart: text("currentPeriodStart"),
		currentPeriodEnd: text("currentPeriodEnd"),
		cancelAtPeriodEnd: boolean("cancelAtPeriodEnd").notNull().default(false),
		trialEndsAt: text("trialEndsAt"),
		createdAt: text("createdAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		index("subscription_user_idx").on(table.userId),
		index("subscription_status_idx").on(table.status),
		// One active subscription per user.
		uniqueIndex("subscription_one_active_per_user_uq")
			.on(table.userId)
			.where(sql`"status" IN ('active','trialing','past_due')`),
	],
);

/**
 * Plan invitation: a single-use link that granted a plan for a fixed window.
 * `claimedByUserId` / `createdByUserId` are `SET NULL` on delete so the audit
 * row survives user deletion.
 */
export const planInvitation = pgTable(
	"plan_invitation",
	{
		planInvitationId: text("planInvitationId")
			.notNull()
			.primaryKey()
			.$defaultFn(() => nanoid()),
		// SHA-256 (hex) of the link token. The token itself (192 bits, base64url,
		// server-generated) is shown once when the link is minted and never stored.
		token: text("token").notNull().unique(),
		plan: text("plan").notNull(),
		grantDuration:
			planInvitationGrantDurationEnum("grantDuration").notNull(),
		label: text("label"),
		// ISO text, compared lexicographically like every other timestamp here.
		expiresAt: text("expiresAt").notNull(),
		revokedAt: text("revokedAt"),
		claimedAt: text("claimedAt"),
		claimedByUserId: text("claimedByUserId").references(() => user.id, {
			onDelete: "set null",
		}),
		createdByUserId: text("createdByUserId").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: text("createdAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		index("plan_invitation_claimed_by_idx").on(table.claimedByUserId),
		index("plan_invitation_created_at_idx").on(table.createdAt),
	],
);

/**
 * Webhook event — idempotency log for incoming provider webhooks. The UNIQUE
 * (provider, eventId) pair is the dedupe backbone: every handler inserts the
 * envelope first and refuses to process a duplicate.
 */
export const webhookEvent = pgTable(
	"webhook_event",
	{
		webhookEventId: text("webhookEventId")
			.notNull()
			.primaryKey()
			.$defaultFn(() => nanoid()),
		provider: paymentProviderEnum("provider").notNull(),
		// The provider's stable event id (e.g. Polar's `webhook-id`).
		eventId: text("eventId").notNull(),
		eventType: text("eventType").notNull(),
		payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
		headers: jsonb("headers").$type<Record<string, string>>().notNull(),
		status: webhookStatusEnum("status").notNull().default("pending"),
		processedAt: text("processedAt"),
		retryCount: integer("retryCount").notNull().default(0),
		error: text("error"),
		createdAt: text("createdAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		// Idempotency backbone: a given (provider, eventId) is processed once.
		uniqueIndex("webhook_event_provider_event_uq").on(
			table.provider,
			table.eventId,
		),
		index("webhook_event_status_idx").on(table.status),
		index("webhook_event_created_idx").on(table.createdAt),
	],
);

/**
 * Order — a normalized money-movement record per provider order (one-time
 * purchase or subscription invoice). Distinct from `subscription`, which tracks
 * lifecycle state, not the individual charges.
 */
export const order = pgTable(
	"order",
	{
		orderId: text("orderId")
			.notNull()
			.primaryKey()
			.$defaultFn(() => nanoid()),
		userId: text("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		// Nullable: one-time purchases have no subscription. Kept as plain text
		// (the provider's subscription id) — not an FK, since the order can land
		// before/independently of the local subscription row.
		subscriptionId: text("subscriptionId"),
		provider: paymentProviderEnum("provider").notNull(),
		providerOrderId: text("providerOrderId").notNull(),
		amountCents: integer("amountCents").notNull().default(0),
		refundedAmountCents: integer("refundedAmountCents").notNull().default(0),
		currency: text("currency").notNull().default("USD"),
		status: orderStatusEnum("status").notNull(),
		// Polar's billing reason (e.g. subscription_create, subscription_cycle,
		// purchase). Free-form text so new reasons don't require a migration.
		billingReason: text("billingReason"),
		createdAt: text("createdAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		index("order_user_idx").on(table.userId),
		uniqueIndex("order_provider_order_uq").on(
			table.provider,
			table.providerOrderId,
		),
		index("order_created_idx").on(table.createdAt),
	],
);

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------

export const customerRelations = relations(customer, ({ one }) => ({
	user: one(user, {
		fields: [customer.userId],
		references: [user.id],
	}),
}));

export const subscriptionRelations = relations(subscription, ({ one }) => ({
	user: one(user, {
		fields: [subscription.userId],
		references: [user.id],
	}),
}));

export const orderRelations = relations(order, ({ one }) => ({
	user: one(user, {
		fields: [order.userId],
		references: [user.id],
	}),
}));

export const planInvitationRelations = relations(planInvitation, ({ one }) => ({
	claimedBy: one(user, {
		fields: [planInvitation.claimedByUserId],
		references: [user.id],
	}),
	createdBy: one(user, {
		fields: [planInvitation.createdByUserId],
		references: [user.id],
	}),
}));

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type Customer = typeof customer.$inferSelect;
export type NewCustomer = typeof customer.$inferInsert;
export type Subscription = typeof subscription.$inferSelect;
export type NewSubscription = typeof subscription.$inferInsert;
export type WebhookEvent = typeof webhookEvent.$inferSelect;
export type NewWebhookEvent = typeof webhookEvent.$inferInsert;
export type Order = typeof order.$inferSelect;
export type NewOrder = typeof order.$inferInsert;
export type PlanInvitation = typeof planInvitation.$inferSelect;
export type NewPlanInvitation = typeof planInvitation.$inferInsert;
