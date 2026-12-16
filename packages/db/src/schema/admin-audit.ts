import { index, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";

// ---------------------------------------------------------------------------
// Operator actions of an earlier version. No foreign key to `user`, so a row
// stays when an account is deleted.
//
// Not used by this version. The tables stay because a server start syncs the
// database to this schema: removing one would delete its rows.
// ---------------------------------------------------------------------------

/** Every action the log can hold. */
export const ADMIN_AUDIT_ACTIONS = [
	"policy.rule.created",
	"policy.rule.updated",
	"policy.rule.checked",
	"policy.rule.retired",
	"baseline.queue.viewed",
	"baseline.request.viewed",
	"baseline.started",
	"baseline.verified",
	"baseline.noted",
	"user.role.changed",
	"user.banned",
	"user.unbanned",
	"user.deleted",
	"subscription.canceled",
	"order.refunded",
	"invitation.created",
	"invitation.revoked",
] as const;
export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number];

/** What an action was about. */
export const ADMIN_AUDIT_TARGETS = ["policy_rule", "baseline", "user", "subscription", "order", "invitation"] as const;
export type AdminAuditTarget = (typeof ADMIN_AUDIT_TARGETS)[number];

/** Ids, counts, enums and dates only: never a customer's free text, an email or a token. */
export type AdminAuditDetail = Record<string, string | number | boolean | null | readonly string[]>;

export const adminAuditLog = pgTable(
	"admin_audit_log",
	{
		auditId: text("auditId").notNull().primaryKey().$defaultFn(() => nanoid()),
		/** The superadmin who acted (no foreign key: the row outlives the account). */
		adminUserId: text("adminUserId").notNull(),
		adminEmail: text("adminEmail").notNull(),
		action: text("action").$type<AdminAuditAction>().notNull(),
		targetType: text("targetType").$type<AdminAuditTarget>().notNull(),
		targetId: text("targetId"),
		/** The customer account the action touched or read, when there is one. */
		subjectUserId: text("subjectUserId"),
		detail: jsonb("detail").$type<AdminAuditDetail>(),
		at: text("at").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [index("admin_audit_log_at_idx").on(table.at, table.auditId), index("admin_audit_log_admin_idx").on(table.adminUserId, table.at)],
);
export type AdminAuditRow = typeof adminAuditLog.$inferSelect;
