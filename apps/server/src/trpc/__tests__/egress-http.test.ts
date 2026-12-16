import { createServer } from "node:http";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { describe, expect, it } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { buildContext } from "../../../test/trpc-caller";
import { getTranslator, parseAcceptLanguage, SUPPORTED_LANGUAGES } from "../../lib/i18n";
import { appRouter } from "../router";

// The real HTTP boundary: a denied destination is a 400 whose field error is localized from the
// request's Accept-Language, keyed to the form field the web client links, and the response never
// echoes the submitted address.
useCleanDatabase();

async function serve(run: (origin: string) => Promise<void>) {
	const owner = await createTestUser();
	const app = express();
	app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext: ({ req }) => buildContext({ language: parseAcceptLanguage(req.headers["accept-language"]) ?? "en", user: { ...owner, emailVerified: true } as never, session: { id: "egress-fixture", userId: owner.id } as never }) }));
	const server = createServer(app);
	await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
	const address = server.address(); if (!address || typeof address === "string") throw new Error("Fixture address");
	try { await run(`http://127.0.0.1:${address.port}/api/trpc`); }
	finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

describe("egress rejections over HTTP", () => {
	it("channel.create reports a localized field error in every locale", async () => serve(async origin => {
		for (const [type, field, url, key] of [
			["slack", "webhookUrl", "https://evil.example.com/services/T0/B0/X", "errors.slackDestination"],
			["webhook", "url", "https://10.0.0.1/hook", "errors.destinationBlocked"],
			["webhook", "url", "http://example.com/hook", "errors.webhookDestination"],
		] as const) {
			for (const language of SUPPORTED_LANGUAGES) {
				const response = await fetch(`${origin}/channel.create`, { method: "POST", headers: { "Content-Type": "application/json", "Accept-Language": language }, body: JSON.stringify({ json: { type, name: "C", [field]: url } }) });
				expect(response.status).toBe(400);
				const body = await response.json() as { error: { json: { message: string; data: { validationErrors?: { fieldErrors: Record<string, string[]> } } } } };
				// The envelope message is the shared "review the highlighted fields" summary; the specific text is on the field.
				expect(body.error.json.message).toBe(getTranslator(language)("validation.reviewFields"));
				expect(body.error.json.data.validationErrors?.fieldErrors[field]).toEqual([getTranslator(language)(key)]);
				expect(JSON.stringify(body)).not.toContain("10.0.0.1");
				expect(JSON.stringify(body)).not.toContain("evil.example.com");
			}
		}
	}));
});
