// The deadline check's answers against the real engine and the build-time rule snapshot.
import { describe, expect, it } from "vitest";
import { FORM_FACTORS, type FormFactor } from "@sdkdue/db/listing-constants";

import { checkApp, parseApiLevel } from "./check";
import { SNAPSHOT_RULES, type PublicRule } from "./index";

const TODAY = "2026-12-13";
const rule = (formFactor: FormFactor) => SNAPSHOT_RULES.find((item) => item.formFactor === formFactor && item.state === "published")!;
const check = (formFactor: FormFactor, targetSdk: number | null, rules: readonly PublicRule[] = SNAPSHOT_RULES, today = TODAY) => checkApp({ formFactor, targetSdk }, rules, today);

describe("checkApp on the 2026 snapshot", () => {
	it("has a published rule for every form factor", () => {
		for (const formFactor of FORM_FACTORS) expect(rule(formFactor), formFactor).toBeTruthy();
	});

	describe.each(FORM_FACTORS.map((formFactor) => [formFactor] as const))("%s", (formFactor) => {
		const { newUpdateMinApi, existingMinApi, effectiveDate } = rule(formFactor) as PublicRule & { newUpdateMinApi: number; existingMinApi: number; effectiveDate: string };

		it("is overdue below what existing apps need, dated from the rule", () => {
			const result = check(formFactor, existingMinApi - 1);
			expect(result).toMatchObject({ status: "overdue", reason: "below_existing_minimum", newUpdateMinApi, existingMinApi, governingDate: effectiveDate });
			expect(result.days).toBeLessThan(0);
		});

		it("blocks updates between the two levels, when they differ", () => {
			if (existingMinApi === newUpdateMinApi) return;
			for (let level = existingMinApi; level < newUpdateMinApi; level++) {
				expect(check(formFactor, level)).toMatchObject({ status: "update_blocked", reason: "below_update_minimum", newUpdateMinApi, existingMinApi, governingDate: effectiveDate });
			}
		});

		it("is compliant at or above what new apps and updates need", () => {
			for (const level of [newUpdateMinApi, newUpdateMinApi + 1]) {
				expect(check(formFactor, level)).toMatchObject({ status: "compliant", reason: "meets_all_rules", newUpdateMinApi, existingMinApi, governingDate: null, days: null });
			}
		});

		it("is unverified without a level", () => {
			expect(check(formFactor, null)).toMatchObject({ status: "unverified", reason: "target_unknown" });
		});

		it("is due before the rule takes effect", () => {
			expect(check(formFactor, existingMinApi - 1, SNAPSHOT_RULES, "2026-08-01")).toMatchObject({ status: "due", reason: "below_upcoming_minimum", governingDate: effectiveDate, days: 30 });
		});

		it("is unverified with no rule at all", () => {
			expect(check(formFactor, 30, [])).toMatchObject({ status: "unverified", reason: "no_rule", newUpdateMinApi: null, existingMinApi: null, governingDate: null });
		});
	});

	it("shows the 2026 snapshot's levels for phones and tablets", () => {
		// The snapshot is the published table at build time; this pins the mapping, not copy.
		expect(check("phone_tablet", 34)).toMatchObject({ status: "overdue", days: -104 });
		expect(check("phone_tablet", 35).status).toBe("update_blocked");
		expect(check("phone_tablet", 36).status).toBe("compliant");
	});

	it("never makes a provisional rule overdue", () => {
		const provisional: PublicRule = { ...rule("phone_tablet"), cycle: "2027", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null };
		expect(check("phone_tablet", 1, [provisional])).toMatchObject({ status: "unverified", reason: "no_rule" });
		const withNext = check("phone_tablet", 36, [...SNAPSHOT_RULES, provisional]);
		expect(withNext).toMatchObject({ status: "compliant", next: { state: "provisional", cycle: "2027", newUpdateMinApi: null, effectiveDate: null } });
	});

	it("answers one form factor from its own rule only", () => {
		const phoneOnly = SNAPSHOT_RULES.filter((item) => item.formFactor === "phone_tablet");
		expect(check("wear_os", 30, phoneOnly)).toMatchObject({ status: "unverified", reason: "no_rule" });
	});
});

describe("parseApiLevel", () => {
	it("accepts whole numbers in range only", () => {
		expect(parseApiLevel("34")).toBe(34);
		expect(parseApiLevel(" 7 ")).toBe(7);
		for (const bad of ["", "0", "100", "3.5", "-1", "34a", "１２", "1e1"]) expect(parseApiLevel(bad), bad).toBeNull();
	});
});
