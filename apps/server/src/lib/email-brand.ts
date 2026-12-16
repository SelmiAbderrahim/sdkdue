// ---------------------------------------------------------------------------
// The brand line at the top of every email the customer receives ("Ledger" theme): the mark as a PNG on the
// sender's own domain (many mail clients draw no SVG, and no image comes from a third-party host) and the
// wordmark as text, so it reads even with images off. Built from PUBLIC_WEB_URL, never a hard-coded domain.
// ---------------------------------------------------------------------------

import { PUBLIC_WEB_URL } from "./auth-config";
import { escapeHtml } from "./html";
import { getTranslator, type SupportedLanguage } from "./i18n";

export function emailBrandHeader(): string {
	const mark = escapeHtml(new URL("/email-mark.png", PUBLIC_WEB_URL).toString());
	return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="ltr" style="margin:24px 0 20px;"><tr><td style="padding-right:10px;vertical-align:middle;"><img src="${mark}" width="32" height="32" alt="" style="display:block;border:0;"></td><td style="vertical-align:middle;font-family:Newsreader,Georgia,'Times New Roman',serif;font-size:22px;line-height:1;color:#1D3F6E;letter-spacing:-0.2px;"><span style="font-weight:600;">SDK</span><span style="font-style:italic;font-weight:500;border-bottom:2px solid #E8A317;">Due</span></td></tr></table>`;
}

// ---------------------------------------------------------------------------
// The account emails (verification, password reset) share one layout: the
// brand line, a heading, plain paragraphs, optional numbered steps and one button, then the footer: why the
// reader got this email, the sender (SDKDue and the site's own address) and the non-affiliation notice. Every
// text value is escaped here, so callers pass plain text; links are built from PUBLIC_WEB_URL by the caller.
// ---------------------------------------------------------------------------

export interface AccountEmailContent {
	language: SupportedLanguage;
	subject: string;
	heading: string;
	paragraphs: readonly string[];
	/** Numbered steps, shown after the paragraphs under `stepsHeading`. */
	steps?: readonly string[];
	stepsHeading?: string;
	/** Paragraphs after the steps and the button. */
	after?: readonly string[];
	action?: { label: string; url: string };
	/** Why the reader got this email (one sentence). */
	reason: string;
}

export interface RenderedEmail {
	subject: string;
	html: string;
	text: string;
}

/** The site's host for the sender line ("sdkdue.example.org"), from PUBLIC_WEB_URL. */
export function emailSiteHost(): string {
	return new URL(PUBLIC_WEB_URL).host;
}

export function renderAccountEmail(content: AccountEmailContent): RenderedEmail {
	const t = getTranslator(content.language);
	const dir = content.language === "ar" ? "rtl" : "ltr";
	const sender = t("email.footer.sender", { site: emailSiteHost() });
	const notice = t("reminder.notice");
	const para = (value: string) => `<p style="margin:0 0 14px;line-height:1.5;">${escapeHtml(value)}</p>`;
	const steps = content.steps?.length
		? `${content.stepsHeading ? `<h2 style="font-size:16px;font-weight:600;margin:20px 0 8px;">${escapeHtml(content.stepsHeading)}</h2>` : ""}<ol style="margin:0 0 14px;padding-inline-start:22px;line-height:1.5;">${content.steps.map((step) => `<li style="margin:0 0 6px;">${escapeHtml(step)}</li>`).join("")}</ol>`
		: "";
	const action = content.action
		? `<p style="margin:24px 0;"><a href="${escapeHtml(content.action.url)}" style="background:#1D3F6E;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block;">${escapeHtml(content.action.label)}</a></p>`
		: "";
	const html = `<!DOCTYPE html><html lang="${content.language}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(content.subject)}</title></head><body style="font-family:'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:0 12px;color:#14202E;">${emailBrandHeader()}<h1 style="font-family:Newsreader,Georgia,serif;font-size:22px;font-weight:500;margin:0 0 16px;">${escapeHtml(content.heading)}</h1>${content.paragraphs.map(para).join("")}${steps}${action}${(content.after ?? []).map(para).join("")}<hr style="border:0;border-top:1px solid #CBD3DC;margin:24px 0 12px;"><p style="color:#4A5868;font-size:12px;margin:0 0 8px;">${escapeHtml(content.reason)}</p><p style="color:#4A5868;font-size:12px;margin:0 0 8px;">${escapeHtml(sender)}</p><p style="color:#4A5868;font-size:12px;margin:0 0 8px;">${escapeHtml(notice)}</p></body></html>`;
	const text = [
		content.heading,
		"",
		...content.paragraphs.flatMap((value) => [value, ""]),
		...(content.steps?.length ? [...(content.stepsHeading ? [content.stepsHeading] : []), ...content.steps.map((step, i) => `${i + 1}. ${step}`), ""] : []),
		...(content.action ? [`${content.action.label}: ${content.action.url}`, ""] : []),
		...(content.after ?? []).flatMap((value) => [value, ""]),
		"--",
		content.reason,
		sender,
		notice,
	].join("\n");
	return { subject: content.subject, html, text };
}
