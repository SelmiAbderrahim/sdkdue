import { channelEmailRecipient, db, notificationChannel } from "@sdkdue/db";
import express from "express";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestUser, useCleanDatabase } from "../../test/db";
import * as recipients from "../services/channels/recipients";
import { createChannelConfirmRouter } from "./channel-confirm-route";

useCleanDatabase();

const servers: Array<{ close: (done: () => void) => void }> = [];
afterEach(async () => {
	vi.restoreAllMocks();
	while (servers.length) await new Promise<void>((done) => servers.pop()!.close(done));
});

async function start() {
	const app = express();
	app.use("/api/channels", createChannelConfirmRouter());
	app.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(500).end());
	const server = app.listen(0, "127.0.0.1");
	servers.push(server);
	await new Promise((done) => server.once("listening", done));
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/channels`;
}

const TOKEN = "t".repeat(43);

async function pendingRecipient() {
	const user = await createTestUser();
	const [channel] = await db.insert(notificationChannel).values({ userId: user.id, type: "email", name: "Mail", config: "x" }).returning();
	await db.insert(channelEmailRecipient).values({ userId: user.id, channelId: channel!.channelId, email: "b@example.com", tokenHash: createHash("sha256").update(TOKEN).digest("hex"), tokenExpiresAt: new Date(Date.now() + 60_000).toISOString() });
}
const confirmed = async () => (await db.query.channelEmailRecipient.findFirst())!.confirmedAt;

describe("GET/POST /api/channels/confirm", () => {
	it("shows a button on GET, confirms once on POST, localized and uncacheable", async () => {
		await pendingRecipient();
		const url = `${await start()}/confirm?token=${TOKEN}`;
		const shown = await fetch(url, { headers: { "Accept-Language": "ar" } });
		expect(shown.status).toBe(200);
		expect(shown.headers.get("cache-control")).toBe("no-store");
		expect(shown.headers.get("content-security-policy")).toContain("default-src 'none'");
		const html = await shown.text();
		expect(html).toContain('dir="rtl"');
		expect(html).toContain('method="post"');
		expect(await confirmed()).toBeNull();

		const done = await fetch(url, { method: "POST" });
		expect(done.status).toBe(200);
		expect(await done.text()).toContain("Address confirmed");
		expect(await confirmed()).not.toBeNull();
		for (const method of ["GET", "POST"]) expect((await fetch(url, { method })).status).toBe(404);
	});

	it("answers unknown and malformed tokens alike, and refuses other requests", async () => {
		const base = await start();
		const unknown = await (await fetch(`${base}/confirm?token=${"u".repeat(43)}`)).text();
		const malformed = await fetch(`${base}/confirm?token=short`);
		expect(malformed.status).toBe(404);
		expect(await malformed.text()).toBe(unknown);
		expect((await fetch(`${base}/confirm`, { method: "PUT" })).status).toBe(405);
		expect((await fetch(`${base}/elsewhere`)).status).toBe(404);
	});

	it("passes unexpected errors on and limits each client", async () => {
		vi.spyOn(recipients, "isConfirmable").mockRejectedValueOnce(new Error("db"));
		const url = `${await start()}/confirm?token=${TOKEN}`;
		expect((await fetch(url)).status).toBe(500);
		let last = 0;
		for (let index = 0; index < 30; index++) last = (await fetch(url)).status;
		expect(last).toBe(429);
	});

	it("still limits a request whose address is unknown", async () => {
		const app = express();
		app.use((req, _res, next) => {
			Object.defineProperty(req, "ip", { get: () => undefined });
			Object.defineProperty(req.socket, "remoteAddress", { get: () => undefined, configurable: true });
			next();
		});
		app.use("/api/channels", createChannelConfirmRouter());
		const server = app.listen(0, "127.0.0.1");
		servers.push(server);
		await new Promise((done) => server.once("listening", done));
		const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/channels/confirm?token=short`;
		const statuses = [];
		for (let index = 0; index < 31; index++) statuses.push((await fetch(url)).status);
		expect([statuses[0], statuses[30]]).toEqual([404, 429]);
	});
});
