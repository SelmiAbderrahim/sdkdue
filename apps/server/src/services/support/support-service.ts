// ---------------------------------------------------------------------------
// Support delivery. One contact form, mailed to SUPPORT_INBOX_ADDRESS through
// the deployment's own mail account. Without an inbox or a mail key the form is
// not offered: nobody could read the request.
// ---------------------------------------------------------------------------

import { PUBLIC_WEB_URL } from "../../lib/auth-config";
import { escapeHtml } from "../../lib/html";
import type { Translator } from "../../lib/i18n";
import { sendMail } from "../../lib/mail-transport";
import { platformMailSettings } from "../../lib/platform-mail";

/** Where requests go and how they are sent; null while the deployment has no inbox or no mail. Never sent to a client. */
export function supportDelivery(): { inbox: string; apiKey: string; from: string } | null {
	const inbox = process.env.SUPPORT_INBOX_ADDRESS?.trim();
	const mail = platformMailSettings();
	return inbox && mail ? { inbox, ...mail } : null;
}

export interface SupportEmailInput {
	t: Translator;
	category: string;
	message: string;
	userEmail: string;
}

/** Every customer value is escaped; labels come from the translator. */
function buildSupportEmailHtml({ t, category, message, userEmail }: SupportEmailInput): string {
	const line = (label: string, value: string) => `<p><strong>${t(label)}:</strong> ${escapeHtml(value)}</p>`;
	return `
	<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto;">
		<h2 style="margin: 0 0 16px 0;">${t("support.emailHeading")}</h2>
		${line("support.emailFromLabel", userEmail)}
		${line("support.emailCategoryLabel", category)}
		<p><strong>${t("support.emailMessageLabel")}:</strong></p>
		<p style="white-space: pre-wrap;">${escapeHtml(message)}</p>
		<p style="margin-top: 24px;"><a href="${new URL("/dashboard", PUBLIC_WEB_URL).toString()}">${t("support.emailDashboardLink")}</a></p>
		<p style="color: #64748b; font-size: 12px; margin-top: 24px;">${t("support.emailFooter")}</p>
	</div>
	`;
}

/** Throws when delivery is not possible; the caller keeps the stored request and tells the person. */
export async function deliverSupportEmail(input: SupportEmailInput): Promise<void> {
	const delivery = supportDelivery();
	if (!delivery) throw new Error("Support inbox is not configured");
	await sendMail({
		apiKey: delivery.apiKey,
		from: delivery.from,
		to: delivery.inbox,
		subject: input.t("support.emailSubject", { category: input.category }),
		html: buildSupportEmailHtml(input),
	});
}
