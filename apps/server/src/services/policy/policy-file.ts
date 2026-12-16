/**
 * The reviewed rule file (`apps/server/policy-rules.json`) and the one way to
 * change the rule table. The file holds every rule in force. `planPolicyRules`
 * compares it with the table; `applyPolicyRules` writes the difference in one
 * transaction: an edit inserts the next version and retires the previous row, a
 * rule that left the file gets a closing retired version. Rows are never deleted,
 * so a status, reminder or export that names an older version stays traceable.
 */
import { readFileSync } from "node:fs";
import { db, type Database, type DbTransaction, policyRule, type PolicyRuleEntry, type PolicyRuleRow, policyRulesFile } from "@sdkdue/db";
import { and, eq, max, sql } from "drizzle-orm";
import { getTranslator } from "../../lib/i18n";
import { currentRules } from "./policy-service";

/** A file that cannot be used; `message` names every problem, one per line. */
export class PolicyFileError extends Error {}

const BUNDLED_FILE = new URL("../../../policy-rules.json", import.meta.url);
/** The rule file of this build. */
export const bundledPolicyRules = (): PolicyRuleEntry[] => parsePolicyRules(readFileSync(BUNDLED_FILE, "utf8"));

export function parsePolicyRules(text: string): PolicyRuleEntry[] {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		throw new PolicyFileError("The file is not valid JSON.");
	}
	const result = policyRulesFile.safeParse(value);
	if (result.success) return result.data;
	const t = getTranslator("en");
	throw new PolicyFileError(
		result.error.issues
			.map(({ path: [index, ...field], message }) => {
				const rule = (Array.isArray(value) && typeof index === "number" ? value[index] : null) as { cycle?: unknown; formFactor?: unknown } | null;
				const name = rule ? `Rule ${Number(index) + 1} (${String(rule.cycle)} ${String(rule.formFactor)})` : "File";
				return `${[name, ...field].join(", ")}: ${t(message)}`;
			})
			.join("\n"),
	);
}

const RULE_FIELDS = ["state", "newUpdateMinApi", "existingMinApi", "effectiveDate", "extensionUntil", "sourceUrl", "checkedAt", "note"] as const satisfies readonly (keyof PolicyRuleEntry & keyof PolicyRuleRow)[];

export type PolicyRuleChange =
	| { kind: "create"; next: PolicyRuleEntry }
	| { kind: "update"; current: PolicyRuleRow; next: PolicyRuleEntry }
	| { kind: "retire"; current: PolicyRuleRow };

const changedFields = (current: PolicyRuleRow, next: PolicyRuleEntry) => RULE_FIELDS.filter((field) => current[field] !== next[field]);
const ruleKey = (rule: { cycle: string; formFactor: string }) => `${rule.cycle} ${rule.formFactor}`;

/** What turns the rules in force into the file's. A rule is recognised by its cycle and form factor, then by its date. */
export function planPolicyRules(current: readonly PolicyRuleRow[], file: readonly PolicyRuleEntry[]): PolicyRuleChange[] {
	const changes: PolicyRuleChange[] = [];
	for (const key of [...new Set([...file, ...current].map(ruleKey))]) {
		const rows = current.filter((row) => ruleKey(row) === key);
		const entries = file.filter((entry) => ruleKey(entry) === key);
		const moved: PolicyRuleEntry[] = [];
		for (const next of entries) {
			const index = rows.findIndex((row) => row.effectiveDate === next.effectiveDate);
			if (index < 0) moved.push(next);
			else {
				const [row] = rows.splice(index, 1);
				if (changedFields(row!, next).length) changes.push({ kind: "update", current: row!, next });
			}
		}
		for (const next of moved) {
			const row = rows.shift();
			changes.push(row ? { kind: "update", current: row, next } : { kind: "create", next });
		}
		for (const row of rows) changes.push({ kind: "retire", current: row });
	}
	return changes;
}

/** One line per change, for the person who runs the command. */
export function describeChange(change: PolicyRuleChange): string {
	const show = (value: unknown) => (value === null ? "none" : String(value));
	if (change.kind === "create") return `add     ${ruleKey(change.next)}: ${RULE_FIELDS.map((field) => `${field} ${show(change.next[field])}`).join(", ")}`;
	const name = `${ruleKey(change.current)} (version ${change.current.version})`;
	if (change.kind === "retire") return `retire  ${name}`;
	return `change  ${name}: ${changedFields(change.current, change.next).map((field) => `${field} ${show(change.current[field])} -> ${show(change.next[field])}`).join(", ")}`;
}

/** The version the next row of (cycle, form factor) gets. */
async function nextVersion(tx: DbTransaction, { cycle, formFactor }: Pick<PolicyRuleRow, "cycle" | "formFactor">): Promise<number> {
	const [latest] = await tx
		.select({ value: max(policyRule.version) })
		.from(policyRule)
		.where(and(eq(policyRule.cycle, cycle), eq(policyRule.formFactor, formFactor)));
	return (latest!.value ?? 0) + 1;
}

/**
 * Brings the table level with the file and returns what changed; a second run changes nothing. The table lock makes
 * two runs follow each other while readers go on. Nothing is sent: the next reminder run reads the new rules.
 */
export function applyPolicyRules(file: readonly PolicyRuleEntry[], database: Database = db): Promise<PolicyRuleChange[]> {
	return database.transaction(async (tx) => {
		await tx.execute(sql`lock table ${policyRule} in share row exclusive mode`);
		const changes = planPolicyRules(await currentRules(tx), file);
		for (const change of changes) {
			if (change.kind !== "create") {
				await tx.update(policyRule).set({ state: "retired", updatedAt: new Date().toISOString() }).where(eq(policyRule.policyRuleId, change.current.policyRuleId));
			}
			const { cycle, formFactor } = change.kind === "create" ? change.next : change.current;
			const source = change.kind === "retire" ? change.current : change.next;
			const fields = Object.fromEntries(RULE_FIELDS.map((field) => [field, source[field]])) as Pick<PolicyRuleEntry, (typeof RULE_FIELDS)[number]>;
			await tx.insert(policyRule).values({ ...fields, state: change.kind === "retire" ? "retired" : change.next.state, cycle, formFactor, version: await nextVersion(tx, { cycle, formFactor }) });
		}
		return changes;
	});
}
