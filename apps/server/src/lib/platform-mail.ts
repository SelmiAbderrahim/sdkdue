/**
 * The site's own outgoing mail: a Resend key (`RESEND_API_KEY`) and a sender on a domain verified there
 * (`EMAIL_FROM`). There is no default sender: without both values nothing is sent.
 *
 * Read per call (never cached), never logged and never returned to a client.
 */
export function platformMailSettings(): { apiKey: string; from: string } | null {
	const apiKey = process.env.RESEND_API_KEY?.trim();
	const from = process.env.EMAIL_FROM?.trim();
	return apiKey && from ? { apiKey, from } : null;
}

export function platformMailConfigured(): boolean {
	return platformMailSettings() !== null;
}

/** Which of the two values is missing, for the log; `null` when mail can be sent. */
export function missingMailSetting(): "RESEND_API_KEY" | "EMAIL_FROM" | null {
	if (!process.env.RESEND_API_KEY?.trim()) return "RESEND_API_KEY";
	return process.env.EMAIL_FROM?.trim() ? null : "EMAIL_FROM";
}
