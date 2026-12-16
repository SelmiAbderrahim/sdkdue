/**
 * The preview of a rule change: how many targets across all accounts would change status. Counts only: no
 * account, listing or package leaves this module.
 *
 * The one status engine runs twice per target, over the rules in force and over the proposed ones, each account on
 * its own "today" (its time zone). A rule only governs its own form factor, so only targets of the changed form
 * factors are read, in keyset batches (two statements per batch).
 */
import {
	calendarDate,
	computeTargetStatus,
	db,
	DEADLINE_STATUSES,
	type DeadlineStatus,
	type FormFactor,
	listingExtension,
	listingTarget,
	playListing,
	policyRule,
	type PolicyRuleRow,
	type StatusExtension,
	type StatusRule,
	user,
} from "@sdkdue/db";
import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm";
import type { PolicyRuleChange } from "./policy-file";

const PREVIEW_BATCH = 1_000;

export interface PolicyPreview {
	/** Targets of the changed form factors on listings that are not archived, across all accounts. */
	targets: number;
	/** Of those, how many would change status. */
	changed: number;
	/** One entry per (from, to) pair that occurs; most frequent first. */
	transitions: { from: DeadlineStatus; to: DeadlineStatus; count: number }[];
}

type RuleValues = Omit<StatusRule, "policyRuleId" | "version">;
const asStatusRule = (row: RuleValues, policyRuleId: string, version: number): StatusRule => ({
	policyRuleId,
	version,
	cycle: row.cycle,
	formFactor: row.formFactor,
	state: row.state,
	newUpdateMinApi: row.newUpdateMinApi,
	existingMinApi: row.existingMinApi,
	effectiveDate: row.effectiveDate,
	extensionUntil: row.extensionUntil,
});

const rulesOf = (rules: readonly StatusRule[], formFactor: FormFactor) => rules.filter((rule) => rule.formFactor === formFactor);

export async function previewPolicyChanges(current: readonly PolicyRuleRow[], changes: readonly PolicyRuleChange[], { now = new Date(), batchSize = PREVIEW_BATCH } = {}): Promise<PolicyPreview> {
	const before = current.map((row) => asStatusRule(row, row.policyRuleId, row.version));
	const replaced = new Set(changes.flatMap((change) => (change.kind === "create" ? [] : [change.current.policyRuleId])));
	const after = [
		...before.filter((rule) => !replaced.has(rule.policyRuleId)),
		...changes.flatMap((change, index) => (change.kind === "retire" ? [] : [asStatusRule(change.next, `draft-${index}`, change.kind === "update" ? change.current.version + 1 : 1)])),
	];
	const formFactors = [...new Set(changes.map((change) => (change.kind === "create" ? change.next : change.current).formFactor))];
	if (!formFactors.length) return { targets: 0, changed: 0, transitions: [] };

	// "Today" per time zone, computed once per zone.
	const todays = new Map<string, string>();
	const today = (timezone: string | null) => {
		const key = timezone ?? "";
		let value = todays.get(key);
		if (value === undefined) {
			value = calendarDate(now, timezone);
			todays.set(key, value);
		}
		return value;
	};

	const transitions = new Map<string, number>();
	let targets = 0;
	let cursor = "";
	for (;;) {
		const batch = await db
			.select({
				listingTargetId: listingTarget.listingTargetId,
				formFactor: listingTarget.formFactor,
				targetSdk: listingTarget.targetSdk,
				exempt: playListing.exempt,
				exemptConfirmedBy: playListing.exemptConfirmedBy,
				exemptConfirmedAt: playListing.exemptConfirmedAt,
				timezone: user.timezone,
			})
			.from(listingTarget)
			.innerJoin(playListing, eq(playListing.listingId, listingTarget.listingId))
			.innerJoin(user, eq(user.id, listingTarget.userId))
			.where(and(inArray(listingTarget.formFactor, formFactors), isNull(playListing.archivedAt), gt(listingTarget.listingTargetId, cursor)))
			.orderBy(asc(listingTarget.listingTargetId))
			.limit(batchSize);
		if (!batch.length) break;
		targets += batch.length;

		const extensions = await db
			.select({
				listingTargetId: listingExtension.listingTargetId,
				cycle: policyRule.cycle,
				state: listingExtension.state,
				approvedUntil: listingExtension.approvedUntil,
				confirmedBy: listingExtension.confirmedBy,
				confirmedAt: listingExtension.confirmedAt,
			})
			.from(listingExtension)
			.innerJoin(policyRule, eq(policyRule.policyRuleId, listingExtension.policyRuleId))
			.where(inArray(listingExtension.listingTargetId, batch.map((row) => row.listingTargetId)));
		const byTarget = new Map<string, StatusExtension[]>();
		for (const { listingTargetId, ...extension } of extensions) {
			const list = byTarget.get(listingTargetId);
			if (list) list.push(extension);
			else byTarget.set(listingTargetId, [extension]);
		}

		for (const row of batch) {
			const common = {
				target: { formFactor: row.formFactor, targetSdk: row.targetSdk },
				listing: { exempt: row.exempt, exemptConfirmedBy: row.exemptConfirmedBy, exemptConfirmedAt: row.exemptConfirmedAt },
				extensions: byTarget.get(row.listingTargetId) ?? [],
				today: today(row.timezone),
			};
			const from = computeTargetStatus({ ...common, rules: rulesOf(before, row.formFactor) }).status;
			const to = computeTargetStatus({ ...common, rules: rulesOf(after, row.formFactor) }).status;
			if (from !== to) transitions.set(`${from}|${to}`, (transitions.get(`${from}|${to}`) ?? 0) + 1);
		}
		if (batch.length < batchSize) break;
		cursor = batch[batch.length - 1]!.listingTargetId;
	}

	const rank = (status: DeadlineStatus) => DEADLINE_STATUSES.indexOf(status);
	const list = [...transitions].map(([key, count]) => {
		const [from, to] = key.split("|") as [DeadlineStatus, DeadlineStatus];
		return { from, to, count };
	});
	list.sort((a, b) => b.count - a.count || rank(a.from) - rank(b.from) || rank(a.to) - rank(b.to));
	return { targets, changed: list.reduce((sum, item) => sum + item.count, 0), transitions: list };
}
