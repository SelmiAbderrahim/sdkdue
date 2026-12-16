import { describe, expect, it } from "vitest";
import {
	calendarDate,
	computeListingStatus,
	computeTargetStatus,
	daysBetween,
	extensionInRange,
	extensionWindow,
	extensionWindowOpen,
	isDateNotBegun,
	latestCalendarDate,
	listingStatusRank,
	listingView,
	statusRank,
	type StatusExtension,
	type StatusListing,
	type StatusReason,
	type StatusRule,
} from "./deadline-status";
import { DEADLINE_STATUSES, FORM_FACTORS, LISTING_STATUS_ORDER, type DeadlineStatus } from "./listing-constants";

const rule = (overrides: Partial<StatusRule> = {}): StatusRule => ({
	policyRuleId: "r26", version: 1, cycle: "2026", formFactor: "phone_tablet", state: "published",
	newUpdateMinApi: 36, existingMinApi: 35, effectiveDate: "2026-08-31", extensionUntil: null, ...overrides,
});
const r27 = (overrides: Partial<StatusRule> = {}) => rule({ policyRuleId: "r27", cycle: "2027", newUpdateMinApi: 37, existingMinApi: 36, effectiveDate: "2027-08-31", ...overrides });
const listing = (overrides: Partial<StatusListing> = {}): StatusListing => ({ exempt: false, exemptConfirmedBy: null, exemptConfirmedAt: null, ...overrides });
const extension = (overrides: Partial<StatusExtension> = {}): StatusExtension => ({
	cycle: "2026", state: "approved", approvedUntil: "2026-11-01", confirmedBy: "owner@example.com", confirmedAt: "2026-08-01T00:00:00.000Z", ...overrides,
});
const exempt = listing({ exempt: true, exemptConfirmedBy: "owner@example.com", exemptConfirmedAt: "2026-08-01T00:00:00.000Z" });

interface Case {
	name: string;
	today: string;
	sdk?: number | null;
	listing?: StatusListing;
	extensions?: StatusExtension[];
	rules?: StatusRule[];
	status: DeadlineStatus;
	reason: StatusReason;
	date?: string | null;
	days?: number | null;
	ruleId?: string | null;
}

const run = (item: Pick<Case, "today" | "sdk" | "listing" | "extensions" | "rules">) =>
	computeTargetStatus({
		target: { formFactor: "phone_tablet", targetSdk: item.sdk === undefined ? 34 : item.sdk },
		listing: item.listing ?? listing(),
		extensions: item.extensions ?? [],
		rules: item.rules ?? [rule()],
		today: item.today,
	});

