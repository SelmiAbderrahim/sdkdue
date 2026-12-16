/**
 * One help page (`/dashboard/help/$topic`): statuses, rules and sources, CSV columns, push from CI, reminders. A
 * topic outside `HELP_TOPICS` is the shared not-found page. Words: `help` (and `apiKeys` for the CI step).
 *
 * @module components/help/help-topic-page
 */

import { EVIDENCE_KINDS, CSV_COLUMNS, CSV_MAX_BYTES, CSV_MAX_ROWS, DEADLINE_STATUSES, LISTING_STATUS_ORDER, DEFAULT_REMINDER_STAGES, DEFAULT_OVERDUE_REMINDER_DAYS, OVERDUE_REMINDER_DAYS_MAX, OVERDUE_REMINDER_MAX_AGE_DAYS, REMINDER_DAY_OF_STAGE, stagesWithDayOf, EXTENSION_STATES, FORM_FACTORS, LABEL_MAX, NOTE_MAX, PACKAGE_NAME_MAX, TITLE_MAX, API_LEVEL_MIN, API_LEVEL_MAX, VERSION_CODE_MAX, type CsvColumn } from "@sdkdue/db/listing-constants";
import { calendarDate } from "@sdkdue/db/deadline-status";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { CiPushSection } from "@/components/api-docs/ci-push-section";
import { PageNotFound } from "@/components/marketing/marketing-not-found";
import { DeadlineStatus } from "@/components/portfolio/deadline-status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePolicyRules } from "@/hooks/portfolio/usePortfolio";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { formatCalendarDate, formatDate, formatTimezone } from "@/lib/date-format";
import { isHelpTopic, type HelpTopic } from "@/lib/help-topics";
import { formatNumber } from "@/lib/number-format";
import { overdueHelpKey, useDeadlineText } from "@/lib/portfolio/deadline-text";
import type { PolicyRule } from "@/types/portfolio";

const BODIES: Record<HelpTopic, () => ReactNode> = {
	statuses: () => <StatusesHelp />,
	rules: () => <RulesHelp />,
	csv: () => <CsvHelp />,
	ci: () => <CiHelp />,
	reminders: () => <RemindersHelp />,
	extensions: () => <ExtensionsHelp />,
	evidence: () => <EvidenceHelp />,
	exemptions: () => <ExemptionsHelp />,
};

export function HelpTopicPage({ topic }: { topic: string }) {
	if (!isHelpTopic(topic)) return <PageNotFound dashboard signedIn />;
	return <KnownTopic topic={topic} />;
}

function KnownTopic({ topic }: { topic: HelpTopic }) {
	const { t } = useTranslation("help");
	const title = t(`common:helpTopics.${topic}`);
	useDocumentTitle(title);
	return (
		<div className="flex app-page flex-col gap-6" data-help-page={topic}>
			<div className="flex flex-col gap-2">
				<Link to="/dashboard/help" className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-md text-sm font-medium text-primary underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground">
					<ArrowLeft className="h-4 w-4 rtl:scale-x-[-1]" aria-hidden="true" />
					{t("back")}
				</Link>
				<h1 className="app-title">{title}</h1>
			</div>
			<div className="flex max-w-3xl flex-col gap-6">{BODIES[topic]()}</div>
		</div>
	);
}

/** One body colour on every topic; emphasis only through `Callout`. */
const Prose = ({ children }: { children: ReactNode }) => <p className="text-sm leading-6 text-foreground">{children}</p>;
/**
 * Overrides of the shared `.ledger-table` cell rules in the rules table, as inline styles so they add nothing to the
 * first-load CSS: numbers aligned to the end in their headers too, and no rule between a rule's row and its note row.
 */
const END = { textAlign: "end" } as const;
// The rules table's headings wrap: six uppercase, letter-spaced English headings on one line need about 790 px, more
// than the reading column holds at 1094 and 1280 px, and the card clips what passes its edge.
const HEAD = { whiteSpace: "normal" } as const;
const HEAD_END = { ...HEAD, ...END } as const;
const NO_RULE = { borderBottomWidth: 0 } as const;

