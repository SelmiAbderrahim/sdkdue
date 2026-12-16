// The portfolio routes over a real socket, with real keys.
import type { AddressInfo } from "node:net";
import { db, listingEvent, listingTarget, playListing } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestApiKey, createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../test/db";
import { authedCaller } from "../../../test/trpc-caller";
import { ACCOUNT_CAPS } from "../../lib/account-caps";
import * as policy from "../../services/policy/policy-service";
import { exampleError, exampleJson, exampleResponse } from "@sdkdue/db/api-examples";
import { apiJsonErrorHandler } from "../json-body";
import { createV1Router } from "./router";

useCleanDatabase();

const originalEnv = { ...process.env };
const servers: Array<{ close: (done: () => void) => void }> = [];
let base = "";
beforeEach(async () => {
	const app = express();
	app.use(express.json());
	app.use("/api/v1", createV1Router());
	app.use("/api/v1", apiJsonErrorHandler);
	const server = app.listen(0, "127.0.0.1");
	servers.push(server);
	await new Promise((done) => server.once("listening", done));
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});
afterEach(async () => {
	vi.restoreAllMocks();
	process.env = { ...originalEnv };
	while (servers.length) await new Promise<void>((done) => servers.pop()!.close(done));
});

async function client(options: { scope?: "read" | "full" } = {}) {
	const owner = await createTestUser();
	const { plaintext } = await createTestApiKey(owner.id, { scope: options.scope ?? "full" });
	const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
		const response = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${plaintext}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
		return { status: response.status, headers: response.headers, body: (await response.json()) as any };
	};
	return { owner, call, app: authedCaller(owner) };
}
const PUSH = "/listings/com.example.app/targets/phone_tablet";
const release = { targetSdk: 36, versionCode: 120, versionName: "1.2.0", bundleDate: "2026-12-01" };

