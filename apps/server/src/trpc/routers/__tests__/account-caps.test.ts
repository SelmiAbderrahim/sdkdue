import { describe, expect, it } from "vitest";
import { apiKey, db, notificationChannel } from "@sdkdue/db";
import { createTestApiKey, createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller } from "../../../../test/trpc-caller";
import { ACCOUNT_CAPS, assertBelowCap } from "../../../lib/account-caps";
import { getTranslator } from "../../../lib/i18n";

useCleanDatabase();
const t = getTranslator("en");
const rejects = (promise: Promise<unknown>, max: number) => expect(promise).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining(String(max)) });
const rows = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));

describe("assertBelowCap", () => {
	it("allows below the ceiling and rejects at it, with a localized message", () => {
		expect(() => assertBelowCap(ACCOUNT_CAPS.apiKeys.max - 1, "apiKeys", t)).not.toThrow();
		expect(() => assertBelowCap(ACCOUNT_CAPS.apiKeys.max, "apiKeys", t)).toThrow(/20 active API keys/);
		expect(() => assertBelowCap(ACCOUNT_CAPS.apiKeys.max, "apiKeys", getTranslator("fr"))).toThrow(/20 clés API/);
	});
});

describe("per-account ceilings on create paths", () => {
	it("notification channels, per account", async () => {
		const owner = await createTestUser(); const other = await createTestUser();
		await db.insert(notificationChannel).values(rows(ACCOUNT_CAPS.notificationChannels.max, (i) => ({ userId: owner.id, type: "email" as const, name: `c${i}`, config: "x" })));
		await rejects(authedCaller(owner).channel.create({ type: "email", name: "extra" }), ACCOUNT_CAPS.notificationChannels.max);
		await expect(authedCaller(other).channel.create({ type: "email", name: "mine" })).resolves.toBeDefined();
	});

	it("API keys: revoked keys do not count; the cap bounds the multiplied rate limit", async () => {
		const owner = await createTestUser(); const caller = authedCaller(owner);
		for (let i = 0; i < ACCOUNT_CAPS.apiKeys.max; i++) await createTestApiKey(owner.id, { revokedAt: i === 0 ? new Date().toISOString() : null });
		await expect(caller.apiKey.create({ name: "uses the freed slot" })).resolves.toMatchObject({ plaintext: expect.any(String) });
		await rejects(caller.apiKey.create({ name: "one too many" }), ACCOUNT_CAPS.apiKeys.max);
		expect((await db.select().from(apiKey)).filter((key) => key.userId === owner.id && !key.revokedAt)).toHaveLength(ACCOUNT_CAPS.apiKeys.max);
	});
});
