import { Resend } from "resend";
import { missingMailSetting, platformMailSettings } from "../lib/platform-mail";

// ---------------------------------------------------------------------------
// Minimal email sender used by better-auth (verification + password reset).
//
// Without RESEND_API_KEY and EMAIL_FROM nothing is sent: the subject goes to the
// log and the request succeeds, so sign-up works on a site without mail.
// ---------------------------------------------------------------------------

let resendClient: { key: string; client: Resend } | null = null;
const AUTH_EMAIL_DEADLINE_MS = 15_000;

export interface AuthEmail {
	to: string;
	subject: string;
	html: string;
	text?: string;
}

export async function sendAuthEmail(email: AuthEmail): Promise<void> {
	const settings = platformMailSettings();

	if (!settings) {
		// Never the address: it is account data, and this branch can run in production.
		console.info(`[auth][email] ${missingMailSetting()} unset — an email was not sent: "${email.subject}"`);
		console.info(
			"[auth][email] body omitted because it can contain verification or reset tokens",
		);
		return;
	}

	if (resendClient?.key !== settings.apiKey) resendClient = { key: settings.apiKey, client: new Resend(settings.apiKey) };
	const { client } = resendClient!;

	// The SDK takes no AbortSignal: bound the wait so a hung provider cannot hold
	// a sign-up or password-reset request open (the request itself is abandoned).
	let timer: ReturnType<typeof setTimeout> | undefined;
	const { error } = await Promise.race([
		client.emails.send({
			from: settings.from,
			to: email.to,
			subject: email.subject,
			html: email.html,
			...(email.text ? { text: email.text } : {}),
		}),
		new Promise<never>((_resolve, reject) => {
			timer = setTimeout(() => reject(Object.assign(new Error("Auth email delivery deadline exceeded"), { code: "ETIMEDOUT" })), AUTH_EMAIL_DEADLINE_MS);
			timer.unref();
		}),
	]).finally(() => clearTimeout(timer));

	if (error) {
		console.error("[auth][email] Resend refused an auth email", { name: error.name ?? "error" });
		throw new Error(`Failed to send auth email: ${error.message}`);
	}
}
