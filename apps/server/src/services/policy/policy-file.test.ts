// The rule file: the one way the rule table changes.
import { db, listingExtension, listingTarget, playListing, policyRule, type PolicyRuleEntry, reminderLog } from "@sdkdue/db";
import { asc, ne } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../test/db";
import { authedCaller } from "../../../test/trpc-caller";
import { applyPolicyRules, bundledPolicyRules, describeChange, parsePolicyRules, planPolicyRules, PolicyFileError } from "./policy-file";
import { previewPolicyChanges } from "./policy-preview";
import { ensurePolicyRules } from "./policy-seed";
import { currentRules } from "./policy-service";

useCleanDatabase();

const entry = (overrides: Partial<PolicyRuleEntry> = {}): PolicyRuleEntry => ({
	cycle: "2030", formFactor: "phone_tablet", state: "published", newUpdateMinApi: 41, existingMinApi: 40, effectiveDate: "2030-03-01", extensionUntil: "2030-06-01", sourceUrl: "https://example.com/policy", checkedAt: "2030-01-01", note: null, ...overrides,
});
const provisional = (overrides: Partial<PolicyRuleEntry> = {}) => entry({ state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, extensionUntil: null, ...overrides });
const versions = async () => (await db.select().from(policyRule).orderBy(asc(policyRule.formFactor), asc(policyRule.version))).map((row) => [row.formFactor, row.version, row.state, row.newUpdateMinApi]);
const kinds = (changes: Awaited<ReturnType<typeof applyPolicyRules>>) => changes.map((change) => change.kind);

