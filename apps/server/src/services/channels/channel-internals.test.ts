import { channelEmailRecipient, db, notificationChannel } from "@sdkdue/db";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { getTranslator } from "../../lib/i18n";
import * as mail from "../../lib/mail-transport";
import * as ssrf from "../../lib/ssrf";
import { describeDestination, sealConfig } from "./config";
import { confirmationMail, sendConfirmations, setRecipients } from "./recipients";
import { assertChannelUrl } from "./target";

useCleanDatabase();

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("describeDestination", () => {
	it("shows a host and nothing that is secret, even for a damaged envelope", () => {
		expect(describeDestination("email", sealConfig({}))).toBeNull();
		expect(describeDestination("telegram", sealConfig({ botToken: "123:secret", chatId: "1" }))).toBe("api.telegram.org/…");
		expect(describeDestination("webhook", sealConfig({ url: "https://example.com/in/secret?k=1", signingSecret: "s" }))).toBe("example.com/…");
		expect(describeDestination("slack", sealConfig({ webhookUrl: "https://hooks.slack.com/services/a/b/secret" }))).toBe("hooks.slack.com/…");
		for (const type of ["webhook", "slack"] as const) expect(describeDestination(type, sealConfig({}))).toBe("••••");
		expect(describeDestination("webhook", "not-an-envelope")).toBe("••••");
	});
});

describe("assertChannelUrl", () => {
	it("does not turn an unexpected failure into a field error", async () => {
		vi.spyOn(ssrf, "assertOutboundUrlAllowed").mockRejectedValueOnce(new Error("resolver broke"));
		await expect(assertChannelUrl("webhook", "https://example.com/h", "url", getTranslator("en"))).rejects.toThrow("resolver broke");
	});
});

describe("recipient confirmations", () => {
	it("issues a new link for an unconfirmed address without an expiry", async () => {
		const user = await createTestUser();
		const [channel] = await db.insert(notificationChannel).values({ userId: user.id, type: "email", name: "Mail", config: "x" }).returning();
		await db.insert(channelEmailRecipient).values({ userId: user.id, channelId: channel!.channelId, email: "b@example.com", tokenHash: null, tokenExpiresAt: null });
		const pending = await db.transaction((tx) => setRecipients(tx, user.id, channel!.channelId, ["b@example.com"]));
		expect(pending.map((entry) => entry.email)).toEqual(["b@example.com"]);
		expect((await db.query.channelEmailRecipient.findFirst())!.tokenHash).not.toBeNull();
	});

	it("only logs without platform mail, never the address or link", async () => {
		vi.stubEnv("RESEND_API_KEY", "");
		const send = vi.spyOn(mail, "sendMail");
		const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
		await sendConfirmations("u-log", [{ email: "b@example.com", token: "secret-token" }], "Ann", "en");
		expect(send).not.toHaveBeenCalled();
		expect(log).toHaveBeenCalledTimes(1);
		expect(String(log.mock.calls[0])).not.toMatch(/b@example\.com|secret-token/);
	});

	it("mails in the owner's language, escapes the name and stops at the hourly limit", async () => {
		vi.stubEnv("RESEND_API_KEY", "re_test");
		vi.stubEnv("EMAIL_FROM", "SDKDue <ops@sdkdue.test>");
		const send = vi.spyOn(mail, "sendMail").mockResolvedValue(undefined as never);
		const many = Array.from({ length: 25 }, (_, index) => ({ email: `p${index}@example.com`, token: "t" }));
		await sendConfirmations("u-limit", many, "<b>Ann</b>", "ar");
		expect(send).toHaveBeenCalledTimes(20);
		const sent = send.mock.calls[0]![0] as { html: string };
		expect(sent.html).toContain('dir="rtl"');
		expect(sent.html).not.toContain("<b>Ann</b>");
		expect(confirmationMail.admit("u-limit")).toBe(false);
	});
});
