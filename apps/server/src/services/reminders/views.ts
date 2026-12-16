/**
 * Reminder reads for the app: the listing's Reminders tab (stages sent, skipped and upcoming, from `reminder_log`
 * and the planner) and the "send me a sample" action (today's picture, once, to the account address only).
 *
 * @module services/reminders/views
 */
import { accountPreference, db, notificationChannel, policyRule, REMINDER_MAX_ATTEMPTS, reminderLog, user } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { createClientBuckets } from "../../lib/client-buckets";
import { getEffectiveLanguage, type Translator } from "../../lib/i18n";
import { notFound } from "../listings/account";
import { getReminderPlan } from "../listings/reminder-plan";
import { loadPortfolio } from "../listings/portfolio";
import { buildReminderMessage } from "./message";
import { markSetupSteps } from "../engagement/setup-progress";
import { governingOccurrences, localClock, overdueSchedule, stageSchedule } from "./planner";
import { defaultReminderDeps, type ReminderJobDeps, reminderItem } from "./run";

/** Samples reach a mailbox: 3 per account per hour. */
export const sampleSends = createClientBuckets({ limit: 3, windowMs: 60 * 60_000, capacity: 4096 });

const LOG_LIMIT = 100;

export async function getListingReminders(userId: string, listingId: string, t: Translator, now = new Date()) {
	const [portfolio, plan] = await Promise.all([loadPortfolio(userId, { listingId }, { now }), getReminderPlan(userId)]);
	const listing = portfolio.listings[0];
	if (!listing) throw notFound(t, "errors.listingNotFound");
	const targetIds = listing.targets.map((target) => target.listingTargetId);
	const rows = targetIds.length
		? await db
				.select({
					reminderLogId: reminderLog.reminderLogId,
					listingTargetId: reminderLog.listingTargetId,
					stageDays: reminderLog.stageDays,
					ruleCycle: reminderLog.ruleCycle,
					ruleVersion: policyRule.version,
					governingDate: reminderLog.governingDate,
					channelId: reminderLog.channelId,
					channelName: notificationChannel.name,
					channelType: notificationChannel.type,
					status: reminderLog.status,
					ownerStatus: reminderLog.ownerStatus,
					attempts: reminderLog.attempts,
					error: reminderLog.error,
					sentAt: reminderLog.sentAt,
					updatedAt: reminderLog.updatedAt,
				})
				.from(reminderLog)
				.innerJoin(policyRule, eq(policyRule.policyRuleId, reminderLog.policyRuleId))
				.leftJoin(notificationChannel, and(eq(notificationChannel.channelId, reminderLog.channelId), eq(notificationChannel.userId, userId)))
				.where(and(eq(reminderLog.userId, userId), inArray(reminderLog.listingTargetId, targetIds)))
				.orderBy(desc(reminderLog.updatedAt), desc(reminderLog.reminderLogId))
				.limit(LOG_LIMIT)
		: [];

	const clock = localClock(now, portfolio.timezone);
	const occurrences = governingOccurrences(
		listing.targets.map((target) => ({ ...target, listingId: listing.listingId })),
		portfolio.rules,
		clock.today,
	);
	const formFactorOf = new Map(listing.targets.map((target) => [target.listingTargetId, target.formFactor]));
	return {
		today: clock.today,
		plan,
		schedules: occurrences.map((occurrence) => {
			const own = rows.filter((row) => row.channelId === null && row.listingTargetId === occurrence.listingTargetId && row.ruleCycle === occurrence.ruleCycle && row.governingDate === occurrence.governingDate);
			const logged = new Map(own.filter((row) => row.stageDays >= 0).map((row) => [row.stageDays, row.status] as const));
			const after = occurrence.days < 0;
			// The newest after-date reminder handed to the account address (rows are newest first).
			const lastSent = own.find((row) => row.stageDays < 0 && row.status === "sent")?.sentAt ?? null;
			return {
				listingTargetId: occurrence.listingTargetId,
				formFactor: occurrence.formFactor,
				governingDate: occurrence.governingDate,
				days: occurrence.days,
				kind: occurrence.kind,
				rule: { cycle: occurrence.ruleCycle, version: occurrence.ruleVersion },
				stages: plan.enabled && !after ? stageSchedule(occurrence, plan.stagesDays, clock, logged) : [],
				/** After the date: the interval, the next reminder (null when none is left or they are off), the last day and the last one sent. */
				overdue: after && plan.enabled ? { ...overdueSchedule(occurrence, plan.overdueEveryDays, clock), lastSent } : null,
			};
		}),
		log: rows.map((row) => ({
			reminderLogId: row.reminderLogId,
			formFactor: formFactorOf.get(row.listingTargetId) ?? null,
			stageDays: row.stageDays,
			governingDate: row.governingDate,
			rule: { cycle: row.ruleCycle, version: row.ruleVersion },
			destination: row.channelId === null ? { kind: "account" as const, name: null, type: null } : { kind: "channel" as const, name: row.channelName, type: row.channelType },
			status: row.status,
			ownerStatus: row.ownerStatus,
			/** A failed send that will be tried again. */
			retrying: row.status === "failed" && row.attempts < REMINDER_MAX_ATTEMPTS,
			/** A reason code (`rejected:422`, `unreachable`, `logged`), never provider text. */
			error: row.error,
			sentAt: row.sentAt,
			at: row.updatedAt,
		})),
	};
}

/** Today's picture to the account address, once per call; rate-limited. Writes nothing to `reminder_log`. */
export async function sendSampleReminder(userId: string, t: Translator, deps: Pick<ReminderJobDeps, "send"> = defaultReminderDeps, now = new Date()) {
	if (!sampleSends.admit(userId)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: t("errors.sampleReminderLimit") });
	const [portfolio, [account]] = await Promise.all([
		loadPortfolio(userId, { archived: false }, { now }),
		db.select({ email: user.email, name: user.name, locale: accountPreference.locale }).from(user).leftJoin(accountPreference, eq(accountPreference.userId, user.id)).where(eq(user.id, userId)),
	]);
	if (!account) throw new TRPCError({ code: "UNAUTHORIZED", message: t("errors.unauthorized") });
	const clock = localClock(now, portfolio.timezone);
	const targets = new Map(portfolio.listings.flatMap((listing) => listing.targets.map((target) => [target.listingTargetId, { listing, target }] as const)));
	const occurrences = governingOccurrences(
		portfolio.listings.flatMap((listing) => listing.targets.map((target) => ({ ...target, listingId: listing.listingId }))),
		portfolio.rules,
		clock.today,
	);
	const plan = await getReminderPlan(userId);
	// The sample shows what the job would include: after-date items only while those reminders are on.
	const items = occurrences.filter((occurrence) => occurrence.days >= 0 || plan.overdueEveryDays > 0).map((occurrence) => {
		const { listing, target } = targets.get(occurrence.listingTargetId)!;
		return reminderItem(listing, target, occurrence, null);
	});
	const message = buildReminderMessage(items, { language: getEffectiveLanguage({ userPreference: account.locale }), audience: "sample", accountName: account.name });
	const result = await deps.send({ kind: "account", address: account.email }, message);
	if (result.status === "failed") throw new TRPCError({ code: "BAD_GATEWAY", message: t("errors.sampleReminderFailed") });
	// A sample sent completes the reminders step; it still writes nothing to `reminder_log`.
	await markSetupSteps(userId, ["reminders"]);
	return { status: result.status, listings: new Set(items.map((item) => item.listingId)).size };
}
