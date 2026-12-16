import { describe, expect, it } from "vitest";

import { adviceKey, daysKey, overdueHelpKey } from "./deadline-text";

describe("daysKey", () => {
	it("says nothing without a date", () => {
		expect(daysKey(null)).toBeNull();
		expect(daysKey(undefined)).toBeNull();
	});
	it("counts remaining days, today and days past", () => {
		expect(daysKey(12)).toEqual({ key: "deadline.daysLeft", count: 12 });
		expect(daysKey(0)).toEqual({ key: "deadline.today" });
		expect(daysKey(-3)).toEqual({ key: "deadline.daysPast", count: 3 });
	});
});

// The end date comes from a fixture rule; the three days are around it.
const END = "2027-05-01";
const window = { from: "2027-02-10", until: END };
const overdue = { status: "overdue", reason: "below_existing_minimum" } as const;

describe("adviceKey", () => {
	it("offers an extension for an overdue target only while the rule's window is open (one date rule)", () => {
		expect(adviceKey(overdue, window, "2027-04-30")).toEqual({ key: "deadline.nextStepOverdue.open" });
		expect(adviceKey(overdue, window, END)).toEqual({ key: "deadline.nextStepOverdue.closed", until: END });
		expect(adviceKey(overdue, window, "2027-05-02")).toEqual({ key: "deadline.nextStepOverdue.closed", until: END });
		expect(adviceKey(overdue, { until: null }, "2099-01-01")).toEqual({ key: "deadline.nextStepOverdue.open" });
	});
	it("makes no extension offer while the rules load or without a window", () => {
		expect(adviceKey(overdue, undefined, "2027-04-30")).toEqual({ key: "deadline.nextStep.overdue" });
		expect(adviceKey(overdue, null, "2027-04-30")).toEqual({ key: "deadline.nextStep.overdue" });
	});
	it.each(["target_unknown", "no_target", "exemption_unconfirmed", "extension_unconfirmed", "extension_out_of_range", "no_rule"] as const)(
		"gives unverified advice that matches the reason %s",
		(reason) => {
			expect(adviceKey({ status: "unverified", reason }, window, "2027-04-30")).toEqual({ key: `deadline.nextStepUnverified.${reason}` });
		},
	);
	it("keeps the status sentence for every other status", () => {
		expect(adviceKey({ status: "due", reason: "below_upcoming_minimum" }, window, "2027-01-01")).toEqual({ key: "deadline.nextStep.due" });
		expect(adviceKey({ status: "compliant", reason: "meets_all_rules" }, undefined, "2027-01-01")).toEqual({ key: "deadline.nextStep.compliant" });
	});
});

describe("overdueHelpKey", () => {
	const rules = [{ state: "published", extensionUntil: END }, { state: "published", extensionUntil: "2027-03-01" }, { state: "provisional", extensionUntil: null }];
	it("offers an extension while at least one published rule's window is open, and gives the latest end date after", () => {
		expect(overdueHelpKey(rules, "2027-04-30")).toEqual({ key: "deadline.nextStepOverdue.helpOpen" });
		expect(overdueHelpKey(rules, END)).toEqual({ key: "deadline.nextStepOverdue.helpClosed", until: END });
		expect(overdueHelpKey(rules, "2027-05-02")).toEqual({ key: "deadline.nextStepOverdue.helpClosed", until: END });
	});
	it("treats a published rule without an end as open, and says nothing of extensions without published rules", () => {
		expect(overdueHelpKey([...rules, { state: "published", extensionUntil: null }], "2099-01-01")).toEqual({ key: "deadline.nextStepOverdue.helpOpen" });
		expect(overdueHelpKey(undefined, "2027-01-01")).toEqual({ key: "deadline.nextStep.overdue" });
		expect(overdueHelpKey([{ state: "provisional", extensionUntil: null }], "2027-01-01")).toEqual({ key: "deadline.nextStep.overdue" });
	});
});
