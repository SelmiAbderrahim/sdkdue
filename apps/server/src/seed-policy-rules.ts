// ---------------------------------------------------------------------------
// Policy-rule seed runner (thin wrapper, coverage-excluded). Run by `make
// migrate` and by the Docker entrypoint once the schema is applied.
// ---------------------------------------------------------------------------
import { closeDb, db } from "@sdkdue/db";
import { bundledPolicyRules, planPolicyRules } from "./services/policy/policy-file";
import { ensurePolicyRules } from "./services/policy/policy-seed";
import { currentRules } from "./services/policy/policy-service";

async function main(): Promise<void> {
	console.info(`[policy] ${await ensurePolicyRules(db)} policy rules added.`);
	const pending = planPolicyRules(await currentRules(), bundledPolicyRules()).length;
	if (pending) console.warn(`[policy] The rule table differs from the rule file (${pending} changes). See them with make policy-rules-check, apply them with make policy-rules-apply.`);
	await closeDb();
}

main().catch((error: unknown) => {
	console.error("[policy] Failed:", error);
	process.exit(1);
});
