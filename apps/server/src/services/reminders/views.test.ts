import { db, reminderLog } from "@sdkdue/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../test/db";
import { authedCaller } from "../../../test/trpc-caller";
import { getTranslator } from "../../lib/i18n";
import type { ChannelMessage } from "../channels/send";
import { runDeadlineReminders, type Destination } from "./run";
import { getListingReminders, sendSampleReminder } from "./views";

useCleanDatabase();

const t = getTranslator("en");
let clock: Date;

beforeEach(async () => {
	clock = new Date("2027-02-24T10:00:00Z");
	await createTestPolicyRule({ cycle: "2026", newUpdateMinApi: 35, existingMinApi: 34, effectiveDate: "2027-03-01", extensionUntil: "2027-11-01" });
});
afterEach(() => vi.restoreAllMocks());

async function account() {
	const owner = await createTestUser({ timezone: "UTC" });
	const caller = authedCaller(owner);
	await caller.reminderPlan.update({ stagesDays: [30, 7] });
	const { listingId } = await caller.listing.create({ packageName: `com.example.${owner.id.slice(-5).toLowerCase().replace(/[^a-z]/g, "a")}`, title: "Field App", clientName: "Acme", targets: [{ formFactor: "phone_tablet", targetSdk: 33 }] });
	return { owner, caller, listingId };
}

describe("listing reminders view", () => {
	it("shows each stage as sent, skipped or upcoming, with the log and the rule version", async () => {
		const { owner, listingId } = await account();
		await runDeadlineReminders(new AbortController().signal, { now: () => clock, send: async () => ({ status: "sent" }), leaseMs: 60_000, batchSize: 10 });
		const view = await getListingReminders(owner.id, listingId, t, clock);
		expect(view.today).toBe("2027-02-24");
		expect(view.schedules).toHaveLength(1);
		expect(view.schedules[0]).toMatchObject({ governingDate: "2027-03-01", days: 5, kind: "rule", rule: { cycle: "2026", version: 1 } });
		expect(view.schedules[0]!.stages).toEqual([
			{ stageDays: 30, date: "2027-01-30", state: "skipped" },
			{ stageDays: 7, date: "2027-02-22", state: "sent" },
			{ stageDays: 0, date: "2027-03-01", state: "upcoming" },
		]);
		expect(view.log.map((entry) => [entry.stageDays, entry.status, entry.destination.kind])).toEqual(expect.arrayContaining([[7, "sent", "account"], [30, "skipped", "account"]]));
	});

	it("shows an overdue target's after-date schedule: last sent, next, interval and last day", async () => {
		const { owner, listingId, caller } = await account();
		const late = new Date("2027-03-08T10:00:00Z");
		await runDeadlineReminders(new AbortController().signal, { now: () => late, send: async () => ({ status: "sent" }), leaseMs: 60_000, batchSize: 10 });
		const view = await getListingReminders(owner.id, listingId, t, late);
		expect(view.plan.overdueEveryDays).toBe(7);
		expect(view.schedules).toHaveLength(1);
		expect(view.schedules[0]).toMatchObject({ governingDate: "2027-03-01", days: -7, kind: "overdue", stages: [], overdue: { every: 7, next: "2027-03-15", until: "2028-02-29", lastSent: late.toISOString() } });
		await caller.reminderPlan.update({ overdueEveryDays: 0 });
		expect((await getListingReminders(owner.id, listingId, t, late)).schedules[0]!.overdue).toMatchObject({ every: 0, next: null });
	});

	it("answers NOT_FOUND for another account's listing", async () => {
		const { listingId } = await account();
		const other = await createTestUser();
		await expect(authedCaller(other).listing.reminders({ listingId })).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});

describe("sample reminder", () => {
	it("sends today's picture to the account address only, writes no log, and is rate-limited", async () => {
		const { owner } = await account();
		const sent: Array<{ to: Destination; message: ChannelMessage }> = [];
		const deps = { send: async (to: Destination, message: ChannelMessage) => (sent.push({ to, message }), { status: "sent" as const }) };
		expect(await sendSampleReminder(owner.id, t, deps, clock)).toEqual({ status: "sent", listings: 1 });
		expect(sent[0]!.to).toEqual({ kind: "account", address: owner.email });
		expect(sent[0]!.message.payload?.event).toBe("reminder.sample");
		expect(sent[0]!.message.text).toContain("Field App");
		expect(await db.$count(reminderLog)).toBe(0);
		await sendSampleReminder(owner.id, t, deps, clock);
		await sendSampleReminder(owner.id, t, deps, clock);
		await expect(sendSampleReminder(owner.id, t, deps, clock)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
	});

	it("includes overdue listings after the date while after-date reminders are on", async () => {
		const { owner, caller } = await account();
		const late = new Date("2027-03-10T10:00:00Z");
		const sent: ChannelMessage[] = [];
		const deps = { send: async (_to: Destination, message: ChannelMessage) => (sent.push(message), { status: "sent" as const }) };
		expect(await sendSampleReminder(owner.id, t, deps, late)).toMatchObject({ listings: 1 });
		expect(sent[0]!.text).toContain("The listing is still overdue");
		await caller.reminderPlan.update({ overdueEveryDays: 0 });
		expect(await sendSampleReminder(owner.id, t, deps, late)).toMatchObject({ listings: 0 });
	});

	it("reports a failed send", async () => {
		const { owner } = await account();
		await expect(sendSampleReminder(owner.id, t, { send: async () => ({ status: "failed", reason: "unreachable" }) }, clock)).rejects.toMatchObject({ code: "BAD_GATEWAY" });
	});
});
