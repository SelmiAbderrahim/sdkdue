/**
 * Support types for the web app.
 *
 * Mirrors the shapes returned by the `support.*` tRPC router
 * (`apps/server/src/trpc/routers/support.ts`).
 *
 * @module types/support
 */

export type SupportCategory = "technical" | "account" | "other";

/** Whether this deployment can deliver a support message (`support.info`). */
export interface SupportInfo {
	available: boolean;
}

export interface SupportSubmitInput {
	category: SupportCategory;
	message: string;
}

/** Result of `support.submit`: the message was emailed. Any other outcome is an error. */
export interface SupportSubmitResult {
	status: "delivered";
}
