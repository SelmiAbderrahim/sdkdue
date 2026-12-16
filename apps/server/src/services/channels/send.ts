/**
 * The one way to deliver a message through a stored channel. It knows nothing
 * about what the message is about: callers build it, and callers decide whether
 * the owner's plan allows the send.
 *
 * - The process-wide semaphore is held only during a network attempt.
 * - Transient failures are retried with back-off (`lib/retry.ts`).
 * - Results and logs carry a reason code and status, never a destination,
 *   address, message text or provider response.
 */
import { emailBrandHeader } from "../../lib/email-brand";
import { createHmac, randomUUID } from "node:crypto";
import { channelEmailRecipient, db, user, type NotificationChannelRow } from "@sdkdue/db";
import { envInt } from "@sdkdue/db/env-int";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { escapeHtml } from "../../lib/html";
import { sendMail } from "../../lib/mail-transport";
import { platformMailSettings } from "../../lib/platform-mail";
import { NotificationSendError, withRetry } from "../../lib/retry";
import { createSemaphore } from "../../lib/semaphore";
import { safeFetch, SsrfBlockedError } from "../../lib/ssrf";
import { openConfig, type ChannelConfig } from "./config";
import { vendorUrlError } from "./target";

export interface ChannelMessage {
	subject: string;
	title: string;
	lines: string[];
	/** An application URL, or `null`. */
	link: string | null;
	locale: string;
	/** Ready-made email parts (both or neither); otherwise built from the fields above. */
	html?: string;
	text?: string;
	/** A structured webhook body: `{ version, id, event, timestamp, locale, ...data }` instead of the generic message. */
	payload?: { event: string; data: Record<string, unknown> };
}

/** Who an email channel delivers to: the account address and the confirmed extras, or the extras only. */
export type EmailRecipients = "all" | "extra";

export type SendResult =
	/** Delivered to the provider. */
	| { status: "sent" }
	/** No platform mail on this deployment: recorded in the log instead. */
	| { status: "logged" }
	| { status: "failed"; reason: "blocked" | "rejected" | "unreachable" | "config"; httpStatus?: number };

export const outboundSends = createSemaphore(envInt(process.env.NOTIFICATION_SEND_CONCURRENCY, 32, { min: 1, max: 1000 }));

const TIMEOUT_MS = 10_000;

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);
const plainText = (message: ChannelMessage) => [message.title, "", ...message.lines, ...(message.link ? ["", message.link] : [])].join("\n");
const escapeSlack = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeDiscord = (value: string) => value.replace(/[\\*_`~|>#[\]()-]/g, "\\$&");

export function emailBody(message: ChannelMessage): { html: string; text: string } {
	if (message.html !== undefined && message.text !== undefined) return { html: message.html, text: message.text };
	const dir = message.locale === "ar" ? "rtl" : "ltr";
	const lines = message.lines.map((line) => `<p style="margin:0 0 8px;">${escapeHtml(line)}</p>`).join("");
	const link = message.link ? `<p style="margin:16px 0 0;"><a href="${escapeHtml(message.link)}">${escapeHtml(message.link)}</a></p>` : "";
	return {
		html: `<!DOCTYPE html><html lang="${escapeHtml(message.locale)}" dir="${dir}"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;">${emailBrandHeader()}<h1 style="font-size:20px;">${escapeHtml(message.title)}</h1>${lines}${link}</body></html>`,
		text: plainText(message),
	};
}

