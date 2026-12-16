/**
 * The response and error samples of the REST API docs (`/dashboard/api-docs`), as typed example objects.
 *
 * Every sample is real JSON in the shape the server writes (`apps/server/src/api/v1/portfolio-routes.ts`,
 * `toRestListing`, `buildRegister`, `toPublicRule`); `apps/server/src/api/v1/portfolio-routes.test.ts` compares the
 * keys of each sample with a real response. Levels and dates come from the rule set the page reads, and statuses from
 * the one engine: with no published rule the sample shows `null`, as the API does then. Nothing here is a typed rule
 * level or date.
 *
 * @module @sdkdue/db/api-examples
 */

import { computeListingStatus, type StatusRule } from "./deadline-status";
import { DEADLINE_STATUSES, FORM_FACTORS } from "./listing-constants";

/** A rule as `/policy-rules` and the signed-in rule read give it (version plus the public fields). */
export interface ExampleRule {
	version: number;
	cycle: string;
	formFactor: (typeof FORM_FACTORS)[number];
	newUpdateMinApi: number | null;
	existingMinApi: number | null;
	effectiveDate: string | null;
	extensionUntil: string | null;
	state: StatusRule["state"];
	sourceUrl: string;
	checkedAt: string;
	note: string | null;
}

export interface ExampleContext {
	/** The reader's today (`YYYY-MM-DD`). */
	today: string;
	/** The current rule set; may be empty. */
	rules: readonly ExampleRule[];
}

const FORM_FACTOR = FORM_FACTORS[0];
const PACKAGE = "com.example.app";

/** The published rule of the sample's form factor that governs it, if any (the latest effective date). */
function sampleRule(rules: readonly ExampleRule[]): ExampleRule | null {
	const published = rules.filter((rule) => rule.formFactor === FORM_FACTOR && rule.state === "published" && rule.existingMinApi !== null && rule.effectiveDate !== null);
	return published.sort((a, b) => (a.effectiveDate! < b.effectiveDate! ? 1 : -1))[0] ?? null;
}

/** The sample target: one level below what the rule requires for an update, so it is never `compliant`. */
function sampleTarget({ today, rules }: ExampleContext) {
	const rule = sampleRule(rules);
	const targetSdk = rule?.newUpdateMinApi != null ? rule.newUpdateMinApi - 1 : null;
	const statusRules: StatusRule[] = rules.map((item, index) => ({ ...item, policyRuleId: `rule-${index}` }));
	const status = computeListingStatus({
		listing: { exempt: false, exemptConfirmedBy: null, exemptConfirmedAt: null },
		targets: [{ formFactor: FORM_FACTOR, targetSdk, extensions: [] }],
		rules: statusRules,
		today,
	});
	const deadline = status.targets[0]!;
	return {
		listingStatus: status.status,
		unverifiedCount: status.unverifiedCount,
		target: {
			formFactor: FORM_FACTOR,
			targetSdk,
			versionCode: 42,
			versionName: "4.2.0",
			bundleDate: null,
			source: "api",
			updatedAt: `${today}T09:30:00.000Z`,
			status: deadline.status,
			reason: deadline.reason,
			countsAs: deadline.underlying?.status ?? null,
			requiredSdk: deadline.newUpdateMinApi,
			existingMinSdk: deadline.existingMinApi,
			governingDate: deadline.governingDate,
			days: deadline.days,
			rule: deadline.ruleCycle === null ? null : { cycle: deadline.ruleCycle, version: deadline.ruleVersion },
		},
	};
}

/** A `Listing` as every listing route writes it. */
export function exampleListing(context: ExampleContext) {
	const { listingStatus, unverifiedCount, target } = sampleTarget(context);
	return {
		packageName: PACKAGE,
		title: "Example app",
		client: "Example client",
		owner: "Sam Example",
		developerAccount: "Main account",
		archived: false,
		status: listingStatus,
		needsConfirmation: unverifiedCount,
		targets: [target],
	};
}

export type ExampleRouteId = "ping" | "listings" | "listing" | "target" | "policyRules" | "register";

/** The response body of each route, as the server writes it. */
export function exampleResponse(id: ExampleRouteId, context: ExampleContext): unknown {
	switch (id) {
		case "ping":
			return { data: { ok: true } };
		case "listings":
			return { data: { date: context.today, total: 1, limit: 50, offset: 0, items: [exampleListing(context)] } };
		case "listing":
			return { data: exampleListing(context) };
		case "target":
			return { data: { created: false, changed: true, listing: exampleListing(context) } };
		case "policyRules":
			return {
				data: context.rules.map((rule) => ({
					version: rule.version,
					cycle: rule.cycle,
					formFactor: rule.formFactor,
					newUpdateMinApi: rule.newUpdateMinApi,
					existingMinApi: rule.existingMinApi,
					effectiveDate: rule.effectiveDate,
					extensionUntil: rule.extensionUntil,
					state: rule.state,
					sourceUrl: rule.sourceUrl,
					checkedAt: rule.checkedAt,
					note: rule.note,
				})),
			};
		case "register": {
			const { target } = sampleTarget(context);
			const published = context.rules.filter((rule) => rule.state === "published");
			return {
				data: {
					date: context.today,
					ruleSet: published.map((rule) => ({ cycle: rule.cycle, formFactor: rule.formFactor, version: rule.version, checkedAt: rule.checkedAt, sourceUrl: rule.sourceUrl })),
					compliantCount: 0,
					rows: [
						{
							title: "Example app",
							packageName: PACKAGE,
							client: "Example client",
							owner: "Sam Example",
							evidence: { kind: "pull_request", url: "https://example.com/acme/app/pull/7", note: null, recordedAt: `${context.today}T09:30:00.000Z` },
							note: null,
							formFactor: target.formFactor,
							targetSdk: target.targetSdk,
							extension: null,
							requiredSdk: target.requiredSdk,
							existingMinSdk: target.existingMinSdk,
							status: target.status,
							reason: target.reason,
							countsAs: target.countsAs,
							governingDate: target.governingDate,
							days: target.days,
							rule: target.rule,
						},
					],
				},
			};
		}
	}
}

/** The error body: a validation error naming the refused field (`details` is present only on validation errors). */
export function exampleError(messages: { message: string; field: string }) {
	return { error: { code: "validation_error", message: messages.message, details: [{ field: "targetSdk", message: messages.field }] } };
}

/** Pretty-printed with two spaces, as the docs show and copy it. */
export const exampleJson = (value: unknown) => JSON.stringify(value, null, 2);

/** Closed lists the docs show as value chips. */
export const EXAMPLE_VALUE_LISTS = { status: DEADLINE_STATUSES, formFactor: FORM_FACTORS } as const;
