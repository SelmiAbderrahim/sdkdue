/**
 * Sealed channel configuration. Destinations and secrets live only inside one
 * AES-256-GCM envelope in `notification_channel.config`; reads that leave the
 * server go through `describeDestination`, which never returns a path, query,
 * token or signing secret.
 */
import { randomBytes } from "node:crypto";
import type { ChannelType } from "@sdkdue/db";
import { z } from "zod";
import { decrypt, encrypt } from "../../lib/crypto";

const PREFIX = "sdkdue-channel:v1:";

const schema = z
	.object({
		webhookUrl: z.string().optional(),
		botToken: z.string().optional(),
		chatId: z.string().optional(),
		url: z.string().optional(),
		signingSecret: z.string().optional(),
	})
	.strict();

export type ChannelConfig = z.infer<typeof schema>;

export const newSigningSecret = () => randomBytes(32).toString("hex");

export function sealConfig(config: ChannelConfig): string {
	return PREFIX + encrypt(JSON.stringify(schema.parse(config)));
}

/** Throws when the envelope is unreadable (for example after a key rotation). Never falls back to the raw value. */
export function openConfig(sealed: string): ChannelConfig {
	if (!sealed.startsWith(PREFIX)) throw new Error("Unreadable channel configuration");
	return schema.parse(JSON.parse(decrypt(sealed.slice(PREFIX.length))));
}

/** A host-only label for the owner's channel list; `null` for email (the recipients are listed instead). */
export function describeDestination(type: ChannelType, sealed: string): string | null {
	if (type === "email") return null;
	try {
		const config = openConfig(sealed);
		if (type === "telegram") return "api.telegram.org/…";
		return `${new URL((type === "webhook" ? config.url : config.webhookUrl) ?? "").hostname}/…`;
	} catch {
		return "••••";
	}
}
