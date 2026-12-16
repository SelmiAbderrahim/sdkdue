/**
 * The `deadline-reminders` job (leader only, `lib/jobs.ts`).
 *
 * Accounts are read in bounded batches by id. Per account a fixed number of statements read the plan, the portfolio
 * (five), channels, confirmed recipients and owners, the account and the relevant log; the
 * pure planner decides; then, per destination, one transaction claims the stages in `reminder_log` (insert on the
 * unique keys, or take back a retryable row whose lease has run out) before anything is sent. A crash between claim
 * and send leaves `pending` rows whose lease expires, so the next run sends them; a second leader finds the keys
 * taken and sends nothing. Sends go through the channel module (semaphore, deadlines, retry with back-off), and a
 * failed send is claimed again after a growing back-off, at most `REMINDER_MAX_ATTEMPTS` times.
 *
 * @module services/reminders/run
 */
import {
	accountPreference,
	channelEmailRecipient,
	db,
	type NotificationChannelRow,
	notificationChannel,
	OVERDUE_REMINDER_MAX_AGE_DAYS,
	playListing,
	REMINDER_MAX_ATTEMPTS,
	reminderLog,
	user,
} from "@sdkdue/db";
import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { getEffectiveLanguage, type SupportedLanguage } from "../../lib/i18n";
import { type ChannelMessage, type SendResult, sendChannelMessage, sendEmailMessage } from "../channels/send";
import { getReminderPlan } from "../listings/reminder-plan";
import { type ListingView, loadPortfolio, type Portfolio, type TargetView } from "../listings/portfolio";
import { buildReminderMessage, type ReminderItem } from "./message";
import { confirmedOwners, ownerStopUrl } from "./owners";
import { governingOccurrences, localClock, type Occurrence, type PlannedSend, planReminders, type PlannerLogEntry, type PlannerTarget, shiftDate } from "./planner";

export type Destination =
	| { kind: "account"; address: string }
	| { kind: "owner"; address: string; ownerEmailId: string }
	| { kind: "channel"; channel: NotificationChannelRow };

export interface ReminderJobDeps {
	now: () => Date;
	send: (destination: Destination, message: ChannelMessage) => Promise<SendResult>;
	/** How long a claim holds before another run may take it back. Longer than the job's abandonment (2 × deadline). */
	leaseMs: number;
	/** Accounts read per statement. */
	batchSize: number;
}

export const defaultReminderDeps: ReminderJobDeps = {
	now: () => new Date(),
	send: (destination, message) =>
		destination.kind === "channel"
			? sendChannelMessage(destination.channel, message, { emailRecipients: "extra" })
			: sendEmailMessage([destination.address], message, { label: destination.kind === "owner" ? "for a listing owner " : "for an account " }),
	leaseMs: 30 * 60_000,
	batchSize: 100,
};

/** Wait before a failed send may be claimed again, by attempts so far. */
const BACKOFF_MS = [15 * 60_000, 60 * 60_000, 4 * 60 * 60_000] as const;
export const backoffMs = (attempts: number) => BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1]!;

export interface RunSummary {
	accounts: number;
	/** Messages handed to a destination (sent or logged). */
	messages: number;
	failed: number;
	skipped: number;
	/** Accounts whose processing threw (logged as one safe line each). */
	errors: number;
}

const ACCOUNT = "account";

interface Context {
	userId: string;
	now: Date;
	nowIso: string;
	portfolio: Portfolio;
	plan: Awaited<ReturnType<typeof getReminderPlan>>;
	language: SupportedLanguage;
	accountName: string;
	accountEmail: string;
	owners: Map<string, string>;
	channels: Map<string, NotificationChannelRow>;
	targets: Map<string, { listing: ListingView; target: TargetView }>;
}

function plannerTargets(portfolio: Portfolio): PlannerTarget[] {
	return portfolio.listings.flatMap((listing) =>
		listing.targets.map((target) => ({
			listingTargetId: target.listingTargetId,
			listingId: listing.listingId,
			formFactor: target.formFactor,
			targetSdk: target.targetSdk,
			extensions: target.extensions,
			deadline: target.deadline,
		})),
	);
}

export function reminderItem(listing: ListingView, target: TargetView, occurrence: Occurrence, stageDays: number | null): ReminderItem {
	return {
		listingId: listing.listingId,
		title: listing.title,
		packageName: listing.packageName,
		clientName: listing.clientName,
		ownerName: listing.ownerName,
		formFactor: target.formFactor,
		targetSdk: target.targetSdk,
		requiredSdk: occurrence.newUpdateMinApi,
		existingMinSdk: occurrence.existingMinApi,
		governingDate: occurrence.governingDate,
		days: occurrence.days,
		stageDays,
		kind: occurrence.kind,
		extensionEnded: occurrence.extensionEnded ?? false,
		countsAs: target.deadline.status === "unverified" ? (target.deadline.underlying?.status ?? null) : null,
		ruleCycle: occurrence.ruleCycle,
		ruleVersion: occurrence.ruleVersion,
	};
}

