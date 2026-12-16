// Bearer API-key authentication for the public REST API.
//
//   apiKeyAuth()         — resolve `Authorization: Bearer sdk_…` to a user,
//                          attach `req.apiUser`/`req.apiAccess`/`req.apiKeyId`,
//                          401 on missing/invalid/revoked (localized).
//   requireApiAccess(lv) — 403 when the caller's access is below `lv`.
//
// This is a custom middleware: better-auth has no apiKey/bearer plugin enabled,
// and `/api/v1` authenticates with the key, never the session cookie.

import type { NextFunction, Request, Response } from "express";
import { createClientBuckets } from "../lib/client-buckets";
import { API_ACCESS_RANK, resolveApiKey as defaultResolveApiKey } from "../services/api-keys/api-key-service";
import { getRequestTranslator, sendApiError } from "./http";
import "./types";

/** Extract the bearer token (scheme is case-insensitive per RFC 9110), or null when absent/malformed. */
function extractBearerToken(header: string | undefined): string | null {
	const match = header ? /^bearer[ \t]+(\S+)[ \t]*$/i.exec(header) : null;
	return match ? match[1]! : null;
}

/** Refused authentications per client address (behind TRUST_PROXY_HOPS) before it waits a window. */
export const API_AUTH_FAILURES = { limit: 30, windowMs: 60_000 } as const;

/** Factory so tests can inject a fake resolver; prod uses the real service. */
export function apiKeyAuth(
	deps: { resolve?: typeof defaultResolveApiKey; failures?: { limit: number; windowMs: number } } = {},
) {
	const resolve = deps.resolve ?? defaultResolveApiKey;
	// The per-key limiter only sees authenticated calls; this bounds guessing (and the
	// lookups it costs) per client before any key is known. Bounded table, IPv6 by /64.
	const { limit, windowMs } = deps.failures ?? API_AUTH_FAILURES;
	const failures = createClientBuckets({ limit, windowMs, capacity: 4096 });
	return async (
		req: Request,
		res: Response,
		next: NextFunction,
	): Promise<void> => {
		const t = getRequestTranslator(req);
		req.apiTranslator = t;

		const address = req.ip ?? req.socket?.remoteAddress ?? "";
		if (failures.exceeded(address)) {
			const retryAfter = Math.ceil(windowMs / 1000);
			sendApiError(res, t, "rate_limited", "errors.rateLimited", { vars: { retryAfter }, headers: { "Retry-After": String(retryAfter) } });
			return;
		}

		const token = extractBearerToken(req.headers.authorization);
		if (!token) {
			failures.admit(address);
			// No key at all says how to send one; a wrong key keeps its own message.
			sendApiError(res, t, "unauthorized", "errors.apiKeyMissing");
			return;
		}

		const result = await resolve(token);
		if (!result.ok) {
			failures.admit(address);
			const key =
				result.reason === "revoked"
					? "errors.apiKeyRevoked"
					: "errors.apiKeyInvalid";
			sendApiError(res, t, "unauthorized", key);
			return;
		}

		req.apiUser = result.user;
		req.apiAccess = result.apiAccess;
		req.apiKeyId = result.apiKeyId;
		next();
	};
}

/** Gate a route on a minimum access level (`limited` for reads, `full` writes). */
export function requireApiAccess(level: "limited" | "full") {
	return (req: Request, res: Response, next: NextFunction): void => {
		const t = req.apiTranslator ?? getRequestTranslator(req);
		const actual = req.apiAccess ?? "none";
		if (API_ACCESS_RANK[actual] < API_ACCESS_RANK[level]) {
			sendApiError(res, t, "forbidden", "errors.apiKeyAccessNotAllowed");
			return;
		}
		next();
	};
}
