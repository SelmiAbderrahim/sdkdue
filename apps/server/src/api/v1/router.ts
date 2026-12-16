// ---------------------------------------------------------------------------
// Public REST API — `/api/v1`.
//
// External callers authenticate with an API key (`Authorization: Bearer sdk_…`)
// — never the session cookie. Every route is scoped to the key owner. Errors are
// `{ error: { code, message } }` in the request's language.
//
// Mounted in `index.ts` before `/api/trpc`. The rate limiter is per-key and
// in-memory (single-replica deploy).
// ---------------------------------------------------------------------------

import cors from "cors";
import { Router } from "express";
import type { resolveApiKey as defaultResolveApiKey } from "../../services/api-keys/api-key-service";
import { apiKeyAuth, requireApiAccess } from "../middleware";
import { createRateLimiter, type RateLimiterOptions } from "../rate-limit";
import "../types";
import { createPortfolioRouter } from "./portfolio-routes";

export interface V1RouterOptions {
	resolve?: typeof defaultResolveApiKey;
	rateLimit?: RateLimiterOptions;
	/** Refused authentications per client address and window (default `API_AUTH_FAILURES`). */
	authFailures?: { limit: number; windowMs: number };
}

/** Build the `/api/v1` Express router. Options let tests inject fakes. */
export function createV1Router(options: V1RouterOptions = {}): Router {
	const router = Router();

	// CORS for the public API is independent of the credentialed cookie CORS:
	// any origin, Authorization allowed, no cookies.
	router.use(
		cors({
			origin: true,
			credentials: false,
			methods: ["GET", "PUT", "OPTIONS"],
			allowedHeaders: ["Authorization", "Content-Type", "Accept-Language"],
		}),
	);

	router.use(apiKeyAuth({ resolve: options.resolve, failures: options.authFailures }));
	router.use(createRateLimiter(options.rateLimit));

	router.get("/ping", requireApiAccess("limited"), (_req, res) => {
		res.setHeader("Cache-Control", "no-store");
		res.json({ data: { ok: true } });
	});
	router.use(createPortfolioRouter());

	return router;
}
