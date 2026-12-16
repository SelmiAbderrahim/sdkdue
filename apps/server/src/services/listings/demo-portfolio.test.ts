import { describe, expect, it } from "vitest";
import { db } from "@sdkdue/db";
import { createTestUser, useCleanDatabase } from "../../../test/db";
import { ensurePolicyRules } from "../policy/policy-seed";
import { seedDemoPortfolio } from "./demo-portfolio";
import { loadPortfolio } from "./portfolio";
import { buildRegister } from "./register";

useCleanDatabase();

describe("seedDemoPortfolio", () => {
	it("adds six listings with every status the published rules allow, once", async () => {
		const owner = await createTestUser();
		const actor = { userId: owner.id, type: "user" as const, label: owner.email };
		await expect(seedDemoPortfolio(actor)).rejects.toThrow(/policy rules/);
		await ensurePolicyRules(db);
		expect(await seedDemoPortfolio(actor)).toBe(6);
		expect(await seedDemoPortfolio(actor)).toBe(0);
		const { listings, rules, today } = await loadPortfolio(owner.id);
		// A running extension exists only while Google's extension window is still open.
		const phone = rules.find((rule) => rule.formFactor === "phone_tablet" && rule.state === "published")!;
		const open = phone.extensionUntil === null || phone.extensionUntil > today;
		expect(listings.map((listing) => listing.status).sort()).toEqual(["compliant", "exempt", open ? "extended" : "overdue", "overdue", "unverified", "update_blocked"].sort());
		expect(listings.every((listing) => listing.targets.every((target) => target.deadline.reason !== "extension_out_of_range"))).toBe(true);
	});

	it("fills the register: exceptions as rows, compliant targets as a count", async () => {
		const owner = await createTestUser();
		await ensurePolicyRules(db);
		await seedDemoPortfolio({ userId: owner.id, type: "user", label: owner.email });
		const register = await buildRegister(owner.id);
		expect(register.compliantCount).toBe(3);
		expect(register.rows).toHaveLength(5);
		expect(register.ruleSet).toHaveLength(5);
		const row = (title: string) => register.rows.find((item) => item.title === title);
		expect(row("City Parking")).toMatchObject({ client: "City Services", owner: "Alex Example", formFactor: "phone_tablet", targetSdk: 34, requiredSdk: 36, existingMinSdk: 35, status: "overdue", reason: "extension_ended", governingDate: "2026-11-01", extension: { state: "approved", approvedUntil: "2026-11-01", confirmed: true }, rule: { cycle: "2026", version: 1 } });
		expect(row("Ledger Notes")).toMatchObject({ status: "update_blocked", evidence: { kind: "pull_request" }, extension: null });
		expect((await buildRegister(owner.id, { client: "harbor group" })).rows.map((item) => item.title).sort()).toEqual(["Grocery Go", "Ledger Notes"]);
		expect((await buildRegister(owner.id, { status: "exempt" })).rows.map((item) => item.title)).toEqual(["Field Ops"]);
		expect((await buildRegister(owner.id, { formFactor: "android_tv" })).rows.map((item) => item.title)).toEqual(["Museum TV"]);
	});

	it("lists a listing without any form factor as an exception", async () => {
		const owner = await createTestUser();
		const { createListing } = await import("./listing-service");
		const { getTranslator } = await import("../../lib/i18n");
		await createListing({ userId: owner.id, type: "user", label: owner.email }, { packageName: "com.example.bare", title: "Bare", targets: [] }, getTranslator("en"));
		expect((await buildRegister(owner.id)).rows).toMatchObject([{ title: "Bare", formFactor: null, status: "unverified", reason: "no_target", rule: null }]);
	});
});
