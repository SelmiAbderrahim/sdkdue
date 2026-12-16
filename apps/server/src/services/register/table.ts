/**
 * The register as a document: the columns of specification section 9 as text in the reader's language, plus the
 * header (prepared for, date, rule set, check date), the summary and the footer (non-affiliation notice and the
 * confirmation caveat). CSV and PDF are both drawn from this; both, and `GET /api/v1/register`, read the one row
 * builder `buildRegister`, so the three never disagree.
 *
 * @module services/register/table
 */
import type { DeadlineStatus } from "@sdkdue/db";
import { getTranslator, type SupportedLanguage, type Translator } from "../../lib/i18n";
import type { Register, RegisterRow } from "../listings/register";
import { formatMessageDate } from "../reminders/message";

export const REGISTER_COLUMNS = [
	"listing",
	"packageName",
	"client",
	"formFactor",
	"targetApi",
	"requiredApi",
	"status",
	"governingDate",
	"days",
	"owner",
	"extension",
	"evidence",
	"note",
] as const;
export type RegisterColumn = (typeof REGISTER_COLUMNS)[number];

/** Columns whose content is data (package names, levels, dates): set in the mono face, always left to right. */
export const DATA_COLUMNS: ReadonlySet<RegisterColumn> = new Set(["packageName", "targetApi", "requiredApi"]);

export interface RegisterDocument {
	language: SupportedLanguage;
	title: string;
	/** Header lines under the title, in order. */
	header: string[];
	columns: { key: RegisterColumn; label: string }[];
	rows: { status: DeadlineStatus; cells: Record<RegisterColumn, string> }[];
	summary: string;
	/** The confirmation caveat, then the non-affiliation notice. */
	footer: string[];
	/** For the export log: the rule versions used, e.g. `2026 phone_tablet v1, 2026 wear_os v1`. */
	ruleVersion: string;
}

export interface DocumentOptions {
	language: SupportedLanguage;
	preparedFor: string;
	/** Human filter description, already translated; empty when none. */
	filters: string[];
}

const dash = "—";

function days(t: Translator, value: number | null): string {
	if (value === null) return dash;
	if (value === 0) return t("register.daysToday");
	return value > 0 ? t("register.daysLeft", { days: value }) : t("register.daysPast", { days: -value });
}

function extension(t: Translator, row: RegisterRow, language: SupportedLanguage): string {
	const value = row.extension;
	if (!value) return dash;
	if (value.state !== "approved") return t(`register.extension.${value.state}`);
	const until = value.approvedUntil ? formatMessageDate(value.approvedUntil, language) : dash;
	return value.confirmed ? t("register.extension.approvedUntil", { date: until }) : t("register.extension.approvedUnconfirmed", { date: until });
}

function evidence(t: Translator, row: RegisterRow, language: SupportedLanguage): string {
	const value = row.evidence;
	if (!value) return dash;
	const head = `${t(`register.evidenceKind.${value.kind}`)} · ${formatMessageDate(value.recordedAt.slice(0, 10), language)}`;
	return [head, value.url ?? value.note ?? ""].filter(Boolean).join("\n");
}

function cells(t: Translator, row: RegisterRow, language: SupportedLanguage): Record<RegisterColumn, string> {
	return {
		listing: row.title,
		packageName: row.packageName,
		client: row.client ?? dash,
		formFactor: row.formFactor ? t(`formFactor.${row.formFactor}`) : dash,
		targetApi: row.targetSdk === null ? dash : String(row.targetSdk),
		requiredApi: row.requiredSdk === null ? dash : String(row.requiredSdk),
		status: row.countsAs ? t("status.countsAs", { status: t(`status.${row.status}`), countsAs: t(`status.${row.countsAs}`) }) : t(`status.${row.status}`),
		governingDate: row.governingDate ? formatMessageDate(row.governingDate, language) : dash,
		days: days(t, row.days),
		owner: row.owner ?? dash,
		extension: extension(t, row, language),
		evidence: evidence(t, row, language),
		note: row.note ?? dash,
	};
}

export function ruleVersionText(register: Pick<Register, "ruleSet">): string {
	const text = register.ruleSet.map((rule) => `${rule.cycle} ${rule.formFactor} v${rule.version}`).join(", ");
	return text || "none";
}

export function registerDocument(register: Register, options: DocumentOptions): RegisterDocument {
	const { language } = options;
	const t = getTranslator(language);
	const cycles = [...new Set(register.ruleSet.map((rule) => rule.cycle))].sort();
	const versions = [...new Set(register.ruleSet.map((rule) => `v${rule.version}`))].sort();
	// The earliest check date: the header's claim then holds for every rule in the set.
	const checked = register.ruleSet.map((rule) => rule.checkedAt).sort().at(0);
	const header = [
		t("register.preparedFor", { name: options.preparedFor }),
		t("register.date", { date: formatMessageDate(register.date, language) }),
		cycles.length
			? t("register.ruleSet", { cycles: cycles.join(", "), versions: versions.join(", "), checked: checked ? formatMessageDate(checked, language) : dash })
			: t("register.noRules"),
		...(options.filters.length ? [t("register.filters", { filters: options.filters.join(" · ") })] : []),
	];
	return {
		language,
		title: t("register.title"),
		header,
		columns: REGISTER_COLUMNS.map((key) => ({ key, label: t(`register.columns.${key}`) })),
		rows: register.rows.map((row) => ({ status: row.status, cells: cells(t, row, language) })),
		summary: t("register.summary", { exceptions: register.rows.length, compliant: register.compliantCount }),
		footer: [t("register.caveat"), t("reminder.notice")],
		ruleVersion: ruleVersionText(register),
	};
}
