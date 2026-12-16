/**
 * The one outgoing-mail transport: Resend, with a hard deadline. Callers pass
 * the operator's credential; it is never logged, and provider error text (which
 * can contain addresses) is never repeated.
 */
import { NotificationSendError } from "./retry";

const RESEND_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

export interface MailInput {
	apiKey: string;
	from: string;
	to: string;
	subject: string;
	html: string;
	text?: string;
	headers?: Record<string, string>;
	idempotencyKey?: string;
}

const RESEND_ERROR_HINTS: Record<string, string> = {
	domain_not_verified: "the sender domain is not verified in Resend; verify it or use a key for a verified domain",
	testing_recipient_only: "this Resend account may only send to its own address until a domain is verified",
	invalid_from_address: "the from address is not valid for this Resend account",
	invalid_api_key: "the Resend API key is invalid",
	restricted_api_key: "the Resend API key does not allow this request",
	rate_limit_exceeded: "Resend rate limit reached",
	daily_quota_exceeded: "the Resend daily sending quota is used up",
	monthly_quota_exceeded: "the Resend monthly sending quota is used up",
};

/**
 * Which Resend failure this is, without repeating Resend's free-text message.
 * Uses Resend's error `name` when it sends one and recognises the two common
 * messages that arrive without a name.
 */
export function resendErrorReason(body: string): { code: string; hint?: string } | null {
	let parsed: { name?: unknown; message?: unknown } | null = null;
	try { parsed = JSON.parse(body) as { name?: unknown; message?: unknown }; } catch { return null; }
	const name = typeof parsed?.name === "string" && /^[a-z_]{3,48}$/.test(parsed.name) ? parsed.name : null;
	const message = typeof parsed?.message === "string" ? parsed.message : "";
	const code = /domain[^.]*not verified/i.test(message)
		? "domain_not_verified"
		: /only send testing emails/i.test(message)
			? "testing_recipient_only"
			: name;
	return code ? { code, hint: RESEND_ERROR_HINTS[code] } : null;
}

/** Resolves with the provider's message id (or null). Throws `NotificationSendError` on a refusal. */
export async function sendMail(input: MailInput): Promise<string | null> {
	const response = await fetch(RESEND_URL, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${input.apiKey}`,
			"Content-Type": "application/json",
			...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
		},
		body: JSON.stringify({
			from: input.from,
			to: [input.to],
			subject: input.subject,
			html: input.html,
			...(input.text ? { text: input.text } : {}),
			...(input.headers ? { headers: input.headers } : {}),
		}),
		signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
	});

	if (!response.ok) {
		const reason = resendErrorReason(await response.text().catch(() => ""));
		throw new NotificationSendError(
			`Resend API error (${response.status}${reason ? `, ${reason.code}` : ""}): ${reason?.hint ?? "check sender, credentials and provider limits"}`,
			response.status,
		);
	}

	const body: unknown = await response.json().catch(() => null);
	const id = (body as { id?: unknown } | null)?.id;
	return typeof id === "string" ? id : null;
}
