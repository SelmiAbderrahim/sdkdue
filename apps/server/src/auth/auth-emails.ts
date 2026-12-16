// ---------------------------------------------------------------------------
// Verification and password-reset emails (better-auth callbacks in `auth.ts`).
//
// Same layout as every account email (`renderAccountEmail`: brand line, footer with
// why the reader got it, the sender and the non-affiliation notice), in the
// account's language: the saved preference (`account_preference.locale`), else the
// request's Accept-Language, else English. The sender is `EMAIL_FROM` (see
// `auth/email.ts`). The link comes from better-auth and is escaped in the HTML.
// ---------------------------------------------------------------------------

import { eq } from "drizzle-orm";
import { accountPreference, db } from "@sdkdue/db";

import { renderAccountEmail, type RenderedEmail } from "../lib/email-brand";
import { getEffectiveLanguage, getTranslator, type SupportedLanguage } from "../lib/i18n";

export type AuthEmailKind = "verify" | "reset";

export function buildAuthEmail(kind: AuthEmailKind, language: SupportedLanguage, url: string): RenderedEmail {
	const t = getTranslator(language);
	return renderAccountEmail({
		language,
		subject: t(`authEmail.${kind}.subject`),
		heading: t(`authEmail.${kind}.heading`),
		paragraphs: [t(`authEmail.${kind}.body`)],
		action: { label: t(`authEmail.${kind}.button`), url },
		after: [t(`authEmail.${kind}.ignore`)],
		reason: t(`authEmail.${kind}.reason`),
	});
}

/** The account's language for an auth email. A failed preference read falls back to the request. */
export async function authEmailLanguage(userId: string | undefined, request?: Request | null): Promise<SupportedLanguage> {
	let preference: string | null = null;
	if (userId) {
		try {
			const [row] = await db
				.select({ locale: accountPreference.locale })
				.from(accountPreference)
				.where(eq(accountPreference.userId, userId))
				.limit(1);
			preference = row?.locale ?? null;
		} catch {
			preference = null;
		}
	}
	return getEffectiveLanguage({ userPreference: preference, acceptLanguage: request?.headers.get("Accept-Language") ?? null });
}
