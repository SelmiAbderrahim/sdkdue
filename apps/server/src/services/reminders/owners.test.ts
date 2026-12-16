import { db, ownerEmail } from "@sdkdue/db";
import express from "express";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { authedCaller } from "../../../test/trpc-caller";
import { createOwnerConfirmRouter } from "../../api/owner-confirm-route";
import { confirmOwner, isStopSignatureValid, ownerStopUrl, requestOwnerConfirmation, stopSignature } from "./owners";
import { getTranslator } from "../../lib/i18n";

useCleanDatabase();

const t = getTranslator("en");
const servers: Array<{ close: (done: () => void) => void }> = [];

afterEach(async () => {
	vi.unstubAllEnvs();
	while (servers.length) await new Promise<void>((done) => servers.pop()!.close(done));
});

async function start() {
	const app = express();
	app.use("/api/owners", createOwnerConfirmRouter());
	const server = app.listen(0, "127.0.0.1");
	servers.push(server);
	await new Promise((done) => server.once("listening", done));
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/owners`;
}

async function accountWithOwner(email = "Lena@Example.com") {
	const owner = await createTestUser();
	const caller = authedCaller(owner);
	await caller.listing.create({ packageName: `com.example.${owner.id.slice(-6).toLowerCase().replace(/[^a-z]/g, "a")}`, title: "Field App", ownerName: "Lena", ownerEmail: email, targets: [{ formFactor: "phone_tablet", targetSdk: 33 }] });
	return { owner, caller };
}

describe("owner confirmation", () => {
	it("lists named owners and stores only a hash of a one-time token", async () => {
		const { owner, caller } = await accountWithOwner();
		expect(await caller.reminderPlan.owners.list()).toEqual([{ email: "lena@example.com", listings: 1, state: "unconfirmed", requestedAt: null, confirmedAt: null }]);
		const token = await requestOwnerConfirmation(owner.id, "LENA@example.com", t);
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		const [row] = await db.select().from(ownerEmail);
		expect(row?.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
		expect(JSON.stringify(row)).not.toContain(token);
		expect((await caller.reminderPlan.owners.list())[0]?.state).toBe("pending");

		expect(await confirmOwner(token)).toBe(true);
		expect(await confirmOwner(token)).toBe(false); // one-time
		expect((await caller.reminderPlan.owners.list())[0]?.state).toBe("confirmed");
		await expect(caller.reminderPlan.owners.request({ email: "lena@example.com" })).rejects.toMatchObject({ code: "CONFLICT" });
		await caller.reminderPlan.owners.revoke({ email: "lena@example.com" });
		expect((await caller.reminderPlan.owners.list())[0]?.state).toBe("unconfirmed");
	});

	it("refuses an address no listing of the account names, and an expired link", async () => {
		const { owner, caller } = await accountWithOwner();
		await expect(caller.reminderPlan.owners.request({ email: "someone@example.com" })).rejects.toMatchObject({ code: "NOT_FOUND" });
		const other = await createTestUser();
		await expect(requestOwnerConfirmation(other.id, "lena@example.com", t)).rejects.toMatchObject({ code: "NOT_FOUND" });
		const token = await requestOwnerConfirmation(owner.id, "lena@example.com", t, new Date("2020-01-01T00:00:00Z"));
		expect(await confirmOwner(token)).toBe(false);
	});

	it("limits how many confirmation mails an account asks for", async () => {
		const { owner } = await accountWithOwner();
		for (let index = 0; index < 20; index += 1) await requestOwnerConfirmation(owner.id, "lena@example.com", t);
		await expect(requestOwnerConfirmation(owner.id, "lena@example.com", t)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
	});
});

describe("stop link signature", () => {
	it("is an HMAC checked in constant time", () => {
		const signature = stopSignature("owner-1");
		expect(isStopSignatureValid("owner-1", signature)).toBe(true);
		expect(isStopSignatureValid("owner-2", signature)).toBe(false);
		expect(isStopSignatureValid("owner-1", `${signature.slice(0, -1)}A`)).toBe(signature.endsWith("A"));
		expect(isStopSignatureValid("owner-1", "short")).toBe(false);
		const url = new URL(ownerStopUrl("owner-1"));
		expect(url.pathname).toBe("/api/owners/stop");
		expect(url.port).toBe("");
	});
});

describe("GET/POST /api/owners", () => {
	it("confirms on POST only, once, and answers the same 404 for unknown links", async () => {
		const { owner } = await accountWithOwner();
		const token = await requestOwnerConfirmation(owner.id, "lena@example.com", t);
		const base = await start();
		const page = await fetch(`${base}/confirm?token=${token}`, { headers: { "Accept-Language": "de" } });
		expect(page.status).toBe(200);
		expect(page.headers.get("cache-control")).toBe("no-store");
		expect(page.headers.get("content-language")).toBe("de");
		expect(await page.text()).toContain('method="post"');
		expect((await db.select().from(ownerEmail))[0]?.confirmedAt).toBeNull(); // GET changes nothing

		expect((await fetch(`${base}/confirm?token=${token}`, { method: "POST" })).status).toBe(200);
		expect((await db.select().from(ownerEmail))[0]?.confirmedAt).not.toBeNull();
		expect((await fetch(`${base}/confirm?token=${token}`, { method: "POST" })).status).toBe(404);
		expect((await fetch(`${base}/confirm?token=${"x".repeat(43)}`)).status).toBe(404);
		expect((await fetch(`${base}/confirm?token=bad`)).status).toBe(404);
	});

	it("lets the owner stop the emails with the signed link, once", async () => {
		const { owner } = await accountWithOwner();
		await confirmOwner(await requestOwnerConfirmation(owner.id, "lena@example.com", t));
		const [row] = await db.select().from(ownerEmail);
		const base = await start();
		const stop = new URL(ownerStopUrl(row!.ownerEmailId));
		expect((await fetch(`${base}/stop?o=${row!.ownerEmailId}&s=${"A".repeat(43)}`, { method: "POST" })).status).toBe(404);
		expect((await fetch(`${base}/stop${stop.search}`)).status).toBe(200);
		expect(await db.$count(ownerEmail)).toBe(1);
		expect((await fetch(`${base}/stop${stop.search}`, { method: "POST" })).status).toBe(200);
		expect(await db.$count(ownerEmail)).toBe(0);
		expect((await fetch(`${base}/stop${stop.search}`, { method: "POST" })).status).toBe(404);
	});
});
