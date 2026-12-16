/**
 * Listing owners' addresses. A listing's `ownerEmail` receives reminders only when the plan's
 * `includeOwnerEmail` is on, the plan allows more than the account address, and the address has confirmed through
 * a one-time link — the same double opt-in as extra email recipients. An owner then gets only the listings they own.
 *
 * - Only the token's SHA-256 hash is stored; links expire after `OWNER_CONFIRM_TTL_MS` and work once.
 * - Every owner email carries a stop link: an HMAC over the row id (key derived from `BETTER_AUTH_SECRET`),
 *   verified in constant time, so nothing secret is stored for it and it stops working once the row is gone.
 * - Neither an address nor a link is ever logged.
 *
 * @module services/reminders/owners
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db, type DbExecutor, ownerEmail, playListing } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { PUBLIC_WEB_URL } from "../../lib/auth-config";
import { createClientBuckets } from "../../lib/client-buckets";
import { emailBrandHeader } from "../../lib/email-brand";
import { escapeHtml } from "../../lib/html";
import { getTranslator, type SupportedLanguage, type Translator } from "../../lib/i18n";
import { sendMail } from "../../lib/mail-transport";
import { platformMailSettings } from "../../lib/platform-mail";
import { outboundSends } from "../channels/send";

export const OWNER_CONFIRM_TTL_MS = 7 * 24 * 60 * 60_000;

/** Confirmation mail goes to addresses the account does not own: bounded per account. */
export const ownerConfirmationMail = createClientBuckets({ limit: 20, windowMs: 60 * 60_000, capacity: 4096 });

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const normal = (email: string) => email.trim().toLowerCase();

export type OwnerState = "unconfirmed" | "pending" | "confirmed";

export interface OwnerView {
	email: string;
	/** Listings (not archived) that name this owner address. */
	listings: number;
	state: OwnerState;
	requestedAt: string | null;
	confirmedAt: string | null;
}

/** Every owner address the portfolio names, with its confirmation state. Two statements. */
export async function listOwners(userId: string, now = new Date()): Promise<OwnerView[]> {
	const email = sql<string>`lower(${playListing.ownerEmail})`;
	const [named, rows] = await Promise.all([
		db
			.select({ email, listings: sql<number>`count(*)::int` })
			.from(playListing)
			.where(and(eq(playListing.userId, userId), isNull(playListing.archivedAt), isNotNull(playListing.ownerEmail)))
			.groupBy(email)
			.orderBy(email),
		db.select().from(ownerEmail).where(eq(ownerEmail.userId, userId)),
	]);
	const byEmail = new Map(rows.map((row) => [row.email, row]));
	return named.map(({ email: address, listings }) => {
		const row = byEmail.get(address);
		const state: OwnerState = row?.confirmedAt ? "confirmed" : row?.tokenHash && (row.tokenExpiresAt ?? "") > now.toISOString() ? "pending" : "unconfirmed";
		return { email: address, listings, state, requestedAt: row?.requestedAt ?? null, confirmedAt: row?.confirmedAt ?? null };
	});
}

/** Confirmed owner addresses of the account: email → row id. */
export async function confirmedOwners(userId: string, executor: DbExecutor = db): Promise<Map<string, string>> {
	const rows = await executor
		.select({ id: ownerEmail.ownerEmailId, email: ownerEmail.email })
		.from(ownerEmail)
		.where(and(eq(ownerEmail.userId, userId), isNotNull(ownerEmail.confirmedAt)));
	return new Map(rows.map((row) => [row.email, row.id]));
}

const notFound = (t: Translator) => new TRPCError({ code: "NOT_FOUND", message: t("errors.ownerNotFound") });

/**
 * Issue a confirmation link for an owner address the portfolio names. A confirmed address answers CONFLICT; asking
 * again replaces an earlier link. Returns the token to mail after the write.
 */
export async function requestOwnerConfirmation(userId: string, rawEmail: string, t: Translator, now = new Date()): Promise<string> {
	const email = normal(rawEmail);
	const [named] = await db
		.select({ id: playListing.listingId })
		.from(playListing)
		.where(and(eq(playListing.userId, userId), isNull(playListing.archivedAt), sql`lower(${playListing.ownerEmail}) = ${email}`))
		.limit(1);
	if (!named) throw notFound(t);
	const [existing] = await db.select({ confirmedAt: ownerEmail.confirmedAt }).from(ownerEmail).where(and(eq(ownerEmail.userId, userId), eq(ownerEmail.email, email)));
	if (existing?.confirmedAt) throw new TRPCError({ code: "CONFLICT", message: t("errors.ownerAlreadyConfirmed") });
	if (!ownerConfirmationMail.admit(userId)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: t("errors.ownerConfirmLimit") });
	const token = randomBytes(32).toString("base64url");
	const values = { tokenHash: hashToken(token), tokenExpiresAt: new Date(now.getTime() + OWNER_CONFIRM_TTL_MS).toISOString(), requestedAt: now.toISOString(), updatedAt: now.toISOString() };
	await db
		.insert(ownerEmail)
		.values({ userId, email, ...values })
		.onConflictDoUpdate({ target: [ownerEmail.userId, ownerEmail.email], set: values });
	return token;
}

