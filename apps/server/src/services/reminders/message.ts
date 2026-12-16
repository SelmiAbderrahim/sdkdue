/**
 * Reminder messages: one per destination and run, every listing that reached a stage grouped by client, most urgent
 * first. Email gets an HTML and a text part; chat channels get plain lines; webhooks get a versioned JSON body
 * (`REMINDER_WEBHOOK_VERSION`, documented in `docs/api/webhooks.md`).
 *
 * Content is plain and factual: listing, form factor, target API, required API, date, days left, owner,
 * link. Every message names the rule versions it used, says why the reader receives it, links to the reminder
 * settings and carries the non-affiliation notice. Links come from `PUBLIC_WEB_URL`; nothing names an IP or port.
 *
 * @module services/reminders/message
 */
import { type DeadlineStatus, type FormFactor, PORTFOLIO_IDS_MAX } from "@sdkdue/db";
import { PUBLIC_WEB_URL } from "../../lib/auth-config";
import { emailBrandHeader } from "../../lib/email-brand";
import { escapeHtml } from "../../lib/html";
import { getTranslator, type SupportedLanguage, type Translator } from "../../lib/i18n";
import type { ChannelMessage } from "../channels/send";

export const REMINDER_WEBHOOK_VERSION = 1;
export const REMINDER_WEBHOOK_EVENT = "reminder.stages";
export const SAMPLE_WEBHOOK_EVENT = "reminder.sample";

export interface ReminderItem {
	listingId: string;
	title: string;
	packageName: string;
	clientName: string | null;
	ownerName: string | null;
	formFactor: FormFactor;
	targetSdk: number | null;
	/** What the next upload must target. */
	requiredSdk: number | null;
	/** What keeps the current release visible to new users. */
	existingMinSdk: number | null;
	governingDate: string;
	/** Days from today to the governing date (negative once it has passed). */
	days: number;
	/** The stage this message reports (days before the date; negative: days after it); null in a sample. */
	stageDays: number | null;
	kind: "rule" | "extension" | "overdue";
	/** For `overdue`: the date that passed is an approved extension's end. */
	extensionEnded?: boolean;
	/** Set when the target is `unverified` but counts as this status until its claims are confirmed. */
	countsAs?: DeadlineStatus | null;
	ruleCycle: string;
	ruleVersion: number;
}

/** Who reads the message; it decides the reason line and the links. */
export type Audience = "account" | "recipient" | "owner" | "sample";

export interface MessageOptions {
	language: SupportedLanguage;
	audience: Audience;
	/** The account holder's name, for the reason line of recipients and owners. */
	accountName: string;
	/** The owner's one-click stop link (owners only). */
	stopUrl?: string | null;
}

const webUrl = (path: string) => new URL(path, PUBLIC_WEB_URL).toString();

/** A calendar date in the reader's language, Latin digits, never shifted by a zone. */
export function formatMessageDate(date: string, language: SupportedLanguage): string {
	return new Intl.DateTimeFormat(`${language}-u-nu-latn`, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export interface ClientGroup {
	client: string | null;
	items: ReminderItem[];
}

const byUrgency = (a: ReminderItem, b: ReminderItem) =>
	a.days - b.days || a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true }) || a.formFactor.localeCompare(b.formFactor);