const AFTER = "2026-12-12";
const CASES: Case[] = [
	// Exemption
	{ name: "confirmed exemption wins over everything", today: AFTER, sdk: 21, listing: exempt, status: "exempt", reason: "exemption_confirmed" },
	{ name: "confirmed exemption wins over an unknown target", today: AFTER, sdk: null, listing: exempt, status: "exempt", reason: "exemption_confirmed" },
	{ name: "confirmed exemption wins over an unconfirmed extension", today: AFTER, listing: exempt, extensions: [extension({ confirmedAt: null })], status: "exempt", reason: "exemption_confirmed" },
	{ name: "confirmed exemption needs no rule", today: AFTER, listing: exempt, rules: [], status: "exempt", reason: "exemption_confirmed", ruleId: null },
	{ name: "unconfirmed exemption is never favourable", today: AFTER, sdk: 36, listing: listing({ exempt: true }), status: "unverified", reason: "exemption_unconfirmed" },
	{ name: "exemption with a date but no person is unconfirmed", today: AFTER, listing: { ...exempt, exemptConfirmedBy: null }, status: "unverified", reason: "exemption_unconfirmed" },
	{ name: "exemption with a person but no date is unconfirmed", today: AFTER, listing: { ...exempt, exemptConfirmedAt: null }, status: "unverified", reason: "exemption_unconfirmed" },
	// Unverified
	{ name: "unknown target", today: AFTER, sdk: null, status: "unverified", reason: "target_unknown" },
	{ name: "unknown target wins over an unconfirmed extension", today: AFTER, sdk: null, extensions: [extension({ confirmedAt: null })], status: "unverified", reason: "target_unknown" },
	{ name: "unconfirmed approval hides neither way", today: "2026-10-01", extensions: [extension({ confirmedBy: null, confirmedAt: null })], status: "unverified", reason: "extension_unconfirmed" },
	{ name: "unconfirmed approval on a target that meets the rule", today: AFTER, sdk: 36, extensions: [extension({ confirmedAt: null })], status: "unverified", reason: "extension_unconfirmed" },
	{ name: "approval without an end date", today: "2026-10-01", extensions: [extension({ approvedUntil: null })], status: "unverified", reason: "extension_unconfirmed" },
	{ name: "approval past the rule's extension limit", today: "2026-10-01", rules: [rule({ extensionUntil: "2026-10-31" })], extensions: [extension()], status: "unverified", reason: "extension_out_of_range" },
	{ name: "approval ending before the rule's effective date", today: "2026-10-01", extensions: [extension({ approvedUntil: "2026-08-30" })], status: "unverified", reason: "extension_out_of_range" },
	{ name: "approval on the rule's extension limit", today: "2026-10-01", rules: [rule({ extensionUntil: "2026-11-01" })], extensions: [extension()], status: "extended", reason: "extension_running", date: "2026-11-01", days: 31 },
	{ name: "unconfirmed wins over out of range", today: "2026-10-01", rules: [rule({ extensionUntil: "2026-10-31" })], extensions: [extension(), extension({ approvedUntil: "2026-10-15", confirmedAt: null })], status: "unverified", reason: "extension_unconfirmed" },
	{ name: "no rule for the form factor", today: AFTER, sdk: 36, rules: [rule({ formFactor: "wear_os" })], status: "unverified", reason: "no_rule", ruleId: null },
	{ name: "no rules at all", today: AFTER, sdk: 36, rules: [], status: "unverified", reason: "no_rule", ruleId: null },
	{ name: "a retired rule does not count", today: AFTER, rules: [rule({ state: "retired" })], status: "unverified", reason: "no_rule", ruleId: null },
	{ name: "a published rule with a missing level does not count", today: AFTER, rules: [rule({ existingMinApi: null })], status: "unverified", reason: "no_rule", ruleId: null },
	// Around the effective date, below the existing minimum
	{ name: "day before the effective date", today: "2026-08-30", status: "due", reason: "below_upcoming_minimum", date: "2026-08-31", days: 1 },
	{ name: "the effective date itself", today: "2026-08-31", status: "overdue", reason: "below_existing_minimum", date: "2026-08-31", days: 0 },
	{ name: "day after the effective date", today: "2026-09-01", status: "overdue", reason: "below_existing_minimum", date: "2026-08-31", days: -1 },
	// Around the effective date, between the two minimums
	{ name: "update minimum, day before", today: "2026-08-30", sdk: 35, status: "due", reason: "below_upcoming_minimum", date: "2026-08-31", days: 1 },
	{ name: "update minimum, the day itself", today: "2026-08-31", sdk: 35, status: "update_blocked", reason: "below_update_minimum", date: "2026-08-31", days: 0 },
	{ name: "update minimum, day after", today: "2026-09-01", sdk: 35, status: "update_blocked", reason: "below_update_minimum", date: "2026-08-31", days: -1 },
	{ name: "meets both before the date", today: "2026-08-30", sdk: 36, status: "compliant", reason: "meets_all_rules" },
	{ name: "meets both after the date", today: AFTER, sdk: 36, status: "compliant", reason: "meets_all_rules" },
	{ name: "above both", today: AFTER, sdk: 40, status: "compliant", reason: "meets_all_rules" },
	// Extensions
	{ name: "extension, day before its end", today: "2026-10-31", extensions: [extension()], status: "extended", reason: "extension_running", date: "2026-11-01", days: 1 },
	{ name: "extension, the day it ends", today: "2026-11-01", extensions: [extension()], status: "overdue", reason: "extension_ended", date: "2026-11-01", days: 0 },
	{ name: "extension, day after its end", today: "2026-11-02", extensions: [extension()], status: "overdue", reason: "extension_ended", date: "2026-11-01", days: -1 },
	{ name: "the longest approval counts", today: "2026-10-31", extensions: [extension({ approvedUntil: "2026-10-01" }), extension()], status: "extended", reason: "extension_running", date: "2026-11-01", days: 1 },
	{ name: "an approval of a cycle without a published rule is not range-checked", today: AFTER, rules: [rule(), r27({ state: "provisional" })], extensions: [extension({ cycle: "2027", approvedUntil: "2026-09-30" })], status: "overdue", reason: "extension_ended", date: "2026-09-30", days: -73 },
	{ name: "denied extension", today: "2026-10-01", extensions: [extension({ state: "denied", approvedUntil: null })], status: "overdue", reason: "extension_denied", date: "2026-08-31", days: -31 },
	{ name: "requested extension", today: "2026-10-01", extensions: [extension({ state: "requested", approvedUntil: null })], status: "overdue", reason: "extension_requested", date: "2026-08-31", days: -31 },
	{ name: "an unconfirmed request claims nothing", today: "2026-10-01", extensions: [extension({ state: "requested", approvedUntil: null, confirmedBy: null, confirmedAt: null })], status: "overdue", reason: "extension_requested", date: "2026-08-31", days: -31 },
	{ name: "requested then denied", today: "2026-10-01", extensions: [extension({ state: "requested" }), extension({ state: "denied" })], status: "overdue", reason: "extension_denied", date: "2026-08-31", days: -31 },
	{ name: "extension before the effective date leaves the rule's own date", today: "2026-08-01", extensions: [extension()], status: "due", reason: "below_upcoming_minimum", date: "2026-08-31", days: 30 },
	{ name: "an extension does not lift an update block", today: "2026-10-01", sdk: 35, extensions: [extension()], status: "update_blocked", reason: "below_update_minimum", date: "2026-08-31", days: -31 },
	{ name: "an extension of an earlier cycle does not cover a later rule", today: "2027-09-01", sdk: 34, rules: [r27()], extensions: [extension({ approvedUntil: "2027-11-01" })], status: "overdue", reason: "below_existing_minimum", date: "2027-08-31", days: -1 },
	{ name: "an extension of a later cycle covers the earlier rule too", today: "2027-09-01", sdk: 34, rules: [rule(), r27()], extensions: [extension({ cycle: "2027", approvedUntil: "2027-11-01" })], status: "extended", reason: "extension_running", date: "2027-11-01", days: 61, ruleId: "r27" },
	// Provisional rules
	{ name: "provisional rule alone is no rule", today: "2027-12-01", rules: [r27({ state: "provisional" })], status: "unverified", reason: "no_rule", ruleId: null },
	{ name: "provisional rule in the past never makes a target overdue", today: "2027-12-01", sdk: 36, rules: [rule(), r27({ state: "provisional", existingMinApi: 37 })], status: "compliant", reason: "meets_all_rules", ruleId: "r26" },
	{ name: "provisional rule never makes a target due", today: "2027-01-01", sdk: 36, rules: [rule(), r27({ state: "provisional" })], status: "compliant", reason: "meets_all_rules", ruleId: "r26" },
	// Several rules
	{ name: "the later rule governs once both are in force", today: "2027-09-01", sdk: 34, rules: [rule(), r27()], status: "overdue", reason: "below_existing_minimum", date: "2027-08-31", days: -1, ruleId: "r27" },
	{ name: "overdue beats a running extension on another rule", today: "2027-09-01", sdk: 34, rules: [rule(), r27()], extensions: [extension({ approvedUntil: "2027-11-01" })], status: "overdue", reason: "below_existing_minimum", date: "2027-08-31", days: -1, ruleId: "r27" },
	{ name: "update_blocked beats due", today: AFTER, sdk: 35, rules: [rule(), r27()], status: "update_blocked", reason: "below_update_minimum", date: "2026-08-31", days: -103, ruleId: "r26" },
	{ name: "due on the next cycle", today: AFTER, sdk: 36, rules: [rule(), r27()], status: "due", reason: "below_upcoming_minimum", date: "2027-08-31", days: 262, ruleId: "r27" },
	{ name: "the nearest of two dates ahead governs", today: "2026-01-01", rules: [r27(), rule()], status: "due", reason: "below_upcoming_minimum", date: "2026-08-31", days: 242, ruleId: "r26" },
	{
		name: "two rules in one cycle: the earlier date counts when both ask the same", today: AFTER,
		rules: [rule(), rule({ policyRuleId: "early", version: 2, effectiveDate: "2026-02-01" })],
		status: "overdue", reason: "below_existing_minimum", date: "2026-02-01", days: -314, ruleId: "early",
	},
	{
		name: "two rules in one cycle: only the one in force counts", today: "2026-03-01", sdk: 35,
		rules: [rule(), rule({ policyRuleId: "early", version: 2, effectiveDate: "2026-02-01", existingMinApi: 34, newUpdateMinApi: 35 })],
		status: "due", reason: "below_upcoming_minimum", date: "2026-08-31", days: 183, ruleId: "r26",
	},
	{ name: "the newest version wins a complete tie", today: AFTER, rules: [rule(), rule({ policyRuleId: "v2", version: 2 })], status: "overdue", reason: "below_existing_minimum", date: "2026-08-31", days: -103, ruleId: "v2" },
];

