/**
 * Verify-email banner.
 *
 * Shown across the app when email verification is required (server policy) and the signed-in user has not yet
 * confirmed their email: one compact line with "Resend" (44 px), closable for this browser
 * session (it comes back in the next session while the address is unverified, and sign-out forgets the choice).
 * After a resend the action rests for `RESEND_COOLDOWN_SECONDS`, the seconds shown as a formatted variable; screen
 * readers hear "sent" once, never every tick. While the configuration loads for an unverified account the banner's
 * place is held, so nothing moves when it arrives.
 *
 * @module components/auth/verify-email-banner
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MailWarning, X } from "lucide-react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import { dismissVerifyBanner, verifyBannerDismissed } from "@/lib/account-records";
import { authClient, useSession } from "@/lib/auth-client";
import { useConfig } from "@/hooks/useConfig";
import { extractErrorMessage } from "@/lib/api/extractErrorMessage";
import { formatNumber } from "@/lib/number-format";

export const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyEmailBanner() {
	const { t, i18n } = useTranslation(["auth", "common"]);
	const { data: session } = useSession();
	const { data: config, isLoading: configLoading } = useConfig();
	const [sending, setSending] = useState(false);
	const [dismissed, setDismissed] = useState(verifyBannerDismissed);
	const [left, setLeft] = useState(0);

	const email = session?.user.email;
	const emailVerified = session?.user.emailVerified ?? true;
	const requireVerification = config?.requireEmailVerification ?? false;

	useEffect(() => {
		if (left <= 0) return undefined;
		const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000);
		return () => window.clearTimeout(timer);
	}, [left]);

	const handleResend = useCallback(async () => {
		// defensive: the banner renders null when `email` is falsy, so the resend
		// button (and thus this guard) is unreachable from the UI.
		/* v8 ignore next */
		if (!email) return;
		setSending(true);
		try {
			const { error } = await authClient.sendVerificationEmail({
				email,
				callbackURL: "/dashboard",
			});
			if (error) {
				toast.error(error.message ?? t("auth:verifyBanner.resendError"));
				return;
			}
			setLeft(RESEND_COOLDOWN_SECONDS);
		} catch (err) {
			toast.error(extractErrorMessage(err, t("auth:verifyBanner.resendError")));
		} finally {
			setSending(false);
		}
	}, [email, t]);

	if (emailVerified || !email || dismissed) return null;
	// The session already says the address is unverified: hold the banner's place until the policy is known.
	if (configLoading && !config) return <div aria-hidden="true" className="min-h-11" data-verify-banner="pending" />;
	// Only nag when the server requires verification and this user is unverified.
	if (!requireVerification) return null;

	const cooling = left > 0;
	return (
		<div className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-muted ps-3 text-sm" data-verify-banner="shown">
			<MailWarning className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
			<p className="min-w-0 flex-1 py-2">
				<span className="font-medium">{t("auth:verifyBanner.title")}</span>
				<span className="hidden text-muted-foreground sm:inline"> {t("auth:verifyBanner.description")}</span>
			</p>
			{/* Announced once, with the fixed rest time. The seconds on the button tick while it is disabled and unfocused,
			    so they are drawn and not read out. */}
			<span role="status" className="sr-only">{cooling ? t("auth:verifyBanner.sent", { seconds: formatNumber(RESEND_COOLDOWN_SECONDS, i18n.language) ?? "" }) : ""}</span>
			<Button
				variant="outline"
				size="sm"
				onClick={handleResend}
				disabled={sending || cooling}
				className="h-11 shrink-0"
				data-verify-resend
			>
				{sending ? t("auth:verifyBanner.resending") : cooling ? t("auth:verifyBanner.resendIn", { seconds: formatNumber(left, i18n.language) ?? "" }) : t("auth:verifyBanner.resend")}
			</Button>
			<Button
				variant="ghost"
				size="icon"
				className="shrink-0"
				aria-label={t("auth:verifyBanner.dismiss")}
				onClick={() => {
					dismissVerifyBanner();
					setDismissed(true);
				}}
			>
				<X className="h-4 w-4" aria-hidden="true" />
			</Button>
		</div>
	);
}
