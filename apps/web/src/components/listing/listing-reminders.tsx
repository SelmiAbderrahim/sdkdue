/**
 * Reminders tab: for each date that governs one of this listing's targets, the plan's stages with what happened at
 * each (sent, skipped because a later stage was already due, failed and retrying) or what will happen (due at the
 * next run, upcoming); for an overdue target, the reminders after the date (last sent, next, interval, last day);
 * then the log of reminder messages for this listing. Both come from `listing.reminders`:
 * `reminder_log` and the same planner the reminder job runs. Sending is configured in reminder settings.
 *
 * @module components/listing/listing-reminders
 */

import { Link } from "@tanstack/react-router";
import { BellOff } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { useAccountTimezone } from "@/components/account-timezone";
import { Button } from "@/components/ui/button";
import { ScrollableTable } from "@/components/ui/scrollable-table";
import { Skeleton } from "@/components/ui/skeleton";
import { useListingReminders } from "@/hooks/portfolio/usePortfolio";
import { formatDate } from "@/lib/date-format";
import { useDeadlineText } from "@/lib/portfolio/deadline-text";
import { cn } from "@/lib/utils";
import type { ListingDetail, ReminderLogEntry, ReminderSchedule } from "@/types/portfolio";

import { isolate } from "./listing-format";

const MUTED_STATES = new Set(["skipped", "missed"]);

/** A stage's name: days before, "On the date", or days after (after-date reminders have negative stages). */
export function useStageName() {
	const { t } = useTranslation("listing");
	return (stageDays: number) => (stageDays === 0 ? t("reminders.dayZero") : stageDays < 0 ? t("reminders.stageAfter", { count: -stageDays }) : t("reminders.stageDays", { count: stageDays }));
}

function OverdueSchedule({ overdue }: { overdue: NonNullable<ReminderSchedule["overdue"]> }) {
	const { t, i18n } = useTranslation("listing");
	const text = useDeadlineText();
	const timezone = useAccountTimezone();
	return (
		<dl className="grid gap-x-6 gap-y-2 rounded-md border p-3 text-sm sm:grid-cols-2" data-overdue-schedule>
			<div>
				<dt className="text-muted-foreground">{t("reminders.overdue.every")}</dt>
				<dd>{overdue.every > 0 ? t("reminders.overdue.everyDays", { count: overdue.every }) : t("reminders.overdue.off")}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">{t("reminders.overdue.next")}</dt>
				<dd className="data" data-overdue-next>{overdue.next ? text.date(overdue.next) : "—"}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">{t("reminders.overdue.lastSent")}</dt>
				<dd className="data">{overdue.lastSent ? formatDate(overdue.lastSent, i18n.language, timezone, { dateStyle: "medium", timeStyle: "short" }) : "—"}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground">{t("reminders.overdue.until")}</dt>
				<dd className="data">{text.date(overdue.until)}</dd>
			</div>
		</dl>
	);
}

