import { relations } from "drizzle-orm";
import { boolean, index, pgTable, text } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { user } from "./auth";

// ---------------------------------------------------------------------------
// Support requests.
//
// A user submits a one-way support message (category + free text) from the
// dashboard. The request is stored first, so it is never lost when the email
// cannot be delivered. `planId` and `isPriority` come from an earlier version
// and no longer mean anything.
// ---------------------------------------------------------------------------

/**
 * Support request — one row per submitted message. User-scoped; `deliveredAt`
 * is stamped only when the outbound email to the operator inbox succeeds.
 */
export const supportRequest = pgTable(
	"support_request",
	{
		supportRequestId: text("supportRequestId")
			.notNull()
			.primaryKey()
			.$defaultFn(() => nanoid()),
		userId: text("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		// technical | account | other (validated by apiCreateSupportRequest); older rows may say billing.
		category: text("category").notNull(),
		message: text("message").notNull(),
		planId: text("planId").notNull(),
		isPriority: boolean("isPriority").notNull().default(false),
		// Set when the email to the operator inbox is delivered; NULL = pending.
		deliveredAt: text("deliveredAt"),
		createdAt: text("createdAt")
			.notNull()
			.$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		index("support_request_user_idx").on(table.userId),
		index("support_request_created_idx").on(table.createdAt),
	],
);

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------

export const supportRequestRelations = relations(supportRequest, ({ one }) => ({
	user: one(user, {
		fields: [supportRequest.userId],
		references: [user.id],
	}),
}));

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type SupportRequest = typeof supportRequest.$inferSelect;
export type NewSupportRequest = typeof supportRequest.$inferInsert;