/** Remove the address's confirmation (and any open link). Unknown addresses answer NOT_FOUND. */
export async function revokeOwner(userId: string, rawEmail: string, t: Translator): Promise<void> {
	const rows = await db
		.delete(ownerEmail)
		.where(and(eq(ownerEmail.userId, userId), eq(ownerEmail.email, normal(rawEmail))))
		.returning({ id: ownerEmail.ownerEmailId });
	if (!rows.length) throw notFound(t);
}

export function ownerConfirmationUrl(token: string): string {
	const url = new URL("/api/owners/confirm", PUBLIC_WEB_URL);
	url.searchParams.set("token", token);
	return url.toString();
}

/** Best effort, after the write. Neither the address nor the link is logged. */
export async function sendOwnerConfirmation(to: string, token: string, accountName: string, language: SupportedLanguage): Promise<void> {
	const t = getTranslator(language);
	const mail = platformMailSettings();
	if (!mail) {
		console.log("[reminders] platform mail is not configured; an owner confirmation was logged, not sent");
		return;
	}
	const url = ownerConfirmationUrl(token);
	const intro = t("ownerConfirm.emailLine", { name: accountName });
	const html = `<!DOCTYPE html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${escapeHtml(t("ownerConfirm.emailSubject"))}</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;">${emailBrandHeader()}<h1 style="font-size:20px;">${escapeHtml(t("ownerConfirm.emailTitle"))}</h1><p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(url)}">${escapeHtml(t("ownerConfirm.emailButton"))}</a></p><p style="color:#4A5868;font-size:12px;">${escapeHtml(t("ownerConfirm.emailIgnore"))}</p><p style="color:#4A5868;font-size:12px;">${escapeHtml(t("reminder.notice"))}</p></body></html>`;
	try {
		await outboundSends.run(() => sendMail({ ...mail, to, subject: t("ownerConfirm.emailSubject"), html, text: `${intro}\n\n${url}\n\n${t("ownerConfirm.emailIgnore")}\n\n${t("reminder.notice")}` }));
	} catch {
		console.warn("[reminders] owner confirmation could not be sent");
	}
}

const usable = (token: string, now: Date) => and(eq(ownerEmail.tokenHash, hashToken(token)), isNull(ownerEmail.confirmedAt), gt(ownerEmail.tokenExpiresAt, now.toISOString()));

export async function isOwnerConfirmable(token: string, now = new Date()): Promise<boolean> {
	const [row] = await db.select({ id: ownerEmail.ownerEmailId }).from(ownerEmail).where(usable(token, now));
	return Boolean(row);
}

/** One-time: the token is cleared with the confirmation. Unknown, used and expired all answer `false`. */
export async function confirmOwner(token: string, now = new Date()): Promise<boolean> {
	const rows = await db
		.update(ownerEmail)
		.set({ confirmedAt: now.toISOString(), tokenHash: null, tokenExpiresAt: null, updatedAt: now.toISOString() })
		.where(usable(token, now))
		.returning({ id: ownerEmail.ownerEmailId });
	return rows.length === 1;
}

function stopKey(): Buffer {
	const secret = process.env.BETTER_AUTH_SECRET;
	if (!secret) throw new Error("BETTER_AUTH_SECRET required");
	return createHash("sha256").update(`sdkdue:owner-stop:v1:${secret}`).digest();
}

export const stopSignature = (ownerEmailId: string) => createHmac("sha256", stopKey()).update(ownerEmailId).digest("base64url");

export function ownerStopUrl(ownerEmailId: string): string {
	const url = new URL("/api/owners/stop", PUBLIC_WEB_URL);
	url.searchParams.set("o", ownerEmailId);
	url.searchParams.set("s", stopSignature(ownerEmailId));
	return url.toString();
}

/** Constant-time check of a stop link's signature. */
export function isStopSignatureValid(ownerEmailId: string, signature: string): boolean {
	const expected = Buffer.from(stopSignature(ownerEmailId));
	const given = Buffer.from(signature);
	return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Whether the link still names a confirmed address. */
export async function isStoppable(ownerEmailId: string, signature: string): Promise<boolean> {
	if (!isStopSignatureValid(ownerEmailId, signature)) return false;
	const [row] = await db.select({ id: ownerEmail.ownerEmailId }).from(ownerEmail).where(and(eq(ownerEmail.ownerEmailId, ownerEmailId), isNotNull(ownerEmail.confirmedAt)));
	return Boolean(row);
}

/** The owner's own "stop these emails": removes the confirmation. Invalid or used links answer `false`. */
export async function stopOwner(ownerEmailId: string, signature: string): Promise<boolean> {
	if (!isStopSignatureValid(ownerEmailId, signature)) return false;
	const rows = await db.delete(ownerEmail).where(and(eq(ownerEmail.ownerEmailId, ownerEmailId), isNotNull(ownerEmail.confirmedAt))).returning({ id: ownerEmail.ownerEmailId });
	return rows.length === 1;
}