describe("the rule file of this build", () => {
	it("is valid and holds one published rule per form factor, each with its source and check date", () => {
		const rules = bundledPolicyRules();
		expect(rules.map((rule) => rule.formFactor).sort()).toEqual(["android_tv", "automotive", "phone_tablet", "wear_os", "xr"]);
		for (const rule of rules) expect(rule).toMatchObject({ state: "published", sourceUrl: expect.stringMatching(/^https:\/\/support\.google\.com\//), checkedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
		expect(rules.find((rule) => rule.formFactor === "android_tv")!.note).toContain("disagree");
	});
});

describe("parsePolicyRules", () => {
	const message = (text: string) => {
		try {
			parsePolicyRules(text);
		} catch (error) {
			expect(error).toBeInstanceOf(PolicyFileError);
			return (error as Error).message;
		}
		throw new Error("accepted");
	};

	it("names the rule and the field of every problem", () => {
		expect(message("{oops")).toBe("The file is not valid JSON.");
		expect(message("{}")).toMatch(/^File: /);
		expect(message("[]")).toMatch(/^File: /);
		expect(message("[null]")).toMatch(/^File: /);
		const text = message(JSON.stringify([entry(), entry({ formFactor: "xr", existingMinApi: 42 }), entry()]));
		expect(text.split("\n")).toEqual([
			"Rule 2 (2030 xr), existingMinApi: The level for existing apps cannot be higher than the level for updates.",
			"Rule 3 (2030 phone_tablet): Another rule of the file already covers this cycle, form factor and date.",
		]);
	});
});

describe("ensurePolicyRules", () => {
	it("adds the file's rules once, also when three servers start together", async () => {
		const file = bundledPolicyRules();
		const added = await Promise.all([ensurePolicyRules(db), ensurePolicyRules(db), ensurePolicyRules(db)]);
		expect(added.reduce((sum, value) => sum + value, 0)).toBe(file.length);
		expect(await ensurePolicyRules(db)).toBe(0);
		expect(planPolicyRules(await currentRules(), file)).toEqual([]);
		for (const row of await db.select().from(policyRule)) expect(row).toMatchObject({ version: 1, createdBy: null });
	});

	it("adds only what the table never held, and never edits or revives a rule", async () => {
		const file = [entry(), entry({ effectiveDate: "2030-09-01" }), entry({ formFactor: "xr" }), entry({ formFactor: "wear_os" })];
		await createTestPolicyRule({ cycle: "2030", formFactor: "xr", state: "retired" });
		await createTestPolicyRule({ cycle: "2030", formFactor: "wear_os", newUpdateMinApi: 39 });
		expect(await ensurePolicyRules(db, file)).toBe(2);
		expect(await versions()).toEqual([["phone_tablet", 1, "published", 41], ["phone_tablet", 2, "published", 41], ["wear_os", 1, "published", 39], ["xr", 1, "retired", 36]]);
	});
});

describe("applyPolicyRules", () => {
	it("versions an edit, keeps the history and changes nothing the second time", async () => {
		expect(kinds(await applyPolicyRules([entry()]))).toEqual(["create"]);
		const [first] = await currentRules();
		const edited = [entry({ newUpdateMinApi: 42, checkedAt: "2030-02-01" })];
		const [change] = await applyPolicyRules(edited);
		expect(describeChange(change!)).toBe("change  2030 phone_tablet (version 1): newUpdateMinApi 41 -> 42, checkedAt 2030-01-01 -> 2030-02-01");
		expect(await versions()).toEqual([["phone_tablet", 1, "retired", 41], ["phone_tablet", 2, "published", 42]]);
		expect((await currentRules())[0]!.policyRuleId).not.toBe(first!.policyRuleId);
		expect(await applyPolicyRules(edited)).toEqual([]);
		expect(await db.$count(policyRule)).toBe(2);
	});

	it("retires a rule that left the file with a closing version, and can bring it back", async () => {
		await applyPolicyRules([entry(), entry({ formFactor: "xr" })]);
		const [change] = await applyPolicyRules([entry()]);
		expect(describeChange(change!)).toBe("retire  2030 xr (version 1)");
		expect(await versions()).toEqual([["phone_tablet", 1, "published", 41], ["xr", 1, "retired", 41], ["xr", 2, "retired", 41]]);
		expect(await ensurePolicyRules(db, [entry(), entry({ formFactor: "xr" })])).toBe(0);
		const [back] = await applyPolicyRules([entry(), entry({ formFactor: "xr" })]);
		expect(describeChange(back!)).toMatch(/^add {5}2030 xr: state published, newUpdateMinApi 41, .*note none$/);
		expect((await versions()).at(-1)).toEqual(["xr", 3, "published", 41]);
	});

	it("publishes a provisional rule, moves a date and keeps two dates of one cycle apart", async () => {
		await applyPolicyRules([provisional()]);
		expect(kinds(await applyPolicyRules([entry()]))).toEqual(["update"]);
		const second = entry({ effectiveDate: "2030-09-01", extensionUntil: null });
		expect(kinds(await applyPolicyRules([entry(), second]))).toEqual(["create"]);
		// Only the second rule's date moves: the first keeps its row.
		expect(kinds(await applyPolicyRules([{ ...second, effectiveDate: "2030-10-01" }, entry()]))).toEqual(["update"]);
		expect((await currentRules()).map((row) => row.effectiveDate).sort()).toEqual(["2030-03-01", "2030-10-01"]);
	});

	it("lets two runs at once follow each other: one version each change, no error", async () => {
		await applyPolicyRules([entry()]);
		const edited = [entry({ newUpdateMinApi: 42 }), entry({ formFactor: "xr" })];
		const results = await Promise.all([applyPolicyRules(edited), applyPolicyRules(edited), applyPolicyRules(edited)]);
		expect(results.map((changes) => changes.length).sort()).toEqual([0, 0, 2]);
		expect(await versions()).toEqual([["phone_tablet", 1, "retired", 41], ["phone_tablet", 2, "published", 42], ["xr", 1, "published", 41]]);
	});

	it("writes nothing when a row is refused", async () => {
		await applyPolicyRules([entry()]);
		const broken = { ...entry({ formFactor: "xr" }), sourceUrl: null } as unknown as PolicyRuleEntry;
		await expect(applyPolicyRules([entry({ newUpdateMinApi: 42 }), broken])).rejects.toThrow();
		expect(await versions()).toEqual([["phone_tablet", 1, "published", 41]]);
	});

	it("keeps a running extension valid and sends nothing", async () => {
		const passed = entry({ cycle: "2026", newUpdateMinApi: 36, existingMinApi: 35, effectiveDate: "2026-01-01", extensionUntil: null });
		await applyPolicyRules([passed]);
		const caller = authedCaller(await createTestUser());
		const { listingId } = await caller.listing.create({ packageName: "com.example.late", title: "Late", targets: [{ formFactor: "phone_tablet", targetSdk: 30 }] });
		const { listingTargetId } = (await caller.listing.one({ listingId })).targets[0]!;
		await caller.listing.extension.add({ listingTargetId, policyRuleId: (await currentRules())[0]!.policyRuleId, state: "approved", approvedUntil: "2090-01-01", confirmed: true });
		await applyPolicyRules([{ ...passed, note: "Checked again" }]);
		expect(await caller.listing.one({ listingId })).toMatchObject({ status: "extended", headline: { ruleId: (await currentRules())[0]!.policyRuleId, ruleVersion: 2 } });
		expect(await db.$count(reminderLog)).toBe(0);
	});
});

describe("previewPolicyChanges", () => {
	async function target(userId: string, targetSdk: number | null, options: { archived?: boolean; formFactor?: "phone_tablet" | "wear_os"; exempt?: boolean } = {}) {
		const [listing] = await db
			.insert(playListing)
			.values({ userId, packageName: `com.example.${Math.random().toString(36).slice(2)}`, title: "App", archivedAt: options.archived ? "2026-01-01T00:00:00.000Z" : null, exempt: options.exempt ?? false, exemptConfirmedBy: options.exempt ? "x@sdkdue.test" : null, exemptConfirmedAt: options.exempt ? "2026-01-01T00:00:00.000Z" : null })
			.returning();
		const [row] = await db.insert(listingTarget).values({ userId, listingId: listing!.listingId, formFactor: options.formFactor ?? "phone_tablet", targetSdk }).returning();
		return row!;
	}
	const preview = async (file: PolicyRuleEntry[], options?: Parameters<typeof previewPolicyChanges>[2]) => {
		const current = await currentRules();
		return previewPolicyChanges(current, planPolicyRules(current, file), options);
	};

	it("counts status changes per target across accounts, each on its own day, and writes nothing", async () => {
		// 00:30 UTC on 1 March: still February in UTC-10, already 1 March in UTC+14.
		const now = new Date("2030-03-01T00:30:00.000Z");
		await applyPolicyRules([entry({ extensionUntil: null })]);
		const [current] = await currentRules();
		const honolulu = await createTestUser({ timezone: "Pacific/Honolulu" });
		const kiritimati = await createTestUser({ timezone: "Pacific/Kiritimati" });
		await target(honolulu.id, 39); // due (date ahead) -> due
		await target(kiritimati.id, 39); // overdue (date reached) -> due
		await target(kiritimati.id, 40); // update_blocked -> due
		await target(kiritimati.id, 41); // compliant -> compliant
		await target(kiritimati.id, 30, { archived: true }); // archived: not counted
		await target(kiritimati.id, 30, { formFactor: "wear_os" }); // other form factor: not read
		await target(honolulu.id, 30, { exempt: true }); // exempt -> exempt
		const extended = await target(kiritimati.id, 30); // extended -> due (the approval is for this cycle)
		await db.insert(listingExtension).values({ userId: kiritimati.id, listingTargetId: extended.listingTargetId, policyRuleId: current!.policyRuleId, state: "approved", approvedUntil: "2030-06-01", confirmedBy: "x@sdkdue.test", confirmedAt: "2030-01-01T00:00:00.000Z" });

		const moved = [entry({ extensionUntil: null, effectiveDate: "2030-04-01" })];
		const answer = await preview(moved, { now });
		expect(answer).toEqual({
			targets: 6,
			changed: 3,
			// Equal counts follow the order of the statuses.
			transitions: [
				{ from: "overdue", to: "due", count: 1 },
				{ from: "extended", to: "due", count: 1 },
				{ from: "update_blocked", to: "due", count: 1 },
			],
		});
		// Keyset batches give the same answer as one batch.
		expect(await preview(moved, { now, batchSize: 2 })).toEqual(answer);

		// Without the only phone rule nothing is left to measure against; the other form factor gains a rule.
		const swapped = await preview([entry({ formFactor: "wear_os" })], { now });
		expect(swapped).toMatchObject({ targets: 7, changed: 6 });
		expect(swapped.transitions.filter((item) => item.to === "unverified").reduce((sum, item) => sum + item.count, 0)).toBe(5);

		// A new, stricter rule ahead.
		const next = entry({ cycle: "2031", newUpdateMinApi: 42, existingMinApi: 41, effectiveDate: "2031-03-01", extensionUntil: null });
		expect((await preview([entry({ extensionUntil: null }), next], { now })).transitions).toEqual([{ from: "compliant", to: "due", count: 1 }]);

		expect(await preview([entry({ extensionUntil: null })], { now })).toEqual({ targets: 0, changed: 0, transitions: [] });
		expect(await db.$count(policyRule, ne(policyRule.state, "retired"))).toBe(1);
		expect(await db.$count(policyRule)).toBe(1);
	});

	it("names no account, listing or package", async () => {
		const owner = await createTestUser({ name: "Secret Owner" });
		await target(owner.id, 30);
		expect(JSON.stringify(await preview([entry()]))).not.toMatch(/secret|com\.example|user_/i);
	});
});
