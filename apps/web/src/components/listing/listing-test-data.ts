/**
 * Fixtures for the listing detail tests (no production import). Shapes follow `listing.one`, `listing.events`,
 * `policy.rules` and `reminderPlan.get`.
 *
 * @module components/listing/listing-test-data
 */

import type { ListingDetail, ListingEvent, ListingEvidence, ListingExtension, ListingTarget, PolicyRule, ReminderPlan, TargetDeadline } from "@/types/portfolio";

export const deadlineFixture = (over: Partial<TargetDeadline> = {}): TargetDeadline =>
	({
		status: "due",
		reason: "below_upcoming_minimum",
		ruleId: "rule-phone-2026",
		ruleVersion: 1,
		ruleCycle: "2026",
		newUpdateMinApi: 35,
		existingMinApi: 34,
		governingDate: "2027-02-10",
		days: 59,
		next: null,
		formFactor: "phone_tablet",
		...over,
	}) as TargetDeadline;

export const extensionFixture = (over: Partial<ListingExtension> = {}): ListingExtension =>
	({
		extensionId: "ext-1",
		policyRuleId: "rule-phone-2026",
		cycle: "2026",
		state: "approved",
		approvedUntil: "2027-03-01",
		confirmedBy: null,
		confirmedAt: null,
		note: null,
		createdAt: "2026-12-01T09:00:00.000Z",
		...over,
	}) as ListingExtension;

export const targetFixture = (over: Partial<ListingTarget> = {}): ListingTarget =>
	({
		listingTargetId: "target-phone",
		formFactor: "phone_tablet",
		targetSdk: 34,
		versionCode: 120,
		versionName: "1.2.0",
		bundleDate: "2026-11-01",
		source: "api",
		sourceUpdatedAt: "2026-11-02T10:00:00.000Z",
		extensions: [],
		deadline: deadlineFixture(),
		...over,
	}) as ListingTarget;

export const evidenceFixture = (over: Partial<ListingEvidence> = {}): ListingEvidence =>
	({
		evidenceId: "ev-1",
		kind: "pull_request",
		url: "https://github.com/acme/app/pull/7",
		note: null,
		targetSdkClaimed: 35,
		formFactor: null,
		recordedAt: "2026-12-10T08:30:00.000Z",
		...over,
	}) as ListingEvidence;

export const listingFixture = (over: Partial<ListingDetail> = {}): ListingDetail => {
	const targets = over.targets ?? [targetFixture()];
	const headline = targets[0]?.deadline ?? deadlineFixture({ status: "unverified", reason: "no_target", governingDate: null, days: null, ruleId: null, ruleVersion: null, ruleCycle: null });
	return {
		today: "2026-12-13",
		listingId: "listing-1",
		packageName: "com.acme.app",
		title: "Acme App",
		developerAccountId: "dev-1",
		developerAccount: "Acme Ltd",
		clientName: "Acme",
		ownerName: "Rita",
		ownerEmail: "rita@example.com",
		exempt: false,
		exemptReason: null,
		exemptConfirmedBy: null,
		exemptConfirmedAt: null,
		policyWarningSeen: null,
		policyWarningConfirmedBy: null,
		policyWarningConfirmedAt: null,
		note: null,
		archivedAt: null,
		createdAt: "2026-11-01T08:00:00.000Z",
		updatedAt: "2026-12-10T08:30:00.000Z",
		status: headline.status,
		reason: headline.reason,
		headline: { ...headline, formFactor: targets[0]?.formFactor ?? null },
		targets,
		evidence: [],
		...over,
	} as ListingDetail;
};

export const ruleFixture = (over: Partial<PolicyRule> = {}): PolicyRule =>
	({
		policyRuleId: "rule-phone-2026",
		version: 1,
		cycle: "2026",
		formFactor: "phone_tablet",
		newUpdateMinApi: 35,
		existingMinApi: 34,
		effectiveDate: "2027-02-10",
		extensionUntil: "2027-05-01",
		state: "published",
		sourceUrl: "https://support.google.com/googleplay/android-developer/answer/11926878",
		checkedAt: "2026-12-01",
		note: null,
		...over,
	}) as PolicyRule;

export const eventFixture = (over: Partial<ListingEvent> = {}): ListingEvent =>
	({
		eventId: "event-1",
		type: "target_updated",
		actor: "api_key",
		before: { formFactor: "phone_tablet", targetSdk: 33 },
		after: { formFactor: "phone_tablet", targetSdk: 34 },
		at: "2026-12-10T08:30:00.000Z",
		...over,
	}) as ListingEvent;

export const planFixture = (over: Partial<ReminderPlan> = {}): ReminderPlan => ({ stagesDays: [90, 60, 30, 14, 7, 1], enabled: true, includeOwnerEmail: false, overdueEveryDays: 7, ...over });
