/**
 * Destination rules, checked when a channel is saved and again before each send.
 * Vendor credentials only ever travel to the vendor's own host; every URL also
 * passes the strict egress policy of `lib/ssrf.ts`.
 */
import type { ChannelType } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import type { Translator } from "../../lib/i18n";
import { assertOutboundUrlAllowed, SsrfBlockedError } from "../../lib/ssrf";
import { FieldValidationError } from "../../trpc/validation-errors";

/** Translation key of the problem with a vendor URL, or `null` when it is acceptable. */
export function vendorUrlError(type: ChannelType, raw: string): string | null {
	const key = type === "slack" ? "errors.slackDestination" : type === "discord" ? "errors.discordDestination" : "errors.webhookDestination";
	try {
		const url = new URL(raw);
		if (url.username || url.password || url.hash) return key;
		if (type === "webhook") return url.protocol === "https:" ? null : key;
		if (url.protocol !== "https:" || url.port || url.search) return key;
		if (type === "slack") return url.hostname === "hooks.slack.com" && /^\/services\/[^/]+\/[^/]+\/[^/]+$/.test(url.pathname) ? null : key;
		return ["discord.com", "discordapp.com"].includes(url.hostname) && /^\/api\/webhooks\/\d+\/[^/]+$/.test(url.pathname) ? null : key;
	} catch {
		return key;
	}
}

export async function assertChannelUrl(type: ChannelType, url: string, field: "url" | "webhookUrl", t: Translator): Promise<void> {
	let key = vendorUrlError(type, url);
	if (!key) {
		try { await assertOutboundUrlAllowed(url); }
		catch (error) {
			if (!(error instanceof SsrfBlockedError)) throw error;
			key = "errors.destinationBlocked";
		}
	}
	if (key) throw new TRPCError({ code: "BAD_REQUEST", message: t(key), cause: new FieldValidationError(field, key) });
}
