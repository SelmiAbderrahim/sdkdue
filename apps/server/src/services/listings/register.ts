/**
 * The exception register: every target that is not compliant, and how many are.
 * The one row builder behind `GET /api/v1/register` and the file exports.
 */
import { db, type EvidenceKind, type ExtensionState, type FormFactor, listingEvidence, type RegisterFilters, type TargetStatus } from "@sdkdue/db";
import { desc, eq } from "drizzle-orm";
import { loadPortfolio, matches } from "./portfolio";

interface Candidate {
	title: string;
	packageName: string;
	client: string | null;
	owner: string | null;
	evidence: { kind: EvidenceKind; url: string | null; note: string | null; recordedAt: string } | null;
	note: string | null;
	/** Null for a listing that has no form factor yet. */
	formFactor: FormFactor | null;
	targetSdk: number | null;
	deadline: TargetStatus;
	extension: { state: ExtensionState; approvedUntil: string | null; confirmed: boolean } | null;
}

/** A row matches a status filter by its own status or by the status it counts as until confirmed. */
const statusesOf = (deadline: TargetStatus) => (deadline.underlying ? [deadline.status, deadline.underlying.status] : [deadline.status]);

export async function buildRegister(userId: string, filters: RegisterFilters = {}, now = new Date()) {
	const [portfolio, latestEvidence] = await Promise.all([
		loadPortfolio(userId, { archived: false }, { now }),
		db
			.selectDistinctOn([listingEvidence.listingId], { listingId: listingEvidence.listingId, kind: listingEvidence.kind, url: listingEvidence.url, note: listingEvidence.note, recordedAt: listingEvidence.recordedAt })
			.from(listingEvidence)
			.where(eq(listingEvidence.userId, userId))
			.orderBy(listingEvidence.listingId, desc(listingEvidence.recordedAt), desc(listingEvidence.evidenceId)),
	]);
	const evidence = new Map(latestEvidence.map(({ listingId, ...item }) => [listingId, item]));
	const all = portfolio.listings
		.filter((listing) => matches(listing, { clientName: filters.client, developerAccountId: filters.developerAccountId }))
		.flatMap((listing): Candidate[] => {
			const base = {
				title: listing.title,
				packageName: listing.packageName,
				client: listing.clientName,
				owner: listing.ownerName,
				evidence: evidence.get(listing.listingId) ?? null,
				note: listing.note,
			};
			const targets = listing.targets.map((target) => {
				const extension = target.extensions.filter((item) => item.cycle === target.deadline.ruleCycle).at(-1);
				return {
					...base,
					formFactor: target.formFactor,
					targetSdk: target.targetSdk,
					deadline: target.deadline,
					extension: extension ? { state: extension.state, approvedUntil: extension.approvedUntil, confirmed: extension.confirmedAt !== null } : null,
				};
			});
			// A listing nobody has described yet is an exception too.
			return targets.length ? targets : [{ ...base, formFactor: null, targetSdk: null, deadline: listing.headline, extension: null }];
		})
		.filter((row) => !filters.formFactor || row.formFactor === filters.formFactor);
	const published = portfolio.rules.filter((rule) => rule.state === "published");
	return {
		date: portfolio.today,
		ruleSet: published.map((rule) => ({ cycle: rule.cycle, formFactor: rule.formFactor, version: rule.version, checkedAt: rule.checkedAt, sourceUrl: rule.sourceUrl })),
		compliantCount: all.filter((row) => row.deadline.status === "compliant").length,
		rows: all
			.filter(
				(row) =>
					row.deadline.status !== "compliant" &&
					(!filters.status || statusesOf(row.deadline).includes(filters.status)) &&
					(!filters.statuses?.length || statusesOf(row.deadline).some((status) => filters.statuses!.includes(status))),
			)
			.map(({ deadline, ...row }) => ({
				...row,
				/** What the next upload must target. */
				requiredSdk: deadline.newUpdateMinApi,
				/** What keeps the current release visible to new users. */
				existingMinSdk: deadline.existingMinApi,
				status: deadline.status,
				reason: deadline.reason,
				/** An unverified target's status with its unconfirmed or invalid claims set aside (engine `underlying`). */
				countsAs: deadline.underlying?.status ?? null,
				// An unverified target has no date of its own; the date it counts against is shown instead.
				governingDate: deadline.governingDate ?? deadline.underlying?.governingDate ?? null,
				days: deadline.days ?? deadline.underlying?.days ?? null,
				rule: deadline.ruleCycle === null ? null : { cycle: deadline.ruleCycle, version: deadline.ruleVersion },
			})),
	};
}

export type Register = Awaited<ReturnType<typeof buildRegister>>;
export type RegisterRow = Register["rows"][number];
