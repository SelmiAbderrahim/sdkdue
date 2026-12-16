import { channelEmailRecipient, db, notificationChannel, type NotificationChannelRow } from "@sdkdue/db";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { NotificationSendError } from "../../lib/retry";
import { SsrfBlockedError } from "../../lib/ssrf";
import { sealConfig, type ChannelConfig } from "./config";
import { emailBody, sendChannelMessage, webhookRequest, type ChannelMessage } from "./send";
import { vendorUrlError } from "./target";

const sendMail = vi.hoisted(() => vi.fn());
const safeFetch = vi.hoisted(() => vi.fn());
vi.mock("../../lib/mail-transport", () => ({ sendMail }));
vi.mock("../../lib/ssrf", async (importActual) => ({ ...(await importActual<typeof import("../../lib/ssrf")>()), safeFetch }));

useCleanDatabase();

const env = { ...process.env };
beforeEach(() => {
	process.env.RESEND_API_KEY = "re_test";
	process.env.EMAIL_FROM = "SDKDue <ops@sdkdue.test>";
	sendMail.mockReset().mockResolvedValue("id");
	safeFetch.mockReset().mockImplementation(async () => new Response("ok", { status: 200 }));
});
afterEach(() => {
	process.env = { ...env };
	vi.restoreAllMocks();
});

const message: ChannelMessage = {
	subject: "Subject",
	title: "Title <!channel> @everyone",
	lines: ["Line *one* & <two>"],
	link: "https://sdkdue.test/dashboard",
	locale: "en",
};

async function channel(type: NotificationChannelRow["type"], config: ChannelConfig | string, userId?: string) {
	const owner = userId ?? (await createTestUser()).id;
	const [row] = await db
		.insert(notificationChannel)
		.values({ userId: owner, type, name: "C", config: typeof config === "string" ? config : sealConfig(config) })
		.returning();
	return row!;
}
const posted = () => ({ url: safeFetch.mock.calls.at(-1)![0] as string, init: safeFetch.mock.calls.at(-1)![1] as RequestInit & { headers: Record<string, string> } });

