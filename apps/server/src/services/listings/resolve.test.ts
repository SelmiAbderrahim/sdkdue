import { describe, expect, it } from "vitest";
import { type ListingValues, NEW_LISTING, resolveExtension, resolveListing } from "./resolve";

const base: ListingValues = { packageName: "com.example.app", title: "App", ...NEW_LISTING };
const at = (current: ListingValues, input: Parameters<typeof resolveListing>[1], now = "t1", by = "me") => resolveListing(current, input, by, now);

describe("resolveListing", () => {
	it("keeps what is left out and clears what is null", () => {
		expect(at({ ...base, clientName: "Acme", note: "n" }, { note: null })).toEqual({ ...base, clientName: "Acme" });
	});

	it("stamps an exemption only when it is confirmed, once", () => {
		const claimed = at(base, { exempt: true, exemptReason: "Private" });
		expect(claimed).toMatchObject({ exempt: true, exemptConfirmedBy: null, exemptConfirmedAt: null });
		const confirmed = at(claimed, { exemptConfirmed: true }, "t2");
		expect(confirmed).toMatchObject({ exemptConfirmedBy: "me", exemptConfirmedAt: "t2" });
		expect(at(confirmed, { exemptConfirmed: true }, "t3", "other")).toEqual(confirmed);
		expect(at(confirmed, { title: "New" }, "t3")).toMatchObject({ exemptConfirmedAt: "t2" });
	});

	it("drops the confirmation when the claim changes or is withdrawn", () => {
		const confirmed = at(base, { exempt: true, exemptReason: "Private", exemptConfirmed: true });
		expect(at(confirmed, { exemptReason: "Other" })).toMatchObject({ exempt: true, exemptConfirmedBy: null, exemptConfirmedAt: null });
		expect(at(confirmed, { exemptReason: "Other", exemptConfirmed: true }, "t9")).toMatchObject({ exemptConfirmedAt: "t9" });
		expect(at(confirmed, { exemptConfirmed: false })).toMatchObject({ exempt: true, exemptConfirmedAt: null });
		expect(at(confirmed, { exempt: false })).toEqual(base);
		expect(at(base, { exemptConfirmed: true })).toEqual(base);
	});

	it("records who answered the policy-warning question and when", () => {
		const seen = at(base, { policyWarningSeen: true });
		expect(seen).toMatchObject({ policyWarningSeen: true, policyWarningConfirmedBy: "me", policyWarningConfirmedAt: "t1" });
		expect(at(seen, { policyWarningSeen: true }, "t2")).toEqual(seen);
		expect(at(seen, { policyWarningSeen: false }, "t2")).toMatchObject({ policyWarningSeen: false, policyWarningConfirmedAt: "t2" });
		expect(at(seen, { policyWarningSeen: null })).toEqual(base);
	});
});

describe("resolveExtension", () => {
	const approved = resolveExtension(null, { policyRuleId: "r", state: "approved", approvedUntil: "2026-11-01", confirmed: true }, "me", "t1");
	const edit = (input: Partial<Parameters<typeof resolveExtension>[1]>) => resolveExtension(approved, { policyRuleId: "r", state: "approved", approvedUntil: "2026-11-01", ...input }, "me", "t2");
	it("confirms, keeps and drops the confirmation like an exemption", () => {
		expect(approved).toMatchObject({ confirmedBy: "me", confirmedAt: "t1", note: null });
		expect(edit({ note: "From Play Console" })).toMatchObject({ confirmedAt: "t1", note: "From Play Console" });
		expect(edit({ approvedUntil: "2026-12-01" })).toMatchObject({ confirmedAt: null });
		expect(edit({ confirmed: false })).toMatchObject({ confirmedAt: null });
		expect(edit({ policyRuleId: "r2" })).toMatchObject({ confirmedAt: null });
	});
	it("gives an end date to approvals only", () => {
		expect(edit({ state: "denied" })).toMatchObject({ state: "denied", approvedUntil: null, confirmedAt: null });
	});
});
