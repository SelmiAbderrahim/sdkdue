// ---------------------------------------------------------------------------
// Email-verification policy - read from the environment once at module load.
//
// REQUIRE_EMAIL_VERIFICATION (default: true)
//   When true, a verification email is sent on signup. Verification is an auth
//   hardening setting only; it does not limit what an account can create or hide features.
// ---------------------------------------------------------------------------

export const REQUIRE_EMAIL_VERIFICATION =
	(process.env.REQUIRE_EMAIL_VERIFICATION ?? "true").toLowerCase() !== "false";

export const PUBLIC_WEB_URL =
	process.env.PUBLIC_WEB_URL?.trim() || "http://localhost:3620";

/** Whether the site is only reachable on the machine it runs on. */
export function isLocalAddress(url: string): boolean {
	try {
		const { hostname } = new URL(url);
		return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "[::1]" || /^127(\.\d{1,3}){3}$/.test(hostname);
	} catch {
		return false;
	}
}

/**
 * The better-auth signing secret. There is no fallback: better-auth would sign
 * sessions with a built-in default outside production, so a missing or blank
 * value stops the server at start instead.
 */
export function requireAuthSecret(value: string | undefined): string {
	const secret = value?.trim();
	if (!secret) throw new Error("BETTER_AUTH_SECRET is required. Generate one with `openssl rand -base64 32`.");
	return secret;
}
