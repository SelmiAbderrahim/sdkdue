import { z } from "./zod";
import { CHANNEL_TYPES, MAX_CHANNEL_RECIPIENTS, type ChannelType } from "./channel-constants";

// ---------------------------------------------------------------------------
// Zod contracts for the notification-channel API. Destination rules that need
// the network or vendor allowlists live in the server's channel module.
// ---------------------------------------------------------------------------

export { CHANNEL_TYPES, MAX_CHANNEL_RECIPIENTS, type ChannelType };

const name = z.string().trim().min(1).max(100);
const secretUrl = z.string().trim().url().max(2048);
const botToken = z.string().trim().regex(/^\d{3,20}:[A-Za-z0-9_-]{20,100}$/, "errors.telegramBotToken");
const chatId = z.string().trim().regex(/^(-?\d{1,20}|@[A-Za-z0-9_]{4,32})$/, "errors.telegramChatId");
const recipients = z
	.array(z.string().trim().toLowerCase().email().max(254))
	.max(MAX_CHANNEL_RECIPIENTS)
	.transform((list) => [...new Set(list)]);

export const apiCreateChannel = z.discriminatedUnion("type", [
	z.object({ type: z.literal("email"), name, recipients: recipients.optional() }).strict(),
	z.object({ type: z.literal("slack"), name, webhookUrl: secretUrl }).strict(),
	z.object({ type: z.literal("discord"), name, webhookUrl: secretUrl }).strict(),
	z.object({ type: z.literal("telegram"), name, botToken, chatId }).strict(),
	z.object({ type: z.literal("webhook"), name, url: secretUrl }).strict(),
]);

/** Secrets are optional on update: leaving one out keeps the stored value. */
export const apiUpdateChannel = z
	.object({
		channelId: z.string().min(1).max(64),
		name: name.optional(),
		enabled: z.boolean().optional(),
		webhookUrl: secretUrl.optional(),
		botToken: botToken.optional(),
		chatId: chatId.optional(),
		url: secretUrl.optional(),
		recipients: recipients.optional(),
	})
	.strict();

export const apiChannelId = z.object({ channelId: z.string().min(1).max(64) }).strict();

export const apiConfirmChannelRecipient = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,128}$/) }).strict();

export type CreateChannelInput = z.infer<typeof apiCreateChannel>;
export type UpdateChannelInput = z.infer<typeof apiUpdateChannel>;
