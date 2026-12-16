import type { TargetStatus } from "@sdkdue/db";
import { describe, expect, it } from "vitest";
import {
	governingOccurrences,
	latestOverdueStage,
	localClock,
	overdueSchedule,
	type Occurrence,
	type PlannerExtension,
	type PlannerLogEntry,
	type PlannerRule,
	type PlannerTarget,
	planReminders,
	reachedStages,
	shiftDate,
	stageSchedule,
} from "./planner";

const rule = (overrides: Partial<PlannerRule> = {}): PlannerRule => ({
	policyRuleId: "rule-2026",
	version: 1,
	cycle: "2026",
	formFactor: "phone_tablet",
	state: "published",
	newUpdateMinApi: 35,
	existingMinApi: 34,
	effectiveDate: "2027-08-31",
	...overrides,
});

const status = (overrides: Partial<TargetStatus> = {}): TargetStatus =>
	({
		status: "due",
		reason: "rule_ahead",
		ruleId: "rule-2026",
		ruleVersion: 1,
		ruleCycle: "2026",
		newUpdateMinApi: 35,
		existingMinApi: 34,
		governingDate: "2027-08-31",
		days: 100,
		next: null,
		...overrides,
	}) as TargetStatus;

const target = (overrides: Partial<PlannerTarget> = {}): PlannerTarget => ({
	listingTargetId: "t1",
	listingId: "l1",
	formFactor: "phone_tablet",
	targetSdk: 34,
	extensions: [],
	deadline: status(),
	...overrides,
});

const approval = (overrides: Partial<PlannerExtension> = {}): PlannerExtension => ({
	cycle: "2026",
	state: "approved",
	approvedUntil: "2027-11-01",
	confirmedBy: "u1",
	confirmedAt: "2027-01-01T00:00:00.000Z",
	...overrides,
});

const occurrence = (days: number, overrides: Partial<Occurrence> = {}): Occurrence => ({
	listingTargetId: "t1",
	listingId: "l1",
	formFactor: "phone_tablet",
	ruleId: "rule-2026",
	ruleVersion: 1,
	ruleCycle: "2026",
	governingDate: "2027-08-31",
	days,
	kind: "rule",
	newUpdateMinApi: 35,
	existingMinApi: 34,
	...overrides,
});

const PLAN = { stagesDays: [90, 30, 7], enabled: true, overdueEveryDays: 7 };
const at = (beforeSendHour: boolean) => ({ today: "2027-06-02", beforeSendHour });

describe("localClock (account time zone, 09:00 local)", () => {
	it.each([
		// now (UTC), zone, today, before 09:00
		["2027-03-10T07:59:00Z", "UTC", "2027-03-10", true],
		["2027-03-10T09:00:00Z", "UTC", "2027-03-10", false],
		["2027-03-10T08:30:00Z", "Europe/Berlin", "2027-03-10", false], // 09:30 CET
		["2027-03-10T07:30:00Z", "Europe/Berlin", "2027-03-10", true], // 08:30 CET
		["2027-03-10T13:59:00Z", "America/New_York", "2027-03-10", true], // 08:59 EST
		["2027-03-10T14:00:00Z", "America/New_York", "2027-03-10", false],
		["2027-03-10T23:30:00Z", "Pacific/Auckland", "2027-03-11", false], // 12:30 NZDT next day
		["2027-03-10T20:00:00Z", "Pacific/Auckland", "2027-03-11", false], // 09:00 NZDT exactly
		["2027-02-28T23:30:00Z", "Asia/Dubai", "2027-03-01", true], // month end rolls over: 03:30 local
		["2027-03-31T22:30:00Z", "Asia/Tokyo", "2027-04-01", true], // 07:30 local on the 1st
		["2027-03-10T09:00:00Z", "Not/AZone", "2027-03-10", false], // unknown zone reads as UTC
		["2027-03-10T09:00:00Z", null, "2027-03-10", false],
	] as const)("%s in %s is %s, before 09:00: %s", (now, zone, today, before) => {
		const clock = localClock(new Date(now), zone);
		expect(clock.today).toBe(today);
		expect(clock.beforeSendHour).toBe(before);
	});

	it("follows daylight-saving changes: 09:00 local is a different UTC hour on each side", () => {
		// Berlin: CET (UTC+1) until 2027-03-28 02:00, then CEST (UTC+2).
		expect(localClock(new Date("2027-03-27T08:00:00Z"), "Europe/Berlin").beforeSendHour).toBe(false); // 09:00 CET
		expect(localClock(new Date("2027-03-28T07:30:00Z"), "Europe/Berlin").beforeSendHour).toBe(false); // 09:30 CEST
		expect(localClock(new Date("2027-03-28T06:59:00Z"), "Europe/Berlin").beforeSendHour).toBe(true); // 08:59 CEST
		// New York: EDT ends 2027-11-07; 09:00 is 13:00 UTC before and 14:00 UTC after.
		expect(localClock(new Date("2027-11-06T13:00:00Z"), "America/New_York").beforeSendHour).toBe(false);
		expect(localClock(new Date("2027-11-08T13:30:00Z"), "America/New_York").beforeSendHour).toBe(true);
	});
});