describe("sendChannelMessage", () => {
	it("escapes text for Slack and Discord so nothing pings or formats", async () => {
		await expect(sendChannelMessage(await channel("slack", { webhookUrl: "https://hooks.slack.com/services/a/b/c" }), message)).resolves.toEqual({ status: "sent" });
		const slack = JSON.parse(posted().init.body as string);
		expect(slack.text).toBe("Title &lt;!channel&gt; @everyone");
		expect(slack.blocks[0].text.type).toBe("plain_text");
		expect(posted().init.redirect).toBe("error");

		await sendChannelMessage(await channel("discord", { webhookUrl: "https://discord.com/api/webhooks/1/x" }), { ...message, link: null });
		const discord = JSON.parse(posted().init.body as string);
		expect(discord.allowed_mentions).toEqual({ parse: [] });
		expect(discord.content).toContain("\\*one\\*");
		await sendChannelMessage(await channel("discord", { webhookUrl: "https://discord.com/api/webhooks/1/x" }), { ...message, lines: ["y".repeat(3000)] });
		expect(JSON.parse(posted().init.body as string).content).toHaveLength(2000);
	});

	it("sends plain text to Telegram", async () => {
		await sendChannelMessage(await channel("telegram", { botToken: "123:abc", chatId: "7" }), message);
		expect(posted().url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
		const body = JSON.parse(posted().init.body as string);
		expect(body).toEqual({ chat_id: "7", text: `${message.title}\n\n${message.lines[0]}\n\n${message.link}` });
	});

	it("signs webhook deliveries", async () => {
		await sendChannelMessage(await channel("webhook", { url: "https://example.com/in", signingSecret: "s3" }), message);
		const { init } = posted();
		const body = init.body as string;
		expect(JSON.parse(body)).toMatchObject({ version: 1, event: "message", title: message.title });
		expect(init.headers["X-SDKDue-Signature"]).toBe(`sha256=${createHmac("sha256", "s3").update(body).digest("hex")}`);
		const fixed = webhookRequest(message, "s3", "00000000-0000-4000-8000-000000000000", new Date(0));
		expect(fixed.headers["Idempotency-Key"]).toBe("00000000-0000-4000-8000-000000000000");
		expect(fixed.headers["X-SDKDue-Timestamp"]).toBe("1970-01-01T00:00:00.000Z");
	});

	it("mails the account address and confirmed recipients only, one by one", async () => {
		const owner = await createTestUser();
		const row = await channel("email", {}, owner.id);
		await db.insert(channelEmailRecipient).values([
			{ channelId: row.channelId, userId: owner.id, email: "yes@example.com", confirmedAt: new Date().toISOString() },
			{ channelId: row.channelId, userId: owner.id, email: "no@example.com" },
		]);
		await expect(sendChannelMessage(row, message)).resolves.toEqual({ status: "sent" });
		expect(sendMail.mock.calls.map((call) => call[0].to).sort()).toEqual([owner.email, "yes@example.com"].sort());

		sendMail.mockReset().mockRejectedValueOnce(new NotificationSendError("no", 422)).mockResolvedValue("id");
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		await expect(sendChannelMessage(row, message)).resolves.toEqual({ status: "failed", reason: "rejected", httpStatus: 422 });
	});

	it("sends a reminder's own text, HTML and versioned payload, and only extra recipients when asked", async () => {
		const owner = await createTestUser();
		const row = await channel("email", {}, owner.id);
		await db.insert(channelEmailRecipient).values({ channelId: row.channelId, userId: owner.id, email: "yes@example.com", confirmedAt: new Date().toISOString() });
		const reminder: ChannelMessage = { ...message, html: "<!DOCTYPE html><p>own</p>", text: "own text", payload: { event: "reminder.stages", data: { groups: [] } } };
		await expect(sendChannelMessage(row, reminder, { emailRecipients: "extra" })).resolves.toEqual({ status: "sent" });
		expect(sendMail.mock.calls.map((call) => call[0].to)).toEqual(["yes@example.com"]);
		expect(sendMail.mock.calls[0]![0]).toMatchObject({ html: "<!DOCTYPE html><p>own</p>", text: "own text" });

		await sendChannelMessage(await channel("webhook", { url: "https://example.com/in", signingSecret: "s3" }), reminder);
		const { init } = posted();
		expect(JSON.parse(init.body as string)).toMatchObject({ version: 1, event: "reminder.stages", groups: [] });
		expect(init.headers["X-SDKDue-Event"]).toBe("reminder.stages");
	});

	it("logs instead of sending without platform mail", async () => {
		delete process.env.RESEND_API_KEY;
		const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
		const owner = await createTestUser();
		await expect(sendChannelMessage(await channel("email", {}, owner.id), message)).resolves.toEqual({ status: "logged" });
		expect(sendMail).not.toHaveBeenCalled();
		expect(JSON.stringify(log.mock.calls)).not.toContain(owner.email);
	});

	it("reports a config failure for an owner who is gone", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const row = await channel("email", {});
		await expect(sendChannelMessage({ ...row, userId: "nobody" }, message)).resolves.toEqual({ status: "failed", reason: "config" });
	});

	it("never sends with an unreadable, incomplete or off-vendor configuration", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		for (const [type, config] of [
			["slack", "junk"],
			["slack", {}],
			["slack", { webhookUrl: "https://evil.example.com/x" }],
			["telegram", { botToken: "1:a" }],
			["webhook", { url: "https://example.com" }],
		] as const) {
			await expect(sendChannelMessage(await channel(type, config), message)).resolves.toEqual({ status: "failed", reason: "config" });
		}
		expect(safeFetch).not.toHaveBeenCalled();
		expect(JSON.stringify(warn.mock.calls)).not.toContain("evil");
	});

	it("retries transient failures and classifies the outcome", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const row = await channel("slack", { webhookUrl: "https://hooks.slack.com/services/a/b/c" });
		safeFetch.mockReset().mockImplementationOnce(async () => new Response(null, { status: 503 })).mockImplementation(async () => new Response(null, { status: 200 }));
		await expect(sendChannelMessage(row, message, { retryDelaysMs: [0] })).resolves.toEqual({ status: "sent" });
		expect(safeFetch).toHaveBeenCalledTimes(2);
		safeFetch.mockReset().mockRejectedValue(new SsrfBlockedError("x"));
		await expect(sendChannelMessage(row, message, { retryDelaysMs: [] })).resolves.toEqual({ status: "failed", reason: "blocked" });
		safeFetch.mockReset().mockRejectedValue(new TypeError("fetch failed"));
		await expect(sendChannelMessage(row, message, { retryDelaysMs: [] })).resolves.toEqual({ status: "failed", reason: "unreachable" });
	});
});

describe("emailBody", () => {
	it("escapes content and sets the direction", () => {
		const { html, text } = emailBody({ ...message, locale: "ar", link: null });
		expect(html).toContain('dir="rtl"');
		expect(html).toContain("&lt;two&gt;");
		expect(html).not.toContain("<a ");
		expect(text).toBe(`${message.title}\n\n${message.lines[0]}`);
	});
});

describe("vendorUrlError", () => {
	it("accepts only the vendor's own webhook shapes", () => {
		expect(vendorUrlError("slack", "https://hooks.slack.com/services/a/b/c")).toBeNull();
		expect(vendorUrlError("discord", "https://discordapp.com/api/webhooks/12/x")).toBeNull();
		expect(vendorUrlError("webhook", "https://example.com/any?x=1")).toBeNull();
		// Webhook bodies carry listing data and a signature: plain http is refused.
		expect(vendorUrlError("webhook", "http://example.com/any?x=1")).toBe("errors.webhookDestination");
		for (const [type, url] of [
			["slack", "https://hooks.slack.com:8443/services/a/b/c"],
			["slack", "https://hooks.slack.com/services/a/b/c?x=1"],
			["slack", "https://hooks.slack.com/other"],
			["discord", "https://discord.com.evil.test/api/webhooks/1/x"],
			["webhook", "https://example.com/#frag"],
			["webhook", "not a url"],
		] as const) expect(vendorUrlError(type, url), url).not.toBeNull();
	});
});