describe("computeTargetStatus", () => {
	it.each(CASES)("$name", (item) => {
		const result = run(item);
		expect({ status: result.status, reason: result.reason, date: result.governingDate, days: result.days }).toEqual({
			status: item.status, reason: item.reason, date: item.date ?? null, days: item.days ?? null,
		});
		if (item.ruleId !== undefined) expect(result.ruleId).toBe(item.ruleId);
	});

	it("covers every status", () => {
		expect(new Set(CASES.map((item) => item.status))).toEqual(new Set(DEADLINE_STATUSES));
	});

	it("names the rule version and levels of every status that has a published rule", () => {
		for (const item of CASES) {
			const result = run(item);
			const governing = (item.rules ?? [rule()]).find((candidate) => candidate.policyRuleId === result.ruleId);
			if (item.ruleId === null) expect(result).toMatchObject({ ruleVersion: null, ruleCycle: null, newUpdateMinApi: null, existingMinApi: null });
			else expect(result, item.name).toMatchObject({ ruleVersion: governing!.version, ruleCycle: governing!.cycle, newUpdateMinApi: governing!.newUpdateMinApi, existingMinApi: governing!.existingMinApi });
		}
	});

	it("does not depend on the order of rules or extensions and changes neither", () => {
		for (const item of CASES) {
			const rules = Object.freeze([...(item.rules ?? [rule()])]) as StatusRule[];
			const extensions = Object.freeze([...(item.extensions ?? [])]) as StatusExtension[];
			expect(run({ ...item, rules: [...rules].reverse(), extensions: [...extensions].reverse() }), item.name).toEqual(run({ ...item, rules, extensions }));
		}
	});

	it("uses each form factor's own rule", () => {
		const rules = FORM_FACTORS.map((formFactor, index) => rule({ policyRuleId: formFactor, formFactor, newUpdateMinApi: 34 + index, existingMinApi: 33 + index }));
		FORM_FACTORS.forEach((formFactor, index) => {
			const status = (targetSdk: number) => computeTargetStatus({ target: { formFactor, targetSdk }, listing: listing(), extensions: [], rules, today: AFTER });
			expect(status(32 + index)).toMatchObject({ status: "overdue", ruleId: formFactor });
			expect(status(33 + index)).toMatchObject({ status: "update_blocked", ruleId: formFactor });
			expect(status(34 + index)).toMatchObject({ status: "compliant", ruleId: formFactor });
		});
	});

	it("hints at the next cycle without changing the status", () => {
		const open = r27({ state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null });
		expect(run({ today: AFTER, sdk: 36, rules: [rule(), open] })).toMatchObject({
			status: "compliant",
			next: { ruleId: "r27", ruleVersion: 1, cycle: "2027", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, days: null },
		});
		expect(run({ today: AFTER, sdk: 35, rules: [rule(), r27()] }).next).toMatchObject({ ruleId: "r27", state: "published", days: 262 });
		expect(run({ today: AFTER, sdk: 36, rules: [rule(), r27()] }).next).toBeNull();
		expect(run({ today: AFTER, sdk: 37, rules: [rule(), r27({ state: "provisional" })] }).next).toBeNull();
		expect(run({ today: AFTER, sdk: null, rules: [rule(), open] }).next).toBeNull();
		expect(run({ today: AFTER, listing: exempt, rules: [rule(), open] }).next).toBeNull();
		expect(run({ today: AFTER, sdk: 36, rules: [open] })).toMatchObject({ status: "unverified", reason: "no_rule", next: { cycle: "2027" } });
	});

	it("measures against the next rule while none is in force", () => {
		expect(run({ today: "2026-01-01", sdk: 36 })).toMatchObject({ status: "compliant", ruleId: "r26", governingDate: null });
	});

	it("refuses a malformed day", () => {
		for (const today of ["", "2026-13-01", "12/12/2026", "2026-12-12T00:00:00Z"]) expect(() => run({ today })).toThrow(RangeError);
	});
});

