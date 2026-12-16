import { accountPreference, channelEmailRecipient, db, notificationChannel, ownerEmail, REMINDER_MAX_ATTEMPTS, reminderLog, user } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../test/db";
import { authedCaller } from "../../../test/trpc-caller";
import type { ChannelMessage, SendResult } from "../channels/send";
import { type Destination, type ReminderJobDeps, runDeadlineReminders } from "./run";

useCleanDatabase();

interface Sent {
	to: string;
	message: ChannelMessage;
}

let sent: Sent[];
let result: (destination: Destination) => Promise<SendResult>;
let clock: Date;

const label = (destination: Destination) => (destination.kind === "channel" ? `channel:${destination.channel.type}` : `${destination.kind}:${destination.address}`);
const deps = (overrides: Partial<ReminderJobDeps> = {}): ReminderJobDeps => ({
	now: () => clock,
	send: async (destination, message) => {
		const answer = await result(destination);
		if (answer.status !== "failed") sent.push({ to: label(destination), message });
		return answer;
	},
	leaseMs: 30 * 60_000,
	batchSize: 2,
	...overrides,
});
const run = (overrides: Partial<ReminderJobDeps> = {}) => runDeadlineReminders(new AbortController().signal, deps(overrides));
const recipients = () => sent.map((item) => item.to).sort();

/** 09:15 in Berlin on a date in winter (UTC+1). */
const berlin = (date: string, time = "08:15") => new Date(`${date}T${time}:00Z`);

async function account(options: { timezone?: string; locale?: string; stages?: number[]; owners?: boolean } = {}) {
	const owner = await createTestUser({ name: "Studio Nord", timezone: options.timezone ?? "Europe/Berlin" });
	if (options.locale) await db.insert(accountPreference).values({ userId: owner.id, locale: options.locale });
	const caller = authedCaller(owner);
	await caller.reminderPlan.update({ stagesDays: options.stages ?? [30, 7], includeOwnerEmail: options.owners ?? false });
	const listing = async (title: string, clientName: string | undefined, targetSdk: number, ownerEmail?: string) =>
		(await caller.listing.create({ packageName: `com.example.${title.toLowerCase().replaceAll(" ", "")}`, title, clientName, ownerName: ownerEmail ? "Lena" : undefined, ownerEmail, targets: [{ formFactor: "phone_tablet", targetSdk }] })).listingId;
	return { owner, caller, listing };
}

async function channel(userId: string, type: "slack" | "email" | "webhook", enabled = true) {
	const [row] = await db.insert(notificationChannel).values({ userId, type, name: `${type} channel`, config: "sealed", enabled }).returning();
	return row!;
}

