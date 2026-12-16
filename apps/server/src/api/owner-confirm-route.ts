/**
 * `/api/owners/confirm?token=…` and `/api/owners/stop?o=…&s=…` — the pages a listing owner lands on from a
 * confirmation email or the stop link in a reminder. No account needed (so not tRPC).
 *
 * `GET` only shows a button, so mail scanners that prefetch links change nothing; `POST` acts once. Unknown, used
 * and expired links get the same 404 page. Per-client bounded limits; nothing logged.
 *
 * @module api/owner-confirm-route
 */
import express, { type Request, type Response } from "express";
import { apiOwnerConfirmToken, apiOwnerStopLink } from "@sdkdue/db";
import { createClientBuckets } from "../lib/client-buckets";
import { escapeHtml } from "../lib/html";
import { getEffectiveLanguage, getTranslator } from "../lib/i18n";
import { confirmOwner, isOwnerConfirmable, isStoppable, stopOwner } from "../services/reminders/owners";
import { apiNotFoundHandler } from "./not-found";

type PageKey = "confirm" | "done" | "invalid" | "stop" | "stopped";

function page(req: Request, res: Response, status: number, key: PageKey, action?: { url: string; button: "confirm" | "stop" }) {
	const language = getEffectiveLanguage({ acceptLanguage: req.get("Accept-Language") });
	const t = getTranslator(language);
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("Content-Language", language);
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "no-referrer");
	res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'");
	const title = escapeHtml(t(`ownerConfirm.page.${key}.title`));
	const form = action
		? `<form method="post" action="${escapeHtml(action.url)}"><button type="submit" style="min-height:44px;padding:0 1rem;">${escapeHtml(t(`ownerConfirm.page.${action.button}.button`))}</button></form>`
		: "";
	res
		.status(status)
		.type("html")
		.send(
			`<!DOCTYPE html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5;"><h1 style="font-size:1.25rem;">${title}</h1><p>${escapeHtml(t(`ownerConfirm.page.${key}.body`))}</p>${form}</body></html>`,
		);
}

export function createOwnerConfirmRouter(): express.Router {
	const router = express.Router();
	const buckets = createClientBuckets({ limit: 30, windowMs: 60_000, capacity: 4096 });
	router.use((req, res, next) => {
		if (!buckets.admit(req.ip ?? req.socket.remoteAddress ?? "unknown")) {
			res.setHeader("Retry-After", "60");
			res.status(429).end();
			return;
		}
		if (req.method !== "GET" && req.method !== "POST") {
			res.status(405).end();
			return;
		}
		next();
	});
	router.all("/confirm", async (req, res, next) => {
		const parsed = apiOwnerConfirmToken.safeParse({ token: req.query.token });
		if (!parsed.success) return page(req, res, 404, "invalid");
		try {
			const { token } = parsed.data;
			if (req.method === "GET") {
				if (!(await isOwnerConfirmable(token))) return page(req, res, 404, "invalid");
				return page(req, res, 200, "confirm", { url: `/api/owners/confirm?${new URLSearchParams({ token })}`, button: "confirm" });
			}
			if (!(await confirmOwner(token))) return page(req, res, 404, "invalid");
			page(req, res, 200, "done");
		} catch (error) {
			next(error);
		}
	});
	router.all("/stop", async (req, res, next) => {
		const parsed = apiOwnerStopLink.safeParse({ o: req.query.o, s: req.query.s });
		if (!parsed.success) return page(req, res, 404, "invalid");
		try {
			const { o, s } = parsed.data;
			if (req.method === "GET") {
				if (!(await isStoppable(o, s))) return page(req, res, 404, "invalid");
				return page(req, res, 200, "stop", { url: `/api/owners/stop?${new URLSearchParams({ o, s })}`, button: "stop" });
			}
			if (!(await stopOwner(o, s))) return page(req, res, 404, "invalid");
			page(req, res, 200, "stopped");
		} catch (error) {
			next(error);
		}
	});
	router.use(apiNotFoundHandler);
	return router;
}
