import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { checkApp } from "@/lib/public-rules/check";
import { SNAPSHOT_RULES, type PublicRule } from "@/lib/public-rules";
import { buildSampleRows, RegisterSample, SAMPLE_SEEDS } from "./register-sample";

vi.mock("react-i18next", () => reactI18nextMock());

const TODAY = "2026-12-13";

/** A rule set unlike any real one, so a passing test cannot come from numbers written into the sample. */
const FED: PublicRule[] = (["phone_tablet", "wear_os", "android_tv", "automotive", "xr"] as const).map((formFactor) => ({
	cycle: "2030",
	formFactor,
	newUpdateMinApi: 60,
	existingMinApi: 58,
	effectiveDate: "2030-08-31",
	extensionUntil: null,
	state: "published",
	sourceUrl: "https://developer.android.com/google/play/requirements/target-sdk",
	checkedAt: "2030-01-02",
	note: null,
}));

describe("register sample", () => {
	it("holds only fictional listings", () => {
		for (const seed of SAMPLE_SEEDS) expect(seed.packageName).toMatch(/^com\.example\./);
	});

	it.each([["the snapshot", SNAPSHOT_RULES], ["fed rules", FED]] as const)("takes every status, level and date from checkApp on %s", (_name, rules) => {
		const rows = buildSampleRows(rules, TODAY);
		expect(rows.length).toBeGreaterThanOrEqual(3);
		for (const row of rows) expect(row.result).toEqual(checkApp({ formFactor: row.formFactor, targetSdk: row.targetSdk }, rules, TODAY));
	});

	it("places each target against the rule it is fed", () => {
		const rows = buildSampleRows(FED, TODAY);
		expect(rows.map((row) => row.targetSdk)).toEqual([58, 57, 57, null, 58]);
		// The fed rule takes effect later: nothing is overdue yet, the low targets are due.
		expect(rows.map((row) => row.result.status)).toEqual(["due", "due", "due", "unverified", "due"]);
		expect(rows[1]!.result.governingDate).toBe("2030-08-31");
	});

	it("shows a spread of statuses under the rule in force", () => {
		const statuses = new Set(buildSampleRows(SNAPSHOT_RULES, TODAY).map((row) => row.result.status));
		for (const status of ["overdue", "update_blocked", "unverified"]) expect(statuses.has(status as never)).toBe(true);
	});

	// The register lists what is not compliant, and so does its sample.
	const EQUAL: PublicRule[] = FED.map((rule) => ({ ...rule, effectiveDate: "2020-01-01", existingMinApi: rule.newUpdateMinApi }));
	it.each([["the snapshot", SNAPSHOT_RULES], ["fed rules", FED], ["a rule with two equal levels", EQUAL]] as const)("holds no compliant row and stays a useful sample on %s", (_name, rules) => {
		const rows = buildSampleRows(rules, TODAY);
		expect(rows.some((row) => row.result.status === "compliant")).toBe(false);
		expect(rows.length).toBeGreaterThanOrEqual(3);
		expect(new Set(rows.map((row) => row.client)).size).toBeGreaterThan(1);
		expect(new Set(rows.map((row) => row.formFactor)).size).toBeGreaterThan(1);
		expect(new Set(rows.map((row) => row.result.status)).size).toBeGreaterThan(1);
	});

	it("has no seed placed to meet the rule", () => {
		expect(SAMPLE_SEEDS.some((seed) => (seed.placement as string) === "meets")).toBe(false);
	});

	it("invents nothing without a published rule", () => {
		const rows = buildSampleRows([], TODAY);
		expect(rows.every((row) => row.targetSdk === null && row.result.status === "unverified" && row.result.newUpdateMinApi === null)).toBe(true);
	});

	it("renders the engine's answers in a labelled, read-only ledger table", () => {
		render(<RegisterSample rules={FED} today={TODAY} />);
		expect(screen.getByText("landing:sample.badge")).toBeInTheDocument();
		const table = screen.getByRole("table");
		expect(table).toHaveClass("ledger-table");
		expect(screen.getByRole("region", { name: "landing:sample.caption" })).toHaveAttribute("tabindex", "0");
		const rows = within(table).getAllByRole("row").slice(1);
		const expected = buildSampleRows(FED, TODAY);
		expect(rows).toHaveLength(expected.length);
		rows.forEach((row, index) => {
			expect(row).toHaveTextContent(expected[index]!.packageName);
			expect(row.querySelector("[data-status]")).toHaveAttribute("data-status", expected[index]!.result.status);
		});
		expect(rows[0]).toHaveTextContent("58");
		expect(rows[3]).toHaveTextContent("common:deadline.unknownTarget");
		expect(document.querySelectorAll("input, button, select, textarea")).toHaveLength(0);
	});
});
