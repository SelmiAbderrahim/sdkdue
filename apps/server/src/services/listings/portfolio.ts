/**
 * Reading the portfolio. One load = five statements for any number of listings:
 * listings, targets, extensions, rules and the account's time zone.
 *
 * A status depends on today's date and the rule set, so it is never stored and
 * never rewritten in SQL: the one engine in `@sdkdue/db` computes it here. The
 * rows read are bounded by the account's listing cap (`ACCOUNT_CAPS.listings`).
 */
import {
	calendarDate,
	computeListingStatus,
	db,
	type DbExecutor,
	type DeadlineStatus,
	developerAccount,
	FORM_FACTORS,
	listingEvent,
	listingEvidence,
	listingExtension,
	listingTarget,
	type ListListingsInput,
	playListing,
	policyRule,
	LISTING_STATUS_ORDER,
	URGENCY_ORDER,
	type PolicyRuleRow,
	user,
} from "@sdkdue/db";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import { ACCOUNT_CAPS } from "../../lib/account-caps";
import type { Translator } from "../../lib/i18n";
import { currentRules } from "../policy/policy-service";
import { groupBy, listingUsage, notFound } from "./account";

export interface PortfolioScope {
	listingId?: string;
	packageName?: string;
	/** Undefined = both. */
	archived?: boolean;
}

export interface Portfolio {
	today: string;
	/** The account's IANA zone, or null (UTC). */
	timezone: string | null;
	rules: PolicyRuleRow[];
	listings: ListingView[];
}

function scopeWhere(userId: string, scope: PortfolioScope): SQL | undefined {
	return and(
		eq(playListing.userId, userId),
		scope.listingId === undefined ? undefined : eq(playListing.listingId, scope.listingId),
		scope.packageName === undefined ? undefined : eq(playListing.packageName, scope.packageName),
		scope.archived === undefined ? undefined : scope.archived ? isNotNull(playListing.archivedAt) : isNull(playListing.archivedAt),
	);
}

export async function loadPortfolio(userId: string, scope: PortfolioScope = {}, options: { now?: Date; executor?: DbExecutor } = {}): Promise<Portfolio> {
	const { now = new Date(), executor = db } = options;
	const where = scopeWhere(userId, scope);
	const [listings, targets, extensions, rules, [account]] = await Promise.all([
		executor
			.select({ listing: playListing, developerAccount: developerAccount.label })
			.from(playListing)
			.leftJoin(developerAccount, and(eq(developerAccount.developerAccountId, playListing.developerAccountId), eq(developerAccount.userId, userId)))
			.where(where)
			.orderBy(asc(playListing.createdAt), asc(playListing.listingId)),
		executor
			.select({ target: listingTarget })
			.from(listingTarget)
			.innerJoin(playListing, eq(playListing.listingId, listingTarget.listingId))
			.where(and(eq(listingTarget.userId, userId), where)),
		executor
			.select({ extension: listingExtension, cycle: policyRule.cycle })
			.from(listingExtension)
			.innerJoin(policyRule, eq(policyRule.policyRuleId, listingExtension.policyRuleId))
			.innerJoin(listingTarget, eq(listingTarget.listingTargetId, listingExtension.listingTargetId))
			.innerJoin(playListing, eq(playListing.listingId, listingTarget.listingId))
			.where(and(eq(listingExtension.userId, userId), where))
			.orderBy(asc(listingExtension.createdAt), asc(listingExtension.extensionId)),
		currentRules(executor),
		executor.select({ timezone: user.timezone }).from(user).where(eq(user.id, userId)),
	]);
	const today = calendarDate(now, account?.timezone);

	const extensionsByTarget = groupBy(extensions, (row) => row.extension.listingTargetId);
	const targetsByListing = groupBy(targets, (row) => row.target.listingId);
	return {
		today,
		timezone: account?.timezone ?? null,
		rules,
		listings: listings.map(({ listing, developerAccount: accountLabel }) => {
			const rows = (targetsByListing.get(listing.listingId) ?? [])
				.map(({ target }) => ({
					...target,
					extensions: (extensionsByTarget.get(target.listingTargetId) ?? []).map(({ extension, cycle }) => ({
						extensionId: extension.extensionId,
						policyRuleId: extension.policyRuleId,
						cycle,
						state: extension.state,
						approvedUntil: extension.approvedUntil,
						confirmedBy: extension.confirmedBy,
						confirmedAt: extension.confirmedAt,
						note: extension.note,
						createdAt: extension.createdAt,
					})),
				}))
				.sort((a, b) => FORM_FACTORS.indexOf(a.formFactor) - FORM_FACTORS.indexOf(b.formFactor));
			const status = computeListingStatus({ listing, targets: rows, rules, today });
			return {
				listingId: listing.listingId,
				packageName: listing.packageName,
				title: listing.title,
				developerAccountId: listing.developerAccountId,
				developerAccount: accountLabel,
				clientName: listing.clientName,
				ownerName: listing.ownerName,
				ownerEmail: listing.ownerEmail,
				exempt: listing.exempt,
				exemptReason: listing.exemptReason,
				exemptConfirmedBy: listing.exemptConfirmedBy,
				exemptConfirmedAt: listing.exemptConfirmedAt,
				policyWarningSeen: listing.policyWarningSeen,
				policyWarningConfirmedBy: listing.policyWarningConfirmedBy,
				policyWarningConfirmedAt: listing.policyWarningConfirmedAt,
				note: listing.note,
				archivedAt: listing.archivedAt,
				createdAt: listing.createdAt,
				updatedAt: listing.updatedAt,
				status: status.status,
				reason: status.reason,
				headline: { ...status.headline, formFactor: status.formFactor },
				unverifiedCount: status.unverifiedCount,
				targets: rows.map((target, index) => ({
					listingTargetId: target.listingTargetId,
					formFactor: target.formFactor,
					targetSdk: target.targetSdk,
					versionCode: target.versionCode,
					versionName: target.versionName,
					bundleDate: target.bundleDate,
					source: target.source,
					sourceUpdatedAt: target.sourceUpdatedAt,
					extensions: target.extensions,
					deadline: status.targets[index]!,
				})),
			};
		}),
	};
}

