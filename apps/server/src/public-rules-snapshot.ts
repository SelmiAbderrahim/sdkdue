// ---------------------------------------------------------------------------
// Public rule snapshot (thin wrapper, coverage-excluded). `make rules-snapshot`
// runs it and writes its stdout to apps/web/src/lib/public-rules/snapshot.json,
// which the prerender embeds: exactly what `policy.public.rules` returns at that
// moment, so the public pages are built from the rule table, never from copy.
// Prints JSON only; diagnostics go to stderr.
// ---------------------------------------------------------------------------

import { closeDb } from "@sdkdue/db";
import { currentRules, toPublicRule } from "./services/policy/policy-service";

currentRules()
	.then(async (rows) => {
		const rules = rows.map(toPublicRule);
		process.stdout.write(`${JSON.stringify({ takenAt: new Date().toISOString().slice(0, 10), rules }, null, "\t")}\n`);
		console.error(`[rules-snapshot] ${rules.length} rules`);
		await closeDb();
	})
	.catch((error: unknown) => {
		console.error("[rules-snapshot] Failed:", error instanceof Error ? error.name : "error");
		process.exit(1);
	});
