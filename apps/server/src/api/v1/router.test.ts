// End-to-end tests for the public REST API: a real `app.listen` socket and
// Node's `fetch`, so the whole chain (CORS → key auth → rate limit → access
// gate → route) is exercised.

import { type AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApiKey, createTestUser, useCleanDatabase } from "../../../test/db";
import { createV1Router, type V1RouterOptions } from "./router";

useCleanDatabase();

const originalEnv = { ...process.env };
const servers: Array<{ close: (cb: () => void) => void }> = [];

afterEach(async () => {
	process.env = { ...originalEnv };
	while (servers.length) await new Promise<void>((done) => servers.pop()!.close(() => done()));
});

async function start(options?: V1RouterOptions) {
	const app = express();
	app.use("/api/v1", createV1Router(options));
	const server = app.listen(0, "127.0.0.1");
	servers.push(server);
	await new Promise((done) => server.once("listening", done));
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
}

const call = (base: string, key?: string, path = "/ping", headers: Record<string, string> = {}) =>
	fetch(`${base}${path}`, { headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...headers } });

describe("GET /api/v1/ping", () => {
	it("answers an authenticated key, read-only included, with rate-limit headers", async () => {
		const user = await createTestUser();
		const base = await start();
		for (const scope of ["read", "full"] as const) {
			const { plaintext } = await createTestApiKey(user.id, { scope });
			const res = await call(base, plaintext);
			expect(res.status).toBe(200);
			expect(await res.json()).toEqual({ data: { ok: true } });
			expect(res.headers.get("x-ratelimit-limit")).toBe("60");
		}
	});

	it("refuses a missing, unknown or revoked key with the localized error shape", async () => {
		const user = await createTestUser();
		const { plaintext } = await createTestApiKey(user.id, { revokedAt: new Date().toISOString() });
		const base = await start();
		for (const key of [undefined, "sdk_unknown", plaintext]) {
			const res = await call(base, key, "/ping", { "Accept-Language": "fr" });
			expect(res.status).toBe(401);
			const body = (await res.json()) as { error: { code: string; message: string } };
			expect(body.error.code).toBe("unauthorized");
			expect(body.error.message).not.toContain("errors.");
			// No key says how to send one; a wrong key keeps its own message.
			expect(body.error.message.startsWith("Ajoutez votre clé API")).toBe(key === undefined);
		}
	});

	it("limits each key and exposes nothing else", async () => {
		const user = await createTestUser();
		const { plaintext } = await createTestApiKey(user.id);
		const base = await start({ rateLimit: { limit: 2 } });
		expect((await call(base, plaintext, "/monitors")).status).toBe(404);
		expect((await call(base, plaintext)).status).toBe(200);
		const limited = await call(base, plaintext);
		expect(limited.status).toBe(429);
		expect(limited.headers.get("retry-after")).toBeTruthy();
	});

	it("matches docs/api/openapi.yaml, which describes exactly this surface", () => {
		const spec = readFileSync(resolve(import.meta.dirname, "../../../../../docs/api/openapi.yaml"), "utf8");
		const documented = [...spec.matchAll(/^ {2}(\/[^:\s]*):\n {4}(\w+):/gm)].map((match) => `${match[2]} ${match[1]}`);
		// What Express has mounted, with `:name` written the OpenAPI way.
		type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle: { stack?: Layer[] } };
		const routes = (stack: Layer[]): string[] => stack.flatMap((layer) => layer.route ? Object.keys(layer.route.methods).map((method) => `${method} ${layer.route!.path.replace(/:(\w+)/g, "{$1}")}`) : routes(layer.handle.stack ?? []));
		expect(documented.sort()).toEqual(routes(createV1Router().stack as unknown as Layer[]).sort());
		expect(documented).toContain("put /listings/{packageName}/targets/{formFactor}");
	});
});
