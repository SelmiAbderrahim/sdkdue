import { describe, expect, it } from "vitest";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";

useCleanDatabase();

describe("policy.public.rules", () => {
	it("answers without a session, with exactly the public fields and no retired rule", async () => {
		await createTestPolicyRule({ createdBy: "root@sdkdue.test" });
		await createTestPolicyRule({ cycle: "2027", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, extensionUntil: null });
		await createTestPolicyRule({ cycle: "2025", state: "retired" });
		const rules = await publicCaller().policy.public.rules();
		expect(rules.map((row) => [row.cycle, row.state])).toEqual([["2027", "provisional"], ["2026", "published"]]);
		for (const row of rules) expect(Object.keys(row).sort()).toEqual(["checkedAt", "cycle", "effectiveDate", "existingMinApi", "extensionUntil", "formFactor", "newUpdateMinApi", "note", "sourceUrl", "state"]);
		expect(JSON.stringify(rules)).not.toContain("root@");
	});

	it("gives signed-in accounts the id and version as well", async () => {
		const { policyRuleId } = await createTestPolicyRule();
		const [row] = await authedCaller(await createTestUser()).policy.rules();
		expect(row).toMatchObject({ policyRuleId, version: 1 });
		expect(row).not.toHaveProperty("createdBy");
		await expect(publicCaller().policy.rules()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});
});