/** Clients ordered by their most urgent listing; inside a client, most urgent first. */
export function groupByClient(items: readonly ReminderItem[]): ClientGroup[] {
	const groups = new Map<string | null, ReminderItem[]>();
	for (const item of [...items].sort(byUrgency)) {
		const key = item.clientName?.trim() || null;
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	return [...groups.entries()]
		.map(([client, list]) => ({ client, items: list }))
		.sort((a, b) => a.items[0]!.days - b.items[0]!.days || (a.client ?? "￿").localeCompare(b.client ?? "￿", "en", { sensitivity: "base" }));
}

/** The portfolio filtered to these listings (at most `PORTFOLIO_IDS_MAX`; more falls back to the date order). */
export function portfolioLink(listingIds: readonly string[]): string {
	const ids = [...new Set(listingIds)];
	const url = new URL("/dashboard", PUBLIC_WEB_URL);
	if (ids.length && ids.length <= PORTFOLIO_IDS_MAX) url.searchParams.set("ids", ids.join(","));
	else url.searchParams.set("sort", "date");
	return url.toString();
}

export const settingsLink = () => webUrl("/dashboard/settings/reminders");

function ruleSet(items: readonly ReminderItem[]): string {
	return [...new Set(items.map((item) => `${item.ruleCycle} v${item.ruleVersion}`))].sort().join(", ");
}

const formFactor = (t: Translator, value: FormFactor) => t(`formFactor.${value}`);
const api = (value: number | null) => (value === null ? "—" : String(value));

function daysText(t: Translator, days: number): string {
	return days === 0 ? t("reminder.today") : days < 0 ? t("reminder.daysPast", { days: -days }) : t("reminder.daysLeft", { days });
}

function rowSentence(t: Translator, item: ReminderItem, language: SupportedLanguage): string {
	const date = formatMessageDate(item.governingDate, language);
	const values = { formFactor: formFactor(t, item.formFactor), target: api(item.targetSdk), required: api(item.requiredSdk), date };
	const sentence =
		item.kind === "overdue"
			? t(item.extensionEnded ? "reminder.rowOverdueExtension" : "reminder.rowOverdue", values)
			: item.kind === "extension"
				? t("reminder.rowExtension", values)
				: t("reminder.rowRule", values);
	// The same words as the register: an unconfirmed claim never makes a row look calmer than it is.
	return item.countsAs ? `${sentence} · ${t("status.countsAs", { status: t("status.unverified"), countsAs: t(`status.${item.countsAs}`) })}` : sentence;
}

function reasonLine(t: Translator, options: MessageOptions): string {
	return t(`reminder.reason.${options.audience}`, { name: options.accountName });
}

function footerLines(t: Translator, options: MessageOptions): string[] {
	return [
		reasonLine(t, options),
		...(options.audience === "owner" ? (options.stopUrl ? [`${t("reminder.stop")}: ${options.stopUrl}`] : []) : [`${t("reminder.settings")}: ${settingsLink()}`]),
		t("reminder.notice"),
	];
}

/** Plain lines (chat channels and the email text part). */
function plainLines(t: Translator, groups: readonly ClientGroup[], options: MessageOptions): string[] {
	const lines: string[] = [];
	for (const group of groups) {
		lines.push("", group.client ?? t("reminder.noClient"));
		for (const item of group.items) {
			const owner = item.ownerName ? ` · ${t("reminder.owner", { owner: item.ownerName })}` : "";
			lines.push(`• ${item.title} (${item.packageName})`, `  ${rowSentence(t, item, options.language)} · ${daysText(t, item.days)}${owner}`);
		}
	}
	return lines;
}

function webhookData(groups: readonly ClientGroup[], link: string | null, items: readonly ReminderItem[]) {
	return {
		link,
		ruleSet: [...new Map(items.map((item) => [`${item.ruleCycle}|${item.ruleVersion}`, { cycle: item.ruleCycle, version: item.ruleVersion }])).values()],
		groups: groups.map((group) => ({
			client: group.client,
			listings: group.items.map((item) => ({
				listingId: item.listingId,
				title: item.title,
				packageName: item.packageName,
				formFactor: item.formFactor,
				targetSdk: item.targetSdk,
				requiredSdk: item.requiredSdk,
				existingMinSdk: item.existingMinSdk,
				governingDate: item.governingDate,
				daysLeft: item.days,
				stageDays: item.stageDays,
				kind: item.kind,
				owner: item.ownerName,
				rule: { cycle: item.ruleCycle, version: item.ruleVersion },
			})),
		})),
	};
}

const cell = "padding:8px 10px;border-bottom:1px solid #CBD3DC;text-align:start;vertical-align:top;";
const head = "padding:8px 10px;border-bottom:1.5px solid #14202E;background:#E6EAEF;text-align:start;font-size:12px;color:#4A5868;";

function htmlGroups(t: Translator, groups: readonly ClientGroup[], language: SupportedLanguage): string {
	const columns = ["listing", "formFactor", "targetApi", "requiredApi", "date", "days", "owner"].map((key) => `<th style="${head}">${escapeHtml(t(`reminder.columns.${key}`))}</th>`).join("");
	return groups
		.map((group) => {
			const rows = group.items
				.map((item) => {
					const date = formatMessageDate(item.governingDate, language);
					const required = item.kind === "extension" ? t("reminder.extensionEnds") : api(item.requiredSdk);
					const status = item.countsAs ? `<br><span style="font-size:12px;color:#4A5868;">${escapeHtml(t("status.countsAs", { status: t("status.unverified"), countsAs: t(`status.${item.countsAs}`) }))}</span>` : "";
					return `<tr><td style="${cell}">${escapeHtml(item.title)}<br><span dir="ltr" style="font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:12px;color:#4A5868;">${escapeHtml(item.packageName)}</span></td><td style="${cell}">${escapeHtml(formFactor(t, item.formFactor))}</td><td style="${cell}" dir="ltr">${escapeHtml(api(item.targetSdk))}</td><td style="${cell}">${escapeHtml(required)}</td><td style="${cell}">${escapeHtml(date)}</td><td style="${cell}">${escapeHtml(daysText(t, item.days))}${status}</td><td style="${cell}">${escapeHtml(item.ownerName ?? "—")}</td></tr>`;
				})
				.join("");
			return `<h2 style="font-size:16px;margin:24px 0 8px;">${escapeHtml(group.client ?? t("reminder.noClient"))}</h2><table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;"><thead><tr>${columns}</tr></thead><tbody>${rows}</tbody></table>`;
		})
		.join("");
}

/** The message for one destination. `items` must not be empty unless this is a sample. */
export function buildReminderMessage(items: readonly ReminderItem[], options: MessageOptions): ChannelMessage {
	const t = getTranslator(options.language);
	const { language, audience } = options;
	const groups = groupByClient(items);
	const sample = audience === "sample";
	const earliest = [...items].sort(byUrgency)[0];
	const link = audience === "owner" || !items.length ? (sample ? webUrl("/dashboard") : null) : portfolioLink(items.map((item) => item.listingId));
	const subject = sample ? t("reminder.sample.subject") : t("reminder.subject", { date: earliest ? formatMessageDate(earliest.governingDate, language) : "" });
	const title = sample ? t("reminder.sample.title") : items.some((item) => item.days < 0) ? t("reminder.titleOverdue") : t("reminder.title");
	const intro = items.length ? t("reminder.intro", { count: items.length }) : t("reminder.sample.empty");
	const rules = items.length ? t("reminder.rules", { rules: ruleSet(items) }) : null;
	const footer = footerLines(t, options);
	const body = plainLines(t, groups, options);
	const lines = [intro, ...(rules ? [rules] : []), ...body, "", ...footer];

	const dir = language === "ar" ? "rtl" : "ltr";
	const linkHtml = link ? `<p style="margin:20px 0;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#1D3F6E;color:#FFFFFF;border-radius:4px;text-decoration:none;">${escapeHtml(t(sample ? "reminder.openPortfolio" : "reminder.open"))}</a></p>` : "";
	const stop = audience === "owner" ? (options.stopUrl ? `<a href="${escapeHtml(options.stopUrl)}">${escapeHtml(t("reminder.stop"))}</a>` : "") : `<a href="${escapeHtml(settingsLink())}">${escapeHtml(t("reminder.settings"))}</a>`;
	const html = `<!DOCTYPE html><html lang="${language}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="font-family:'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:680px;margin:0 auto;padding:0 12px;color:#14202E;">${emailBrandHeader()}<h1 style="font-family:Newsreader,Georgia,serif;font-size:22px;font-weight:500;">${escapeHtml(title)}</h1><p>${escapeHtml(intro)}</p>${rules ? `<p style="color:#4A5868;font-size:13px;">${escapeHtml(rules)}</p>` : ""}${htmlGroups(t, groups, language)}${linkHtml}<hr style="border:0;border-top:1px solid #CBD3DC;margin:24px 0 12px;"><p style="color:#4A5868;font-size:12px;">${escapeHtml(footer[0]!)}${stop ? ` ${stop}` : ""}</p><p style="color:#4A5868;font-size:12px;">${escapeHtml(t("reminder.notice"))}</p></body></html>`;
	const text = [title, "", ...lines, ...(link ? ["", `${t(sample ? "reminder.openPortfolio" : "reminder.open")}: ${link}`] : [])].join("\n");

	return {
		subject,
		title,
		lines,
		link,
		locale: language,
		html,
		text,
		payload: { event: sample ? SAMPLE_WEBHOOK_EVENT : REMINDER_WEBHOOK_EVENT, data: webhookData(groups, link, items) },
	};
}
