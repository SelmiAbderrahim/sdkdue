import type { ChannelType } from "@sdkdue/db/validation-channel";

export type { ChannelType };

/** A channel as the owner's list returns it: never a URL path, a token or a signing secret. */
export interface NotificationChannel {
	channelId: string;
	type: ChannelType;
	name: string;
	enabled: boolean;
	createdAt: string;
	/** Host-only label; `null` for email channels. */
	destination: string | null;
	recipients: { email: string; confirmed: boolean }[];
}

export type CreateChannelInput =
	| { type: "email"; name: string; recipients?: string[] }
	| { type: "slack" | "discord"; name: string; webhookUrl: string }
	| { type: "telegram"; name: string; botToken: string; chatId: string }
	| { type: "webhook"; name: string; url: string };

export interface UpdateChannelInput {
	channelId: string;
	name?: string;
	enabled?: boolean;
	webhookUrl?: string;
	botToken?: string;
	chatId?: string;
	url?: string;
	recipients?: string[];
}

export interface CreatedChannel {
	channelId: string;
	/** Webhook channels only, returned once. */
	signingSecret?: string;
}

/** `logged`: this deployment has no platform mail, so the email was recorded instead of sent. */
export type ChannelTestResult =
	| { status: "sent" }
	| { status: "logged" }
	| { status: "failed"; reason: "blocked" | "rejected" | "unreachable" | "config"; httpStatus?: number };
