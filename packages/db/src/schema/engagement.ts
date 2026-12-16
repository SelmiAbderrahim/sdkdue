import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Per-account product preferences that are not part of authentication. One row
 * per account, created on demand; a missing row means "defaults".
 *
 * Every read and write is keyed by the signed-in `userId` (never a client value).
 */
export const accountPreference = pgTable("account_preference", {
	userId: text("userId")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	// ISO time the inline setup checklist was dismissed; null = still shown until complete.
	setupChecklistDismissedAt: text("setupChecklistDismissedAt"),
	// Language for account email, from the app's language choice (en, ar, fr, de, es).
	locale: text("locale"),
	// The "Guide me" button (Preferences → "Show the Guide me button"); shown unless switched off.
	guideLauncher: boolean("guideLauncher").notNull().default(true),
	// Live guides finished at least once (closed ids from `@sdkdue/db/guide-ids`). Append-only, so two devices never
	// undo each other; ids that no longer exist are dropped when read.
	guidesCompleted: text("guidesCompleted").array().notNull().default([]),
	// Setup checklist steps seen complete at least once (closed ids). Append-only: a step never goes back when a
	// listing is archived or removed or the plan changes; unknown ids are dropped when read.
	setupStepsDone: text("setupStepsDone").array().notNull().default([]),
	createdAt: timestamp("createdAt").notNull().defaultNow(),
	updatedAt: timestamp("updatedAt").notNull().defaultNow(),
});

export type AccountPreferenceRow = typeof accountPreference.$inferSelect;
