// ---------------------------------------------------------------------------
// Notification-channel constants. No Zod and no Node imports: the analytics
// catalogue reads them from the web entry chunk. Contracts: validation-channel.ts.
// ---------------------------------------------------------------------------

/** Extra (double opt-in) addresses on one email channel. */
export const MAX_CHANNEL_RECIPIENTS = 10;

export const CHANNEL_TYPES = ["email", "slack", "discord", "telegram", "webhook"] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];
