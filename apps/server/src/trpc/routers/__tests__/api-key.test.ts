import { apiKey, db } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller } from "../../../../test/trpc-caller";

useCleanDatabase();

const originalEnv = { ...process.env };

let owner: Awaited<ReturnType<typeof createTestUser>>;
let other: Awaited<ReturnType<typeof createTestUser>>;

beforeEach(async () => {
	owner = await createTestUser({ email: "owner@sdkdue.test" });
	other = await createTestUser({ email: "other@sdkdue.test" });
});

afterEach(() => {
	process.env = { ...originalEnv };
  vi.useRealTimers();
});

function ownerCaller() {
	return authedCaller({ id: owner.id, email: owner.email });
}

describe("apiKey.create / list", () => {
  it("rejects today and earlier UTC dates and accepts a future date through the protected procedure", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-10-15T12:00:00Z"));
    for (const expiresAt of ["2026-10-14T23:59:59.999Z", "2026-10-15T23:59:59.999Z"]) {
      await expect(ownerCaller().apiKey.create({ name: "Expiry", expiresAt })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Choose an API key expiry date after today (UTC)." });
    }
    const expiresAt = "2026-10-16T23:59:59.999Z";
    expect(await ownerCaller().apiKey.create({ name: "Tomorrow", expiresAt })).toMatchObject({ expiresAt });
  });
	it("creates a key, returns the plaintext once, and lists it masked", async () => {
		const created = await ownerCaller().apiKey.create({ name: "CI" });
		expect(created.plaintext.startsWith("sdk_")).toBe(true);
		expect(created.name).toBe("CI");
		expect("hashedKey" in created).toBe(false);

		const list = await ownerCaller().apiKey.list();
		expect(list).toHaveLength(1);
		expect(list[0]?.name).toBe("CI");
		// The list never carries the secret.
		expect(list[0]).not.toHaveProperty("plaintext");
		expect(list[0]).not.toHaveProperty("hashedKey");
		expect(list[0]).not.toHaveProperty("userId");
	});

	it("scopes the list to the caller", async () => {
		await ownerCaller().apiKey.create({ name: "mine" });
		const otherList = await authedCaller({
			id: other.id,
			email: other.email,
		}).apiKey.list();
		expect(otherList).toHaveLength(0);
	});
});

describe("apiKey.revoke", () => {
	it("revokes the caller's own key", async () => {
		const created = await ownerCaller().apiKey.create({ name: "revoke-me" });
		await expect(ownerCaller().apiKey.remove({ apiKeyId: created.apiKeyId })).rejects.toMatchObject({ code: "NOT_FOUND" });
		const result = await ownerCaller().apiKey.revoke({
			apiKeyId: created.apiKeyId,
		});
		expect(result).toEqual({ success: true });

		const list = await ownerCaller().apiKey.list();
		expect(list[0]?.revokedAt).not.toBeNull();
    await expect(authedCaller({ id: other.id, email: other.email }).apiKey.remove({ apiKeyId: created.apiKeyId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await ownerCaller().apiKey.remove({ apiKeyId: created.apiKeyId })).toEqual({ success: true });
    expect(await ownerCaller().apiKey.list()).toEqual([]);
    const stored = await db.query.apiKey.findFirst({ where: eq(apiKey.apiKeyId, created.apiKeyId) });
    expect(stored?.revokedAt).toBe(list[0]?.revokedAt);
    expect(stored?.removedAt).toBeTruthy();
    expect(stored?.hashedKey).toBeTruthy();
    await expect(ownerCaller().apiKey.remove({ apiKeyId: created.apiKeyId })).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("rejects revoking another user's key with NOT_FOUND", async () => {
		const created = await ownerCaller().apiKey.create({ name: "owned" });
		await expect(
			authedCaller({ id: other.id, email: other.email }).apiKey.revoke({
				apiKeyId: created.apiKeyId,
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("rejects an unknown key id with NOT_FOUND", async () => {
		await expect(
			ownerCaller().apiKey.revoke({ apiKeyId: "missing" }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});