/** The owner's confirmed row id when this listing's owner may receive it, else null. */
function ownerOf(ctx: Context, listing: ListingView): string | null {
	if (!ctx.plan.includeOwnerEmail || !listing.ownerEmail) return null;
	return ctx.owners.get(listing.ownerEmail.toLowerCase()) ?? null;
}

const sendKey = (listingTargetId: string, governingDate: string | null, stageDays: number) => `${listingTargetId}|${governingDate}|${stageDays}`;

interface Claimed {
	reminderLogId: string;
	listingTargetId: string;
	governingDate: string | null;
	stageDays: number;
	attempts: number;
	status: string;
	ownerStatus: string | null;
}

const OPEN = ["pending", "failed"] as const;
const isOpen = (status: string | null) => status === "pending" || status === "failed";

async function claim(ctx: Context, destination: string, sends: readonly PlannedSend[], leaseMs: number): Promise<Claimed[]> {
	const leaseUntil = new Date(ctx.now.getTime() + leaseMs).toISOString();
	const channelId = destination === ACCOUNT ? null : destination;
	const fresh = sends.filter((item) => item.retryLogId === null);
	const retry = sends.flatMap((item) => (item.retryLogId ? [item.retryLogId] : []));
	const returning = {
		reminderLogId: reminderLog.reminderLogId,
		listingTargetId: reminderLog.listingTargetId,
		governingDate: reminderLog.governingDate,
		stageDays: reminderLog.stageDays,
		attempts: reminderLog.attempts,
		status: reminderLog.status,
		ownerStatus: reminderLog.ownerStatus,
	};
	return db.transaction(async (tx) => {
		const inserted = fresh.length
			? await tx
					.insert(reminderLog)
					.values(
						fresh.map((item) => {
							const owner = channelId === null ? ownerOf(ctx, ctx.targets.get(item.occurrence.listingTargetId)!.listing) : null;
							return {
								userId: ctx.userId,
								listingTargetId: item.occurrence.listingTargetId,
								policyRuleId: item.occurrence.ruleId,
								ruleCycle: item.occurrence.ruleCycle,
								governingDate: item.occurrence.governingDate,
								stageDays: item.stageDays,
								channelId,
								status: "pending" as const,
								ownerStatus: owner ? ("pending" as const) : null,
								leaseUntil,
								attempts: 1,
								createdAt: ctx.nowIso,
								updatedAt: ctx.nowIso,
							};
						}),
					)
					.onConflictDoNothing()
					.returning(returning)
			: [];
		const reclaimed = retry.length
			? await tx
					.update(reminderLog)
					.set({ leaseUntil, attempts: sql`${reminderLog.attempts} + 1`, updatedAt: ctx.nowIso })
					.where(
						and(
							eq(reminderLog.userId, ctx.userId),
							inArray(reminderLog.reminderLogId, retry),
							lt(reminderLog.attempts, REMINDER_MAX_ATTEMPTS),
							or(isNull(reminderLog.leaseUntil), lte(reminderLog.leaseUntil, ctx.nowIso)),
							or(inArray(reminderLog.status, [...OPEN]), inArray(reminderLog.ownerStatus, [...OPEN])),
						),
					)
					.returning(returning)
			: [];
		return [...inserted, ...reclaimed];
	});
}

type Outcome = { status: "sent" | "failed" | "skipped"; error: string | null };

function outcome(result: SendResult): Outcome {
	if (result.status === "sent") return { status: "sent", error: null };
	if (result.status === "logged") return { status: "sent", error: "logged" };
	return { status: "failed", error: result.httpStatus ? `${result.reason}:${result.httpStatus}` : result.reason };
}

