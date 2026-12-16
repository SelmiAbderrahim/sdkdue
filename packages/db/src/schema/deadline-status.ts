// ---------------------------------------------------------------------------
// The deadline status engine: what Google Play's target-API rules mean for one
// listing on one day.
//
// Pure and deterministic. No database, no clock (`today` is an argument), no
// formatting: numbers, dates and labels are the caller's job. Every result names
// the rule version it came from.
//
// One date rule everywhere: a date D is "ahead" while today < D. On D itself a
// rule is in force ("Starting August 31 …") and an extension to D has run out.
// ---------------------------------------------------------------------------

import { DEADLINE_STATUSES, LISTING_STATUS_ORDER, type DeadlineStatus, type ExtensionState, type FormFactor, type PolicyRuleState } from "./listing-constants";
import { isValidTimezone, zonedWallTime } from "./timezone";

export interface StatusRule {
	policyRuleId: string;
	version: number;
	cycle: string;
	formFactor: FormFactor;
	state: PolicyRuleState;
	newUpdateMinApi: number | null;
	existingMinApi: number | null;
	/** `YYYY-MM-DD`. */
	effectiveDate: string | null;
	/** `YYYY-MM-DD`: the latest end date an approved extension of this rule can have; null = none published. */
	extensionUntil: string | null;
}

export interface StatusTarget {
	formFactor: FormFactor;
	targetSdk: number | null;
}

export interface StatusListing {
	exempt: boolean;
	exemptConfirmedBy: string | null;
	exemptConfirmedAt: string | null;
}

export interface StatusExtension {
	/** Cycle of the rule the extension was recorded against. */
	cycle: string;
	state: ExtensionState;
	approvedUntil: string | null;
	confirmedBy: string | null;
	confirmedAt: string | null;
}

export const STATUS_REASONS = [
	"exemption_confirmed",
	"exemption_unconfirmed",
	"no_target",
	"target_unknown",
	"extension_unconfirmed",
	"extension_out_of_range",
	"no_rule",
	"below_existing_minimum",
	"extension_requested",
	"extension_denied",
	"extension_ended",
	"extension_running",
	"below_update_minimum",
	"below_upcoming_minimum",
	"meets_all_rules",
] as const;
export type StatusReason = (typeof STATUS_REASONS)[number];

/** A later rule worth mentioning. Information only: it never changes the status. */
export interface NextRuleHint {
	ruleId: string;
	ruleVersion: number;
	cycle: string;
	state: "published" | "provisional";
	newUpdateMinApi: number | null;
	existingMinApi: number | null;
	effectiveDate: string | null;
	days: number | null;
}

export interface TargetStatus {
	status: DeadlineStatus;
	reason: StatusReason;
	/** The governing rule, or the rule the target was measured against. Null only when none is published. */
	ruleId: string | null;
	ruleVersion: number | null;
	ruleCycle: string | null;
	/** What the next upload must target. */
	newUpdateMinApi: number | null;
	/** What keeps the current release visible to new users. */
	existingMinApi: number | null;
	/** The date that matters; null for `exempt`, `unverified` and `compliant`. */
	governingDate: string | null;
	/** `governingDate` minus today: positive = days remaining, zero or negative = days past. */
	days: number | null;
	next: NextRuleHint | null;
	/**
	 * For an `unverified` target whose level is known and that is unverified only because of a claim
	 * (`exemption_unconfirmed`, `extension_unconfirmed`, `extension_out_of_range`): the status it has with the
	 * unconfirmed or invalid claims set aside. Null otherwise.
	 */
	underlying: UnderlyingStatus | null;
}

/** What a target would be without its unconfirmed or invalid claims. */
export type UnderlyingStatus = Omit<TargetStatus, "next" | "underlying">;

export interface ListingStatus {
	status: DeadlineStatus;
	reason: StatusReason;
	/** The target the headline comes from; null when the listing has none. */
	formFactor: FormFactor | null;
	/** The status shown for the listing: a target's own status, or its `underlying` one when that ranks worse. */
	headline: TargetStatus;
	/** Targets that are `unverified` (the "needs confirmation" note next to the headline). */
	unverifiedCount: number;
	/** Same order as the targets passed in. */
	targets: (TargetStatus & { formFactor: FormFactor })[];
}