describe("reachedStages", () => {
	it.each([
		// stages, days to date, before 09:00, reached (smallest first)
		[[90, 30, 7], 100, false, []],
		[[90, 30, 7], 90, true, []], // stage day, before the send hour
		[[90, 30, 7], 90, false, [90]],
		[[90, 30, 7], 89, true, [90]], // the next morning, before 09:00: yesterday's stage stands
		[[90, 30, 7], 29, false, [30, 90]],
		[[90, 30, 7], 0, true, [7, 30, 90]],
		[[90, 30, 7], 0, false, [0, 7, 30, 90]], // day 0 is always a stage
		[[90, 30, 7], -1, false, []], // after day 0 nothing
		[[], 0, false, [0]],
	])("%j at %i days (before: %s) → %j", (stages, days, before, expected) => {
		expect(reachedStages(stages, days, before)).toEqual(expected);
	});
});

describe("governingOccurrences", () => {
	const today = "2027-06-02";

	it("gives an unmet published rule's effective date and the days to it", () => {
		expect(governingOccurrences([target()], [rule()], today)).toEqual([occurrence(90)]);
	});

	it("gives nothing for a met rule, a past date, a provisional rule, another form factor, an exempt target or an unknown level", () => {
		expect(governingOccurrences([target({ targetSdk: 35 })], [rule()], today)).toEqual([]);
		expect(governingOccurrences([target()], [rule({ effectiveDate: "2027-06-01" })], today)).toEqual([]);
		expect(governingOccurrences([target()], [rule({ state: "provisional" })], today)).toEqual([]);
		expect(governingOccurrences([target()], [rule({ formFactor: "wear_os" })], today)).toEqual([]);
		expect(governingOccurrences([target({ deadline: status({ status: "exempt" }) })], [rule()], today)).toEqual([]);
		expect(governingOccurrences([target({ targetSdk: null })], [rule()], today)).toEqual([]);
	});

	it("counts the effective date itself (day 0)", () => {
		expect(governingOccurrences([target()], [rule({ effectiveDate: today })], today)).toEqual([occurrence(0, { governingDate: today })]);
	});

	it("replaces the rule's date with a running confirmed approval's end", () => {
		const extended = target({ extensions: [approval()], deadline: status({ status: "extended", reason: "extension_running" as never, governingDate: "2027-11-01", days: 152 }) });
		expect(governingOccurrences([extended], [rule()], today)).toEqual([occurrence(152, { governingDate: "2027-11-01", kind: "extension" })]);
	});

	it("keeps the rule's date while an approval is unconfirmed or ends before it", () => {
		expect(governingOccurrences([target({ extensions: [approval({ confirmedAt: null, confirmedBy: null })] })], [rule()], today)).toEqual([occurrence(90)]);
		expect(governingOccurrences([target({ extensions: [approval({ approvedUntil: "2027-08-01" })] })], [rule()], today)).toEqual([occurrence(90)]);
	});

	it("still reminds on the day an extension ends (the engine already says overdue)", () => {
		const ending = target({ extensions: [approval({ approvedUntil: today })], deadline: status({ status: "overdue", reason: "extension_ended" as never, governingDate: today, days: 0 }) });
		expect(governingOccurrences([ending], [rule({ effectiveDate: "2027-05-01" })], today)).toEqual([occurrence(0, { governingDate: today, kind: "extension" })]);
	});

	it("keeps an overdue target's passed date as an after-date occurrence, up to the age bound", () => {
		const late = (days: number, overrides: Partial<TargetStatus> = {}) =>
			target({ deadline: status({ status: "overdue", reason: "below_existing_minimum" as never, governingDate: shiftDate(today, -days), days: -days, ...overrides }) });
		expect(governingOccurrences([late(10)], [rule({ effectiveDate: shiftDate(today, -10) })], today)).toEqual([
			occurrence(-10, { governingDate: shiftDate(today, -10), kind: "overdue", extensionEnded: false }),
		]);
		expect(governingOccurrences([late(365)], [], today)).toHaveLength(1);
		expect(governingOccurrences([late(366)], [], today)).toEqual([]);
		// The end of an ended extension is the date that passed.
		expect(governingOccurrences([late(3, { reason: "extension_ended" as never })], [], today)[0]).toMatchObject({ kind: "overdue", extensionEnded: true, days: -3 });
		// Not overdue: nothing after the date (update blocked, extended, compliant, exempt).
		for (const value of ["update_blocked", "compliant", "exempt"] as const) expect(governingOccurrences([late(10, { status: value })], [], today)).toEqual([]);
	});

	it("reminds after the date when an unconfirmed claim hides an overdue target", () => {
		const underlying = { status: "overdue", reason: "below_existing_minimum", ruleId: "rule-2026", ruleVersion: 1, ruleCycle: "2026", newUpdateMinApi: 35, existingMinApi: 34, governingDate: shiftDate(today, -20), days: -20 };
		const hidden = target({ deadline: status({ status: "unverified", reason: "extension_unconfirmed" as never, governingDate: null, days: null, underlying } as never) });
		expect(governingOccurrences([hidden], [], today)).toEqual([occurrence(-20, { governingDate: shiftDate(today, -20), kind: "overdue", extensionEnded: false })]);
		const due = target({ deadline: status({ status: "unverified", reason: "exemption_unconfirmed" as never, governingDate: null, days: null, underlying: { ...underlying, status: "update_blocked" } } as never) });
		expect(governingOccurrences([due], [], today)).toEqual([]);
	});

	it("lists several rules of one target, nearest first", () => {
		const later = rule({ policyRuleId: "rule-2027", cycle: "2027", newUpdateMinApi: 36, existingMinApi: 35, effectiveDate: "2028-08-31" });
		expect(governingOccurrences([target()], [later, rule()], today).map((item) => item.ruleCycle)).toEqual(["2026", "2027"]);
	});
});