type EngineStatus = ReturnType<typeof computeListingStatus>;
type TargetRow = typeof listingTarget.$inferSelect;
type ExtensionRow = typeof listingExtension.$inferSelect;
type ListingRow = typeof playListing.$inferSelect;

export type ExtensionView = Pick<ExtensionRow, "extensionId" | "policyRuleId" | "state" | "approvedUntil" | "confirmedBy" | "confirmedAt" | "note" | "createdAt"> & { cycle: string };
export type TargetView = Pick<TargetRow, "listingTargetId" | "formFactor" | "targetSdk" | "versionCode" | "versionName" | "bundleDate" | "source" | "sourceUpdatedAt"> & {
	extensions: ExtensionView[];
	deadline: EngineStatus["targets"][number];
};
export type ListingView = Omit<ListingRow, "userId"> & {
	developerAccount: string | null;
	status: DeadlineStatus;
	reason: EngineStatus["reason"];
	headline: EngineStatus["headline"] & { formFactor: EngineStatus["formFactor"] };
	/** Targets that are `unverified` ("needs confirmation" next to the headline). */
	unverifiedCount: number;
	targets: TargetView[];
};

const compareText = (a: string | null, b: string | null) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : a.localeCompare(b, "en", { sensitivity: "base", numeric: true }));

function sorter({ sort, direction }: Pick<ListListingsInput, "sort" | "direction">) {
	const sign = direction === "asc" ? 1 : -1;
	// Rows without the sorted value (no deadline, no client) come last in both directions: only the
	// comparison of present values follows the direction.
	const missingLast = (a: string | null, b: string | null) => Number(a === null) - Number(b === null);
	const date = (view: ListingView) => view.headline.governingDate ?? null;
	const byDate = (a: ListingView, b: ListingView) => missingLast(date(a), date(b)) || sign * (date(a) ?? "").localeCompare(date(b) ?? "");
	const keys: Record<ListListingsInput["sort"], (a: ListingView, b: ListingView) => number> = {
		status: (a, b) => sign * (statusOrder(a.status) - statusOrder(b.status)) || byDate(a, b),
		title: () => 0,
		client: (a, b) => missingLast(a.clientName, b.clientName) || sign * compareText(a.clientName, b.clientName),
		date: byDate,
		updated: (a, b) => sign * a.updatedAt.localeCompare(b.updatedAt),
	};
	// A stable tail, so equal rows never swap between pages.
	return (a: ListingView, b: ListingView) => keys[sort](a, b) || sign * (compareText(a.title, b.title) || a.packageName.localeCompare(b.packageName));
}

/** Most urgent first for people (`URGENCY_ORDER`, the order of the status chips): a confirmed exemption sorts last. */
const statusOrder = (status: DeadlineStatus) => URGENCY_ORDER.indexOf(status);

const sameText = (value: string | null, wanted: string) => value !== null && value.toLowerCase() === wanted.toLowerCase();

export interface ListingFilter {
	formFactor?: ListListingsInput["formFactor"];
	clientName?: string;
	ownerName?: string;
	developerAccountId?: string;
	search?: string;
	/** The listings a reminder linked to (`?ids=`). */
	listingIds?: readonly string[];
}

export function matches(listing: ListingView, filter: ListingFilter): boolean {
	if (filter.listingIds?.length && !filter.listingIds.includes(listing.listingId)) return false;
	if (filter.formFactor && !listing.targets.some((target) => target.formFactor === filter.formFactor)) return false;
	if (filter.clientName && !sameText(listing.clientName, filter.clientName)) return false;
	if (filter.ownerName && !sameText(listing.ownerName, filter.ownerName)) return false;
	if (filter.developerAccountId && listing.developerAccountId !== filter.developerAccountId) return false;
	const needle = filter.search?.toLowerCase();
	return !needle || [listing.title, listing.packageName, listing.clientName, listing.ownerName].some((value) => value?.toLowerCase().includes(needle));
}

