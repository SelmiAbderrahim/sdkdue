// channel.* — ownership, masking, plan limits, double opt-in and test sends.
import { channelEmailRecipient, db, notificationChannel } from "@sdkdue/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";

const sendMail = vi.hoisted(() => vi.fn());
const safeFetch = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/mail-transport", () => ({ sendMail }));
vi.mock("../../../lib/ssrf", async (importActual) => {
	const actual = await importActual<typeof import("../../../lib/ssrf")>();
	return {
		...actual,
		safeFetch,
		// Real destination rules, without real DNS.
		assertOutboundUrlAllowed: (url: string) => actual.assertOutboundUrlAllowed(url, async () => [{ address: "93.184.216.34", family: 4 }]),
	};
});

useCleanDatabase();

const env = { ...process.env };
beforeEach(() => {
	process.env.RESEND_API_KEY = "re_test";
	process.env.EMAIL_FROM = "SDKDue <ops@sdkdue.test>";
	sendMail.mockReset().mockResolvedValue("id");
	safeFetch.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
});
afterEach(() => {
	process.env = { ...env };
	vi.restoreAllMocks();
});

const SLACK = "https://hooks.slack.com/services/T000/B000/secretpart";
const DISCORD = "https://discord.com/api/webhooks/123/secretpart";
const TOKEN = "123456:abcdefghijklmnopqrstuvwx";
const linkToken = () => new URL(sendMail.mock.calls.at(-1)![0].text.match(/https?:\/\/\S+/)![0]).searchParams.get("token")!;

async function account() {
	const user = await createTestUser();
	return { user, api: authedCaller({ id: user.id }).channel };
}

