import { authRateLimitPolicy } from "./rate-limit-response";
import { createAuthRateLimitStore, TRUSTED_CLIENT_IP_HEADER } from "./rate-limit-store";
import { db, account, session, user, verification } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sendAuthEmail } from "./email";
import { PUBLIC_WEB_URL, REQUIRE_EMAIL_VERIFICATION, requireAuthSecret } from "../lib/auth-config";
import { authEmailLanguage, buildAuthEmail } from "./auth-emails";
import type { SupportedLanguage } from "../lib/i18n";

// ---------------------------------------------------------------------------
// better-auth — email/password + sessions only.
//
// All sessions belong to individual users. No shared account permissions.

const BETTER_AUTH_URL = process.env.BETTER_AUTH_URL?.trim() || PUBLIC_WEB_URL;

function splitOrigins(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map((origin) => origin.trim())
		.filter(Boolean);
}

function localLoopbackAliases(origin: string): string[] {
	try {
		const url = new URL(origin);
		if (url.hostname === "localhost") {
			url.hostname = "127.0.0.1";
			return [url.toString().replace(/\/$/, "")];
		}
		if (url.hostname === "127.0.0.1") {
			url.hostname = "localhost";
			return [url.toString().replace(/\/$/, "")];
		}
	} catch {
		return [];
	}
	return [];
}

const trustedOrigins = Array.from(
	new Set(
		[PUBLIC_WEB_URL, BETTER_AUTH_URL, ...splitOrigins(process.env.TRUSTED_ORIGINS)]
			.flatMap((origin) => [origin, ...localLoopbackAliases(origin)])
			.map((origin) => origin.replace(/\/$/, "")),
	),
);

export const auth = betterAuth({
  // Bounded throttle state; the client address is the one Express trusted
  // (TRUST_PROXY_HOPS), never a client-supplied X-Forwarded-For value.
  rateLimit: { customRules: { "*": authRateLimitPolicy }, customStorage: createAuthRateLimitStore() },
  advanced: { ipAddress: { ipAddressHeaders: [TRUSTED_CLIENT_IP_HEADER], ipv6Subnet: 64 } },
	database: drizzleAdapter(db, {
		provider: "pg",
		schema: { user, session, account, verification },
	}),
	secret: requireAuthSecret(process.env.BETTER_AUTH_SECRET),
	baseURL: BETTER_AUTH_URL,
	trustedOrigins,
	// `input: false`: an account can never lift its own ban.
	user: {
		additionalFields: {
			banned: { type: "boolean", input: false, defaultValue: false },
		},
	},
	// Refuse a fresh session for a banned account. An operator bans one in the
	// database (docs/operations/support.md) and deletes its sessions.
	databaseHooks: {
		session: {
			create: {
				before: async (newSession) => {
					const owner = await db.query.user.findFirst({
						where: eq(user.id, newSession.userId),
					});
					if (owner?.banned) {
						throw new APIError("FORBIDDEN", {
							message: "This account has been suspended.",
						});
					}
					return { data: newSession };
				},
			},
		},
	},
	emailAndPassword: {
		enabled: true,
		requireEmailVerification: false,
		sendResetPassword: async ({ user: u, url }, request) => {
			const email = buildAuthEmail("reset", await authEmailLanguage(u.id, request), url);
			await sendAuthEmail({ to: u.email, subject: email.subject, html: email.html, text: email.text });
		},
	},
	emailVerification: {
		// Controlled by REQUIRE_EMAIL_VERIFICATION. We deliberately keep
		// requireEmailVerification false above so people can sign in
		// and use SDKDue while the verification email is in flight.
		sendOnSignUp: REQUIRE_EMAIL_VERIFICATION,
		autoSignInAfterVerification: true,
		sendVerificationEmail: async ({ user: u, url }, request) => {
			// On sign-up the account already exists when this runs: a failed send must not turn
			// a created account into a "could not create" error. The in-app banner offers a resend,
			// and an explicit resend still reports its failure.
			const onSignUp = Boolean(request?.url && new URL(request.url).pathname.endsWith("/sign-up/email"));
			try {
				await sendVerificationMail(u.email, url, await authEmailLanguage(u.id, request));
			} catch (error) {
				if (!onSignUp) throw error;
				console.error("[auth][email] verification email on sign-up failed; the account can resend from the app", (error as { name?: string })?.name ?? "Error");
			}
		},
	},
	session: {
		// 72 hours
		expiresIn: 60 * 60 * 24 * 3,
	},
});

function sendVerificationMail(to: string, url: string, language: SupportedLanguage): Promise<void> {
	const email = buildAuthEmail("verify", language, url);
	return sendAuthEmail({ to, subject: email.subject, html: email.html, text: email.text });
}

export type Auth = typeof auth;