const distinct = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => value !== null))].sort((a, b) => compareText(a, b));

export async function listListings(userId: string, input: ListListingsInput, now = new Date()) {
	const [portfolio, usage] = await Promise.all([loadPortfolio(userId, { archived: input.archived }, { now }), listingUsage(db, userId)]);
	const matching = portfolio.listings.filter((listing) => matches(listing, input));
	// The counts follow every filter except the status one, so each can serve as that filter.
	const counts = Object.fromEntries(LISTING_STATUS_ORDER.map((status) => [status, 0])) as Record<DeadlineStatus, number>;
	for (const listing of matching) counts[listing.status] += 1;
	const wanted = input.status?.length ? matching.filter((listing) => input.status!.includes(listing.status)) : matching;
	return {
		today: portfolio.today,
		items: wanted.sort(sorter(input)).slice(input.offset, input.offset + input.limit),
		total: wanted.length,
		counts,
		/** Listings in this view (active or archived) before any filter: "Showing n of N". */
		all: portfolio.listings.length,
		/** Listings that match every filter but the status one: the sum of `counts`. */
		matching: matching.length,
		filters: { clients: distinct(portfolio.listings.map((listing) => listing.clientName)), owners: distinct(portfolio.listings.map((listing) => listing.ownerName)) },
		usage: { ...usage, limit: ACCOUNT_CAPS.listings.max },
	};
}

export async function getListing(userId: string, listingId: string, t: Translator, now = new Date()) {
	const [portfolio, evidence] = await Promise.all([
		loadPortfolio(userId, { listingId }, { now }),
		db
			.select({
				evidenceId: listingEvidence.evidenceId,
				kind: listingEvidence.kind,
				url: listingEvidence.url,
				note: listingEvidence.note,
				targetSdkClaimed: listingEvidence.targetSdkClaimed,
				formFactor: listingEvidence.formFactor,
				recordedAt: listingEvidence.recordedAt,
			})
			.from(listingEvidence)
			.where(and(eq(listingEvidence.userId, userId), eq(listingEvidence.listingId, listingId)))
			.orderBy(desc(listingEvidence.recordedAt), desc(listingEvidence.evidenceId)),
	]);
	const listing = portfolio.listings[0];
	if (!listing) throw notFound(t, "errors.listingNotFound");
	return { today: portfolio.today, ...listing, evidence };
}

/** The audit trail of one listing, newest first. */
export async function listEvents(userId: string, input: { listingId: string; limit: number; offset: number }, t: Translator) {
	const where = and(eq(listingEvent.userId, userId), eq(listingEvent.listingId, input.listingId));
	const [owned, items, [total]] = await Promise.all([
		db.select({ id: playListing.listingId }).from(playListing).where(scopeWhere(userId, { listingId: input.listingId })),
		db
			.select({ eventId: listingEvent.eventId, type: listingEvent.type, actor: listingEvent.actor, before: listingEvent.before, after: listingEvent.after, at: listingEvent.at })
			.from(listingEvent)
			.where(where)
			.orderBy(desc(listingEvent.at), desc(listingEvent.eventId))
			.limit(input.limit)
			.offset(input.offset),
		db.select({ value: count() }).from(listingEvent).where(where),
	]);
	if (!owned.length) throw notFound(t, "errors.listingNotFound");
	return { items, total: total!.value, names: await eventNames(userId, items) };
}

const ID_MAX = 64;

/**
 * The rules and developer accounts a page of history names by id: at most two statements for any page, the
 * accounts filtered by `userId`. An id that no longer resolves is left out; the page shows "—" for it.
 */
async function eventNames(userId: string, items: readonly { before: unknown; after: unknown }[]) {
	const ids = { policyRuleId: new Set<string>(), developerAccountId: new Set<string>() };
	for (const { before, after } of items) {
		for (const values of [before, after]) {
			if (!values || typeof values !== "object") continue;
			for (const field of ["policyRuleId", "developerAccountId"] as const) {
				const value = (values as Record<string, unknown>)[field];
				if (typeof value === "string" && value.length > 0 && value.length <= ID_MAX) ids[field].add(value);
			}
		}
	}
	const [rules, accounts] = await Promise.all([
		ids.policyRuleId.size
			? db.select({ id: policyRule.policyRuleId, cycle: policyRule.cycle, version: policyRule.version }).from(policyRule).where(inArray(policyRule.policyRuleId, [...ids.policyRuleId]))
			: [],
		ids.developerAccountId.size
			? db
					.select({ id: developerAccount.developerAccountId, label: developerAccount.label })
					.from(developerAccount)
					.where(and(eq(developerAccount.userId, userId), inArray(developerAccount.developerAccountId, [...ids.developerAccountId])))
			: [],
	]);
	return {
		rules: Object.fromEntries(rules.map(({ id, cycle, version }) => [id, { cycle, version }])) as Record<string, { cycle: string; version: number }>,
		developerAccounts: Object.fromEntries(accounts.map(({ id, label }) => [id, label])) as Record<string, string>,
	};
}