describe("planReminders", () => {
	const plan = (days: number, log: PlannerLogEntry[] = [], destinations = ["account"], beforeSendHour = false) =>
		planReminders({ clock: at(beforeSendHour), plan: PLAN, occurrences: [occurrence(days)], destinations, log });
	const entry = (stageDays: number, overrides: Partial<PlannerLogEntry> = {}): PlannerLogEntry => ({
		reminderLogId: `log-${stageDays}`,
		listingTargetId: "t1",
		ruleCycle: "2026",
		governingDate: "2027-08-31",
		stageDays,
		destination: "account",
		retryable: false,
		...overrides,
	});
	const sends = (result: ReturnType<typeof plan>) => result.due.map((item) => [item.destination, item.stageDays, item.retryLogId]);
	const skips = (result: ReturnType<typeof plan>) => result.skipped.map((item) => [item.destination, item.stageDays]);

	it.each([
		// days, log, sends, skips
		[91, [], [], []],
		[90, [], [["account", 90, null]], []],
		[90, [entry(90)], [], []], // once per stage
		[60, [entry(90)], [], []], // between stages: nothing new
		[30, [entry(90)], [["account", 30, null]], []],
		// stages missed (late signup, outage, new rule) → only the latest, earlier ones skipped
		[5, [], [["account", 7, null]], [["account", 30], ["account", 90]]],
		[5, [entry(90)], [["account", 7, null]], [["account", 30]]],
		[0, [entry(90), entry(30), entry(7)], [["account", 0, null]], []],
		[0, [entry(90), entry(30), entry(7), entry(0)], [], []],
		// a retryable claim (lease ran out, or failed with attempts left) is sent again on the same row
		[30, [entry(90), entry(30, { retryable: true })], [["account", 30, "log-30"]], []],
	] as const)("%i days with %j", (days, log, due, skipped) => {
		const result = plan(days, [...log]);
		expect(sends(result)).toEqual(due);
		expect(skips(result)).toEqual(skipped);
	});

	it("waits for 09:00 on the stage day", () => {
		expect(sends(plan(30, [entry(90)], ["account"], true))).toEqual([]);
		expect(sends(plan(30, [entry(90)], ["account"], false))).toEqual([["account", 30, null]]);
	});

	it("tracks each destination on its own", () => {
		const result = plan(30, [entry(90), entry(90, { destination: "slack-1" }), entry(30, { destination: "slack-1" })], ["account", "slack-1", "hook-1"]);
		expect(sends(result)).toEqual([["account", 30, null], ["hook-1", 30, null]]);
		expect(skips(result)).toEqual([["hook-1", 90]]);
	});

	it("treats a new governing date (a rule's date moved) as a new occurrence", () => {
		expect(sends(planReminders({ clock: at(false), plan: PLAN, occurrences: [occurrence(30, { governingDate: "2027-09-15" })], destinations: ["account"], log: [entry(30)] }))).toEqual([["account", 30, null]]);
	});

	it("sends nothing when the plan is off; after the date, nothing before the first interval has passed", () => {
		expect(planReminders({ clock: at(false), plan: { ...PLAN, enabled: false }, occurrences: [occurrence(7)], destinations: ["account"], log: [] }).due).toEqual([]);
		expect(plan(-1).due).toEqual([]);
		expect(plan(-6).due).toEqual([]);
	});

	describe("after the date", () => {
		const late = (days: number, log: PlannerLogEntry[] = [], options: { every?: number; enabled?: boolean; beforeSendHour?: boolean; destinations?: string[] } = {}) =>
			planReminders({
				clock: at(options.beforeSendHour ?? false),
				plan: { ...PLAN, enabled: options.enabled ?? true, overdueEveryDays: options.every ?? 7 },
				occurrences: [occurrence(days, { kind: "overdue" })],
				destinations: options.destinations ?? ["account"],
				log,
			});

		it.each([
			// days, log, sends
			[-7, [], [["account", -7, null]]],
			[-8, [entry(-7)], []], // once per interval
			[-13, [entry(-7)], []],
			[-14, [entry(-7)], [["account", -14, null]]],
			// a long gap sends only the latest stage and writes no skipped rows
			[-50, [], [["account", -49, null]]],
			[-365, [], [["account", -364, null]]],
			[-366, [], []], // past the age bound
			[-14, [entry(-7), entry(-14, { retryable: true })], [["account", -14, "log--14"]]],
		] as const)("%i days with %j", (days, log, due) => {
			const result = late(days, [...log]);
			expect(sends(result)).toEqual(due);
			expect(result.skipped).toEqual([]);
		});

		it("waits for the send hour on the stage day, uses the account's interval, and stops when off", () => {
			expect(sends(late(-7, [], { beforeSendHour: true }))).toEqual([]);
			expect(sends(late(-8, [], { beforeSendHour: true }))).toEqual([["account", -7, null]]);
			expect(sends(late(-30, [], { every: 30 }))).toEqual([["account", -30, null]]);
			expect(sends(late(-29, [], { every: 30 }))).toEqual([]);
			expect(sends(late(-1, [], { every: 1 }))).toEqual([["account", -1, null]]);
			expect(late(-14, [], { every: 0 }).due).toEqual([]);
			expect(late(-14, [], { enabled: false }).due).toEqual([]);
		});

		it("tracks each destination on its own", () => {
			expect(sends(late(-7, [entry(-7)], { destinations: ["account", "slack-1"] }))).toEqual([["slack-1", -7, null]]);
		});
	});

	it("names the latest after-date stage", () => {
		expect([latestOverdueStage(7, -6, false), latestOverdueStage(7, -7, false), latestOverdueStage(7, -7, true), latestOverdueStage(7, -20, false), latestOverdueStage(0, -20, false), latestOverdueStage(7, 3, false), latestOverdueStage(7, -400, false)]).toEqual([null, -7, null, -14, null, null, null]);
	});
});