beforeEach(async () => {
	sent = [];
	result = async () => ({ status: "sent" });
	clock = berlin("2027-01-30");
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	await createTestPolicyRule({ cycle: "2026", newUpdateMinApi: 35, existingMinApi: 34, effectiveDate: "2027-03-01", extensionUntil: "2027-11-01" });
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe("deadline-reminders", () => {
	it("sends each stage once per destination, grouped by client in one message per run", async () => {
		const { owner, listing } = await account();
		await listing("Field App", "Acme", 33);
		await listing("Shop App", "Beta", 34);
		await listing("Fine App", "Acme", 35); // compliant: never mentioned
		await channel(owner.id, "slack");

		await run(); // 30 days before 2027-03-01
		expect(recipients()).toEqual([`account:${owner.email}`, "channel:slack"]);
		const first = sent[0]!.message;
		expect(first.payload?.event).toBe("reminder.stages");
		const groups = (first.payload!.data as { groups: { client: string; listings: { title: string }[] }[] }).groups;
		expect(groups.map((group) => [group.client, group.listings.map((item) => item.title)])).toEqual([["Acme", ["Field App"]], ["Beta", ["Shop App"]]]);
		expect(first.text).toContain("SDKDue is not affiliated with, endorsed by or sponsored by Google.");

		await run(); // the same run again sends nothing
		clock = berlin("2027-02-10");
		await run(); // between stages
		expect(sent).toHaveLength(2);

		clock = berlin("2027-02-22"); // 7 days before
		await run();
		clock = berlin("2027-03-01"); // day 0
		await run();
		clock = berlin("2027-03-02"); // overdue: nothing more
		await run();
		expect(recipients()).toEqual([...Array(3).fill(`account:${owner.email}`), ...Array(3).fill("channel:slack")]);
		const rows = await db.select().from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(rows.every((row) => row.status === "sent" && row.ruleCycle === "2026" && row.governingDate === "2027-03-01")).toBe(true);
		expect(rows.map((row) => row.stageDays).sort((a, b) => a - b)).toEqual([0, 0, 0, 0, 7, 7, 7, 7, 30, 30, 30, 30]);
	});

	it("keeps reminding an overdue listing every interval after the date, once per destination, until it is fixed", async () => {
		const { owner, listing, caller } = await account({ owners: true });
		const fieldId = await listing("Field App", "Acme", 33, "lena@example.com");
		await listing("Shop App", "Beta", 35); // compliant: never mentioned
		await channel(owner.id, "slack");
		await db.insert(ownerEmail).values({ userId: owner.id, email: "lena@example.com", confirmedAt: new Date().toISOString() });

		clock = berlin("2027-03-07"); // 6 days after the date: no after-date stage yet
		await run();
		expect(sent).toEqual([]);
		clock = berlin("2027-03-08"); // 7 days after
		await Promise.all([run(), run()]); // two leaders send once
		expect(recipients()).toEqual([`account:${owner.email}`, "channel:slack", "owner:lena@example.com"]);
		const message = sent.find((item) => item.to === `account:${owner.email}`)!.message;
		expect(message.title).toBe("Target API deadlines, some already passed");
		expect(message.text).toContain("The listing is still overdue");
		expect(message.text).toContain("Days overdue: 7");
		const item = (message.payload!.data as { groups: { listings: { stageDays: number; daysLeft: number; kind: string }[] }[] }).groups[0]!.listings[0]!;
		expect(item).toMatchObject({ stageDays: -7, daysLeft: -7, kind: "overdue" });

		clock = berlin("2027-03-12");
		await run();
		expect(sent).toHaveLength(3);
		clock = berlin("2027-03-15"); // 14 days after
		await run();
		expect(sent).toHaveLength(6);
		const rows = await db.select({ stage: reminderLog.stageDays, status: reminderLog.status }).from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(rows.filter((row) => row.stage < 0).map((row) => row.stage).sort((a, b) => a - b)).toEqual([-14, -14, -7, -7]);
		expect(rows.some((row) => row.status === "skipped")).toBe(false);

		// Fixed: the level is raised, nothing more is sent.
		await caller.listing.target.upsert({ listingId: fieldId, formFactor: "phone_tablet", targetSdk: 35 });
		clock = berlin("2027-03-22");
		await run();
		expect(sent).toHaveLength(6);
	});

	it("sends after-date reminders at the account's interval, writes no skipped rows for a long gap, and stops when turned off or past a year", async () => {
		const { owner, listing, caller } = await account();
		await listing("Field App", "Acme", 33);
		await caller.reminderPlan.update({ overdueEveryDays: 30 });
		clock = berlin("2027-05-20"); // 80 days after: only the latest (60) is sent
		await run();
		expect(sent).toHaveLength(1);
		const rows = await db.select({ stage: reminderLog.stageDays, status: reminderLog.status }).from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(rows).toEqual([{ stage: -60, status: "sent" }]);

		await caller.reminderPlan.update({ overdueEveryDays: 0 });
		clock = berlin("2027-06-01");
		await run();
		expect(sent).toHaveLength(1);

		await caller.reminderPlan.update({ overdueEveryDays: 7 });
		clock = berlin("2028-03-05"); // more than a year after the date
		await run();
		expect(sent).toHaveLength(1);
	});

	it("waits for 09:00 in the account's own zone, across a daylight-saving change", async () => {
		const { owner, listing } = await account({ timezone: "America/New_York" });
		await listing("Field App", "Acme", 33);
		clock = new Date("2027-01-30T13:59:00Z"); // 08:59 EST
		await run();
		expect(sent).toEqual([]);
		clock = new Date("2027-01-30T14:00:00Z"); // 09:00 EST
		await run();
		expect(recipients()).toEqual([`account:${owner.email}`]);
	});

	it("sends only the latest stage reached and records the earlier ones as skipped", async () => {
		const { owner, listing } = await account({ stages: [60, 30, 7] });
		await listing("Field App", "Acme", 33);
		clock = berlin("2027-02-24"); // 5 days before: 60, 30 and 7 are all reached
		await run();
		expect(sent).toHaveLength(1);
		const rows = await db.select({ stage: reminderLog.stageDays, status: reminderLog.status }).from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(rows.sort((a, b) => a.stage - b.stage)).toEqual([
			{ stage: 7, status: "sent" },
			{ stage: 30, status: "skipped" },
			{ stage: 60, status: "skipped" },
		]);
	});

	it("never sends twice: a crash after the claim is retried once the lease runs out, and two leaders send once", async () => {
		const { owner, listing } = await account();
		await listing("Field App", "Acme", 33);
		await channel(owner.id, "webhook");
		result = async (destination) => {
			if (destination.kind === "channel") throw new Error("process killed mid-send");
			return { status: "sent" };
		};
		await run();
		expect(recipients()).toEqual([`account:${owner.email}`]);
		const [claimed] = await db.select().from(reminderLog).where(eq(reminderLog.status, "pending"));
		expect(claimed?.attempts).toBe(1);

		result = async () => ({ status: "sent" });
		clock = new Date(clock.getTime() + 10 * 60_000); // the restart: the claim still holds
		await Promise.all([run(), run()]);
		expect(recipients()).toEqual([`account:${owner.email}`]);

		clock = new Date(clock.getTime() + 25 * 60_000); // past the lease
		await Promise.all([run(), run()]);
		expect(recipients()).toEqual([`account:${owner.email}`, "channel:webhook"]);
		const rows = await db.select().from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(rows.map((row) => [row.status, row.attempts]).sort()).toEqual([["sent", 1], ["sent", 2]]);
	});

	it("retries a failed send with back-off, at most the allowed attempts, and records the reason", async () => {
		const { owner, listing } = await account();
		await listing("Field App", "Acme", 33);
		result = async () => ({ status: "failed", reason: "unreachable" });
		const start = clock.getTime();
		for (let minute = 0; minute <= 8 * 60; minute += 15) {
			clock = new Date(start + minute * 60_000);
			await run();
		}
		const [row] = await db.select().from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(row).toMatchObject({ status: "failed", error: "unreachable", attempts: REMINDER_MAX_ATTEMPTS });
		expect(sent).toEqual([]);
	});

	it("sends extra recipients through the email channel, and each confirmed owner only their own listings", async () => {
		const { owner, listing } = await account({ owners: true });
		await listing("Field App", "Acme", 33, "lena@example.com");
		await listing("Shop App", "Beta", 33, "rita@example.com"); // Rita never confirmed
		const email = await channel(owner.id, "email");
		await db.insert(channelEmailRecipient).values({ channelId: email.channelId, userId: owner.id, email: "extra@example.com", confirmedAt: new Date().toISOString() });
		await db.insert(ownerEmail).values({ userId: owner.id, email: "lena@example.com", confirmedAt: new Date().toISOString() });
		await run();
		expect(recipients()).toEqual([`account:${owner.email}`, "channel:email", "owner:lena@example.com"]);
		const lena = sent.find((item) => item.to === "owner:lena@example.com")!.message;
		expect(lena.text).toContain("Field App");
		expect(lena.text).not.toContain("Shop App");
		expect(lena.text).toContain("/api/owners/stop?o=");
		expect(lena.link).toBeNull();
		const accountRows = await db.select().from(reminderLog).where(eq(reminderLog.userId, owner.id));
		expect(accountRows.filter((item) => item.ownerStatus === "sent")).toHaveLength(1);
	});

	it("writes in the account's language and skips disabled plans, channels and archived listings", async () => {
		const { owner, listing, caller } = await account({ locale: "de" });
		const archived = await listing("Old App", "Acme", 33);
		await caller.listing.archive({ listingId: archived });
		await listing("Field App", "Acme", 33);
		await channel(owner.id, "slack", false);
		await run();
		expect(recipients()).toEqual([`account:${owner.email}`]);
		expect(sent[0]!.message.subject).toBe("Frist für die Ziel-API: 01.03.2027");
		expect(sent[0]!.message.text).not.toContain("Old App");

		await caller.reminderPlan.update({ enabled: false });
		clock = berlin("2027-02-22");
		await run();
		expect(sent).toHaveLength(1);
	});

	it("goes through every account in batches and isolates one account's failure", async () => {
		const accounts = await Promise.all([account(), account(), account()]);
		for (const item of accounts) await item.listing("Field App", "Acme", 33);
		await db.update(user).set({ email: "broken" }).where(eq(user.id, accounts[1]!.owner.id));
		result = async (destination) => {
			if (destination.kind === "account" && destination.address === "broken") throw new Error("boom");
			return { status: "sent" };
		};
		const summary = await run();
		expect(summary).toMatchObject({ accounts: 3, messages: 2, errors: 1 });
	});

	it("stops between accounts when the job is cancelled", async () => {
		const first = await account();
		const second = await account();
		await first.listing("Field App", "Acme", 33);
		await second.listing("Field App", "Acme", 33);
		const controller = new AbortController();
		const summary = await runDeadlineReminders(controller.signal, deps({ send: async (destination, message) => { controller.abort(); sent.push({ to: label(destination), message }); return { status: "sent" }; } }));
		expect(summary.accounts).toBe(1);
		expect(sent).toHaveLength(1);
	});
});