describe("channel router", () => {
	it("requires a session", async () => {
		await expect(publicCaller().channel.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("creates every type, seals the destination and returns only a masked view", async () => {
		const { api } = await account();
		await api.create({ type: "email", name: "Mail" });
		await api.create({ type: "slack", name: "Slack", webhookUrl: SLACK });
		await api.create({ type: "discord", name: "Discord", webhookUrl: DISCORD });
		await api.create({ type: "telegram", name: "Telegram", botToken: TOKEN, chatId: "@ops_room" });
		const hook = await api.create({ type: "webhook", name: "Hook", url: "https://example.com/in/secretpart" });
		expect(hook.signingSecret).toMatch(/^[0-9a-f]{64}$/);

		const list = await api.list();
		expect(list.map((channel) => [channel.type, channel.destination]).sort()).toEqual([
			["discord", "discord.com/…"],
			["email", null],
			["slack", "hooks.slack.com/…"],
			["telegram", "api.telegram.org/…"],
			["webhook", "example.com/…"],
		]);
		const stored = JSON.stringify(await db.select().from(notificationChannel));
		for (const secret of ["secretpart", TOKEN, hook.signingSecret!]) {
			expect(stored).not.toContain(secret);
			expect(JSON.stringify(list)).not.toContain(secret);
		}
	});

	it("shows a placeholder for a destination that can no longer be read", async () => {
		const { user, api } = await account();
		await db.insert(notificationChannel).values({ userId: user.id, type: "slack", name: "Old", config: "not-sealed" });
		expect((await api.list())[0]!.destination).toBe("••••");
	});

	it("rejects foreign vendor hosts and private destinations on the right field", async () => {
		const { api } = await account();
		for (const webhookUrl of ["https://evil.example.com/services/T/B/x", "http://hooks.slack.com/services/T/B/x", "https://u:p@hooks.slack.com/services/T/B/x"]) {
			await expect(api.create({ type: "slack", name: "S", webhookUrl })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Use an HTTPS Slack webhook at hooks.slack.com/services/team/channel/token." });
		}
		await expect(api.create({ type: "discord", name: "D", webhookUrl: "https://discord.com/nope" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(api.create({ type: "webhook", name: "W", url: "ftp://example.com/x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(api.create({ type: "webhook", name: "W", url: "https://169.254.169.254/latest" })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "This destination is not allowed. Use a public HTTPS address." });
		expect(await db.$count(notificationChannel)).toBe(0);
	});

	it("keeps channels inside their owner's account", async () => {
		const owner = await account();
		const other = await account();
		const { channelId } = await owner.api.create({ type: "email", name: "Mine" });
		expect(await other.api.list()).toEqual([]);
		for (const call of [
			() => other.api.update({ channelId, name: "Taken" }),
			() => other.api.remove({ channelId }),
			() => other.api.test({ channelId }),
		]) await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND", message: "Notification channel not found" });
		expect((await owner.api.list())[0]!.name).toBe("Mine");
	});

	it("updates name, state and destination, keeping secrets that are not sent", async () => {
		const { api } = await account();
		const slack = await api.create({ type: "slack", name: "S", webhookUrl: SLACK });
		const telegram = await api.create({ type: "telegram", name: "T", botToken: TOKEN, chatId: "100" });
		const hook = await api.create({ type: "webhook", name: "W", url: "https://example.com/a" });
		const config = async (channelId: string) => (await db.query.notificationChannel.findFirst({ where: (row, { eq }) => eq(row.channelId, channelId) }))!.config;

		const before = await config(slack.channelId);
		await api.update({ channelId: slack.channelId, name: "Renamed", enabled: false });
		expect(await config(slack.channelId)).toBe(before);
		await api.update({ channelId: slack.channelId, webhookUrl: "https://hooks.slack.com/services/T1/B1/next" });
		expect(await config(slack.channelId)).not.toBe(before);
		await api.update({ channelId: telegram.channelId, chatId: "200" });
		await api.update({ channelId: telegram.channelId, botToken: "654321:abcdefghijklmnopqrstuvwx" });
		await api.update({ channelId: hook.channelId, url: "https://other.example.org/b" });

		const list = await api.list();
		expect(list.find((channel) => channel.channelId === slack.channelId)).toMatchObject({ name: "Renamed", enabled: false });
		expect(list.find((channel) => channel.channelId === hook.channelId)!.destination).toBe("other.example.org/…");
		await api.remove({ channelId: hook.channelId });
		expect(await api.list()).toHaveLength(2);
	});

	it("caps the channels of one account", async () => {
		const { api } = await account();
		for (let index = 0; index < 20; index++) await api.create({ type: "email", name: `Mail ${index}` });
		await expect(api.create({ type: "email", name: "One more" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

});

describe("extra recipients", () => {
	it("mails a one-time link, and confirms once", async () => {
		const { api } = await account();
		const { channelId } = await api.create({ type: "email", name: "Mail", recipients: ["B@Example.com", "b@example.com"] });
		expect(sendMail).toHaveBeenCalledTimes(1);
		expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: "b@example.com", subject: "Confirm your SDKDue email reminders" });
		const token = linkToken();
		expect(JSON.stringify(await db.select().from(channelEmailRecipient))).not.toContain(token);

		const someone = await account();
		await expect(someone.api.confirmRecipient({ token })).resolves.toEqual({ success: true });
		await expect(someone.api.confirmRecipient({ token })).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect((await api.list())[0]!.recipients).toEqual([{ email: "b@example.com", confirmed: true }]);

		// A kept, confirmed address is not mailed again; a removed one is deleted.
		await api.update({ channelId, recipients: ["b@example.com", "c@example.com"] });
		expect(sendMail).toHaveBeenCalledTimes(2);
		await api.update({ channelId, recipients: ["c@example.com"] });
		expect(sendMail).toHaveBeenCalledTimes(2);
		expect((await api.list())[0]!.recipients).toEqual([{ email: "c@example.com", confirmed: false }]);
	});

	it("sends a fresh link only after the previous one expired", async () => {
		const { api } = await account();
		const { channelId } = await api.create({ type: "email", name: "Mail", recipients: ["b@example.com"] });
		const first = linkToken();
		await api.update({ channelId, recipients: ["b@example.com"] });
		expect(sendMail).toHaveBeenCalledTimes(1);
		await db.update(channelEmailRecipient).set({ tokenExpiresAt: "2000-01-01T00:00:00.000Z" });
		await expect(api.confirmRecipient({ token: first })).rejects.toMatchObject({ code: "NOT_FOUND" });
		await api.update({ channelId, recipients: ["b@example.com"] });
		expect(sendMail).toHaveBeenCalledTimes(2);
		expect(linkToken()).not.toBe(first);
	});

	it("never fails the write when mail is missing or refused, and logs no address", async () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const { api } = await account();
		sendMail.mockRejectedValueOnce(new Error("b@example.com refused"));
		await api.create({ type: "email", name: "Mail", recipients: ["b@example.com"] });
		delete process.env.RESEND_API_KEY;
		await api.create({ type: "email", name: "Mail 2", recipients: ["c@example.com"] });
		expect(sendMail).toHaveBeenCalledTimes(1);
		expect(JSON.stringify([log.mock.calls, warn.mock.calls])).not.toContain("example.com");
	});

	it("bounds confirmation mail per account", async () => {
		const { api } = await account();
		const batch = (from: number) => Array.from({ length: 10 }, (_, index) => `r${from + index}@example.com`);
		for (const from of [0, 10, 20]) await api.create({ type: "email", name: `Mail ${from}`, recipients: batch(from) });
		expect(sendMail).toHaveBeenCalledTimes(20);
	});
});

describe("channel.test", () => {
	it("sends the localized test message without retries, then rate limits", async () => {
		const { user } = await account();
		const api = authedCaller({ id: user.id, language: "fr" }).channel;
		const { channelId } = await api.create({ type: "email", name: "Ops" });
		await expect(api.test({ channelId })).resolves.toEqual({ status: "sent" });
		expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: user.email, subject: "Message de test SDKDue" });
		for (let index = 0; index < 4; index++) await api.test({ channelId });
		await expect(api.test({ channelId })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
		expect(sendMail).toHaveBeenCalledTimes(5);
	});
});
