import type { Request, Response } from "express";
import { getRequestTranslator, sendApiError } from "./http";

/**
 * An `/api` address nothing answers: the API's own error envelope instead of Express' HTML page.
 * Mounted after the last `/api` route, so auth, webhooks, tRPC and `/api/v1` keep their own answers. The confirmation
 * routers (`/api/channels`, `/api/owners`) end with it too: they never fall through to the session and CORS chain.
 */
export function apiNotFoundHandler(req: Request, res: Response): void {
	sendApiError(res, getRequestTranslator(req), "not_found", "errors.apiRouteNotFound", { headers: { "Cache-Control": "no-store" } });
}
