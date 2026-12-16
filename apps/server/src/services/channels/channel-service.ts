/**
 * Owner-scoped channel storage. Every statement filters by the signed-in
 * `userId`; a foreign or missing id is the same NOT_FOUND.
 */
import {
	channelEmailRecipient,
	db,
	notificationChannel,
	type CreateChannelInput,
	type NotificationChannelRow,
	type UpdateChannelInput,
} from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq } from "drizzle-orm";
import { markSetupSteps } from "../engagement/setup-progress";
import { assertBelowCap } from "../../lib/account-caps";
import type { Translator } from "../../lib/i18n";
import { describeDestination, newSigningSecret, openConfig, sealConfig, type ChannelConfig } from "./config";
import { setRecipients, type PendingConfirmation } from "./recipients";
import { assertChannelUrl } from "./target";

const owned = (userId: string, channelId: string) => and(eq(notificationChannel.userId, userId), eq(notificationChannel.channelId, channelId));

export async function requireChannel(userId: string, channelId: string, t: Translator): Promise<NotificationChannelRow> {
	const [row] = await db.select().from(notificationChannel).where(owned(userId, channelId));
	if (!row) throw new TRPCError({ code: "NOT_FOUND", message: t("errors.channelNotFound") });
	return row;
}

/** Masked rows: never the sealed config, a URL path, a token or a signing secret. */
export async function listChannels(userId: string) {
	const [channels, recipients] = await Promise.all([
		db.select().from(notificationChannel).where(eq(notificationChannel.userId, userId)).orderBy(asc(notificationChannel.createdAt), asc(notificationChannel.channelId)),
		db.select().from(channelEmailRecipient).where(eq(channelEmailRecipient.userId, userId)).orderBy(asc(channelEmailRecipient.email)),
	]);
	return channels.map((channel) => ({
		channelId: channel.channelId,
		type: channel.type,
		name: channel.name,
		enabled: channel.enabled,
		createdAt: channel.createdAt,
		destination: describeDestination(channel.type, channel.config),
		recipients: recipients
			.filter((row) => row.channelId === channel.channelId)
			.map((row) => ({ email: row.email, confirmed: row.confirmedAt !== null })),
	}));
}

export interface CreatedChannel {
	channelId: string;
	/** Webhook channels only, returned once. */
	signingSecret?: string;
	pending: PendingConfirmation[];
}

export async function createChannel(userId: string, input: CreateChannelInput, t: Translator): Promise<CreatedChannel> {
	const emails = input.type === "email" ? (input.recipients ?? []) : [];

	let config: ChannelConfig = {};
	if (input.type === "slack" || input.type === "discord") {
		await assertChannelUrl(input.type, input.webhookUrl, "webhookUrl", t);
		config = { webhookUrl: input.webhookUrl };
	} else if (input.type === "telegram") {
		config = { botToken: input.botToken, chatId: input.chatId };
	} else if (input.type === "webhook") {
		await assertChannelUrl("webhook", input.url, "url", t);
		config = { url: input.url, signingSecret: newSigningSecret() };
	}

	const [existing] = await db.select({ value: count() }).from(notificationChannel).where(eq(notificationChannel.userId, userId));
	assertBelowCap(existing?.value ?? 0, "notificationChannels", t);

	return db.transaction(async (tx) => {
		const [row] = await tx
			.insert(notificationChannel)
			.values({ userId, type: input.type, name: input.name, config: sealConfig(config) })
			.returning({ channelId: notificationChannel.channelId });
		const channelId = row!.channelId;
		await markSetupSteps(userId, ["reminders"], tx);
		const pending = await setRecipients(tx, userId, channelId, emails);
		return { channelId, signingSecret: config.signingSecret, pending };
	});
}

export async function updateChannel(userId: string, input: UpdateChannelInput, t: Translator): Promise<PendingConfirmation[]> {
	const channel = await requireChannel(userId, input.channelId, t);
	const config = openConfig(channel.config);
	let changed = false;

	if ((channel.type === "slack" || channel.type === "discord") && input.webhookUrl) {
		await assertChannelUrl(channel.type, input.webhookUrl, "webhookUrl", t);
		config.webhookUrl = input.webhookUrl;
		changed = true;
	}
	if (channel.type === "telegram" && (input.botToken || input.chatId)) {
		config.botToken = input.botToken ?? config.botToken;
		config.chatId = input.chatId ?? config.chatId;
		changed = true;
	}
	if (channel.type === "webhook" && input.url) {
		await assertChannelUrl("webhook", input.url, "url", t);
		config.url = input.url;
		changed = true;
	}
	const emails = channel.type === "email" ? input.recipients : undefined;

	return db.transaction(async (tx) => {
		await tx
			.update(notificationChannel)
			.set({
				...(input.name !== undefined ? { name: input.name } : {}),
				...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
				...(changed ? { config: sealConfig(config) } : {}),
				updatedAt: new Date().toISOString(),
			})
			.where(owned(userId, input.channelId));
		return emails ? setRecipients(tx, userId, input.channelId, emails) : [];
	});
}

export async function removeChannel(userId: string, channelId: string, t: Translator): Promise<void> {
	const rows = await db.delete(notificationChannel).where(owned(userId, channelId)).returning({ id: notificationChannel.channelId });
	if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: t("errors.channelNotFound") });
}