describe("stageSchedule", () => {
	it("marks sent, skipped, due, missed and upcoming stages with their dates", () => {
		const logged = new Map([[90, "sent" as const]]);
		expect(stageSchedule({ governingDate: "2027-08-31", days: 5 }, [90, 30, 7], at(false), logged)).toEqual([
			{ stageDays: 90, date: "2027-06-02", state: "sent" },
			{ stageDays: 30, date: "2027-08-01", state: "missed" },
			{ stageDays: 7, date: "2027-08-24", state: "due" },
			{ stageDays: 0, date: "2027-08-31", state: "upcoming" },
		]);
	});
});

describe("overdueSchedule", () => {
	it("gives the interval, the next reminder date and the last day", () => {
		const occ = { governingDate: "2027-05-01", days: -32 };
		expect(overdueSchedule(occ, 7, at(false))).toEqual({ every: 7, next: "2027-06-05", until: "2028-04-30" });
		// On a stage day before the send hour, today's reminder is still the next one.
		expect(overdueSchedule({ governingDate: "2027-05-05", days: -28 }, 7, at(true))).toEqual({ every: 7, next: "2027-06-02", until: "2028-05-04" });
		expect(overdueSchedule({ governingDate: "2027-05-05", days: -28 }, 7, at(false))).toMatchObject({ next: "2027-06-09" });
		expect(overdueSchedule(occ, 0, at(false))).toEqual({ every: 0, next: null, until: "2028-04-30" });
		expect(overdueSchedule({ governingDate: "2026-06-03", days: -364 }, 7, at(false))).toMatchObject({ next: null });
	});
});

describe("shiftDate", () => {
	it.each([
		["2027-03-01", -1, "2027-02-28"],
		["2028-03-01", -1, "2028-02-29"],
		["2027-01-01", -1, "2026-12-31"],
		["2027-03-31", -30, "2027-03-01"],
		["2027-03-28", -1, "2027-03-27"], // a daylight-saving day has 24 calendar hours here
	])("%s %i → %s", (date, days, expected) => {
		expect(shiftDate(date, days)).toBe(expected);
	});
});