type PublishedRule = StatusRule & { newUpdateMinApi: number; existingMinApi: number; effectiveDate: string };

/**
 * The window an approved extension's end date must fall in for a cycle and form factor: from the earliest effective
 * date of the cycle's published rules to the latest extension limit (null `until` when one of them has none). Null
 * when the cycle has no published rule, so there is nothing to compare with. Pass the rules of one form factor.
 */
export function extensionWindow(cycle: string, rules: readonly StatusRule[]): { from: string; until: string | null } | null {
	const published = rules.filter((rule): rule is PublishedRule => rule.cycle === cycle && isPublished(rule));
	if (published.length === 0) return null;
	const from = published.map((rule) => rule.effectiveDate).sort()[0]!;
	const until = published.some((rule) => rule.extensionUntil === null) ? null : published.map((rule) => rule.extensionUntil!).sort().at(-1)!;
	return { from, until };
}

/** Whether an approved extension's end date lies inside `extensionWindow` (true when there is no window). */
export function extensionInRange(approvedUntil: string, cycle: string, rules: readonly StatusRule[]): boolean {
	const window = extensionWindow(cycle, rules);
	return !window || (approvedUntil >= window.from && (window.until === null || approvedUntil <= window.until));
}

/**
 * Whether an extension window is still open on `today` (one date rule: open while `today < until`; on `until` itself
 * it has ended). A window without a published end is open; no window (no published rule) is not.
 */
export function extensionWindowOpen(window: { until: string | null } | null, today: string): boolean {
	if (!window) return false;
	return window.until === null || today < window.until;
}

const DAY_MS = 86_400_000;

function dayNumber(date: string): number {
	const at = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN;
	if (!Number.isFinite(at)) throw new RangeError("Expected a calendar date (YYYY-MM-DD)");
	return at / DAY_MS;
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
	return dayNumber(to) - dayNumber(from);
}

/** The calendar date at `now` in an IANA zone; an unknown or missing zone reads as UTC. */
export function calendarDate(now: Date | number, timezone: string | null | undefined): string {
	return zonedWallTime(now, timezone && isValidTimezone(timezone) ? timezone : "UTC").slice(0, 10);
}

/** The earliest zone on Earth is UTC+14: a calendar day begins there first. */
const EARLIEST_OFFSET_MS = 14 * 3_600_000;

