import { describe, expect, it } from "vitest";
import { apiChannelId, apiConfirmChannelRecipient, apiCreateChannel, apiUpdateChannel, MAX_CHANNEL_RECIPIENTS } from "./validation-channel";

const botToken = `123456:${"A".repeat(35)}`;

describe("channel contracts", () => {
	it("accepts each type with its own destination", () => {
		for (const input of [
			{ type: "email", name: "Ops" },
			{ type: "slack", name: "Ops", webhookUrl: "https://hooks.slack.com/services/a/b/c" },
			{ type: "discord", name: "Ops", webhookUrl: "https://discord.com/api/webhooks/1/abc" },
			{ type: "telegram", name: "Ops", botToken, chatId: "-100200" },
			{ type: "telegram", name: "Ops", botToken, chatId: "@channel_name" },
			{ type: "webhook", name: "Ops", url: "https://example.com/hook" },
		]) expect(apiCreateChannel.safeParse(input).success, input.type).toBe(true);
	});

	it("rejects unknown types, foreign fields and malformed secrets", () => {
		for (const input of [
			{ type: "sms", name: "Ops" },
			{ type: "email", name: "" },
			{ type: "slack", name: "Ops", url: "https://example.com" },
			{ type: "telegram", name: "Ops", botToken: "nope", chatId: "1" },
			{ type: "telegram", name: "Ops", botToken, chatId: "a b" },
			{ type: "webhook", name: "Ops", url: "not a url" },
			{ type: "email", name: "Ops", userId: "someone-else" },
		]) expect(apiCreateChannel.safeParse(input).success).toBe(false);
	});

	it("normalises, de-duplicates and caps extra recipients", () => {
		const parsed = apiCreateChannel.parse({ type: "email", name: "Ops", recipients: [" A@Example.com ", "a@example.com"] });
		expect(parsed).toMatchObject({ recipients: ["a@example.com"] });
		const many = Array.from({ length: MAX_CHANNEL_RECIPIENTS + 1 }, (_, i) => `u${i}@example.com`);
		expect(apiCreateChannel.safeParse({ type: "email", name: "Ops", recipients: many }).success).toBe(false);
	});

	it("keeps updates strict and ids and tokens bounded", () => {
		expect(apiUpdateChannel.safeParse({ channelId: "c1", enabled: false }).success).toBe(true);
		expect(apiUpdateChannel.safeParse({ channelId: "c1", type: "slack" }).success).toBe(false);
		expect(apiChannelId.safeParse({ channelId: "" }).success).toBe(false);
		expect(apiConfirmChannelRecipient.safeParse({ token: "a".repeat(32) }).success).toBe(true);
		expect(apiConfirmChannelRecipient.safeParse({ token: "../etc" }).success).toBe(false);
	});
});