const Callout = ({ children }: { children: ReactNode }) => <p className="rounded-md border bg-muted p-3 text-sm leading-6 text-foreground" data-help-callout>{children}</p>;

function TextLink({ to, children }: { to: "/dashboard" | "/dashboard/import" | "/dashboard/api-docs" | "/dashboard/api-keys" | "/dashboard/settings/reminders" | "/dashboard/settings/channels"; children: ReactNode }) {
	return (
		<Button asChild variant="outline" className="min-h-11">
			<Link to={to}>{children}</Link>
		</Button>
	);
}

function StatusesHelp() {
	const { t, i18n } = useTranslation("help");
	const rules = usePolicyRules();
	const timezone = useAccountTimezone();
	// The overdue advice offers an extension only while a published rule's window is open.
	const overdue = overdueHelpKey(rules.data, calendarDate(Date.now(), timezone));
	const nextStep = (status: (typeof DEADLINE_STATUSES)[number]) =>
		status === "overdue" ? t(`common:${overdue.key}`, overdue.until ? { date: formatCalendarDate(overdue.until, i18n.language) } : undefined) : t(`common:deadline.nextStep.${status}`);
	return (
		<>
			<Prose>{t("statuses.intro")}</Prose>
			<Prose>{t("statuses.precedence")}</Prose>
			{/* The chip column is as wide as the language's longest chip, the same in every row (subgrid; ). */}
			<ol className="flex flex-col divide-y rounded-lg border bg-card text-card-foreground sm:grid sm:grid-cols-[max-content_minmax(0,1fr)]" aria-label={t("statuses.status")}>
				{DEADLINE_STATUSES.map((status) => (
					<li key={status} className="grid gap-3 p-4 sm:col-span-2 sm:grid-cols-subgrid" data-help-status={status}>
						<div><DeadlineStatus status={status} /></div>
						<dl className="grid gap-2 text-sm">
							<div>
								<dt className="font-medium">{t("statuses.meaning")}</dt>
								<dd className="text-muted-foreground">{t(`common:deadlineStatusHint.${status}`)}</dd>
							</div>
							<div>
								<dt className="font-medium">{t("statuses.next")}</dt>
								<dd className="text-muted-foreground">{nextStep(status)}</dd>
							</div>
						</dl>
					</li>
				))}
			</ol>
			<Prose>{t("statuses.listingOrder")}</Prose>
			<ol className="flex flex-wrap items-center gap-2" aria-label={t("statuses.listingOrder")} data-help-listing-order>
				{LISTING_STATUS_ORDER.map((status) => (
					<li key={status}><DeadlineStatus status={status} /></li>
				))}
			</ol>
			<Prose>{t("statuses.listingOrderWhy")}</Prose>
			<Prose>{t("statuses.provisional")}</Prose>
			<Prose>{t("statuses.confirmation")}</Prose>
		</>
	);
}