describe("computeListingStatus", () => {
	const target = (formFactor: StatusRule["formFactor"], targetSdk: number | null, extensions: StatusExtension[] = []) => ({ formFactor, targetSdk, extensions });
	const rules = [
		rule(),
		rule({ policyRuleId: "wear", formFactor: "wear_os", newUpdateMinApi: 35, existingMinApi: 34 }),
		rule({ policyRuleId: "tv", formFactor: "android_tv", newUpdateMinApi: 34, existingMinApi: 34, effectiveDate: "2026-10-01" }),
	];
	const headline = (targets: ReturnType<typeof target>[], item = listing()) => computeListingStatus({ listing: item, targets, rules, today: AFTER });

	it("takes the worst target, in the listing order", () => {
		expect(headline([target("phone_tablet", 36), target("wear_os", 34)])).toMatchObject({ status: "update_blocked", formFactor: "wear_os", headline: { ruleId: "wear" } });
		expect(headline([target("phone_tablet", 35), target("wear_os", 33)])).toMatchObject({ status: "overdue", formFactor: "wear_os" });
		expect(headline([target("phone_tablet", 34), target("wear_os", null)])).toMatchObject({ status: "overdue", formFactor: "phone_tablet", unverifiedCount: 1 });
		expect(headline([target("phone_tablet", 36), target("wear_os", null)])).toMatchObject({ status: "unverified", reason: "target_unknown", formFactor: "wear_os", unverifiedCount: 1 });
		expect(headline([target("phone_tablet", 36), target("wear_os", 35)])).toMatchObject({ status: "compliant" });
	});

	it("breaks a tie with the date that passed first", () => {
		expect(headline([target("android_tv", 30), target("phone_tablet", 30)])).toMatchObject({ status: "overdue", formFactor: "phone_tablet" });
	});

	it("keeps each target's own result, in order", () => {
		const result = headline([target("phone_tablet", 36), target("wear_os", 33)]);
		expect(result.targets.map((item) => [item.formFactor, item.status])).toEqual([["phone_tablet", "compliant"], ["wear_os", "overdue"]]);
		expect(result.headline).not.toHaveProperty("formFactor");
	});

	it("applies an extension only to its own target", () => {
		const until = extension({ approvedUntil: "2027-01-01" });
		expect(headline([target("phone_tablet", 34, [until]), target("wear_os", 35)])).toMatchObject({ status: "extended", formFactor: "phone_tablet" });
		expect(headline([target("phone_tablet", 34, [until]), target("wear_os", 33)])).toMatchObject({ status: "overdue", formFactor: "wear_os" });
	});

	it("a listing without a target is unverified, or exempt once confirmed", () => {
		expect(headline([])).toMatchObject({ status: "unverified", reason: "no_target", formFactor: null, targets: [] });
		expect(headline([], exempt)).toMatchObject({ status: "exempt", reason: "exemption_confirmed" });
		expect(headline([], { ...exempt, exemptConfirmedAt: null })).toMatchObject({ status: "unverified" });
	});

	it("ranks the statuses in their documented order", () => {
		expect(DEADLINE_STATUSES.map(statusRank)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(LISTING_STATUS_ORDER.map(listingStatusRank)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(new Set(LISTING_STATUS_ORDER)).toEqual(new Set(DEADLINE_STATUSES));
		// A real deadline outranks unverified for a listing.
		for (const status of ["overdue", "extended", "update_blocked"] as const) expect(listingStatusRank(status)).toBeLessThan(listingStatusRank("unverified"));
	});

	it("an unverified target with a worse underlying status counts as that status", () => {
		const result = headline([target("phone_tablet", 34, [extension({ approvedUntil: "2027-01-01", confirmedAt: null })])]);
		expect(result).toMatchObject({ status: "overdue", reason: "below_existing_minimum", formFactor: "phone_tablet", unverifiedCount: 1, headline: { governingDate: "2026-08-31", days: -103, ruleId: "r26", underlying: null } });
		expect(result.targets[0]).toMatchObject({ status: "unverified", reason: "extension_unconfirmed", underlying: { status: "overdue", reason: "below_existing_minimum" } });
	});

	it("keeps unverified when its underlying status is calmer", () => {
		const result = headline([target("phone_tablet", 36, [extension({ confirmedAt: null })])]);
		expect(result).toMatchObject({ status: "unverified", reason: "extension_unconfirmed", unverifiedCount: 1 });
		expect(result.targets[0]!.underlying).toMatchObject({ status: "compliant" });
		expect(listingView(result.targets[0]!)).toBe(result.targets[0]);
	});
});

describe("unconfirmed or invalid data never makes a listing calmer", () => {
	const rules = [
		rule({ extensionUntil: "2027-02-28" }),
		rule({ policyRuleId: "wear", formFactor: "wear_os", newUpdateMinApi: 35, existingMinApi: 34, extensionUntil: "2027-02-28" }),
		r27(),
	];
	const today = "2026-12-12";
	type Target = { formFactor: StatusRule["formFactor"]; targetSdk: number | null; extensions: StatusExtension[] };
	// The worst real status of a listing, made by its phone target.
	const real: Record<string, Target> = {
		overdue: { formFactor: "phone_tablet", targetSdk: 34, extensions: [] },
		extended: { formFactor: "phone_tablet", targetSdk: 34, extensions: [extension({ approvedUntil: "2027-01-31" })] },
		update_blocked: { formFactor: "phone_tablet", targetSdk: 35, extensions: [] },
		due: { formFactor: "phone_tablet", targetSdk: 36, extensions: [] },
		compliant: { formFactor: "phone_tablet", targetSdk: 37, extensions: [] },
	};
	const claims: Record<string, (listing: StatusListing, targets: Target[]) => [StatusListing, Target[]]> = {
		"unconfirmed approval": (item, [phone]) => [item, [{ ...phone!, extensions: [...phone!.extensions, extension({ approvedUntil: "2027-02-01", confirmedAt: null })] }]],
		"unconfirmed exemption": (item, targets) => [{ ...item, exempt: true }, targets],
		"target without a level on a second form factor": (item, targets) => [item, [...targets, { formFactor: "wear_os", targetSdk: null, extensions: [] }]],
		"out-of-range approval": (item, [phone]) => [item, [{ ...phone!, extensions: [...phone!.extensions, extension({ approvedUntil: "2027-06-30" })] }]],
	};
	const status = (item: StatusListing, targets: Target[]) => computeListingStatus({ listing: item, targets, rules, today });

	for (const [worst, target] of Object.entries(real)) {
		for (const [name, add] of Object.entries(claims)) {
			it(`${worst} + ${name}`, () => {
				const before = status(listing(), [target]);
				expect(before.status).toBe(worst);
				const after = status(...add(listing(), [target]));
				expect(listingStatusRank(after.status), `${before.status} → ${after.status}`).toBeLessThanOrEqual(listingStatusRank(before.status));
				expect(after.unverifiedCount).toBeGreaterThan(0);
			});
		}
	}

	it("an out-of-range approval on an overdue target shows the listing as overdue", () => {
		const result = status(listing(), [{ formFactor: "phone_tablet", targetSdk: 34, extensions: [extension({ approvedUntil: "2027-06-30" })] }]);
		expect(result).toMatchObject({ status: "overdue", reason: "below_existing_minimum" });
		expect(result.targets[0]).toMatchObject({ status: "unverified", reason: "extension_out_of_range", underlying: { status: "overdue" } });
	});

	it("an unconfirmed exemption without a known level has no underlying status", () => {
		const result = status({ ...listing(), exempt: true }, [{ formFactor: "phone_tablet", targetSdk: null, extensions: [] }]);
		expect(result.targets[0]).toMatchObject({ status: "unverified", reason: "exemption_unconfirmed", underlying: null });
	});

	it("target_unknown and no_rule have no underlying status", () => {
		expect(status(listing(), [{ formFactor: "phone_tablet", targetSdk: null, extensions: [] }]).targets[0]!.underlying).toBeNull();
		expect(status(listing(), [{ formFactor: "xr", targetSdk: 30, extensions: [] }]).targets[0]!.underlying).toBeNull();
		expect(status({ ...listing(), exempt: true }, [{ formFactor: "xr", targetSdk: 30, extensions: [] }]).targets[0]).toMatchObject({ reason: "exemption_unconfirmed", underlying: null });
	});
});

// An approval on a target that already meets every published rule still
// makes it unverified while unconfirmed or outside the window; the advice and the Extensions tab say it is not needed.
describe("an unneeded extension (D1: engine unchanged)", () => {
	const rules = [rule({ extensionUntil: "2026-12-31" })];
	const run = (extensions: StatusExtension[]) => computeTargetStatus({ target: { formFactor: "phone_tablet", targetSdk: 36 }, listing: listing(), extensions, rules, today: "2026-09-15" });
	it("keeps the target unverified with a compliant underlying status", () => {
		expect(run([extension({ approvedUntil: "2030-01-01" })])).toMatchObject({ status: "unverified", reason: "extension_out_of_range", underlying: { status: "compliant", reason: "meets_all_rules" } });
		expect(run([extension({ confirmedBy: null, confirmedAt: null })])).toMatchObject({ status: "unverified", reason: "extension_unconfirmed", underlying: { status: "compliant" } });
		expect(run([])).toMatchObject({ status: "compliant", reason: "meets_all_rules" });
	});
});

describe("extensionWindowOpen", () => {
	const rules = [rule({ extensionUntil: "2026-12-31" })];
	const window = extensionWindow("2026", rules);
	it("is open before the end date and has ended on and after it (one date rule)", () => {
		expect(extensionWindowOpen(window, "2026-12-30")).toBe(true);
		expect(extensionWindowOpen(window, "2026-12-31")).toBe(false);
		expect(extensionWindowOpen(window, "2027-01-01")).toBe(false);
	});
	it("is open without a published end and closed without a window", () => {
		expect(extensionWindowOpen(extensionWindow("2026", [rule()]), "2099-01-01")).toBe(true);
		expect(extensionWindowOpen(null, "2026-01-01")).toBe(false);
	});
});

describe("extensionInRange", () => {
	const rules = [rule({ extensionUntil: "2026-12-31" }), rule({ policyRuleId: "late", version: 2, effectiveDate: "2026-09-30", extensionUntil: "2027-01-31" })];
	it("uses the widest window of the cycle's published rules", () => {
		expect(extensionWindow("2026", rules)).toEqual({ from: "2026-08-31", until: "2027-01-31" });
		expect(extensionWindow("2026", [...rules, rule({ policyRuleId: "open", version: 3, extensionUntil: null })])).toEqual({ from: "2026-08-31", until: null });
		expect(extensionWindow("2027", rules)).toBeNull();
		expect(extensionInRange("2026-08-31", "2026", rules)).toBe(true);
		expect(extensionInRange("2027-01-31", "2026", rules)).toBe(true);
		expect(extensionInRange("2027-02-01", "2026", rules)).toBe(false);
		expect(extensionInRange("2026-08-30", "2026", rules)).toBe(false);
	});
	it("has only the lower bound without an extension limit, and none without a published rule", () => {
		expect(extensionInRange("2030-01-01", "2026", [rule()])).toBe(true);
		expect(extensionInRange("2020-01-01", "2027", [rule()])).toBe(true);
		expect(extensionInRange("2020-01-01", "2026", [rule({ state: "retired" })])).toBe(true);
	});
});

describe("calendar dates", () => {
	it("counts whole days across months, leap days and clock changes", () => {
		expect(daysBetween("2026-08-31", "2026-11-01")).toBe(62);
		expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
		expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
		expect(daysBetween("2026-11-01", "2026-08-31")).toBe(-62);
	});

	it("reads the day in the account's zone, on both sides of UTC", () => {
		const evening = new Date("2026-08-30T23:30:00Z");
		const morning = new Date("2026-08-31T09:30:00Z");
		expect(calendarDate(evening, "UTC")).toBe("2026-08-30");
		expect(calendarDate(evening, "Asia/Tokyo")).toBe("2026-08-31");
		expect(calendarDate(evening, "Pacific/Kiritimati")).toBe("2026-08-31");
		expect(calendarDate(morning, "America/Los_Angeles")).toBe("2026-08-31");
		expect(calendarDate(morning, "Pacific/Pago_Pago")).toBe("2026-08-30");
		expect(calendarDate(evening, null)).toBe("2026-08-30");
		expect(calendarDate(evening, "Not/AZone")).toBe("2026-08-30");
	});

	it("gives two accounts their own status at one instant", () => {
		const now = new Date("2026-08-30T23:30:00Z");
		expect(run({ today: calendarDate(now, "Asia/Tokyo") }).status).toBe("overdue");
		expect(run({ today: calendarDate(now, "America/New_York") }).status).toBe("due");
	});
});

describe("bundle dates that have not begun", () => {
	it("refuses a date only once it has not begun anywhere on Earth", () => {
		// 09:59 UTC on the 12th is 23:59 on the 12th at UTC+14; 10:00 UTC is the 13th there.
		expect(latestCalendarDate(new Date("2026-12-12T09:59:00Z"))).toBe("2026-12-12");
		expect(latestCalendarDate(new Date("2026-12-12T10:00:00Z"))).toBe("2026-12-13");
		expect(isDateNotBegun("2026-12-13", new Date("2026-12-12T09:59:00Z"))).toBe(true);
		expect(isDateNotBegun("2026-12-13", new Date("2026-12-12T10:00:00Z"))).toBe(false);
		expect(isDateNotBegun("2026-12-12", new Date("2026-12-12T00:00:00Z"))).toBe(false);
		expect(isDateNotBegun("2030-01-01", Date.parse("2026-12-12T23:00:00Z"))).toBe(true);
	});

	it("accepts the date of a caller whose local day is ahead of the account's", () => {
		const now = new Date("2026-08-30T23:30:00Z");
		expect(calendarDate(now, "America/New_York")).toBe("2026-08-30");
		expect(isDateNotBegun(calendarDate(now, "Asia/Tokyo"), now)).toBe(false);
		expect(isDateNotBegun(calendarDate(now, "Pacific/Kiritimati"), now)).toBe(false);
	});
});
