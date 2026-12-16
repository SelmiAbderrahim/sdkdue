import { describe, expect, it } from "vitest";
import { policyRulesFile } from "./validation-policy";

const rule = { cycle: "2030", formFactor: "xr", state: "published", newUpdateMinApi: 41, existingMinApi: 40, effectiveDate: "2030-01-31", extensionUntil: null, sourceUrl: "https://example.com/rules", checkedAt: "2029-12-01", note: null };
const open = { ...rule, state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null };
const paths = (value: unknown) => policyRulesFile.safeParse(value).error?.issues.map((issue) => issue.path.join(".")) ?? [];

describe("policyRulesFile", () => {
	it("takes published rules with levels and a date, and provisional ones without", () => {
		expect(policyRulesFile.parse([rule, { ...open, formFactor: "wear_os" }])).toHaveLength(2);
	});

	it("refuses an empty file, an unknown field and a rule that contradicts itself", () => {
		expect(paths([])).toEqual([""]);
		expect(paths([{ ...rule, version: 2 }])).toEqual(["0"]);
		expect(paths([rule, { ...open, formFactor: "wear_os", state: "published" }])).toEqual(["1.newUpdateMinApi", "1.existingMinApi", "1.effectiveDate"]);
		expect(paths([{ ...rule, existingMinApi: 42 }])).toEqual(["0.existingMinApi"]);
		expect(paths([{ ...rule, extensionUntil: "2030-01-01" }])).toEqual(["0.extensionUntil"]);
		expect(paths([{ ...rule, sourceUrl: "http://example.com" }])).toEqual(["0.sourceUrl"]);
		expect(paths([{ ...rule, state: "retired" }])).toEqual(["0.state"]);
	});

	it("allows a second rule of one cycle and form factor only with its own date, never beside a provisional one", () => {
		expect(paths([rule, { ...rule, effectiveDate: "2030-06-30" }])).toEqual([]);
		expect(paths([rule, { ...rule, newUpdateMinApi: 42 }])).toEqual(["1"]);
		expect(paths([rule, open])).toEqual(["1"]);
		expect(paths([open, rule])).toEqual(["1"]);
	});
});
