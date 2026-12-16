import { date, index, integer, pgEnum, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { nanoid } from "nanoid";
import { FORM_FACTORS, POLICY_RULE_STATES } from "./listing-constants";

// ---------------------------------------------------------------------------
// Google Play target-API rules. Global data, not user data: everyone reads the
// same rows; only the reviewed rule file changes them.
//
// A row is one immutable version of a rule. An edit inserts the next version and
// retires the previous row, so a status, reminder or export that names a rule id
// can always be traced to the exact text it was computed from. Rows are never
// deleted.
// ---------------------------------------------------------------------------

export const formFactorEnum = pgEnum("form_factor", FORM_FACTORS);
export const policyRuleState = pgEnum("policy_rule_state", POLICY_RULE_STATES);

export const policyRule = pgTable(
	"policy_rule",
	{
		policyRuleId: text("policyRuleId").notNull().primaryKey().$defaultFn(() => nanoid()),
		/** The policy year, for example `2026`. */
		cycle: text("cycle").notNull(),
		formFactor: formFactorEnum("formFactor").notNull(),
		// Levels and date are null only on a provisional rule Google has not published yet.
		newUpdateMinApi: integer("newUpdateMinApi"),
		existingMinApi: integer("existingMinApi"),
		effectiveDate: date("effectiveDate", { mode: "string" }),
		extensionUntil: date("extensionUntil", { mode: "string" }),
		state: policyRuleState("state").notNull(),
		sourceUrl: text("sourceUrl").notNull(),
		/** The day a person or the seed read the source page. */
		checkedAt: date("checkedAt", { mode: "string" }).notNull(),
		note: text("note"),
		/** Counts up within (cycle, formFactor). */
		version: integer("version").notNull().default(1),
		/** Who wrote this version, from an earlier editor; null for the rule file. */
		createdBy: text("createdBy"),
		createdAt: text("createdAt").notNull().$defaultFn(() => new Date().toISOString()),
		updatedAt: text("updatedAt").notNull().$defaultFn(() => new Date().toISOString()),
	},
	(table) => [
		uniqueIndex("policy_rule_cycle_factor_version_uq").on(table.cycle, table.formFactor, table.version),
		index("policy_rule_state_idx").on(table.state),
	],
);

export type PolicyRuleRow = typeof policyRule.$inferSelect;
export type NewPolicyRuleRow = typeof policyRule.$inferInsert;
