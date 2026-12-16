import { relations } from "drizzle-orm";
import { boolean, index, pgEnum, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { user } from "./auth";

// ---------------------------------------------------------------------------
// Notification channels — where a user's messages are delivered.
//
// `config` holds the sealed (AES-256-GCM) per-type destination and secrets; it
// is written and read only by the server's channel module and never returned
// unmasked. Every read and write is scoped by the owning `userId`.
// ---------------------------------------------------------------------------

export const notificationChannelType = pgEnum("notification_channel_type", ["email", "slack", "discord", "telegram", "webhook"]);

export const notificationChannel = pgTable(
	"notification_channel",
	{
		channelId: text("channelId").notNull().primaryKey().$defaultFn(() => nanoid()),
		userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
		type: notificationChannelType("type").notNull(),
		name: text("name").notNull(),
		config: text("config").notNull(),
		enabled: boolean("enabled").notNull().default(true),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [index("notification_channel_user_idx").on(table.userId)],
);

/**
 * Extra address on an email channel. It receives nothing until its owner has
 * confirmed through the one-time link; only the token's SHA-256 hash is stored.
 */
export const channelEmailRecipient = pgTable(
	"channel_email_recipient",
	{
		recipientId: text("recipientId").notNull().primaryKey().$defaultFn(() => nanoid()),
		channelId: text("channelId").notNull().references(() => notificationChannel.channelId, { onDelete: "cascade" }),
		userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
		email: text("email").notNull(),
		tokenHash: text("tokenHash").unique(),
		tokenExpiresAt: text("tokenExpiresAt"),
		confirmedAt: text("confirmedAt"),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		uniqueIndex("channel_email_recipient_channel_email_uq").on(table.channelId, table.email),
		index("channel_email_recipient_user_idx").on(table.userId),
	],
);

export const notificationChannelRelations = relations(notificationChannel, ({ many, one }) => ({
	user: one(user, { fields: [notificationChannel.userId], references: [user.id] }),
	recipients: many(channelEmailRecipient),
}));

export const channelEmailRecipientRelations = relations(channelEmailRecipient, ({ one }) => ({
	channel: one(notificationChannel, {
		fields: [channelEmailRecipient.channelId],
		references: [notificationChannel.channelId],
	}),
}));

export type NotificationChannelRow = typeof notificationChannel.$inferSelect;
export type ChannelEmailRecipientRow = typeof channelEmailRecipient.$inferSelect;
