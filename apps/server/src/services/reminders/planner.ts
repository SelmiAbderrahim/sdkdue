/**
 * The reminder planner: which stage messages are due now, and which stages to record as skipped.
 *
 * Pure and deterministic (no database, no clock): the job, the listing's Reminders tab and the tests all call it
 * with an explicit `now`. Its rules:
 *
 * 1. A target has a governing date when a published rule with an effective date today or ahead is unmet, or a
 *    confirmed approved extension runs until a date today or ahead. Stage `n` falls on `date − n` days in the account
 *    time zone and is due from the first run at or after `REMINDER_SEND_HOUR` that day. Day 0 is always a stage.
 * 3. Only the latest reached stage is sent; reached earlier stages that were never logged are marked `skipped`.
 * 4. A stage counts as handled for a destination when the log holds it for the same cycle and date (whatever the
 *    rule id: editing a rule creates a new id), unless the log entry is a retryable claim.
 * 7. Before the date, after day 0 there is nothing more. A target that is `overdue` (or whose `underlying` status is
 *    `overdue`: an unconfirmed claim never silences it) keeps an occurrence after its governing date, with stages
 *    `−k × overdueEveryDays`, each falling on `date + k × interval` and reached from the send hour that day. Only the
 *    latest reached after-date stage is sent; earlier ones are never written as `skipped`. Nothing is planned once
 *    the date lies more than `OVERDUE_REMINDER_MAX_AGE_DAYS` back, with the plan disabled or the interval at 0.
 *
 * @module services/reminders/planner
 */
import { daysBetween, type FormFactor, OVERDUE_REMINDER_MAX_AGE_DAYS, REMINDER_SEND_HOUR, stagesWithDayOf, type TargetStatus } from "@sdkdue/db";
import { isValidTimezone, zonedWallTime } from "@sdkdue/db/timezone";

export interface PlannerRule {
	policyRuleId: string;
	version: number;
	cycle: string;
	formFactor: FormFactor;
	state: string;
	newUpdateMinApi: number | null;
	existingMinApi: number | null;
	effectiveDate: string | null;
}

export interface PlannerExtension {
	cycle: string;
	state: string;
	approvedUntil: string | null;
	confirmedBy: string | null;
	confirmedAt: string | null;
}

export interface PlannerTarget {
	listingTargetId: string;
	listingId: string;
	formFactor: FormFactor;
	targetSdk: number | null;
	extensions: readonly PlannerExtension[];
	/** The status engine's answer for today. */
	deadline: TargetStatus;
}

/** One governing date of one target. */
export interface Occurrence {
	listingTargetId: string;
	listingId: string;
	formFactor: FormFactor;
	ruleId: string;
	ruleVersion: number;
	ruleCycle: string;
	/** `YYYY-MM-DD`. */
	governingDate: string;
	/** Days from today to the governing date (0 on the day itself, negative after it). */
	days: number;
	/**
	 * `rule`: an unmet rule's effective date; `extension`: the end of a running approved extension; `overdue`: a date
	 * that has passed while the target stays overdue (the rule's date, or the end of an ended extension).
	 */
	kind: "rule" | "extension" | "overdue";
	/** For `overdue`: the date that passed is the end of an approved extension, not the rule's own date. */
	extensionEnded?: boolean;
	/** What the next upload must target and what keeps the release visible, from the governing rule. */
	newUpdateMinApi: number | null;
	existingMinApi: number | null;
}

/** A log entry as the planner needs it. `destination` is `account` or a channel id. */
export interface PlannerLogEntry {
	reminderLogId: string;
	listingTargetId: string;
	ruleCycle: string | null;
	governingDate: string | null;
	stageDays: number;
	destination: string;
	/** A claim whose lease ran out, or a failed send whose back-off has passed and that has attempts left. */
	retryable: boolean;
}

export interface PlannedSend {
	destination: string;
	occurrence: Occurrence;
	stageDays: number;
	/** The log row to claim again, or null for a new row. */
	retryLogId: string | null;
}

export interface PlannedSkip {
	destination: string;
	occurrence: Occurrence;
	stageDays: number;
}

export interface LocalClock {
	/** The account's calendar date. */
	today: string;
	/** True before `REMINDER_SEND_HOUR` local time: today's stage is not reached yet. */
	beforeSendHour: boolean;
}

/** Today and the send-hour state in an IANA zone; an unknown or missing zone reads as UTC. */
export function localClock(now: Date, timezone: string | null | undefined, sendHour = REMINDER_SEND_HOUR): LocalClock {
	const wall = zonedWallTime(now, timezone && isValidTimezone(timezone) ? timezone : "UTC");
	return { today: wall.slice(0, 10), beforeSendHour: Number(wall.slice(11, 13)) < sendHour };
}

