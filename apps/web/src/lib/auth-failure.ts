/**
 * Which message an auth failure deserves. A rate-limited response (HTTP 429) is neither a wrong password nor a
 * broken request: say so, so a person is not left re-typing credentials that were fine. A signup with an
 * email that already has an account (better-auth code `USER_ALREADY_EXISTS…`) says that and points to sign-in;
 * invalid email and password-length codes get their own message.
 */
export function authFailureKey(error: unknown, fallback: string): string {
	const status = typeof error === "object" && error !== null && "status" in error ? Number((error as { status?: unknown }).status) : 0;
	if (status === 429) return "auth:ux.rateLimited";
	const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : "";
	if (code.startsWith("USER_ALREADY_EXISTS")) return "auth:signup.emailTaken";
	if (code === "INVALID_EMAIL" || code === "INVALID_EMAIL_FORMAT") return "auth:signup.emailInvalid";
	if (code === "PASSWORD_TOO_SHORT") return "auth:ux.passwordRequirements";
	if (code === "PASSWORD_TOO_LONG") return "auth:signup.passwordTooLong";
	return fallback;
}
