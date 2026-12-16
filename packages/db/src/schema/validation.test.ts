import { describe, expect, it } from "vitest";
import { apiCreateApiKey, apiCreateSupportRequest, apiRevokeApiKey } from "./validation";

describe("API key contracts", () => {
	it("defaults to a read-only key and trims the name", () => {
		expect(apiCreateApiKey.parse({ name: " CI " })).toEqual({ name: "CI", scope: "read" });
	});

	it("rejects past expiry dates and unknown fields", () => {
		expect(apiCreateApiKey.safeParse({ name: "CI", expiresAt: "2000-01-01T00:00:00.000Z" }).success).toBe(false);
		expect(apiCreateApiKey.safeParse({ name: "CI", userId: "x" }).success).toBe(false);
		expect(apiRevokeApiKey.safeParse({ apiKeyId: "" }).success).toBe(false);
	});
});

describe("support request contract", () => {
	it("accepts a bounded message in a known category", () => {
		expect(apiCreateSupportRequest.parse({ category: "account", message: " hi " })).toEqual({ category: "account", message: "hi" });
		expect(apiCreateSupportRequest.safeParse({ category: "other", message: "" }).success).toBe(false);
		expect(apiCreateSupportRequest.safeParse({ category: "billing", message: "hi" }).success).toBe(false);
		expect(apiCreateSupportRequest.safeParse({ category: "sales", message: "hi" }).success).toBe(false);
	});
});