const isConfirmedApproval = (extension: PlannerExtension) =>
	extension.state === "approved" && extension.approvedUntil !== null && extension.confirmedBy !== null && extension.confirmedAt !== null;

/** Every governing date of these targets that is today or ahead. Exempt targets and unknown levels have none. */
export function governingOccurrences(targets: readonly PlannerTarget[], rules: readonly PlannerRule[], today: string): Occurrence[] {
	const found = new Map<string, Occurrence>();
	const add = (occurrence: Occurrence) => {
		const key = `${occurrence.listingTargetId}|${occurrence.ruleCycle}|${occurrence.governingDate}`;
		if (!found.has(key)) found.set(key, occurrence);
	};
	for (const target of targets) {
		const sdk = target.targetSdk;
		if (target.deadline.status === "exempt" || sdk === null) continue;
		const base = { listingTargetId: target.listingTargetId, listingId: target.listingId, formFactor: target.formFactor };

		// A running confirmed approval moves the date to its end; on the end day itself the engine already says overdue.
		const { deadline } = target;
		const extensionRunning = deadline.status === "extended" || (deadline.status === "overdue" && deadline.reason === "extension_ended" && deadline.days === 0);
		if (extensionRunning && deadline.ruleId && deadline.ruleVersion !== null && deadline.ruleCycle && deadline.governingDate && deadline.days !== null && deadline.days >= 0) {
			add({
				...base,
				ruleId: deadline.ruleId,
				ruleVersion: deadline.ruleVersion,
				ruleCycle: deadline.ruleCycle,
				governingDate: deadline.governingDate,
				days: deadline.days,
				kind: "extension",
				newUpdateMinApi: deadline.newUpdateMinApi,
				existingMinApi: deadline.existingMinApi,
			});
		}

		// After the date: the target itself, or what it counts as until its claims are confirmed, is overdue.
		const late = deadline.status === "overdue" ? deadline : deadline.underlying?.status === "overdue" ? deadline.underlying : null;
		if (late && late.ruleId && late.ruleVersion !== null && late.ruleCycle && late.governingDate && late.days !== null && late.days < 0 && -late.days <= OVERDUE_REMINDER_MAX_AGE_DAYS) {
			add({
				...base,
				ruleId: late.ruleId,
				ruleVersion: late.ruleVersion,
				ruleCycle: late.ruleCycle,
				governingDate: late.governingDate,
				days: late.days,
				kind: "overdue",
				extensionEnded: late.reason === "extension_ended",
				newUpdateMinApi: late.newUpdateMinApi,
				existingMinApi: late.existingMinApi,
			});
		}

		for (const rule of rules) {
			if (rule.formFactor !== target.formFactor || rule.state !== "published") continue;
			const { newUpdateMinApi, existingMinApi, effectiveDate } = rule;
			if (newUpdateMinApi === null || existingMinApi === null || effectiveDate === null || effectiveDate < today) continue;
			if (sdk >= newUpdateMinApi && sdk >= existingMinApi) continue;
			// An approval already granted for this cycle (or a later one) that outlasts the date replaces it.
			const covered = target.extensions.some((extension) => isConfirmedApproval(extension) && extension.cycle >= rule.cycle && extension.approvedUntil! > effectiveDate);
			if (covered) continue;
			add({
				...base,
				ruleId: rule.policyRuleId,
				ruleVersion: rule.version,
				ruleCycle: rule.cycle,
				governingDate: effectiveDate,
				days: daysBetween(today, effectiveDate),
				kind: "rule",
				newUpdateMinApi,
				existingMinApi,
			});
		}
	}
	return [...found.values()].sort((a, b) => a.days - b.days || a.listingTargetId.localeCompare(b.listingTargetId));
}

/** The plan's stages plus day 0, smallest first, that have been reached `days` before the date. */
export function reachedStages(stagesDays: readonly number[], days: number, beforeSendHour: boolean): number[] {
	if (days < 0) return [];
	const threshold = beforeSendHour ? days + 1 : days;
	return stagesWithDayOf(stagesDays).filter((stage) => stage >= threshold).sort((a, b) => a - b);
}

/**
 * The latest after-date stage reached `days` (negative) after the date: `−k × every` for the largest `k ≥ 1` whose day
 * has come (from the send hour on that day), or null. Earlier after-date stages are never reported.
 */
export function latestOverdueStage(every: number, days: number, beforeSendHour: boolean): number | null {
	if (every <= 0 || days >= 0 || -days > OVERDUE_REMINDER_MAX_AGE_DAYS) return null;
	const k = Math.floor((-days - (beforeSendHour ? 1 : 0)) / every);
	return k >= 1 ? -k * every : null;
}

