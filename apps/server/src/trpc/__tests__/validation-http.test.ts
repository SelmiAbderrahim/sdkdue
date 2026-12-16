import { createServer } from "node:http";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { buildContext } from "../../../test/trpc-caller";
import { getTranslator, parseAcceptLanguage, SUPPORTED_LANGUAGES } from "../../lib/i18n";
import { appRouter } from "../router";

useCleanDatabase();
const errorEnvelope = z.object({ error: z.object({ json: z.object({ message: z.string(), data: z.object({ code: z.string(), validationErrors: z.object({ fieldErrors: z.record(z.string(), z.array(z.string())), formErrors: z.array(z.string()) }) }).passthrough() }) }) });

async function serve(run: (origin: string) => Promise<void>) {
	const owner = await createTestUser();
	const app = express();
	app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext: ({ req }) => {
		const language = parseAcceptLanguage(req.headers["accept-language"]) ?? "en";
		// Controlled test identity; no live cookies or notifications.
		return buildContext({ language, user: { ...owner, emailVerified: true } as never, session: { id: "validation-fixture", userId: owner.id } as never });
	} }));
	const server = createServer(app);
	await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
	const address = server.address(); if (!address || typeof address === "string") throw new Error("Fixture address");
	try { await run(`http://127.0.0.1:${address.port}/api/trpc`); }
	finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

const mutate = (origin: string, procedure: string, input: unknown, language: string) =>
	fetch(`${origin}/${procedure}`, { method: "POST", headers: { "Content-Type": "application/json", "Accept-Language": language }, body: JSON.stringify({ json: input }) });

describe("validation at the real tRPC HTTP boundary", () => {
	it("returns localized field errors in every locale, never a raw Zod array", async () => serve(async origin => {
		for (const lang of SUPPORTED_LANGUAGES) {
			const t = getTranslator(lang);
			const response = await mutate(origin, "channel.create", { type: "telegram", name: "", botToken: "Bad Token--!!", chatId: "has space" }, lang);
			expect(response.status).toBe(400);
			const json = await response.json();
			const result = errorEnvelope.parse(json).error.json;
			expect(result.message).toBe(t("validation.reviewFields"));
			expect(result.data.validationErrors.fieldErrors).toEqual({
				name: [t("validation.required")],
				botToken: [t("errors.telegramBotToken")],
				chatId: [t("errors.telegramChatId")],
			});
			expect(result.data).not.toHaveProperty("stack");
			expect(JSON.stringify(json)).not.toContain("Bad Token--!!");
		}
	}));
	it("rejects an invalid timezone and unknown fields", async () => serve(async origin => {
		const zone = await mutate(origin, "config.setTimezone", { timezone: "Mars/Base" }, "de");
		expect(zone.status).toBe(400);
		expect(errorEnvelope.parse(await zone.json()).error.json.data.validationErrors.fieldErrors.timezone).toHaveLength(1);
		const extra = await mutate(origin, "channel.remove", { channelId: "c", userId: "someone" }, "en");
		expect(extra.status).toBe(400);
	}));
});
