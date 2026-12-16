import express from "express";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { getTranslator } from "../lib/i18n";
import { apiJsonErrorHandler } from "./json-body";

let server: Server;
async function fixture() {
  const app = express();
  app.use("/api/v1", express.json({ limit: "1kb" }), apiJsonErrorHandler);
  app.post("/api/v1/echo", (req, res) => res.json(req.body));
  app.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(500).json({ error: "passed on" }));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((done) => server.once("listening", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Fixture port");
  return `http://127.0.0.1:${address.port}/api/v1/echo`;
}
afterEach(async () => { await new Promise<void>((done) => server.close(() => done())); });

describe("apiJsonErrorHandler", () => {
  it("answers body-parser failures in the API error shape without reflecting the body", async () => {
    const url = await fixture();
    for (const [body, headers, status] of [
      ['{"private-secret"', {}, 400],
      [JSON.stringify({ text: "x".repeat(2000) }), {}, 413],
      ["{}", { "Content-Encoding": "compress" }, 415],
    ] as const) {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Accept-Language": "ar", ...headers }, body });
      expect(response.status).toBe(status);
      const text = await response.text();
      expect(JSON.parse(text)).toEqual({ error: { code: "validation_error", message: getTranslator("ar")("errors.badRequest") } });
      expect(text).not.toContain("private-secret");
    }
  });
});
