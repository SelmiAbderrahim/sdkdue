import type { ErrorRequestHandler } from "express";
import { getRequestTranslator } from "./http";

/**
 * Body-parser failures on `/api/v1` (malformed JSON, oversized or unsupported
 * body) would otherwise reach Express' default HTML error page, bypassing the
 * documented `{ error: { code, message } }` envelope. Mount after the parser.
 */
export const apiJsonErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  const type = error && typeof error === "object" && "type" in error ? error.type : "";
  if (res.headersSent || (type !== "entity.parse.failed" && type !== "entity.too.large" && type !== "encoding.unsupported" && type !== "charset.unsupported")) { next(error); return; }
  const status = type === "entity.too.large" ? 413 : type === "entity.parse.failed" ? 400 : 415;
  res.status(status).json({ error: { code: "validation_error", message: getRequestTranslator(req)("errors.badRequest") } });
};