/** The latest calendar date that has begun somewhere on Earth at `now` (the date at UTC+14). */
export function latestCalendarDate(now: Date | number): string {
	return new Date(new Date(now).getTime() + EARLIEST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Whether a calendar date (`YYYY-MM-DD`) has not begun anywhere on Earth at `now`. A bundle date is refused when
 * this holds, on every path (app, CSV, API), so a CI job in a zone ahead of the account's is never refused for its
 * own "today".
 */
export function isDateNotBegun(date: string, now: Date | number): boolean {
	return date > latestCalendarDate(now);
}

const confirmed = (claim: { confirmedBy: string | null; confirmedAt: string | null }) => claim.confirmedBy !== null && claim.confirmedAt !== null;

const isPublished = (rule: StatusRule): rule is PublishedRule =>
	rule.state === "published" && rule.newUpdateMinApi !== null && rule.existingMinApi !== null && rule.effectiveDate !== null;

/** The first item by the given keys, smallest first. */
function first<T>(items: readonly T[], ...keys: ((item: T) => number | string)[]): T | undefined {
	return [...items].sort((a, b) => {
		for (const key of keys) {
			const [x, y] = [key(a), key(b)];
			if (x !== y) return x < y ? -1 : 1;
		}
		return 0;
	})[0];
}

export function computeTargetStatus(input: {
	target: StatusTarget;
	listing: StatusListing;
	extensions: readonly StatusExtension[];
	rules: readonly StatusRule[];
	today: string;
}): TargetStatus {
	const { target, listing, extensions, today } = input;
	dayNumber(today);
	const sdk = target.targetSdk;
	const rules = input.rules.filter((rule) => rule.formFactor === target.formFactor);
	const published = rules.filter(isPublished);
	const inForce = published.filter((rule) => rule.effectiveDate <= today);
	const ahead = published.filter((rule) => rule.effectiveDate > today);

	const nextHint = (governing: StatusRule | undefined): NextRuleHint | null => {
		if (sdk === null) return null;
		const upcoming = first(ahead.filter((rule) => rule !== governing && sdk < rule.newUpdateMinApi), (rule) => rule.effectiveDate, (rule) => -rule.version);
		const provisional = first(
			rules.filter((rule) => rule.state === "provisional" && (rule.newUpdateMinApi === null || sdk < rule.newUpdateMinApi)),
			(rule) => rule.cycle,
			(rule) => -rule.version,
		);
		const rule = upcoming ?? provisional;
		return rule
			? {
					ruleId: rule.policyRuleId,
					ruleVersion: rule.version,
					cycle: rule.cycle,
					state: upcoming ? "published" : "provisional",
					newUpdateMinApi: rule.newUpdateMinApi,
					existingMinApi: rule.existingMinApi,
					effectiveDate: rule.effectiveDate,
					days: rule.effectiveDate === null ? null : daysBetween(today, rule.effectiveDate),
				}
			: null;
	};

	const result = (
		status: DeadlineStatus,
		reason: StatusReason,
		rule: PublishedRule | undefined,
		governingDate: string | null = null,
		underlying: UnderlyingStatus | null = null,
	): TargetStatus => ({
		status,
		reason,
		ruleId: rule?.policyRuleId ?? null,
		ruleVersion: rule?.version ?? null,
		ruleCycle: rule?.cycle ?? null,
		newUpdateMinApi: rule?.newUpdateMinApi ?? null,
		existingMinApi: rule?.existingMinApi ?? null,
		governingDate,
		days: governingDate === null ? null : daysBetween(today, governingDate),
		next: status === "exempt" ? null : nextHint(rule),
		underlying,
	});

	// The rule a target without a deadline is measured against: the strictest in force, else the next one.
	const reference =
		first(inForce, (rule) => -rule.newUpdateMinApi, (rule) => -rule.existingMinApi, (rule) => -dayNumber(rule.effectiveDate), (rule) => -rule.version) ??
		first(ahead, (rule) => rule.effectiveDate, (rule) => -rule.version);

	const approvals = extensions.filter((extension) => extension.state === "approved");
	const unconfirmed = (extension: StatusExtension) => !confirmed(extension) || extension.approvedUntil === null;
	const outOfRange = (extension: StatusExtension) => !extensionInRange(extension.approvedUntil!, extension.cycle, rules);
	// The claims that can be trusted: every request and denial, and the confirmed approvals inside their window.
	const trusted = extensions.filter((extension) => extension.state !== "approved" || (!unconfirmed(extension) && !outOfRange(extension)));

	/** Steps 3 to 7 for a known level, with only trusted extensions. */
	const measure = (sdk: number, valid: readonly StatusExtension[]): TargetStatus => {
		// Nothing to measure against is not the same as compliant.
		if (!reference) return result("unverified", "no_rule", undefined);

		// 3 and 4: below what existing apps need. An approval covers its own cycle and every earlier one.
		const covering = (rule: PublishedRule) => valid.filter((extension) => extension.cycle >= rule.cycle);
		const breaches = inForce
			.filter((rule) => sdk < rule.existingMinApi)
			.map((rule) => {
				const states = covering(rule).map((extension) => extension.state);
				const until = covering(rule).reduce((latest, extension) => (extension.state === "approved" && extension.approvedUntil! > latest ? extension.approvedUntil! : latest), "");
				const running = until > today;
				const reason: StatusReason = running
					? "extension_running"
					: until
						? "extension_ended"
						: states.includes("denied")
							? "extension_denied"
							: states.includes("requested")
								? "extension_requested"
								: "below_existing_minimum";
				return { rule, running, reason, date: until > rule.effectiveDate ? until : rule.effectiveDate };
			});
		// The strictest broken rule governs, because meeting it meets the others; a tie goes to the earliest date.
		const strictest = (items: typeof breaches) => first(items, (item) => -item.rule.existingMinApi, (item) => item.date, (item) => -item.rule.version);
		const overdue = strictest(breaches.filter((item) => !item.running));
		if (overdue) return result("overdue", overdue.reason, overdue.rule, overdue.date);
		const extended = first(breaches, (item) => item.date, (item) => -item.rule.existingMinApi, (item) => -item.rule.version);
		if (extended) return result("extended", extended.reason, extended.rule, extended.date);

		// 5: visible, but the next upload will be rejected.
		const blocked = first(inForce.filter((rule) => sdk < rule.newUpdateMinApi), (rule) => -rule.newUpdateMinApi, (rule) => rule.effectiveDate, (rule) => -rule.version);
		if (blocked) return result("update_blocked", "below_update_minimum", blocked, blocked.effectiveDate);

		// 6: the next published date this target does not meet yet.
		const due = first(ahead.filter((rule) => sdk < rule.newUpdateMinApi || sdk < rule.existingMinApi), (rule) => rule.effectiveDate, (rule) => -rule.newUpdateMinApi, (rule) => -rule.version);
		if (due) return result("due", "below_upcoming_minimum", due, due.effectiveDate);

		return result("compliant", "meets_all_rules", reference);
	};

	/** What the target is with its unconfirmed and invalid claims set aside; null when that is not a measured status. */
	const setAside = (): UnderlyingStatus | null => {
		if (sdk === null) return null;
		const { next: _next, underlying: _underlying, ...measured } = measure(sdk, trusted);
		return measured.status === "unverified" ? null : measured;
	};

	// 1 and 2: a confirmed exemption, then everything that cannot be trusted yet.
	if (listing.exempt) {
		return confirmed({ confirmedBy: listing.exemptConfirmedBy, confirmedAt: listing.exemptConfirmedAt })
			? result("exempt", "exemption_confirmed", reference)
			: result("unverified", "exemption_unconfirmed", reference, null, setAside());
	}
	if (sdk === null) return result("unverified", "target_unknown", reference);
	if (approvals.some(unconfirmed)) return result("unverified", "extension_unconfirmed", reference, null, setAside());
	if (approvals.some(outOfRange)) return result("unverified", "extension_out_of_range", reference, null, setAside());
	return measure(sdk, trusted);
}

/** Rank of a status in the per-target order (`DEADLINE_STATUSES`). */
export const statusRank = (status: DeadlineStatus): number => DEADLINE_STATUSES.indexOf(status);

/** Rank of a status in the listing order (`LISTING_STATUS_ORDER`): smaller is worse. */
export const listingStatusRank = (status: DeadlineStatus): number => LISTING_STATUS_ORDER.indexOf(status);

/** The status a target counts as for its listing: its own, or its `underlying` one when that ranks worse. */
export function listingView(target: TargetStatus): TargetStatus {
	const { underlying } = target;
	if (!underlying || listingStatusRank(underlying.status) >= listingStatusRank(target.status)) return target;
	return { ...underlying, next: target.next, underlying: null };
}

/**
 * The listing's headline is its worst target in the listing order (`LISTING_STATUS_ORDER`), each target counted by
 * `listingView`; a tie goes to the nearest date.
 */
export function computeListingStatus<T extends StatusTarget & { extensions: readonly StatusExtension[] }>(input: {
	listing: StatusListing;
	targets: readonly T[];
	rules: readonly StatusRule[];
	today: string;
}): ListingStatus {
	const { listing, rules, today } = input;
	const targets = input.targets.map((target) => ({
		formFactor: target.formFactor,
		...computeTargetStatus({ target, listing, extensions: target.extensions, rules, today }),
	}));
	const unverifiedCount = targets.filter((target) => target.status === "unverified").length;
	const worst = first(
		targets.map(({ formFactor, ...target }) => ({ formFactor, view: listingView(target) })),
		(item) => listingStatusRank(item.view.status),
		(item) => item.view.days ?? Number.MAX_SAFE_INTEGER,
	);
	if (worst) {
		const headline = worst.view;
		return { status: headline.status, reason: headline.reason, formFactor: worst.formFactor, headline, unverifiedCount, targets };
	}
	const isExempt = listing.exempt && confirmed({ confirmedBy: listing.exemptConfirmedBy, confirmedAt: listing.exemptConfirmedAt });
	const headline: TargetStatus = {
		status: isExempt ? "exempt" : "unverified",
		reason: isExempt ? "exemption_confirmed" : "no_target",
		ruleId: null,
		ruleVersion: null,
		ruleCycle: null,
		newUpdateMinApi: null,
		existingMinApi: null,
		governingDate: null,
		days: null,
		next: null,
		underlying: null,
	};
	return { status: headline.status, reason: headline.reason, formFactor: null, headline, unverifiedCount: 0, targets };
}
