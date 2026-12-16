import { type Database, policyRule, type PolicyRuleEntry } from "@sdkdue/db";
import { bundledPolicyRules } from "./policy-file";

/**
 * Inserts the file's rules for every (cycle, form factor) the table has never
 * held. Any existing row, retired ones included, means an earlier run already
 * decided, so it is left to `make policy-rules-apply`. Safe to run on every start
 * and by two servers at once (unique on cycle, form factor and version).
 */
export async function ensurePolicyRules(db: Database, file: readonly PolicyRuleEntry[] = bundledPolicyRules()): Promise<number> {
	const held = await db.selectDistinct({ cycle: policyRule.cycle, formFactor: policyRule.formFactor }).from(policyRule);
	const versions = new Map<string, number>();
	const missing = file
		.filter((rule) => !held.some((row) => row.cycle === rule.cycle && row.formFactor === rule.formFactor))
		.map((rule) => {
			const key = `${rule.cycle} ${rule.formFactor}`;
			const version = (versions.get(key) ?? 0) + 1;
			versions.set(key, version);
			return { ...rule, version };
		});
	if (!missing.length) return 0;
	const inserted = await db.insert(policyRule).values(missing).onConflictDoNothing().returning({ id: policyRule.policyRuleId });
	return inserted.length;
}
