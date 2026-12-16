// Account B tries every channel.* and apiKey.* procedure with account A's real ids (and
// A's CSV preview token). The tables below are compared with the router, so a new
// procedure on these routers fails until it is listed. The portfolio routers have the
// same matrix in portfolio-access.test.ts; /api/v1 has its cross-key check in
// api/v1/portfolio-routes.test.ts.
import { apiKey, channelEmailRecipient, db, notificationChannel, playListing } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";
import { appRouter } from "../../router";

const sendMail = vi.hoisted(() => vi.fn());
const safeFetch = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/mail-transport", () => ({ sendMail }));
vi.mock("../../../lib/ssrf", async (importActual) => {
	const actual = await importActual<typeof import("../../../lib/ssrf")>();
	return {
		...actual,
		safeFetch,
		// Real destination rules, without real DNS.
		assertOutboundUrlAllowed: (url: string) => actual.assertOutboundUrlAllowed(url, async () => [{ address: "93.184.216.34", family: 4 }]),
	};
});

useCleanDatabase();

const env = { ...process.env };
beforeEach(() => {
	process.env.RESEND_API_KEY = "re_test";
	process.env.EMAIL_FROM = "SDKDue <ops@sdkdue.test>";
	sendMail.mockReset().mockResolvedValue("id");
	safeFetch.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
});
afterEach(() => {
	process.env = { ...env };
	vi.restoreAllMocks();
});

type Caller = ReturnType<typeof authedCaller>;

async function victim() {
	const owner = await createTestUser();
	const caller = authedCaller({ id: owner.id, email: owner.email });
	const mail = await caller.channel.create({ type: "email", name: "Secret mail", recipients: ["secret-recipient@victim.example"] });
	const hook = await caller.channel.create({ type: "webhook", name: "Secret hook", url: "https://victim.example/in/secretpart" });
	const key = await caller.apiKey.create({ name: "Secret key" });
	const revoked = await caller.apiKey.create({ name: "Secret revoked key" });
	await caller.apiKey.revoke({ apiKeyId: revoked.apiKeyId });
	return { owner, caller, mailId: mail.channelId, hookId: hook.channelId, keyId: key.apiKeyId, revokedKeyId: revoked.apiKeyId, signingSecret: hook.signingSecret! };
}
type Victim = Awaited<ReturnType<typeof victim>>;

const everything = async (userId: string) => ({
	channels: await db.select().from(notificationChannel).where(eq(notificationChannel.userId, userId)),
	recipients: await db.select().from(channelEmailRecipient).where(eq(channelEmailRecipient.userId, userId)),
	keys: await db.select().from(apiKey).where(eq(apiKey.userId, userId)),
});

/** NOT_FOUND for a foreign id, the same answer as for a missing one. */
const BY_ID: Record<string, (caller: Caller, v: Victim) => Promise<unknown>> = {
	"channel.update": (c, v) => c.channel.update({ channelId: v.mailId, name: "Taken", recipients: ["attacker@example.com"] }),
	"channel.remove": (c, v) => c.channel.remove({ channelId: v.hookId }),
	"channel.test": (c, v) => c.channel.test({ channelId: v.hookId }),
	"apiKey.revoke": (c, v) => c.apiKey.revoke({ apiKeyId: v.keyId }),
	"apiKey.remove": (c, v) => c.apiKey.remove({ apiKeyId: v.revokedKeyId }),
};

/** No id to guess: the answer holds nothing of A and A's rows do not change. */
const OWN_ONLY: Record<string, (caller: Caller, v: Victim) => Promise<unknown>> = {
	"channel.list": (c) => c.channel.list(),
	"channel.create": (c) => c.channel.create({ type: "email", name: "Mine" }),
	"apiKey.list": (c) => c.apiKey.list(),
	"apiKey.create": (c) => c.apiKey.create({ name: "Mine" }),
};

/** Keyed by a one-time token mailed to the recipient, not by an account: a made-up token is NOT_FOUND. */
const BY_TOKEN: Record<string, (caller: Caller) => Promise<unknown>> = {
	"channel.confirmRecipient": (c) => c.channel.confirmRecipient({ token: "x".repeat(43) }),
};