/** Write each claimed row's result: grouped, so a destination costs a few statements whatever its size. */
async function record(ctx: Context, rows: readonly Claimed[], account: Map<string, Outcome>, owner: Map<string, Outcome>): Promise<void> {
	const groups = new Map<string, { ids: string[]; set: Record<string, unknown> }>();
	for (const row of rows) {
		const a = account.get(row.reminderLogId);
		const o = owner.get(row.reminderLogId);
		const status = a?.status ?? row.status;
		const ownerStatus = o?.status ?? row.ownerStatus;
		const failed = status === "failed" || ownerStatus === "failed" || status === "pending" || ownerStatus === "pending";
		const set: Record<string, unknown> = {
			status,
			ownerStatus,
			error: a ? a.error : o?.status === "failed" ? `owner:${o.error}` : undefined,
			sentAt: a?.status === "sent" ? ctx.nowIso : undefined,
			ownerSentAt: o?.status === "sent" ? ctx.nowIso : undefined,
			leaseUntil: failed ? new Date(ctx.now.getTime() + backoffMs(row.attempts)).toISOString() : null,
			updatedAt: ctx.nowIso,
		};
		for (const key of Object.keys(set)) if (set[key] === undefined) delete set[key];
		const key = JSON.stringify(set);
		const group = groups.get(key) ?? { ids: [], set };
		group.ids.push(row.reminderLogId);
		groups.set(key, group);
	}
	for (const { ids, set } of groups.values()) {
		await db.update(reminderLog).set(set).where(and(eq(reminderLog.userId, ctx.userId), inArray(reminderLog.reminderLogId, ids)));
	}
}

async function deliver(ctx: Context, destination: string, sends: readonly PlannedSend[], deps: ReminderJobDeps, summary: RunSummary): Promise<void> {
	const rows = await claim(ctx, destination, sends, deps.leaseMs);
	if (!rows.length) return;
	const bySend = new Map(sends.map((item) => [sendKey(item.occurrence.listingTargetId, item.occurrence.governingDate, item.stageDays), item]));
	const item = (row: Claimed) => {
		const planned = bySend.get(sendKey(row.listingTargetId, row.governingDate, row.stageDays));
		const found = ctx.targets.get(row.listingTargetId);
		return planned && found ? { row, listing: found.listing, value: reminderItem(found.listing, found.target, planned.occurrence, row.stageDays) } : null;
	};
	const items = rows.map(item).filter((value) => value !== null);
	const accountOutcome = new Map<string, Outcome>();
	const ownerOutcome = new Map<string, Outcome>();

	const mainItems = items.filter(({ row }) => isOpen(row.status));
	if (mainItems.length) {
		const channel = destination === ACCOUNT ? null : ctx.channels.get(destination)!;
		const audience = channel?.type === "email" ? "recipient" : "account";
		const message = buildReminderMessage(
			mainItems.map(({ value }) => value),
			{ language: ctx.language, audience, accountName: ctx.accountName },
		);
		const result = outcome(await deps.send(channel ? { kind: "channel", channel } : { kind: "account", address: ctx.accountEmail }, message));
		for (const { row } of mainItems) accountOutcome.set(row.reminderLogId, result);
		if (result.status === "sent") summary.messages += 1;
		else summary.failed += 1;
	}

	if (destination === ACCOUNT) {
		const byOwner = new Map<string, typeof items>();
		for (const entry of items) {
			if (!isOpen(entry.row.ownerStatus)) continue;
			const ownerId = ownerOf(ctx, entry.listing);
			if (!ownerId) {
				// The owner's confirmation or the plan changed since the claim: nothing to send to them.
				ownerOutcome.set(entry.row.reminderLogId, { status: "skipped", error: null });
				continue;
			}
			byOwner.set(ownerId, [...(byOwner.get(ownerId) ?? []), entry]);
		}
		for (const [ownerEmailId, entries] of byOwner) {
			const address = entries[0]!.listing.ownerEmail!.toLowerCase();
			const message = buildReminderMessage(
				entries.map(({ value }) => value),
				{ language: ctx.language, audience: "owner", accountName: ctx.accountName, stopUrl: ownerStopUrl(ownerEmailId) },
			);
			const result = outcome(await deps.send({ kind: "owner", address, ownerEmailId }, message));
			for (const { row } of entries) ownerOutcome.set(row.reminderLogId, result);
			if (result.status === "sent") summary.messages += 1;
			else summary.failed += 1;
		}
	}
	await record(ctx, rows, accountOutcome, ownerOutcome);
}

