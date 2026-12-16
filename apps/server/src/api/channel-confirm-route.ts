/**
 * `/api/channels/confirm?token=…` — the page an extra email recipient lands on.
 * It needs no account (and is therefore not a tRPC procedure).
 *
 * `GET` only shows a button, so mail scanners that prefetch links confirm
 * nothing; `POST` confirms once. Unknown, used and expired tokens get the same
 * 404 page. Per-client bounded limits; nothing logged.
 *
 * @module api/channel-confirm-route
 */
import express, { type Request, type Response } from "express";
import { apiConfirmChannelRecipient } from "@sdkdue/db";
import { createClientBuckets } from "../lib/client-buckets";
import { escapeHtml } from "../lib/html";
import { getEffectiveLanguage, getTranslator } from "../lib/i18n";
import { confirmRecipient, isConfirmable } from "../services/channels/recipients";
import { apiNotFoundHandler } from "./not-found";

function page(req: Request, res: Response, status: number, key: "confirm" | "done" | "invalid", action?: string) {
	const language = getEffectiveLanguage({ acceptLanguage: req.get("Accept-Language") });
	const t = getTranslator(language);
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("Content-Language", language);
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "no-referrer");
	res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");
	const title = escapeHtml(t(`channelConfirm.page.${key}.title`));
	const form = action ? `<form method="post" action="${escapeHtml(action)}"><button type="submit" style="min-height:44px;padding:0 1rem;">${escapeHtml(t("channelConfirm.page.confirm.button"))}</button></form>` : "";
	res.status(status).type("html").send(`<!DOCTYPE html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5;"><h1 style="font-size:1.25rem;">${title}</h1><p>${escapeHtml(t(`channelConfirm.page.${key}.body`))}</p>${form}</body></html>`);
}

export function createChannelConfirmRouter(): express.Router {
	const router = express.Router();
	const buckets = createClientBuckets({ limit: 30, windowMs: 60_000, capacity: 4096 });
	router.all("/confirm", async (req, res, next) => {
		if (!buckets.admit(req.ip ?? req.socket.remoteAddress ?? "unknown")) { res.setHeader("Retry-After", "60"); res.status(429).end(); return; }
		if (req.method !== "GET" && req.method !== "POST") { res.status(405).end(); return; }
		const parsed = apiConfirmChannelRecipient.safeParse({ token: req.query.token });
		if (!parsed.success) return page(req, res, 404, "invalid");
		try {
			const { token } = parsed.data;
			if (req.method === "GET") {
				if (!(await isConfirmable(token))) return page(req, res, 404, "invalid");
				return page(req, res, 200, "confirm", `/api/channels/confirm?${new URLSearchParams({ token })}`);
			}
			if (!(await confirmRecipient(token))) return page(req, res, 404, "invalid");
			page(req, res, 200, "done");
		} catch (error) {
			next(error);
		}
	});
	router.use(apiNotFoundHandler);
	return router;
}