async function post(url: string, body: string, headers: Record<string, string> = {}): Promise<void> {
	const response = await safeFetch(url, {
		method: "POST",
		redirect: "error",
		headers: { "Content-Type": "application/json", "User-Agent": "SDKDue", ...headers },
		body,
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	await response.body?.cancel().catch(() => undefined);
	if (!response.ok) throw new NotificationSendError(`Destination returned ${response.status}`, response.status);
}

export function webhookRequest(message: ChannelMessage, secret: string, id = randomUUID(), now = new Date()) {
	const event = message.payload?.event ?? "message";
	const body = message.payload
		? JSON.stringify({ version: 1, id, event, timestamp: now.toISOString(), locale: message.locale, ...message.payload.data })
		: JSON.stringify({ version: 1, id, event, timestamp: now.toISOString(), subject: message.subject, title: message.title, lines: message.lines, link: message.link, locale: message.locale });
	return {
		body,
		headers: {
			"X-SDKDue-Event": event,
			"X-SDKDue-Delivery": id,
			"Idempotency-Key": id,
			"X-SDKDue-Timestamp": now.toISOString(),
			"X-SDKDue-Signature": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
		},
	};
}

/** One network attempt per destination; each is retried on its own. */
function attempts(type: NotificationChannelRow["type"], config: ChannelConfig, message: ChannelMessage): () => Promise<void> {
	if (type === "telegram") {
		const { botToken, chatId } = config;
		if (!botToken || !chatId) throw new Error("config");
		// No parse mode: names in the text stay plain text.
		return () => post(`https://api.telegram.org/bot${botToken}/sendMessage`, JSON.stringify({ chat_id: chatId, text: clip(plainText(message), 4000) }));
	}
	if (type === "webhook") {
		const { url, signingSecret } = config;
		if (!url || !signingSecret) throw new Error("config");
		const request = webhookRequest(message, signingSecret);
		return () => post(url, request.body, request.headers);
	}
	const url = config.webhookUrl;
	if (!url || vendorUrlError(type, url)) throw new Error("config");
	if (type === "slack") {
		// `plain_text` blocks are never parsed; only the notification fallback needs escaping.
		const blocks = [{ type: "section", text: { type: "plain_text", text: clip(plainText(message), 3000), emoji: false } }];
		return () => post(url, JSON.stringify({ text: escapeSlack(message.title), blocks }));
	}
	const content = [...[message.title, "", ...message.lines].map(escapeDiscord), ...(message.link ? ["", message.link] : [])].join("\n");
	return () => post(url, JSON.stringify({ content: clip(content, 2000), allowed_mentions: { parse: [] } }));
}

function failure(error: unknown): SendResult {
	if (error instanceof SsrfBlockedError) return { status: "failed", reason: "blocked" };
	if (error instanceof NotificationSendError) return { status: "failed", reason: "rejected", httpStatus: error.httpStatus };
	return { status: "failed", reason: "unreachable" };
}

async function deliver(attempt: () => Promise<unknown>, delaysMs: readonly number[] | undefined): Promise<SendResult> {
	const result = await withRetry(() => outboundSends.run(attempt), { delaysMs });
	return result.ok ? { status: "sent" } : failure(result.error);
}

/** The account address (unless `extra`) plus every confirmed extra recipient of an email channel. */
async function emailAddresses(channel: NotificationChannelRow, recipients: EmailRecipients): Promise<string[]> {
	const [owner] = recipients === "extra" ? [] : await db.select({ email: user.email }).from(user).where(eq(user.id, channel.userId));
	const extra = await db
		.select({ email: channelEmailRecipient.email })
		.from(channelEmailRecipient)
		.where(and(eq(channelEmailRecipient.userId, channel.userId), eq(channelEmailRecipient.channelId, channel.channelId), isNotNull(channelEmailRecipient.confirmedAt)))
		.orderBy(asc(channelEmailRecipient.email));
	return [...new Set([...(owner ? [owner.email] : []), ...extra.map((row) => row.email)])];
}

/**
 * One message per address through platform mail, so no recipient sees another's. Without platform mail the send is
 * logged (a count, never an address) and reported as `logged`.
 */
export async function sendEmailMessage(addresses: readonly string[], message: ChannelMessage, options: { retryDelaysMs?: readonly number[]; label?: string } = {}): Promise<SendResult> {
	if (!addresses.length) return { status: "failed", reason: "config" };
	const mail = platformMailSettings();
	if (!mail) {
		console.log(`[channels] platform mail is not configured; ${addresses.length} message(s) ${options.label ?? ""}logged, not sent`.replace(/\s+/g, " "));
		return { status: "logged" };
	}
	const { html, text } = emailBody(message);
	const results = await Promise.all(addresses.map((to) => deliver(() => sendMail({ ...mail, to, subject: message.subject, html, text }), options.retryDelaysMs)));
	return results.find((result) => result.status === "failed") ?? { status: "sent" };
}

async function sendEmailChannel(channel: NotificationChannelRow, message: ChannelMessage, delaysMs: readonly number[] | undefined, recipients: EmailRecipients): Promise<SendResult> {
	return sendEmailMessage(await emailAddresses(channel, recipients), message, { retryDelaysMs: delaysMs, label: `for channel ${channel.channelId} ` });
}

export async function sendChannelMessage(
	channel: NotificationChannelRow,
	message: ChannelMessage,
	options: { retryDelaysMs?: readonly number[]; emailRecipients?: EmailRecipients } = {},
): Promise<SendResult> {
	let result: SendResult;
	if (channel.type === "email") {
		result = await sendEmailChannel(channel, message, options.retryDelaysMs, options.emailRecipients ?? "all");
	} else {
		let attempt: (() => Promise<void>) | null = null;
		try {
			attempt = attempts(channel.type, openConfig(channel.config), message);
		} catch {
			// Unreadable or incomplete configuration: reported below, never sent.
		}
		result = attempt ? await deliver(attempt, options.retryDelaysMs) : { status: "failed", reason: "config" };
	}
	if (result.status === "failed") console.warn(`[channels] send failed channel=${channel.channelId} type=${channel.type} reason=${result.reason} status=${result.httpStatus ?? "-"}`);
	return result;
}