/** One account's run. Exported for tests. */
export async function processAccount(userId: string, deps: ReminderJobDeps, signal: AbortSignal, summary: RunSummary): Promise<void> {
	const now = deps.now();
	const plan = await getReminderPlan(userId);
	if (!plan.enabled) return;
	const portfolio = await loadPortfolio(userId, { archived: false }, { now });
	const clock = localClock(now, portfolio.timezone);
	const occurrences = governingOccurrences(plannerTargets(portfolio), portfolio.rules, clock.today);
	if (!occurrences.length || signal.aborted) return;

	const [channels, recipients, owners, [account], logRows] = await Promise.all([
		db.select().from(notificationChannel).where(and(eq(notificationChannel.userId, userId), eq(notificationChannel.enabled, true))),
		db
			.select({ channelId: channelEmailRecipient.channelId, count: sql<number>`count(*)::int` })
			.from(channelEmailRecipient)
			.where(and(eq(channelEmailRecipient.userId, userId), isNotNull(channelEmailRecipient.confirmedAt)))
			.groupBy(channelEmailRecipient.channelId),
		confirmedOwners(userId),
		db
			.select({ email: user.email, name: user.name, locale: accountPreference.locale })
			.from(user)
			.leftJoin(accountPreference, eq(accountPreference.userId, user.id))
			.where(eq(user.id, userId)),
		db
			.select({
				reminderLogId: reminderLog.reminderLogId,
				listingTargetId: reminderLog.listingTargetId,
				ruleCycle: reminderLog.ruleCycle,
				governingDate: reminderLog.governingDate,
				stageDays: reminderLog.stageDays,
				channelId: reminderLog.channelId,
				status: reminderLog.status,
				ownerStatus: reminderLog.ownerStatus,
				leaseUntil: reminderLog.leaseUntil,
				attempts: reminderLog.attempts,
			})
			.from(reminderLog)
			// After-date reminders keep their occurrence for up to OVERDUE_REMINDER_MAX_AGE_DAYS after its date.
			.where(and(eq(reminderLog.userId, userId), gte(reminderLog.governingDate, shiftDate(clock.today, -OVERDUE_REMINDER_MAX_AGE_DAYS)))),
	]);
	if (!account) return;
	const nowIso = now.toISOString();
	const withRecipients = new Set(recipients.filter((row) => row.count > 0).map((row) => row.channelId));
	const usable = channels.filter((channel) => channel.type !== "email" || withRecipients.has(channel.channelId));
	const ctx: Context = {
		userId,
		now,
		nowIso,
		portfolio,
		plan,
		language: getEffectiveLanguage({ userPreference: account.locale }),
		accountName: account.name,
		accountEmail: account.email,
		owners,
		channels: new Map(usable.map((channel) => [channel.channelId, channel])),
		targets: new Map(portfolio.listings.flatMap((listing) => listing.targets.map((target) => [target.listingTargetId, { listing, target }] as const))),
	};

	const log: PlannerLogEntry[] = logRows.map((row) => ({
		reminderLogId: row.reminderLogId,
		listingTargetId: row.listingTargetId,
		ruleCycle: row.ruleCycle,
		governingDate: row.governingDate,
		stageDays: row.stageDays,
		destination: row.channelId ?? ACCOUNT,
		retryable: row.attempts < REMINDER_MAX_ATTEMPTS && (row.leaseUntil ?? "") <= nowIso && (isOpen(row.status) || isOpen(row.ownerStatus)),
	}));
	const destinations = [ACCOUNT, ...ctx.channels.keys()];
	const { due, skipped } = planReminders({ clock, plan, occurrences, destinations, log });

	if (skipped.length) {
		const rows = await db
			.insert(reminderLog)
			.values(
				skipped.map((item) => ({
					userId,
					listingTargetId: item.occurrence.listingTargetId,
					policyRuleId: item.occurrence.ruleId,
					ruleCycle: item.occurrence.ruleCycle,
					governingDate: item.occurrence.governingDate,
					stageDays: item.stageDays,
					channelId: item.destination === ACCOUNT ? null : item.destination,
					status: "skipped" as const,
					createdAt: nowIso,
					updatedAt: nowIso,
				})),
			)
			.onConflictDoNothing()
			.returning({ id: reminderLog.reminderLogId });
		summary.skipped += rows.length;
	}
	for (const destination of destinations) {
		if (signal.aborted) return;
		const sends = due.filter((item) => item.destination === destination);
		if (sends.length) await deliver(ctx, destination, sends, deps, summary);
	}
}

const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);

/** One run over every account that has listings. Never throws for one account's failure. */
export async function runDeadlineReminders(signal: AbortSignal, deps: ReminderJobDeps = defaultReminderDeps): Promise<RunSummary> {
	const summary: RunSummary = { accounts: 0, messages: 0, failed: 0, skipped: 0, errors: 0 };
	let cursor = "";
	while (!signal.aborted) {
		const batch = await db
			.selectDistinct({ userId: playListing.userId })
			.from(playListing)
			.where(and(isNull(playListing.archivedAt), gt(playListing.userId, cursor)))
			.orderBy(asc(playListing.userId))
			.limit(deps.batchSize);
		for (const { userId } of batch) {
			if (signal.aborted) break;
			summary.accounts += 1;
			try {
				await processAccount(userId, deps, signal, summary);
			} catch (error) {
				summary.errors += 1;
				console.warn(`[reminders] account run failed error=${errorName(error)}`);
			}
		}
		if (batch.length < deps.batchSize) break;
		cursor = batch.at(-1)!.userId;
	}
	return summary;
}