describe("channel and API-key authorisation", () => {
	it("covers every procedure of the channel and apiKey routers", () => {
		const mounted = Object.keys(appRouter._def.procedures).filter((path) => /^(channel|apiKey)\./.test(path));
		expect([...Object.keys(BY_ID), ...Object.keys(OWN_ONLY), ...Object.keys(BY_TOKEN)].sort()).toEqual(mounted.sort());
	});

	it.each(Object.keys(BY_ID))("%s answers NOT_FOUND for another account's id, as for a missing one, and changes nothing", async (path) => {
		const v = await victim();
		const before = await everything(v.owner.id);
		const attacker = await createTestUser();
		const caller = authedCaller({ id: attacker.id, email: attacker.email });
		const foreign = await BY_ID[path]!(caller, v).then(() => null, (error: { code?: string; message?: string }) => error);
		expect(foreign).toMatchObject({ code: "NOT_FOUND" });
		// A missing id gets the very same answer, so an id cannot be probed.
		const missing = { ...v, mailId: "missing", hookId: "missing", keyId: "missing", revokedKeyId: "missing" };
		const unknown = await BY_ID[path]!(caller, missing).then(() => null, (error: { code?: string; message?: string }) => error);
		expect(unknown).toMatchObject({ code: foreign!.code, message: foreign!.message });
		expect(await everything(v.owner.id)).toEqual(before);
		expect(safeFetch).not.toHaveBeenCalled();
		expect(sendMail.mock.calls.filter(([message]) => JSON.stringify(message).includes("attacker@example.com"))).toEqual([]);
	});

	it.each(Object.keys(OWN_ONLY))("%s neither shows nor touches another account's rows", async (path) => {
		const v = await victim();
		const before = await everything(v.owner.id);
		const attacker = await createTestUser();
		const answer = JSON.stringify((await OWN_ONLY[path]!(authedCaller({ id: attacker.id, email: attacker.email }), v)) ?? null);
		for (const secret of ["Secret", "secret-recipient", "secretpart", v.signingSecret, v.mailId, v.hookId, v.keyId, v.revokedKeyId, v.owner.id]) expect(answer).not.toContain(secret);
		expect(await everything(v.owner.id)).toEqual(before);
	});

	it.each(Object.keys(BY_TOKEN))("%s answers NOT_FOUND for a made-up token and changes nothing", async (path) => {
		const v = await victim();
		const before = await everything(v.owner.id);
		const attacker = await createTestUser();
		await expect(BY_TOKEN[path]!(authedCaller({ id: attacker.id, email: attacker.email }))).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(await everything(v.owner.id)).toEqual(before);
	});

	it("needs a session everywhere", async () => {
		const v = await victim();
		const anonymous = publicCaller() as unknown as Caller;
		for (const [path, call] of Object.entries({ ...BY_ID, ...OWN_ONLY })) await expect(call(anonymous, v), path).rejects.toMatchObject({ code: "UNAUTHORIZED" });
		for (const [path, call] of Object.entries(BY_TOKEN)) await expect(call(anonymous), path).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});
});

describe("CSV preview token", () => {
	it("is bound to the account that previewed: another account cannot apply it, even with the same file", async () => {
		const owner = await createTestUser();
		const attacker = await createTestUser();
		const csv = "package_name,title,form_factor,target_sdk\ncom.victim.app,Victim app,phone_tablet,34";
		const { token } = await authedCaller({ id: owner.id }).import.preview({ csv });
		const stolen = await authedCaller({ id: attacker.id }).import.applyPreview({ csv, token }).then(() => null, (error: { code?: string; message?: string }) => error);
		const madeUp = await authedCaller({ id: attacker.id }).import.applyPreview({ csv, token: `${token.split(".").slice(0, 2).join(".")}.${"A".repeat(43)}` }).then(() => null, (error: { code?: string; message?: string }) => error);
		expect(stolen).toMatchObject({ code: "BAD_REQUEST" });
		expect(madeUp).toMatchObject({ code: stolen!.code, message: stolen!.message });
		expect(await db.select().from(playListing)).toEqual([]);
	});
});