function ScheduleTable({ schedule }: { schedule: ReminderSchedule }) {
	const { t } = useTranslation("listing");
	const text = useDeadlineText();
	const stageName = useStageName();
	return (
		<div className="grid gap-2" data-schedule={schedule.listingTargetId}>
			<p className="text-sm" data-based-on>
				{t(schedule.kind === "extension" ? "reminders.basedOnExtension" : schedule.kind === "overdue" ? "reminders.basedOnOverdue" : "reminders.basedOn", {
					date: text.date(schedule.governingDate),
					rule: text.rule({ ruleCycle: schedule.rule.cycle, ruleVersion: schedule.rule.version }),
					formFactor: text.formFactor(schedule.formFactor),
				})}
			</p>
			{schedule.stages.length ? (
				<ScrollableTable aria-label={t("reminders.tableLabel")} className="rounded-md border">
					<table className="ledger-table">
						<thead>
							<tr>
								<th scope="col">{t("reminders.stage")}</th>
								<th scope="col">{t("reminders.date")}</th>
								<th scope="col">{t("reminders.when")}</th>
							</tr>
						</thead>
						<tbody>
							{schedule.stages.map((stage) => (
								<tr key={stage.stageDays} data-stage={stage.stageDays} data-state={stage.state}>
									<td>{stageName(stage.stageDays)}</td>
									<td className="data whitespace-nowrap">{text.date(stage.date)}</td>
									<td className={cn(MUTED_STATES.has(stage.state) && "text-muted-foreground")}>{t(`reminders.states.${stage.state}`)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</ScrollableTable>
			) : null}
			{schedule.overdue && <OverdueSchedule overdue={schedule.overdue} />}
		</div>
	);
}

function LogTable({ log }: { log: readonly ReminderLogEntry[] }) {
	const { t, i18n } = useTranslation("listing");
	const stageName = useStageName();
	const text = useDeadlineText();
	const timezone = useAccountTimezone();
	const destination = (entry: ReminderLogEntry) =>
		entry.destination.kind === "account" ? t("reminders.log.account") : entry.destination.name ? isolate(entry.destination.name) : t("reminders.log.removedChannel");
	return (
		<ScrollableTable aria-label={t("reminders.log.label")} className="rounded-md border">
			<table className="ledger-table">
				<thead>
					<tr>
						<th scope="col">{t("reminders.log.at")}</th>
						<th scope="col">{t("reminders.stage")}</th>
						<th scope="col">{t("reminders.log.to")}</th>
						<th scope="col">{t("reminders.log.status")}</th>
					</tr>
				</thead>
				<tbody>
					{log.map((entry) => (
						<tr key={entry.reminderLogId} data-log-status={entry.status}>
							<td className="data whitespace-nowrap">{formatDate(entry.sentAt ?? entry.at, i18n.language, timezone, { dateStyle: "medium", timeStyle: "short" })}</td>
							<td>
								{stageName(entry.stageDays)}
								{entry.formFactor && <span className="block text-xs text-muted-foreground">{text.formFactor(entry.formFactor)}</span>}
							</td>
							<td>{destination(entry)}</td>
							<td>
								{t(entry.retrying ? "reminders.log.retrying" : entry.error === "logged" ? "reminders.log.logged" : `reminders.log.states.${entry.status}`)}
								{entry.ownerStatus && <span className="block text-xs text-muted-foreground">{t(`reminders.log.owner.${entry.ownerStatus}`)}</span>}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</ScrollableTable>
	);
}

export function ListingReminders({ listing }: { listing: ListingDetail }) {
	const { t } = useTranslation("listing");
	const headingId = useId();
	const logId = useId();
	const reminders = useListingReminders(listing.listingId);
	const data = reminders.data;

	return (
		<section aria-labelledby={headingId} className="grid gap-3">
			<div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0">
					<h2 id={headingId} className="text-base font-semibold">{t("reminders.title")}</h2>
					<p className="text-sm text-muted-foreground">{t("reminders.description")}</p>
				</div>
				<Link to="/dashboard/settings/reminders" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground">
					{t("reminders.settingsLink")}
				</Link>
			</div>
			{reminders.isPending ? (
				<div role="status" aria-busy="true" className="grid gap-3" data-loading="reminders">
					<span className="sr-only">{t("common:states.loading")}</span>
					<Skeleton className="h-24 w-full" />
				</div>
			) : !data ? (
				<div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
					<p className="min-w-0 flex-1 text-sm">{t("reminders.loadError")}</p>
					<Button variant="outline" className="min-h-11" onClick={() => void reminders.refetch()}>{t("common:actions.retry")}</Button>
				</div>
			) : (
				<div className="grid gap-4 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
					<p className="text-sm">{t("reminders.configured")}</p>
					{!data.plan.enabled && (
						<p className="flex items-start gap-2 rounded-md border bg-muted/50 p-3 text-sm font-medium" data-plan-off>
							<BellOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
							{t("reminders.off")}
						</p>
					)}
					{data.schedules.length ? (
						data.schedules.map((schedule) => <ScheduleTable key={`${schedule.listingTargetId}|${schedule.governingDate}`} schedule={schedule} />)
					) : (
						<p className="text-sm text-muted-foreground" data-no-date>{t("reminders.noDate")}</p>
					)}
					<p className="text-sm" data-owner-email>
						{!data.plan.includeOwnerEmail ? t("reminders.ownerOff") : listing.ownerEmail ? t("reminders.ownerOn", { email: isolate(listing.ownerEmail) }) : t("reminders.ownerMissing")}
					</p>
					<div className="grid gap-2">
						<h3 id={logId} className="text-sm font-semibold">{t("reminders.log.title")}</h3>
						{data.log.length ? <LogTable log={data.log} /> : <p className="text-sm text-muted-foreground" data-log-empty>{t("reminders.log.empty")}</p>}
					</div>
				</div>
			)}
		</section>
	);
}
