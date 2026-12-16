import { index, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";

// ---------------------------------------------------------------------------
// Visit counters of an earlier version.
//
// Not used by this version. The tables stay because a server start syncs the
// database to this schema: removing one would delete its rows.
// ---------------------------------------------------------------------------

/** One row per visit, written once and updated at most once (first CTA click). */
export const visitorSession = pgTable(
	"visitor_session",
	{
		sessionId: text("sessionId").primaryKey(),
		startedAt: text("startedAt").notNull(),
		// UTC day of startedAt: the day this visit is counted on.
		day: text("day").notNull(),
		country: text("country").notNull().default(""),
		source: text("source").notNull().default(""),
		medium: text("medium").notNull().default(""),
		campaign: text("campaign").notNull().default(""),
		content: text("content").notNull().default(""),
		referrer: text("referrer").notNull().default(""),
		landingPath: text("landingPath").notNull(),
		clickedAt: text("clickedAt"),
	},
	(table) => [index("visitor_session_started_idx").on(table.startedAt)],
);

/**
 * Rollup grains of `visitor_day`. Each event increments one row per grain, in the
 * same upsert, so every read touches only the rows of the grain it needs:
 * `total` (day), `tagged` (day, visits carrying a campaign), `country` (day,
 * country), `source` (day, source) and `campaign` (day, source, medium,
 * campaign, content; tagged traffic only). Unused key columns are `''`.
 */
export const VISITOR_DAY_KINDS = ["total", "tagged", "country", "source", "campaign"] as const;
export type VisitorDayKind = (typeof VISITOR_DAY_KINDS)[number];

/** Additive daily rollup, one row per grain and key. Empty strings, never NULL, so the key is unique. */
export const visitorDay = pgTable(
	"visitor_day",
	{
		id: text("id").primaryKey().$defaultFn(() => nanoid()),
		kind: text("kind").$type<VisitorDayKind>().notNull(),
		day: text("day").notNull(),
		country: text("country").notNull().default(""),
		source: text("source").notNull().default(""),
		medium: text("medium").notNull().default(""),
		campaign: text("campaign").notNull().default(""),
		content: text("content").notNull().default(""),
		visits: integer("visits").notNull().default(0),
		pageviews: integer("pageviews").notNull().default(0),
		clicks: integer("clicks").notNull().default(0),
		clickVisits: integer("clickVisits").notNull().default(0),
	},
	(table) => [
		// `kind` leads so each grain's day range is one contiguous index range.
		uniqueIndex("visitor_day_key").on(table.kind, table.day, table.country, table.source, table.medium, table.campaign, table.content),
		// Covering read index: the summary's total/tagged/country/source aggregates
		// are index-only scans over one grain's day range (counters in the key,
		// since INCLUDE is not expressible in the schema builder).
		index("visitor_day_read_idx").on(table.kind, table.day, table.country, table.source, table.visits, table.pageviews, table.clicks, table.clickVisits),
	],
);

export type VisitorSessionRow = typeof visitorSession.$inferSelect;
export type VisitorDayRow = typeof visitorDay.$inferSelect;
