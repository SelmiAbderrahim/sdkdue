import { boolean, index, integer, jsonb, pgEnum, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { user } from "./auth";
import { notificationChannel } from "./channels";
import { DEFAULT_OVERDUE_REMINDER_DAYS, DEFAULT_REMINDER_STAGES, REGISTER_FORMATS, REMINDER_LOG_STATUSES } from "./listing-constants";
import { listingTarget } from "./listings";
import { policyRule } from "./policy-rules";

// ---------------------------------------------------------------------------
// Reminder settings, the reminder log and the register export history.
// ---------------------------------------------------------------------------

export const reminderLogStatus = pgEnum("reminder_log_status", REMINDER_LOG_STATUSES);
export const registerFormat = pgEnum("register_format", REGISTER_FORMATS);

/** One per account; a missing row means the defaults. */
export const reminderPlan = pgTable(
	"reminder_plan",
	{
		reminderPlanId: text("reminderPlanId").notNull().primaryKey().$defaultFn(() => nanoid()),
		userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
		/** Days before the governing date, largest first. */
		stagesDays: integer("stagesDays").array().notNull().default([...DEFAULT_REMINDER_STAGES]),
		enabled: boolean("enabled").notNull().default(true),
		includeOwnerEmail: boolean("includeOwnerEmail").notNull().default(false),
		/** Days between after-date reminders of an overdue target; 0 = none after the date. */
		overdueEveryDays: integer("overdueEveryDays").notNull().default(DEFAULT_OVERDUE_REMINDER_DAYS),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [uniqueIndex("reminder_plan_user_uq").on(table.userId)],
);

/** One row per target, rule version, stage and destination: the idempotency key of a send. */
export const reminderLog = pgTable(
	"reminder_log",
	{
		reminderLogId: text("reminderLogId").notNull().primaryKey().$defaultFn(() => nanoid()),
		userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
		listingTargetId: text("listingTargetId").notNull().references(() => listingTarget.listingTargetId, { onDelete: "cascade" }),
		policyRuleId: text("policyRuleId").notNull().references(() => policyRule.policyRuleId, { onDelete: "restrict" }),
		stageDays: integer("stageDays").notNull(),
		/** Null = the account's own email address (and, with it, the listing owner's confirmed address). */
		channelId: text("channelId").references(() => notificationChannel.channelId, { onDelete: "cascade" }),
		/**
		 * The rule's cycle and the date the stage counts back from. Editing a rule creates a new rule id, so a
		 * stage is "the same" when the cycle and the date match, whatever the rule id (second unique key below).
		 */
		ruleCycle: text("ruleCycle"),
		governingDate: text("governingDate"),
		status: reminderLogStatus("status").notNull().default("pending"),
		/**
		 * A claimed send whose worker died may be retried after this time; for a failed send, the time the next
		 * attempt may start (back-off).
		 */
		leaseUntil: text("leaseUntil"),
		/** Claims so far, including the first. A failed send is given up after `REMINDER_MAX_ATTEMPTS`. */
		attempts: integer("attempts").notNull().default(0),
		error: text("error"),
		sentAt: text("sentAt"),
		/**
		 * The listing owner's copy of an account-address row: null when no confirmed owner address was due,
		 * otherwise its own pending / sent / failed state, retried with the row.
		 */
		ownerStatus: reminderLogStatus("ownerStatus"),
		ownerSentAt: text("ownerSentAt"),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		unique("reminder_log_target_rule_stage_channel_uq").on(table.listingTargetId, table.policyRuleId, table.stageDays, table.channelId).nullsNotDistinct(),
		unique("reminder_log_target_cycle_date_stage_channel_uq")
			.on(table.listingTargetId, table.ruleCycle, table.governingDate, table.stageDays, table.channelId)
			.nullsNotDistinct(),
		index("reminder_log_user_date_idx").on(table.userId, table.governingDate),
		index("reminder_log_user_idx").on(table.userId, table.createdAt),
		index("reminder_log_status_idx").on(table.status, table.leaseUntil),
		index("reminder_log_rule_idx").on(table.policyRuleId),
		index("reminder_log_channel_idx").on(table.channelId),
	],
);

/**
 * A listing owner's address that may receive reminders about the listings they own (double opt-in, like an extra
 * email recipient). Only the token's SHA-256 hash is stored; the address receives nothing until `confirmedAt`.
 */
export const ownerEmail = pgTable(
	"owner_email",
	{
		ownerEmailId: text("ownerEmailId").notNull().primaryKey().$defaultFn(() => nanoid()),
		userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
		/** Lower case. */
		email: text("email").notNull(),
		tokenHash: text("tokenHash").unique(),
		tokenExpiresAt: text("tokenExpiresAt"),
		requestedAt: text("requestedAt"),
		confirmedAt: text("confirmedAt"),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [uniqueIndex("owner_email_user_email_uq").on(table.userId, table.email)],
);

export const registerExport = pgTable(
	"register_export",
	{
		registerExportId: text("registerExportId").notNull().primaryKey().$defaultFn(() => nanoid()),
		userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
		format: registerFormat("format").notNull(),
		filters: jsonb("filters").$type<Record<string, unknown>>().notNull().default({}),
		rowCount: integer("rowCount").notNull(),
		/** The rule set the export was computed from, as text, for example `2026 v1`. */
		ruleVersion: text("ruleVersion").notNull(),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [index("register_export_user_idx").on(table.userId, table.createdAt)],
);

export type ReminderPlanRow = typeof reminderPlan.$inferSelect;
export type ReminderLogRow = typeof reminderLog.$inferSelect;
export type RegisterExportRow = typeof registerExport.$inferSelect;
export type OwnerEmailRow = typeof ownerEmail.$inferSelect;
