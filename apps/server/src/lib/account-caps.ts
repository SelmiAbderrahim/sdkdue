import { TRPCError } from "@trpc/server";
import type { Translator } from "./i18n";

/**
 * Per-account ceilings so one account cannot grow a table without bound
 * (storage, list payloads, and — for API keys — a multiplied rate limit).
 * ponytail: channels and API keys count, then insert, so a concurrent burst can
 * overshoot by a few rows. The portfolio caps are exact: they are checked under the
 * account lock of `services/listings/account.ts`.
 */
export const ACCOUNT_CAPS = {
	notificationChannels: { max: 20, messageKey: "errors.channelLimit" },
	apiKeys: { max: 20, messageKey: "errors.apiKeyLimit" },
	/** Archived ones included. Bounds what the portfolio list reads. */
	listings: { max: 500, messageKey: "errors.itemLimit" },
	developerAccounts: { max: 100, messageKey: "errors.itemLimit" },
	extensionsPerTarget: { max: 50, messageKey: "errors.itemLimit" },
	evidencePerListing: { max: 200, messageKey: "errors.itemLimit" },
} as const;

export function assertBelowCap(current: number, cap: keyof typeof ACCOUNT_CAPS, t: Translator): void {
	const { max, messageKey } = ACCOUNT_CAPS[cap];
	if (current >= max) throw new TRPCError({ code: "BAD_REQUEST", message: t(messageKey, { max }) });
}
