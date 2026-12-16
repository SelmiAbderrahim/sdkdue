import { z } from "./zod";
import { isFutureUtcExpiry } from "./api-key-expiry";

// ---------------------------------------------------------------------------
// Zod contracts for API keys and support requests.
// ---------------------------------------------------------------------------

export const apiCreateApiKey = z
	.object({
		name: z.string().trim().min(1).max(100),
		scope: z.enum(["read", "full"]).default("read"),
		expiresAt: z.string().datetime().refine(isFutureUtcExpiry, "Expiry date must be after today (UTC)").nullable().optional(),
	})
	.strict();

export const apiRevokeApiKey = z
	.object({
		apiKeyId: z.string().min(1).max(64),
	})
	.strict();

export const apiCreateSupportRequest = z.object({
	category: z.enum(["technical", "account", "other"]),
	message: z.string().trim().min(1).max(5000),
}).strict();
