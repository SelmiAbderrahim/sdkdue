// ---------------------------------------------------------------------------
// `make policy-rules-check` and `make policy-rules-apply` (thin wrapper,
// coverage-excluded). Reads the rule file from standard input, so the file of the
// working tree is used without rebuilding the image.
// ---------------------------------------------------------------------------
import { text } from "node:stream/consumers";
import { closeDb } from "@sdkdue/db";
import { applyPolicyRules, describeChange, parsePolicyRules, planPolicyRules, PolicyFileError } from "./services/policy/policy-file";
import { previewPolicyChanges } from "./services/policy/policy-preview";
import { currentRules } from "./services/policy/policy-service";

async function main(command: string | undefined): Promise<void> {
	if (command !== "check" && command !== "apply") throw new PolicyFileError("Usage: policy-rules <check|apply> < policy-rules.json");
	const file = parsePolicyRules(await text(process.stdin));
	console.info(`[policy] The file is valid: ${file.length} rules.`);
	if (command === "apply") {
		const applied = await applyPolicyRules(file);
		for (const change of applied) console.info(`[policy] ${describeChange(change)}`);
		console.info(applied.length ? `[policy] Applied ${applied.length} changes.` : "[policy] The table already matches the file. Nothing changed.");
		return;
	}
	const current = await currentRules();
	const changes = planPolicyRules(current, file);
	if (!changes.length) {
		console.info("[policy] The table already matches the file.");
		return;
	}
	for (const change of changes) console.info(`[policy] ${describeChange(change)}`);
	const preview = await previewPolicyChanges(current, changes);
	console.info(`[policy] ${preview.changed} of ${preview.targets} targets would change status.`);
	for (const { from, to, count } of preview.transitions) console.info(`[policy]   ${from} -> ${to}: ${count}`);
	console.info("[policy] Nothing was written. Run `make policy-rules-apply` to apply.");
}

main(process.argv[2])
	.catch((error: unknown) => {
		console.error(error instanceof PolicyFileError ? `[policy] ${error.message.replaceAll("\n", "\n[policy] ")}` : error);
		process.exitCode = 1;
	})
	.finally(() => closeDb());