function RulesHelp() {
	const { t, i18n } = useTranslation("help");
	const words = useDeadlineText();
	const rules = usePolicyRules();
	const level = (value: number | null) => (value === null ? <span className="text-muted-foreground">{t("rules.notPublished")}</span> : <span className="data" dir="ltr">{value}</span>);
	const day = (value: string | null) => (value ? <span className="data whitespace-nowrap" dir="ltr">{formatCalendarDate(value, i18n.language)}</span> : <span className="text-muted-foreground">{t("rules.notPublished")}</span>);
	const source = (rule: PolicyRule) => (
		<>
			<a href={rule.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-primary underline-offset-4 hover:underline dark:text-foreground">
				{t("rules.sourceLink")}
				<ExternalLink className="h-3.5 w-3.5 rtl:scale-x-[-1]" aria-hidden="true" />
			</a>
			<p className="text-xs text-muted-foreground">{t("rules.checked", { date: formatCalendarDate(rule.checkedAt, i18n.language) })}</p>
		</>
	);
	const ruleName = (rule: PolicyRule) => (
		<>
			<span className="whitespace-nowrap">{words.rule({ ruleCycle: rule.cycle, ruleVersion: rule.version })}</span>
			<span className="block text-xs text-muted-foreground">{t(`rules.states.${rule.state}`)}</span>
		</>
	);

	let table: ReactNode;
	if (rules.isLoading) {
		table = <div className="grid gap-2" aria-hidden="true" data-rules-loading><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
	} else if (rules.error) {
		table = (
			<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
				<p className="min-w-0 flex-1 text-sm">{t("rules.loadError")}</p>
				<Button variant="outline" className="min-h-11" onClick={() => void rules.refetch()}>{t("common:actions.retry")}</Button>
			</div>
		);
	} else if (!rules.data?.length) {
		table = <p className="rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground">{t("rules.empty")}</p>;
	} else {
		const data = rules.data;
		table = (
			<>
				{/* At 768 px and up: one row per rule, the note in a full-width row under it. */}
				<div className="hidden overflow-hidden rounded-lg border bg-card md:block" data-rules-table>
					<table className="ledger-table" aria-labelledby="rules-table-heading">
						<thead>
							<tr>
								<th scope="col" style={HEAD}>{t("rules.formFactor")}</th>
								<th scope="col" style={HEAD}>{t("rules.rule")}</th>
								<th scope="col" style={HEAD_END}>{t("rules.updateMin")}</th>
								<th scope="col" style={HEAD_END}>{t("rules.existingMin")}</th>
								<th scope="col" style={HEAD}>{t("rules.dates")}</th>
								<th scope="col" style={HEAD}>{t("rules.source")}</th>
							</tr>
						</thead>
						<tbody>
							{data.map((rule) => (
								<Fragment key={rule.policyRuleId}>
									<tr data-rule-state={rule.state} data-rule-row>
										<th scope="row" style={{ ...(rule.note ? NO_RULE : {}), fontWeight: 500 }} aria-describedby={rule.note ? `rule-note-${rule.policyRuleId}` : undefined}>{t(`common:formFactor.${rule.formFactor}`)}</th>
										<td style={rule.note ? NO_RULE : undefined}>{ruleName(rule)}</td>
										<td className="text-end" style={rule.note ? NO_RULE : undefined}>{level(rule.newUpdateMinApi)}</td>
										<td className="text-end" style={rule.note ? NO_RULE : undefined}>{level(rule.existingMinApi)}</td>
										<td style={rule.note ? NO_RULE : undefined}>
											<dl className="grid gap-1 text-xs">
												<div><dt className="text-muted-foreground">{t("rules.effective")}</dt><dd className="text-sm">{day(rule.effectiveDate)}</dd></div>
												<div><dt className="text-muted-foreground">{t("rules.extensionUntil")}</dt><dd className="text-sm">{day(rule.extensionUntil)}</dd></div>
											</dl>
										</td>
										<td style={rule.note ? NO_RULE : undefined}>{source(rule)}</td>
									</tr>
									{rule.note && (
										<tr data-rule-note>
											<td colSpan={6} id={`rule-note-${rule.policyRuleId}`} className="text-sm text-muted-foreground" style={{ paddingTop: 0 }}>
												<span className="font-medium text-foreground">{t("rules.note")}</span>{" "}<bdi lang="en" dir="ltr" data-rule-note-text>{rule.note}</bdi>
											</td>
										</tr>
									)}
								</Fragment>
							))}
						</tbody>
					</table>
				</div>
				{/* Below 768 px: one card per rule, like the statuses page. */}
				<ul className="flex flex-col divide-y rounded-lg border bg-card text-card-foreground md:hidden" aria-labelledby="rules-table-heading" data-rules-cards>
					{data.map((rule) => (
						<li key={rule.policyRuleId} className="grid gap-3 p-4" data-rule-state={rule.state}>
							<div>
								<p className="font-medium">{t(`common:formFactor.${rule.formFactor}`)}</p>
								<p className="text-sm">{ruleName(rule)}</p>
							</div>
							<dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
								<div><dt className="text-xs text-muted-foreground">{t("rules.updateMin")}</dt><dd>{level(rule.newUpdateMinApi)}</dd></div>
								<div><dt className="text-xs text-muted-foreground">{t("rules.existingMin")}</dt><dd>{level(rule.existingMinApi)}</dd></div>
								<div><dt className="text-xs text-muted-foreground">{t("rules.effective")}</dt><dd>{day(rule.effectiveDate)}</dd></div>
								<div><dt className="text-xs text-muted-foreground">{t("rules.extensionUntil")}</dt><dd>{day(rule.extensionUntil)}</dd></div>
							</dl>
							{rule.note && <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{t("rules.note")}</span>{" "}<bdi lang="en" dir="ltr" data-rule-note-text>{rule.note}</bdi></p>}
							<div>{source(rule)}</div>
						</li>
					))}
				</ul>
			</>
		);
	}

	return (
		<>
			<Prose>{t("rules.intro")}</Prose>
			<Prose>{t("rules.levels")}</Prose>
			<Prose>{t("rules.versions")}</Prose>
			<Callout>{t("rules.provisional")}</Callout>
			<Prose>{t("rules.disagree")}</Prose>
			<Prose>{t("rules.extensions")}</Prose>
			<section aria-labelledby="rules-table-heading" className="flex flex-col gap-3">
				<h2 id="rules-table-heading" className="text-lg font-semibold">{t("rules.tableHeading")}</h2>
				<Prose>{t("rules.levelsCaption")}</Prose>
				{table}
			</section>
		</>
	);
}

const DATE_PATTERN = "YYYY-MM-DD";

function CsvHelp() {
	const { t, i18n } = useTranslation("help");
	const number = (value: number) => formatNumber(value, i18n.language) ?? String(value);
	const list = (values: readonly string[]) => values.join(", ");
	const text = (count: number) => t("csv.formats.text", { count });
	const whole = (min: number, max: number) => t("csv.formats.whole", { min: number(min), max: number(max) });
	const date = t("csv.formats.date", { pattern: DATE_PATTERN });
	const format: Record<CsvColumn, string> = {
		package_name: `${t("csv.formats.packageName")} ${text(PACKAGE_NAME_MAX)}`,
		title: text(TITLE_MAX),
		client: text(LABEL_MAX),
		owner: text(LABEL_MAX),
		owner_email: t("csv.formats.email"),
		developer_account: text(TITLE_MAX),
		form_factor: t("csv.formats.oneOf", { values: list(FORM_FACTORS) }),
		target_sdk: whole(API_LEVEL_MIN, API_LEVEL_MAX),
		version_code: whole(1, VERSION_CODE_MAX),
		version_name: text(LABEL_MAX),
		bundle_date: date,
		extension_state: t("csv.formats.oneOf", { values: list(EXTENSION_STATES) }),
		extension_until: date,
		exempt: t("csv.formats.oneOf", { values: list(["yes", "no", "true", "false", "1", "0"]) }),
		exempt_reason: text(NOTE_MAX),
		note: text(NOTE_MAX),
	};
	const required = (column: CsvColumn) => (column === "package_name" || column === "form_factor" ? "yes" : column === "title" ? "new" : "no");

	return (
		<>
			<Prose>{t("csv.intro")}</Prose>
			<Prose>{t("csv.limits", { rows: number(CSV_MAX_ROWS), size: formatNumber(CSV_MAX_BYTES / 1_000_000, i18n.language, { style: "unit", unit: "megabyte" }) })}</Prose>
			<Prose>{t("csv.emptyCell")}</Prose>
			<p className="text-sm leading-6 text-foreground" data-csv-claims>{t("csv.claims")}</p>
			<Prose>{t("csv.planLimit")}</Prose>
			<div className="flex flex-wrap items-center gap-3">
				<Prose>{t("csv.template")}</Prose>
				<TextLink to="/dashboard/import">{t("csv.importLink")}</TextLink>
			</div>
			{/* Inside the reading width at every size: a table from 768 px, cards below. */}
			<div className="hidden overflow-hidden rounded-lg border bg-card md:block" data-csv-table>
				<table className="ledger-table">
					<thead>
						<tr>
							<th scope="col">{t("csv.column")}</th>
							<th scope="col">{t("csv.required")}</th>
							<th scope="col">{t("csv.meaning")}</th>
							<th scope="col">{t("csv.format")}</th>
						</tr>
					</thead>
					<tbody>
						{CSV_COLUMNS.map((column) => (
							<tr key={column} data-csv-column={column}>
								<td><code dir="ltr" className="data whitespace-nowrap" data-csv-name>{column}</code></td>
								<td>{t(`csv.requiredValues.${required(column)}`)}</td>
								<td>{t(`csv.columns.${column}`)}</td>
								<td className="text-muted-foreground"><bdi>{format[column]}</bdi></td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<ul className="flex flex-col divide-y rounded-lg border bg-card text-card-foreground md:hidden" data-csv-cards>
				{CSV_COLUMNS.map((column) => (
					<li key={column} className="grid gap-2 p-4" data-csv-card={column}>
						<code dir="ltr" className="data self-start whitespace-nowrap text-sm font-medium" data-csv-name>{column}</code>
						<dl className="grid gap-2 text-sm">
							<div><dt className="text-xs text-muted-foreground">{t("csv.required")}</dt><dd>{t(`csv.requiredValues.${required(column)}`)}</dd></div>
							<div><dt className="text-xs text-muted-foreground">{t("csv.meaning")}</dt><dd>{t(`csv.columns.${column}`)}</dd></div>
							<div><dt className="text-xs text-muted-foreground">{t("csv.format")}</dt><dd><bdi>{format[column]}</bdi></dd></div>
						</dl>
					</li>
				))}
			</ul>
		</>
	);
}

function CiHelp() {
	const { t } = useTranslation("help");
	return (
		<>
			<Prose>{t("ci.intro")}</Prose>
			<Prose>{t("ci.needs")}</Prose>
			<div className="flex flex-wrap gap-2">
				<TextLink to="/dashboard/api-docs">{t("ci.docsLink")}</TextLink>
				<TextLink to="/dashboard/api-keys">{t("ci.keysLink")}</TextLink>
			</div>
			<div className="rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
				<CiPushSection />
			</div>
		</>
	);
}

/** 09:00, written the reader's way. */
const SEND_TIME = "2026-01-01T09:00:00Z";

function RemindersHelp() {
	const { t, i18n } = useTranslation("help");
	const timezone = useAccountTimezone();
	return (
		<>
			<Prose>{t("reminders.governing")}</Prose>
			<div className="flex flex-col gap-2">
				<Prose>{t("reminders.stagesIntro")}</Prose>
				<ul className="flex flex-wrap gap-2" data-reminder-stages>
					{stagesWithDayOf(DEFAULT_REMINDER_STAGES).map((days) => (
						<li key={days} data-stage={days} className="rounded-chip border bg-card px-2 py-1 text-xs font-semibold">{days === REMINDER_DAY_OF_STAGE ? t("reminders.dayOf") : t("reminders.stage", { count: days })}</li>
					))}
				</ul>
				<Prose>{t("reminders.change")}</Prose>
			</div>
			<Prose>{t("reminders.after", { min: formatNumber(1, i18n.language), every: formatNumber(DEFAULT_OVERDUE_REMINDER_DAYS, i18n.language), max: formatNumber(OVERDUE_REMINDER_DAYS_MAX, i18n.language), age: formatNumber(OVERDUE_REMINDER_MAX_AGE_DAYS, i18n.language) })}</Prose>
			<Prose>{t("reminders.none")}</Prose>
			<Prose>{t("reminders.when", { time: formatDate(SEND_TIME, i18n.language, "UTC", { hour: "numeric", minute: "2-digit" }), zone: formatTimezone(timezone, i18n.language) })}</Prose>
			<Prose>{t("reminders.grouped")}</Prose>
			<Prose>{t("reminders.missed")}</Prose>
			<Prose>{t("reminders.channels")}</Prose>
			<Prose>{t("reminders.recipients")}</Prose>
			<Prose>{t("reminders.owner")}</Prose>
			<div className="flex flex-wrap gap-2">
				<TextLink to="/dashboard/settings/reminders">{t("reminders.settingsLink")}</TextLink>
				<TextLink to="/dashboard/settings/channels">{t("reminders.channelsLink")}</TextLink>
			</div>
		</>
	);
}

/** A short list of words the app already uses (states, kinds), each with its own line of help when it has one. */
function TermList({ items }: { items: { key: string; term: string; help?: string }[] }) {
	return (
		<ul className="flex flex-col gap-2 text-sm leading-6" data-help-terms>
			{items.map((item) => (
				<li key={item.key} data-help-term={item.key}>
					<span className="font-medium">{item.term}</span>
					{item.help && <span className="text-muted-foreground"> — {item.help}</span>}
				</li>
			))}
		</ul>
	);
}

function ExtensionsHelp() {
	const { t, i18n } = useTranslation(["help", "listing"]);
	const rules = usePolicyRules();
	// The window of each published rule, from rule data only: never a typed date.
	const windows = (rules.data ?? []).filter((rule) => rule.state === "published");
	let list: ReactNode;
	if (rules.isLoading) list = <Skeleton className="h-16" aria-hidden="true" data-rules-loading />;
	else if (rules.error) list = (
		<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
			<p className="min-w-0 flex-1 text-sm">{t("rules.loadError")}</p>
			<Button variant="outline" className="min-h-11" onClick={() => void rules.refetch()}>{t("common:actions.retry")}</Button>
		</div>
	);
	else if (!windows.length) list = <p className="rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground">{t("rules.empty")}</p>;
	else list = (
		<ul className="flex flex-col gap-1 text-sm leading-6" data-extension-windows>
			{windows.map((rule) => (
				<li key={rule.policyRuleId} data-extension-window={rule.formFactor}>
					{rule.extensionUntil
						? t("extensions.window", { formFactor: t(`common:formFactor.${rule.formFactor}`), cycle: rule.cycle, date: formatCalendarDate(rule.extensionUntil, i18n.language) })
						: t("extensions.window", { formFactor: t(`common:formFactor.${rule.formFactor}`), cycle: rule.cycle, date: t("rules.notPublished") })}
				</li>
			))}
		</ul>
	);
	return (
		<>
			<Prose>{t("extensions.intro")}</Prose>
			<Prose>{t("extensions.statesIntro")}</Prose>
			<TermList items={EXTENSION_STATES.map((state) => ({ key: state, term: t(`listing:extensions.states.${state}`), help: t(`listing:extensions.stateHelp.${state}`) }))} />
			<Callout>{t("extensions.confirm", { status: t("common:deadlineStatus.unverified") })}</Callout>
			<Prose>{t("extensions.cycle")}</Prose>
			<Prose>{t("extensions.windowIntro")}</Prose>
			{list}
			<Prose>{t("extensions.claims")}</Prose>
			<Prose>{t("extensions.where")}</Prose>
			<div className="flex flex-wrap gap-2">
				<TextLink to="/dashboard">{t("common:nav.portfolio")}</TextLink>
			</div>
		</>
	);
}

function EvidenceHelp() {
	const { t, i18n } = useTranslation(["help", "listing"]);
	return (
		<>
			<Prose>{t("evidence.intro")}</Prose>
			<Prose>{t("evidence.kindsIntro")}</Prose>
			<TermList items={EVIDENCE_KINDS.map((kind) => ({ key: kind, term: t(`listing:evidence.kinds.${kind}`) }))} />
			<Prose>{t("evidence.links", { max: formatNumber(NOTE_MAX, i18n.language) })}</Prose>
			<Prose>{t("evidence.scope")}</Prose>
			<Prose>{t("evidence.raise")}</Prose>
			<Prose>{t("evidence.register")}</Prose>
			<Prose>{t("evidence.where")}</Prose>
			<div className="flex flex-wrap gap-2">
				<TextLink to="/dashboard">{t("common:nav.portfolio")}</TextLink>
			</div>
		</>
	);
}

function ExemptionsHelp() {
	const { t } = useTranslation("help");
	return (
		<>
			<Prose>{t("exemptions.intro")}</Prose>
			<Prose>{t("exemptions.claim", { status: t("common:deadlineStatus.unverified") })}</Prose>
			<Callout>{t("exemptions.confirm", { status: t("common:deadlineStatus.exempt") })}</Callout>
			<Prose>{t("exemptions.change")}</Prose>
			<Prose>{t("exemptions.reason")}</Prose>
			<Prose>{t("exemptions.claims")}</Prose>
			<Prose>{t("exemptions.register")}</Prose>
		</>
	);
}