const logKey = (listingTargetId: string, cycle: string | null, date: string | null, stage: number, destination: string) => `${listingTargetId}|${cycle}|${date}|${stage}|${destination}`;

export interface PlanInput {
	clock: LocalClock;
	plan: { stagesDays: readonly number[]; enabled: boolean; overdueEveryDays: number };
	occurrences: readonly Occurrence[];
	/** `account` and the channel ids that may receive this run. */
	destinations: readonly string[];
	log: readonly PlannerLogEntry[];
}

export function planReminders(input: PlanInput): { due: PlannedSend[]; skipped: PlannedSkip[] } {
	const due: PlannedSend[] = [];
	const skipped: PlannedSkip[] = [];
	if (!input.plan.enabled) return { due, skipped };
	const log = new Map(input.log.map((entry) => [logKey(entry.listingTargetId, entry.ruleCycle, entry.governingDate, entry.stageDays, entry.destination), entry]));
	for (const occurrence of input.occurrences) {
		if (occurrence.days < 0) {
			const stageDays = latestOverdueStage(input.plan.overdueEveryDays, occurrence.days, input.clock.beforeSendHour);
			if (stageDays === null) continue;
			for (const destination of input.destinations) {
				const entry = log.get(logKey(occurrence.listingTargetId, occurrence.ruleCycle, occurrence.governingDate, stageDays, destination));
				if (!entry) due.push({ destination, occurrence, stageDays, retryLogId: null });
				else if (entry.retryable) due.push({ destination, occurrence, stageDays, retryLogId: entry.reminderLogId });
			}
			continue;
		}
		const reached = reachedStages(input.plan.stagesDays, occurrence.days, input.clock.beforeSendHour);
		if (!reached.length) continue;
		const [latest, ...earlier] = reached as [number, ...number[]];
		for (const destination of input.destinations) {
			const entry = log.get(logKey(occurrence.listingTargetId, occurrence.ruleCycle, occurrence.governingDate, latest, destination));
			if (!entry) due.push({ destination, occurrence, stageDays: latest, retryLogId: null });
			else if (entry.retryable) due.push({ destination, occurrence, stageDays: latest, retryLogId: entry.reminderLogId });
			for (const stageDays of earlier) {
				if (!log.has(logKey(occurrence.listingTargetId, occurrence.ruleCycle, occurrence.governingDate, stageDays, destination))) {
					skipped.push({ destination, occurrence, stageDays });
				}
			}
		}
	}
	return { due, skipped };
}

export type StageState = "sent" | "skipped" | "failed" | "pending" | "due" | "upcoming" | "missed";

/**
 * The stages of one occurrence as the listing's Reminders tab shows them: the date each falls on and what happened
 * (from the log of the account address) or will happen.
 */
export function stageSchedule(
	occurrence: Pick<Occurrence, "governingDate" | "days">,
	stagesDays: readonly number[],
	clock: LocalClock,
	logged: ReadonlyMap<number, "pending" | "sent" | "failed" | "skipped">,
): { stageDays: number; date: string; state: StageState }[] {
	const reached = reachedStages(stagesDays, occurrence.days, clock.beforeSendHour);
	const latest = reached[0];
	return stagesWithDayOf(stagesDays)
		.map((stageDays) => {
			const date = shiftDate(occurrence.governingDate, -stageDays);
			const status = logged.get(stageDays);
			const state: StageState = status ?? (stageDays === latest ? "due" : reached.includes(stageDays) ? "missed" : "upcoming");
			return { stageDays, date, state };
		});
}

/**
 * The after-date reminders of one overdue occurrence as the Reminders tab shows them: the interval, the next date one
 * is due (null when none is left), and the last day any can be sent.
 */
export function overdueSchedule(
	occurrence: Pick<Occurrence, "governingDate" | "days">,
	every: number,
	clock: LocalClock,
): { every: number; next: string | null; until: string } {
	const until = shiftDate(occurrence.governingDate, OVERDUE_REMINDER_MAX_AGE_DAYS);
	if (every <= 0) return { every, next: null, until };
	const past = -occurrence.days;
	// The next stage day that has not been reached yet (today counts as reached from the send hour).
	let k = Math.floor(past / every) + 1;
	if (past % every === 0 && past > 0 && clock.beforeSendHour) k -= 1;
	const next = k * every <= OVERDUE_REMINDER_MAX_AGE_DAYS ? shiftDate(occurrence.governingDate, k * every) : null;
	return { every, next, until };
}

/** A calendar date moved by whole days. */
export function shiftDate(date: string, days: number): string {
	return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
