/**
 * Extra email recipients: double opt-in. An address receives nothing until its
 * owner has confirmed through a one-time link; only the token's hash is stored.
 */
import { emailBrandHeader } from "../../lib/email-brand";
import { createHash, randomBytes } from "node:crypto";
import { channelEmailRecipient, db, type DbExecutor } from "@sdkdue/db";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { PUBLIC_WEB_URL } from "../../lib/auth-config";
import { createClientBuckets } from "../../lib/client-buckets";
import { escapeHtml } from "../../lib/html";
import { getTranslator, type SupportedLanguage } from "../../lib/i18n";
import { sendMail } from "../../lib/mail-transport";
import { platformMailSettings } from "../../lib/platform-mail";
import { outboundSends } from "./send";

export const CONFIRM_TTL_MS = 7 * 24 * 60 * 60_000;

/** Confirmation mail goes to addresses the account does not own: bounded per account. */
export const confirmationMail = createClientBuckets({ limit: 20, windowMs: 60 * 60_000, capacity: 4096 });

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export interface PendingConfirmation {
	email: string;
	token: string;
}

/**
 * Make the channel's extra recipients equal to `emails`. Kept addresses keep
 * their state; new ones, and unconfirmed ones whose link has expired, get a
 * fresh token to be mailed after the transaction commits.
 */
export async function setRecipients(tx: DbExecutor, userId: string, channelId: string, emails: readonly string[], now = new Date()): Promise<PendingConfirmation[]> {
	const scope = and(eq(channelEmailRecipient.userId, userId), eq(channelEmailRecipient.channelId, channelId));
	const current = await tx.select().from(channelEmailRecipient).where(scope);
	const removed = current.filter((row) => !emails.includes(row.email)).map((row) => row.recipientId);
	if (removed.length) await tx.delete(channelEmailRecipient).where(and(scope, inArray(channelEmailRecipient.recipientId, removed)));

	const pending: PendingConfirmation[] = [];
	for (const email of emails) {
		const row = current.find((entry) => entry.email === email);
		if (row && (row.confirmedAt || (row.tokenExpiresAt ?? "") > now.toISOString())) continue;
		const token = randomBytes(32).toString("base64url");
		const values = { tokenHash: hashToken(token), tokenExpiresAt: new Date(now.getTime() + CONFIRM_TTL_MS).toISOString() };
		if (row) await tx.update(channelEmailRecipient).set(values).where(and(scope, eq(channelEmailRecipient.recipientId, row.recipientId)));
		else await tx.insert(channelEmailRecipient).values({ userId, channelId, email, ...values });
		pending.push({ email, token });
	}
	return pending;
}

export function confirmationUrl(token: string): string {
	const url = new URL("/api/channels/confirm", PUBLIC_WEB_URL);
	url.searchParams.set("token", token);
	return url.toString();
}

/** Best effort, after commit. Neither the address nor the link is logged. */
export async function sendConfirmations(userId: string, pending: readonly PendingConfirmation[], ownerName: string, language: SupportedLanguage): Promise<void> {
	const t = getTranslator(language);
	const mail = platformMailSettings();
	await Promise.all(
		pending.map(async ({ email, token }) => {
			if (!confirmationMail.admit(userId)) return;
			if (!mail) {
				console.log("[channels] platform mail is not configured; a recipient confirmation was logged, not sent");
				return;
			}
			const url = confirmationUrl(token);
			const intro = t("channelConfirm.emailLine", { name: ownerName });
			const html = `<!DOCTYPE html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;">${emailBrandHeader()}<h1 style="font-size:20px;">${escapeHtml(t("channelConfirm.emailTitle"))}</h1><p>${escapeHtml(intro)}</p><p><a href="${escapeHtml(url)}">${escapeHtml(t("channelConfirm.emailButton"))}</a></p><p style="color:#64748b;font-size:12px;">${escapeHtml(t("channelConfirm.emailIgnore"))}</p></body></html>`;
			try {
				await outboundSends.run(() => sendMail({ ...mail, to: email, subject: t("channelConfirm.emailSubject"), html, text: `${intro}\n\n${url}` }));
			} catch {
				console.warn("[channels] recipient confirmation could not be sent");
			}
		}),
	);
}

const usable = (token: string, now: Date) =>
	and(eq(channelEmailRecipient.tokenHash, hashToken(token)), isNull(channelEmailRecipient.confirmedAt), gt(channelEmailRecipient.tokenExpiresAt, now.toISOString()));

export async function isConfirmable(token: string, now = new Date()): Promise<boolean> {
	const [row] = await db.select({ id: channelEmailRecipient.recipientId }).from(channelEmailRecipient).where(usable(token, now));
	return Boolean(row);
}

/** One-time: the token is cleared with the confirmation. Unknown, used and expired all answer `false`. */
export async function confirmRecipient(token: string, now = new Date()): Promise<boolean> {
	const rows = await db
		.update(channelEmailRecipient)
		.set({ confirmedAt: now.toISOString(), tokenHash: null, tokenExpiresAt: null })
		.where(usable(token, now))
		.returning({ id: channelEmailRecipient.recipientId });
	return rows.length === 1;
}