describe("PUT /listings/{packageName}/targets/{formFactor}", () => {
	it("creates with a title, then is idempotent", async () => {
		await createTestPolicyRule();
		const { owner, call } = await client();
		const created = await call("PUT", PUSH, { ...release, title: "App" });
		expect(created.status).toBe(201);
		expect(created.body.data).toMatchObject({ created: true, changed: true, listing: { packageName: "com.example.app", title: "App", status: "compliant", targets: [{ ...release, formFactor: "phone_tablet", source: "api", requiredSdk: 36, rule: { cycle: "2026", version: 1 } }] } });
		expect(JSON.stringify(created.body)).not.toContain(owner.id);
		const snapshot = [await db.select().from(listingTarget), await db.select().from(listingEvent)];
		for (const body of [{ ...release, title: "App" }, release, { ...release, title: "Other title" }]) {
			const again = await call("PUT", PUSH, body);
			expect([again.status, again.body.data.created, again.body.data.changed]).toEqual([200, false, false]);
		}
		expect([await db.select().from(listingTarget), await db.select().from(listingEvent)]).toEqual(snapshot);
		expect(snapshot[1]).toMatchObject([{ actor: "api_key" }, { actor: "api_key" }]);
	});

	it("writes one listing and one trail for identical pushes at the same moment", async () => {
		const { call } = await client();
		const results = await Promise.all(Array.from({ length: 6 }, () => call("PUT", PUSH, { ...release, title: "App" })));
		expect(results.map((result) => result.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
		expect(await db.$count(listingEvent)).toBe(2);
	});

	it("asks for a title when the listing is unknown and leaves omitted fields alone", async () => {
		const { call, app } = await client();
		const missing = await call("PUT", PUSH, release);
		expect(missing).toMatchObject({ status: 404, body: { error: { code: "not_found", message: expect.stringContaining("title") } } });
		await app.listing.create({ packageName: "com.example.app", title: "App", targets: [{ formFactor: "phone_tablet", targetSdk: 35, versionCode: 1 }] });
		expect((await call("PUT", PUSH, { targetSdk: 36 })).body.data.listing.targets).toMatchObject([{ targetSdk: 36, versionCode: 1 }]);
	});

	it("reports the listing limit with its own code", async () => {
		const { owner, call } = await client();
		await db.insert(playListing).values(Array.from({ length: ACCOUNT_CAPS.listings.max }, (_, i) => ({ userId: owner.id, packageName: `com.full.app${i}`, title: "x" })));
		expect(await call("PUT", PUSH, { ...release, title: "App" })).toMatchObject({ status: 409, body: { error: { code: "limit_reached", message: expect.stringContaining(String(ACCOUNT_CAPS.listings.max)) } } });
	});

	it("refuses a bundle date that has not begun anywhere, and accepts the caller's own day ahead of the account's", async () => {
		const { call } = await client();
		const ahead = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
		const refused = await call("PUT", PUSH, { ...release, title: "App", bundleDate: ahead }, { "Accept-Language": "de" });
		expect(refused.status).toBe(422);
		expect(refused.body.error).toMatchObject({ code: "validation_error", details: [{ field: "bundleDate", message: expect.stringContaining("Zukunft") }] });
		expect(await db.$count(playListing)).toBe(0);
		const kiritimati = new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);
		expect((await call("PUT", PUSH, { ...release, title: "App", bundleDate: kiritimati })).status).toBe(201);
	});

	it("names the refused fields, localized, without echoing them", async () => {
		const { call } = await client();
		const bad = await call("PUT", PUSH, { targetSdk: 350, bundleDate: "soon<script>", extra: 1 }, { "Accept-Language": "es" });
		expect(bad.status).toBe(422);
		expect(bad.body.error).toMatchObject({ code: "validation_error", details: expect.arrayContaining([{ field: "targetSdk", message: "Introduce un nivel de API entre 1 y 99." }, { field: "bundleDate", message: expect.stringContaining("YYYY-MM-DD") }]) });
		expect(JSON.stringify(bad.body)).not.toContain("script");
		for (const path of ["/listings/notapackage/targets/xr", "/listings/com.example.app/targets/watch", "/listings/%E0%A4%A/targets/xr", `${PUSH}?dry=1`]) expect((await call("PUT", path, release)).status, path).toBe(422);
		expect((await call("PUT", PUSH)).status).toBe(422);
		expect((await call("PUT", PUSH, "{oops")).body.error.code).toBe("validation_error");
		expect(await db.$count(playListing)).toBe(0);
	});
});

describe("reading", () => {
	it("lists, filters, pages and reads one listing", async () => {
		await createTestPolicyRule();
		const { call, app } = await client({ scope: "read" });
		for (const [name, targetSdk] of [["a", 34], ["b", 36], ["c", 36]] as const) await app.listing.create({ packageName: `com.example.${name}`, title: name, clientName: name === "c" ? "Acme" : null, targets: [{ formFactor: "phone_tablet", targetSdk }] });
		const names = async (query: string) => (await call("GET", `/listings${query}`)).body.data.items.map((item: { title: string }) => item.title);
		expect((await call("GET", "/listings")).body.data).toMatchObject({ total: 3, limit: 50, offset: 0 });
		expect(await names("?status=compliant")).toEqual(["b", "c"]);
		expect(await names("?client=acme")).toEqual(["c"]);
		expect(await names("?formFactor=xr")).toEqual([]);
		expect(await names("?limit=1&offset=1")).toEqual(["b"]);
		for (const query of ["?limit=0", "?limit=1&limit=2", "?status=late", "?userId=x"]) expect((await call("GET", `/listings${query}`)).status, query).toBe(422);
		expect((await call("GET", "/listings/com.example.a")).body.data).toMatchObject({ title: "a", status: "overdue", archived: false });
		expect((await call("GET", "/listings/com.example.z")).status).toBe(404);
		expect((await call("GET", "/listings/nope")).status).toBe(422);
	});

	it("serves the rules and the register", async () => {
		await createTestPolicyRule({ createdBy: "root@sdkdue.test" });
		const { call, app } = await client({ scope: "read" });
		await app.listing.create({ packageName: "com.example.a", title: "A", targets: [{ formFactor: "phone_tablet", targetSdk: 34 }] });
		await app.listing.create({ packageName: "com.example.b", title: "B", targets: [{ formFactor: "phone_tablet", targetSdk: 36 }] });
		const rules = await call("GET", "/policy-rules");
		expect(rules.body.data).toMatchObject([{ cycle: "2026", formFactor: "phone_tablet", version: 1, newUpdateMinApi: 36 }]);
		expect(JSON.stringify(rules.body)).not.toContain("root@");
		const register = await call("GET", "/register");
		expect(register.headers.get("cache-control")).toBe("no-store");
		expect(register.body.data).toMatchObject({ compliantCount: 1, rows: [{ packageName: "com.example.a", targetSdk: 34, requiredSdk: 36, status: "overdue" }], ruleSet: [{ version: 1, checkedAt: "2026-12-12" }] });
		expect((await call("GET", "/register?status=due")).body.data.rows).toEqual([]);
		expect((await call("GET", "/register?format=pdf")).status).toBe(422);
	});

	it("answers an unexpected failure with a reference only", async () => {
		const { call } = await client();
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		vi.spyOn(policy, "currentRules").mockRejectedValue(new Error("password=hunter2"));
		const failed = await call("GET", "/policy-rules");
		expect(failed).toMatchObject({ status: 500, body: { error: { code: "internal" } } });
		expect(JSON.stringify([failed.body, log.mock.calls])).not.toContain("hunter2");
	});
});

describe("access", () => {
	const ROUTES = [["GET", "/listings"], ["GET", "/listings/com.example.app"], ["GET", "/policy-rules"], ["GET", "/register"], ["PUT", PUSH]] as const;

	it("needs a key on every route, and a read key cannot push", async () => {
		const reader = await client({ scope: "read" });
		expect((await reader.call("PUT", PUSH, { ...release, title: "App" })).status).toBe(403);
		for (const [method, path] of ROUTES) expect((await fetch(`${base}${path}`, { method })).status, path).toBe(401);
		expect(await db.$count(playListing)).toBe(0);
	});

	it("never reads or changes another account's listing, not even by its package name", async () => {
		const a = await client();
		const b = await client();
		await a.app.listing.create({ packageName: "com.example.app", title: "Secret title", clientName: "Secret client", targets: [{ formFactor: "phone_tablet", targetSdk: 34 }] });
		const mine = async () => [await db.select().from(playListing).where(eq(playListing.userId, a.owner.id)), await db.select().from(listingTarget).where(eq(listingTarget.userId, a.owner.id)), await db.select().from(listingEvent).where(eq(listingEvent.userId, a.owner.id))];
		const before = await mine();
		expect((await b.call("GET", "/listings/com.example.app")).status).toBe(404);
		expect((await b.call("PUT", PUSH, release)).status).toBe(404);
		expect((await b.call("PUT", PUSH, { ...release, title: "Mine" })).status).toBe(201);
		for (const path of ["/listings", "/listings/com.example.app", "/register"]) expect(JSON.stringify((await b.call("GET", path)).body), path).not.toContain("Secret");
		expect(await mine()).toEqual(before);
	});
});

describe("API docs samples", () => {
	/** The shape of a JSON value: object keys in order (recursively), the first element of an array, a leaf's type. */
	const shape = (value: unknown): unknown =>
		Array.isArray(value) ? (value.length ? [shape(value[0])] : []) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)])) : "leaf";

	it("have the keys of the real responses, built from the same rule set", async () => {
		await createTestPolicyRule();
		const { call, app } = await client();
		await call("PUT", PUSH, { targetSdk: 30, versionCode: 42, versionName: "4.2.0", title: "Example app" });
		const { developerAccountId } = await app.developerAccount.create({ label: "Main account" });
		const listingId = (await app.listing.list({})).items[0]!.listingId;
		await app.listing.update({ listingId, clientName: "Example client", ownerName: "Sam Example", developerAccountId });
		await app.listing.evidence.add({ listingId, kind: "pull_request", url: "https://example.com/acme/app/pull/7" });
		const rules = await app.policy.rules();
		const context = { today: (await call("GET", "/listings")).body.data.date as string, rules };
		const routes = { ping: "/ping", listings: "/listings", listing: "/listings/com.example.app", policyRules: "/policy-rules", register: "/register" } as const;
		for (const [id, path] of Object.entries(routes) as [keyof typeof routes, string][]) {
			const real = (await call("GET", path)).body;
			const sample = exampleResponse(id, context);
			expect(JSON.parse(exampleJson(sample)), id).toEqual(sample);
			// Nullable leaves may be null in one and set in the other; the keys must agree everywhere.
			expect(shape(sample), id).toEqual(shape(real));
		}
		const pushed = (await call("PUT", PUSH, { targetSdk: 31 })).body;
		expect(shape(exampleResponse("target", context))).toEqual(shape(pushed));
		const refused = (await call("PUT", PUSH, { targetSdk: "x" })).body;
		expect(shape(exampleError({ message: "m", field: "f" }))).toEqual(shape(refused));
	});
});
