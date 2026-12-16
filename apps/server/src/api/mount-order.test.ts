// The real application (`src/index.ts`) over a socket: an unknown `/api` address gets the API's JSON 404 and every
// mounted surface keeps its own answer. `not-found.test.ts` covers the handler on its own.
import { once } from "node:events";
import { type AddressInfo, Server } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestApiKey, createTestUser, useCleanDatabase } from "../../test/db";

useCleanDatabase();

const originalEnv = { ...process.env };
const SIGNALS = ["SIGTERM", "SIGINT", "unhandledRejection", "uncaughtException"] as const;
const listenersBefore = new Map(SIGNALS.map((name) => [name, process.listeners(name as NodeJS.Signals)]));
let server: Server;
let origin = "";

beforeAll(async () => {
	// An API worker: HTTP only, no leader election and no jobs, on a free port.
	Object.assign(process.env, { SERVER_ROLE: "api", SERVER_PORT: "0" });
	delete process.env.API_V1_ENABLED;
	const listen = vi.spyOn(Server.prototype, "listen");
	await import("../index");
	server = listen.mock.results[0]!.value as Server;
	listen.mockRestore();
	if (!server.listening) await once(server, "listening");
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
	await new Promise((done) => server.close(done));
	// The entry point's shutdown and error handlers do not belong in the test process.
	for (const name of SIGNALS) for (const listener of process.listeners(name as NodeJS.Signals)) if (!listenersBefore.get(name)!.includes(listener)) process.removeListener(name, listener);
	process.env = { ...originalEnv };
});

const NOT_FOUND = { error: { code: "not_found", message: "This API address does not exist." } };
async function request(method: string, path: string, headers: Record<string, string> = {}) {
	const response = await fetch(`${origin}${path}`, { method, headers: { ...headers, Connection: "close" } });
	const text = await response.text();
	return { status: response.status, type: response.headers.get("content-type") ?? "", text, json: () => JSON.parse(text) as unknown };
}

describe("the /api surfaces of the server", () => {
	it.each([["GET", "/api"], ["GET", "/api/nothing/here"], ["POST", "/api/nothing"], ["GET", "/api/v2/listings"], ["POST", "/api/webhooks/payment/nothing"], ["GET", "/api/channels/nothing"], ["GET", "/api/owners/nothing"]])("%s %s answers the JSON 404 envelope", async (method, path) => {
		const answer = await request(method, path);
		expect(answer.status).toBe(404);
		expect(answer.type).toMatch(/application\/json/);
		expect(answer.json()).toEqual(NOT_FOUND);
	});

	it("leaves better-auth its own answers", async () => {
		expect((await request("GET", "/api/auth/ok")).json()).toEqual({ ok: true });
		const unknown = await request("GET", "/api/auth/nothing");
		expect(unknown.status).toBe(404);
		expect(unknown.text).not.toContain("not_found");
	});

	it("leaves tRPC its own answers", async () => {
		expect((await request("GET", "/api/trpc/policy.public.rules")).json()).toEqual({ result: { data: { json: [] } } });
		const unknown = await request("GET", "/api/trpc/nothing.here");
		expect(unknown.status).toBe(404);
		expect(unknown.json()).toMatchObject({ error: { json: { data: { code: "NOT_FOUND", path: "nothing.here" } } } });
	});

	it("keeps the key check of /api/v1 in front of the 404", async () => {
		const missing = await request("GET", "/api/v1/nothing");
		expect(missing.status).toBe(401);
		expect(missing.json()).toEqual({ error: { code: "unauthorized", message: "Add your API key to the Authorization header: Bearer sdk_…." } });
		const { plaintext } = await createTestApiKey((await createTestUser()).id);
		const authorization = { Authorization: `Bearer ${plaintext}` };
		expect((await request("GET", "/api/v1/ping", authorization)).json()).toEqual({ data: { ok: true } });
		const unknown = await request("GET", "/api/v1/nothing", authorization);
		expect(unknown.status).toBe(404);
		expect(unknown.json()).toEqual(NOT_FOUND);
	});
});
