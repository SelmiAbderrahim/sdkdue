import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiNotFoundHandler } from "./not-found";

// An unknown `/api/…` address answered Express' HTML page.
describe("apiNotFoundHandler", () => {
	let origin = "";
	let close: () => void;
	beforeAll(async () => {
		const app = express();
		app.get("/api/known", (_req, res) => void res.json({ data: true }));
		app.use("/api", apiNotFoundHandler);
		const server = app.listen(0);
		await new Promise((done) => server.once("listening", done));
		origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		close = () => server.close();
	});
	afterAll(() => close());

	it.each(["GET", "POST", "DELETE"])("answers %s on an unknown address with the API's error envelope, in the request's language", async (method) => {
		const english = await fetch(`${origin}/api/nothing/here`, { method });
		expect(english.status).toBe(404);
		expect(english.headers.get("content-type")).toMatch(/application\/json/);
		expect(english.headers.get("cache-control")).toBe("no-store");
		expect(await english.json()).toEqual({ error: { code: "not_found", message: "This API address does not exist." } });
		const french = (await (await fetch(`${origin}/api/nothing`, { method, headers: { "Accept-Language": "fr" } })).json()) as { error: { message: string } };
		expect(french.error.message).toBe("Cette adresse d’API n’existe pas.");
	});

	it("leaves a known address and everything outside /api alone", async () => {
		expect(await (await fetch(`${origin}/api/known`)).json()).toEqual({ data: true });
		expect((await fetch(`${origin}/health-elsewhere`)).headers.get("content-type")).not.toMatch(/json/);
	});
});
