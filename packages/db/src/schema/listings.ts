import { relations } from "drizzle-orm";
import { boolean, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { user } from "./auth";
import { BASELINE_STATUSES, EVENT_ACTORS, EVIDENCE_KINDS, EXTENSION_STATES, LISTING_EVENT_TYPES, TARGET_SOURCES } from "./listing-constants";
import { formFactorEnum, policyRule } from "./policy-rules";

// ---------------------------------------------------------------------------
// The portfolio: Play listings, their form-factor targets, and the extension,
// evidence and audit rows below them. Every table carries its own `userId` so
// that each statement filters by the owner directly.
// ---------------------------------------------------------------------------

export const targetSource = pgEnum("target_source", TARGET_SOURCES);
export const extensionState = pgEnum("extension_state", EXTENSION_STATES);
export const evidenceKind = pgEnum("evidence_kind", EVIDENCE_KINDS);
export const eventActor = pgEnum("event_actor", EVENT_ACTORS);
export const listingEventType = pgEnum("listing_event_type", LISTING_EVENT_TYPES);
export const baselineStatus = pgEnum("baseline_status", BASELINE_STATUSES);

const id = (name: string) => text(name).notNull().primaryKey().$defaultFn(() => nanoid());
const owner = () => text("userId").notNull().references(() => user.id, { onDelete: "cascade" });
const createdAt = () => text("createdAt").notNull().$defaultFn(() => new Date().toISOString());
const updatedAt = () => text("updatedAt").notNull().$defaultFn(() => new Date().toISOString());

/** A Play developer account, as a label the user manages. No credentials. */
export const developerAccount = pgTable(
	"developer_account",
	{
		developerAccountId: id("developerAccountId"),
		userId: owner(),
		label: text("label").notNull(),
		playDeveloperId: text("playDeveloperId"),
		note: text("note"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [uniqueIndex("developer_account_user_label_uq").on(table.userId, table.label)],
);

export const playListing = pgTable(
	"play_listing",
	{
		listingId: id("listingId"),
		userId: owner(),
		packageName: text("packageName").notNull(),
		title: text("title").notNull(),
		developerAccountId: text("developerAccountId"),
		clientName: text("clientName"),
		ownerName: text("ownerName"),
		ownerEmail: text("ownerEmail"),
		// An exemption counts only once someone has confirmed it.
		exempt: boolean("exempt").notNull().default(false),
		exemptReason: text("exemptReason"),
		exemptConfirmedBy: text("exemptConfirmedBy"),
		exemptConfirmedAt: text("exemptConfirmedAt"),
		// Whether the customer saw the policy warning in Play Console; null = not answered.
		policyWarningSeen: boolean("policyWarningSeen"),
		policyWarningConfirmedBy: text("policyWarningConfirmedBy"),
		policyWarningConfirmedAt: text("policyWarningConfirmedAt"),
		note: text("note"),
		archivedAt: text("archivedAt"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		// Named by hand: the generated name is longer than PostgreSQL's 63 characters.
		foreignKey({ name: "play_listing_developer_account_fk", columns: [table.developerAccountId], foreignColumns: [developerAccount.developerAccountId] }).onDelete("set null"),
		uniqueIndex("play_listing_user_package_uq").on(table.userId, table.packageName),
		// The portfolio list, and the count behind the plan limit.
		index("play_listing_user_archived_idx").on(table.userId, table.archivedAt),
		index("play_listing_developer_account_idx").on(table.developerAccountId),
	],
);

/** One form factor a listing ships on. */
export const listingTarget = pgTable(
	"listing_target",
	{
		listingTargetId: id("listingTargetId"),
		userId: owner(),
		listingId: text("listingId").notNull().references(() => playListing.listingId, { onDelete: "cascade" }),
		formFactor: formFactorEnum("formFactor").notNull(),
		targetSdk: integer("targetSdk"),
		versionCode: integer("versionCode"),
		versionName: text("versionName"),
		/** Date of the latest production bundle. */
		bundleDate: date("bundleDate", { mode: "string" }),
		source: targetSource("source").notNull().default("manual"),
		sourceUpdatedAt: text("sourceUpdatedAt"),
		baselineVerifiedAt: text("baselineVerifiedAt"),
		baselineVerifiedBy: text("baselineVerifiedBy"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("listing_target_listing_factor_uq").on(table.listingId, table.formFactor),
		index("listing_target_user_idx").on(table.userId),
		// The reminder scan: targets below a rule's level, per form factor.
		index("listing_target_factor_sdk_idx").on(table.formFactor, table.targetSdk),
	],
);

/** Extension history of a target. An approval counts only once it is confirmed. */
export const listingExtension = pgTable(
	"listing_extension",
	{
		extensionId: id("extensionId"),
		userId: owner(),
		listingTargetId: text("listingTargetId").notNull(),
		// Rule versions are never deleted, so this always resolves.
		policyRuleId: text("policyRuleId").notNull().references(() => policyRule.policyRuleId, { onDelete: "restrict" }),
		state: extensionState("state").notNull(),
		approvedUntil: date("approvedUntil", { mode: "string" }),
		confirmedBy: text("confirmedBy"),
		confirmedAt: text("confirmedAt"),
		note: text("note"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		foreignKey({ name: "listing_extension_target_fk", columns: [table.listingTargetId], foreignColumns: [listingTarget.listingTargetId] }).onDelete("cascade"),
		index("listing_extension_target_idx").on(table.listingTargetId),
		index("listing_extension_user_idx").on(table.userId),
		index("listing_extension_rule_idx").on(table.policyRuleId),
	],
);

/** Upgrade evidence: a link, a note or both. The server never opens the link. */
export const listingEvidence = pgTable(
	"listing_evidence",
	{
		evidenceId: id("evidenceId"),
		userId: owner(),
		listingId: text("listingId").notNull().references(() => playListing.listingId, { onDelete: "cascade" }),
		kind: evidenceKind("kind").notNull(),
		url: text("url"),
		note: text("note"),
		targetSdkClaimed: integer("targetSdkClaimed"),
		/** The form factor the evidence is about; null = the whole listing. */
		formFactor: formFactorEnum("formFactor"),
		recordedAt: text("recordedAt").notNull().$defaultFn(() => new Date().toISOString()),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		index("listing_evidence_listing_idx").on(table.listingId, table.recordedAt),
		index("listing_evidence_user_idx").on(table.userId),
	],
);

/** Audit trail. `before` and `after` hold only the fields that changed. */
export const listingEvent = pgTable(
	"listing_event",
	{
		eventId: id("eventId"),
		userId: owner(),
		listingId: text("listingId").notNull().references(() => playListing.listingId, { onDelete: "cascade" }),
		type: listingEventType("type").notNull(),
		actor: eventActor("actor").notNull(),
		before: jsonb("before").$type<Record<string, unknown>>(),
		after: jsonb("after").$type<Record<string, unknown>>(),
		at: text("at").notNull().$defaultFn(() => new Date().toISOString()),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		index("listing_event_listing_at_idx").on(table.listingId, table.at),
		index("listing_event_user_idx").on(table.userId),
	],
);

/** Not used by this version; kept because removing the table would delete its rows. */
export const baselineVerification = pgTable(
	"baseline_verification",
	{
		baselineId: id("baselineId"),
		userId: owner(),
		status: baselineStatus("status").notNull().default("pending"),
		requestedAt: text("requestedAt").notNull().$defaultFn(() => new Date().toISOString()),
		verifiedAt: text("verifiedAt"),
		verifiedBy: text("verifiedBy"),
		note: text("note"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [
		uniqueIndex("baseline_verification_user_uq").on(table.userId),
		index("baseline_verification_status_idx").on(table.status, table.requestedAt),
	],
);

export const playListingRelations = relations(playListing, ({ one, many }) => ({
	developerAccount: one(developerAccount, { fields: [playListing.developerAccountId], references: [developerAccount.developerAccountId] }),
	targets: many(listingTarget),
	evidence: many(listingEvidence),
}));

export const listingTargetRelations = relations(listingTarget, ({ one, many }) => ({
	listing: one(playListing, { fields: [listingTarget.listingId], references: [playListing.listingId] }),
	extensions: many(listingExtension),
}));

export const listingExtensionRelations = relations(listingExtension, ({ one }) => ({
	target: one(listingTarget, { fields: [listingExtension.listingTargetId], references: [listingTarget.listingTargetId] }),
	rule: one(policyRule, { fields: [listingExtension.policyRuleId], references: [policyRule.policyRuleId] }),
}));

export const listingEvidenceRelations = relations(listingEvidence, ({ one }) => ({
	listing: one(playListing, { fields: [listingEvidence.listingId], references: [playListing.listingId] }),
}));

export type DeveloperAccountRow = typeof developerAccount.$inferSelect;
export type PlayListingRow = typeof playListing.$inferSelect;
export type ListingTargetRow = typeof listingTarget.$inferSelect;
export type ListingExtensionRow = typeof listingExtension.$inferSelect;
export type ListingEvidenceRow = typeof listingEvidence.$inferSelect;
export type ListingEventRow = typeof listingEvent.$inferSelect;
export type BaselineVerificationRow = typeof baselineVerification.$inferSelect;
