/**
 * Reading the policy rules. Nothing here writes: rules come from the reviewed
 * data file (`apps/server/policy-rules.json`) through `make policy-rules-apply`
 * (`policy-file.ts`), and no procedure changes them.
 */
import { db, type DbExecutor, policyRule, type PolicyRuleRow } from "@sdkdue/db";
import { asc, desc, ne } from "drizzle-orm";

const order = [desc(policyRule.cycle), asc(policyRule.formFactor), desc(policyRule.version)];

/** Published and provisional rules: what statuses are computed from. */
export function currentRules(executor: DbExecutor = db): Promise<PolicyRuleRow[]> {
	return executor.select().from(policyRule).where(ne(policyRule.state, "retired")).orderBy(...order);
}

/** The fields the public site may show, listed by hand. */
export function toPublicRule(row: PolicyRuleRow) {
	return {
		cycle: row.cycle,
		formFactor: row.formFactor,
		newUpdateMinApi: row.newUpdateMinApi,
		existingMinApi: row.existingMinApi,
		effectiveDate: row.effectiveDate,
		extensionUntil: row.extensionUntil,
		state: row.state,
		sourceUrl: row.sourceUrl,
		checkedAt: row.checkedAt,
		note: row.note,
	};
}

/** What a signed-in account sees: the public fields, plus the id and version statuses refer to. */
export const toRule = (row: PolicyRuleRow) => ({ policyRuleId: row.policyRuleId, version: row.version, ...toPublicRule(row) });
