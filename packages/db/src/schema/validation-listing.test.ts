import { describe, expect, it } from "vitest";
import {
	apiAddEvidence,
	apiAddExtension,
	apiBulkListings,
	apiCreateDeveloperAccount,
	apiUpdateDeveloperAccount,
	apiCreateListing,
	apiListListings,
	apiRestListingsQuery,
	apiRestTargetBody,
	apiUpdateListing,
	apiUpdateReminderPlan,
	httpsUrlSchema,
	isoDateSchema,
	packageNameSchema,
} from "./validation-listing";
import { PLAY_DEVELOPER_ID_MAX } from "./listing-constants";

const base = { packageName: "com.example.app", title: "Example" };

describe("listing contracts", () => {
	it("takes a Play developer ID of digits only, at most PLAY_DEVELOPER_ID_MAX, or none", () => {
		const max = "9".repeat(PLAY_DEVELOPER_ID_MAX);
		expect(apiCreateDeveloperAccount.parse({ label: "A", playDeveloperId: ` ${max} ` }).playDeveloperId).toBe(max);
		expect(apiCreateDeveloperAccount.parse({ label: "A", playDeveloperId: "" }).playDeveloperId).toBeNull();
		expect(apiCreateDeveloperAccount.parse({ label: "A", playDeveloperId: null }).playDeveloperId).toBeNull();
		for (const bad of [`${max}9`, "dev-1", "1 2", "١٢", "+12", "1.2"]) {
			const result = apiUpdateDeveloperAccount.safeParse({ developerAccountId: "a1", playDeveloperId: bad });
			expect(result.success, bad).toBe(false);
			if (!result.success) expect(result.error.issues[0]!.message).toBe("validation.playDeveloperId");
		}
	});

	it("follows the Android application-id grammar", () => {
		for (const value of ["com.example.app", "a.b", "com.Example_1.app2", " com.example.app "]) expect(packageNameSchema.safeParse(value).success, value).toBe(true);
		for (const value of ["", "app", "com.", ".com.app", "com..app", "com.1app", "com.ex-ample.app", "com.example.app/../x", "com.exämple.app", `com.${"a".repeat(200)}`]) expect(packageNameSchema.safeParse(value).success, value).toBe(false);
	});

	it("accepts only real calendar dates", () => {
		for (const value of ["2026-08-31", "2028-02-29"]) expect(isoDateSchema.safeParse(value).success, value).toBe(true);
		for (const value of ["2026-02-29", "2026-13-01", "2026-8-1", "1999-01-01", "2007-12-31", "2026-08-31T00:00:00Z", ""]) expect(isoDateSchema.safeParse(value).success, value).toBe(false);
	});

	it("accepts only https links without credentials", () => {
		expect(httpsUrlSchema.parse(" https://github.com/acme/app/pull/1 ")).toBe("https://github.com/acme/app/pull/1");
		for (const value of ["http://example.com", "javascript:alert(1)", "https://user:pass@example.com", "//example.com", "https:example.com", `https://example.com/${"a".repeat(2050)}`]) expect(httpsUrlSchema.safeParse(value).success, value).toBe(false);
	});

	it("clears empty optional text, normalises the email and refuses control characters", () => {
		expect(apiCreateListing.parse({ ...base, clientName: "  ", ownerEmail: "", note: "line 1\nline 2" })).toMatchObject({ clientName: null, ownerEmail: null, note: "line 1\nline 2", targets: [] });
		expect(apiCreateListing.parse({ ...base, ownerEmail: " Owner@Example.com " }).ownerEmail).toBe("owner@example.com");
		for (const extra of [{ title: " " }, { title: "a\nb" }, { clientName: "a\u0000" }, { note: "a\u0000" }, { ownerEmail: "nope" }, { userId: "x" }, { exemptConfirmedBy: "me" }]) expect(apiCreateListing.safeParse({ ...base, ...extra }).success).toBe(false);
	});

	it("bounds the targets", () => {
		const target = (extra = {}) => ({ ...base, targets: [{ formFactor: "phone_tablet", ...extra }] });
		expect(apiCreateListing.safeParse(target({ targetSdk: 36, versionCode: 1, bundleDate: "2026-08-01" })).success).toBe(true);
		for (const extra of [{ targetSdk: 0 }, { targetSdk: 350 }, { targetSdk: 35.5 }, { targetSdk: "36" }, { versionCode: 2_100_000_001 }, { source: "api" }]) expect(apiCreateListing.safeParse(target(extra)).success).toBe(false);
		expect(apiCreateListing.safeParse({ ...base, targets: [{ formFactor: "xr" }, { formFactor: "xr" }] }).success).toBe(false);
		expect(apiCreateListing.safeParse({ ...base, targets: [{ formFactor: "watch" }] }).success).toBe(false);
	});

	it("leaves fields out of an update untouched", () => {
		expect(apiUpdateListing.parse({ listingId: "l" })).toEqual({ listingId: "l" });
	});

	it("needs an end date for an approval and a link or a note for evidence", () => {
		const extension = { listingTargetId: "t", policyRuleId: "r" };
		expect(apiAddExtension.parse({ ...extension, state: "requested" }).confirmed).toBeUndefined();
		expect(apiAddExtension.safeParse({ ...extension, state: "approved" }).success).toBe(false);
		expect(apiAddExtension.safeParse({ ...extension, state: "approved", approvedUntil: "2026-11-01" }).success).toBe(true);
		expect(apiAddEvidence.safeParse({ listingId: "l", kind: "other" }).success).toBe(false);
		expect(apiAddEvidence.safeParse({ listingId: "l", kind: "other", note: " " }).success).toBe(false);
		expect(apiAddEvidence.safeParse({ listingId: "l", kind: "other", note: "Tested" }).success).toBe(true);
		expect(apiAddEvidence.safeParse({ listingId: "l", kind: "build", url: "https://ci.example.com/1" }).success).toBe(true);
	});

	it("applies list defaults, caps pages and de-duplicates bulk ids", () => {
		expect(apiListListings.parse({})).toEqual({ archived: false, sort: "status", direction: "asc", limit: 50, offset: 0 });
		expect(apiListListings.safeParse({ limit: 101 }).success).toBe(false);
		expect(apiBulkListings.parse({ listingIds: ["a", "a", "b"] }).listingIds).toEqual(["a", "b"]);
		expect(apiBulkListings.safeParse({ listingIds: [] }).success).toBe(false);
	});

	it("parses REST input strictly", () => {
		expect(apiRestListingsQuery.parse({})).toEqual({ limit: 50, offset: 0 });
		expect(apiRestListingsQuery.parse({ limit: "10", offset: "5" })).toEqual({ limit: 10, offset: 5 });
		for (const query of [{ limit: "0" }, { limit: "x" }, { limit: ["1", "2"] }, { page: "1" }, { status: "late" }]) expect(apiRestListingsQuery.safeParse(query).success).toBe(false);
		expect(apiRestTargetBody.safeParse({ targetSdk: 36 }).success).toBe(true);
		for (const body of [{}, { targetSdk: null }, { targetSdk: 36, formFactor: "xr" }, null]) expect(apiRestTargetBody.safeParse(body).success).toBe(false);
	});

	it("sorts reminder stages and refuses repeated, zero, fractional or too many", () => {
		expect(apiUpdateReminderPlan.parse({ stagesDays: [1, 30, 7] }).stagesDays).toEqual([30, 7, 1]);
		for (const stagesDays of [[], [7, 7], [0], [-1], [1.5], [366], Array.from({ length: 11 }, (_, i) => i + 1)]) expect(apiUpdateReminderPlan.safeParse({ stagesDays }).success).toBe(false);
		for (const overdueEveryDays of [0, 1, 7, 30]) expect(apiUpdateReminderPlan.parse({ overdueEveryDays }).overdueEveryDays).toBe(overdueEveryDays);
		for (const overdueEveryDays of [-1, 31, 2.5, "7", null]) expect(apiUpdateReminderPlan.safeParse({ overdueEveryDays }).success).toBe(false);
	});
});
