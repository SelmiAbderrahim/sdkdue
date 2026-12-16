import { describe, expect, it, vi } from "vitest";
import { db, developerAccount, listingEvent, listingExtension, listingTarget, playListing, user } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { isPlayDeveloperId, PLAY_DEVELOPER_ID_MAX } from "@sdkdue/db/listing-constants";
import { createCountingDb } from "../../../../test/counting-db";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller } from "../../../../test/trpc-caller";
import { ACCOUNT_CAPS } from "../../../lib/account-caps";
import * as accountWrites from "../../../services/listings/account";
import { loadPortfolio } from "../../../services/listings/portfolio";

useCleanDatabase();

const pkg = (n: number | string) => `com.example.app${n}`;
type Caller = ReturnType<typeof authedCaller>;
const add = (caller: Caller, n: number | string, extra: object = {}) => caller.listing.create({ packageName: pkg(n), title: `App ${n}`, ...extra });
const phone = (targetSdk: number | null, extra: object = {}) => ({ targets: [{ formFactor: "phone_tablet" as const, targetSdk, ...extra }] });
const events = async (listingId: string) => (await db.select().from(listingEvent).where(eq(listingEvent.listingId, listingId)).orderBy(listingEvent.at)).map((row) => ({ type: row.type, actor: row.actor, before: row.before, after: row.after }));

async function account() {
	const owner = await createTestUser();
	return { owner, caller: authedCaller({ id: owner.id, email: owner.email }) };
}

describe("listing create, read and update", () => {
	it("creates a listing with its targets, computes the status and writes the trail", async () => {
		const rule = await createTestPolicyRule();
		const { caller, owner } = await account();
		const { listingId } = await add(caller, 1, { clientName: "Acme", exempt: false, ...phone(34, { versionCode: 7, bundleDate: "2026-06-01" }) });
		const listing = await caller.listing.one({ listingId });
		expect(listing).toMatchObject({
			packageName: pkg(1), clientName: "Acme", status: "overdue", reason: "below_existing_minimum", evidence: [],
			headline: { formFactor: "phone_tablet", ruleId: rule.policyRuleId, ruleVersion: 1, governingDate: "2026-08-31" },
			targets: [{ formFactor: "phone_tablet", targetSdk: 34, versionCode: 7, source: "manual", deadline: { status: "overdue" } }],
		});
		expect(JSON.stringify(listing)).not.toContain(owner.id);
		expect(await events(listingId)).toEqual([
			{ type: "listing_created", actor: "user", before: null, after: { packageName: pkg(1), title: "App 1", clientName: "Acme", exempt: false } },
			{ type: "target_added", actor: "user", before: null, after: { formFactor: "phone_tablet", source: "manual", targetSdk: 34, versionCode: 7, bundleDate: "2026-06-01" } },
		]);
	});

	// Part 7 (do not break): an edit is followed by a fresh status on every read, never a stored one.
	it("recomputes the status after an edit of the listing or its target", async () => {
		await createTestPolicyRule();
		const { caller } = await account();
		const { listingId } = await add(caller, 1, phone(34));
		expect((await caller.listing.one({ listingId })).status).toBe("overdue");
		await caller.listing.target.upsert({ listingId, formFactor: "phone_tablet", targetSdk: 35 });
		expect((await caller.listing.one({ listingId })).status).toBe("update_blocked");
		await caller.listing.target.upsert({ listingId, formFactor: "phone_tablet", targetSdk: 36 });
		expect((await caller.listing.one({ listingId })).status).toBe("compliant");
		expect((await caller.listing.list({})).items.find((item) => item.listingId === listingId)?.status).toBe("compliant");
	});

	it("stores only the changed fields in the trail and nothing for a no-op", async () => {
		const { caller, owner } = await account();
		const { listingId } = await add(caller, 1, { clientName: "Acme" });
		expect(await caller.listing.update({ listingId, title: "App 1", clientName: " Acme " })).toEqual({ changed: false });
		expect(await caller.listing.update({ listingId, title: "Renamed", clientName: "" })).toEqual({ changed: true });
		expect(await caller.listing.update({ listingId, exempt: true, exemptReason: "Private", exemptConfirmed: true })).toEqual({ changed: true });
		expect(await caller.listing.update({ listingId, exempt: true, exemptConfirmed: true })).toEqual({ changed: false });
		const [, renamed, exempted, ...rest] = await events(listingId);
		expect(renamed).toEqual({ type: "listing_updated", actor: "user", before: { title: "App 1", clientName: "Acme" }, after: { title: "Renamed", clientName: null } });
		expect(exempted!.after).toMatchObject({ exempt: true, exemptReason: "Private", exemptConfirmedBy: owner.email });
		expect(rest).toEqual([]);
		expect((await caller.listing.one({ listingId })).status).toBe("exempt");
	});

	it("keeps package names unique per account and says when the holder is archived", async () => {
		const { caller } = await account();
		const { caller: other } = await account();
		const { listingId } = await add(caller, 1);
		const second = await add(caller, 2);
		await expect(add(caller, 1)).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("already") });
		await expect(caller.listing.update({ listingId: second.listingId, packageName: pkg(1) })).rejects.toMatchObject({ code: "CONFLICT" });
		await caller.listing.archive({ listingId });
		await expect(add(caller, 1)).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("archived") });
		await expect(add(other, 1)).resolves.toBeDefined();
	});

	it("localizes errors", async () => {
		const owner = await createTestUser();
		await expect(authedCaller({ id: owner.id, language: "fr" }).listing.one({ listingId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND", message: "Fiche introuvable" });
	});

	it("computes the day in the account's time zone", async () => {
		await createTestPolicyRule();
		const tokyo = await createTestUser({ timezone: "Asia/Tokyo" });
		const newYork = await createTestUser({ timezone: "America/New_York" });
		const now = new Date("2026-08-30T23:30:00Z");
		for (const [owner, today, status] of [[tokyo, "2026-08-31", "overdue"], [newYork, "2026-08-30", "due"]] as const) {
			await add(authedCaller(owner), 1, phone(34));
			const portfolio = await loadPortfolio(owner.id, {}, { now });
			expect([portfolio.today, portfolio.listings[0]!.status]).toEqual([today, status]);
		}
	});
});

describe("listing.list", () => {
	it("filters, counts, sorts and pages", async () => {
		await createTestPolicyRule();
		await createTestPolicyRule({ formFactor: "wear_os", newUpdateMinApi: 35, existingMinApi: 34 });
		const { caller } = await account();
		const { developerAccountId } = await caller.developerAccount.create({ label: "Main" });
		await add(caller, "a", { title: "Zeta", clientName: "Acme", developerAccountId, ...phone(36) });
		await add(caller, "b", { title: "Beta", clientName: "Acme", ownerName: "Sam", ...phone(34) });
		await add(caller, "c", { title: "Alpha", clientName: "Other", targets: [{ formFactor: "phone_tablet", targetSdk: 36 }, { formFactor: "wear_os", targetSdk: 34 }] });
		await add(caller, "d", { title: "Delta", ...phone(null) });
		const archived = await add(caller, "e", { title: "Old", ...phone(21) });
		await caller.listing.archive({ listingId: archived.listingId });

		const titles = async (input: Parameters<Caller["listing"]["list"]>[0]) => (await caller.listing.list(input)).items.map((item) => item.title);
		const all = await caller.listing.list({});
		expect(all).toMatchObject({
			total: 4,
			counts: { exempt: 0, unverified: 1, overdue: 1, extended: 0, update_blocked: 1, due: 0, compliant: 1 },
			filters: { clients: ["Acme", "Other"], owners: ["Sam"] },
			usage: { active: 4, archived: 1, limit: ACCOUNT_CAPS.listings.max },
		});
		// The listing order: a real deadline before unverified.
		expect(all.items.map((item) => item.title)).toEqual(["Beta", "Alpha", "Delta", "Zeta"]);
		expect(await titles({ sort: "title" })).toEqual(["Alpha", "Beta", "Delta", "Zeta"]);
		expect(await titles({ sort: "title", direction: "desc" })).toEqual(["Zeta", "Delta", "Beta", "Alpha"]);
		expect(await titles({ sort: "client" })).toEqual(["Beta", "Zeta", "Alpha", "Delta"]);
		expect(await titles({ sort: "date" })).toEqual(["Alpha", "Beta", "Delta", "Zeta"]);
		// Listings without a deadline, or without a client, come last in both directions.
		expect((await titles({ sort: "date", direction: "desc" })).slice(0, 2)).toEqual(["Beta", "Alpha"]);
		expect((await titles({ sort: "date", direction: "desc" })).slice(2).sort()).toEqual(["Delta", "Zeta"]);
		expect(await titles({ sort: "client", direction: "desc" })).toEqual(["Alpha", "Zeta", "Beta", "Delta"]);
		expect(await titles({ sort: "status", direction: "desc" })).toEqual(["Zeta", "Delta", "Alpha", "Beta"]);
		const pages = [0, 1, 2, 3].map((offset) => titles({ sort: "date", direction: "desc", limit: 1, offset }));
		expect((await Promise.all(pages)).flat()).toEqual(await titles({ sort: "date", direction: "desc" }));
		expect(await titles({ sort: "updated" })).toHaveLength(4);
		expect(await titles({ sort: "title", limit: 2, offset: 1 })).toEqual(["Beta", "Delta"]);
		expect(await titles({ formFactor: "wear_os" })).toEqual(["Alpha"]);
		expect(await titles({ clientName: "acme" })).toEqual(["Beta", "Zeta"]);
		expect(await titles({ ownerName: "SAM" })).toEqual(["Beta"]);
		expect(await titles({ developerAccountId })).toEqual(["Zeta"]);
		expect(await titles({ search: "APPC" })).toEqual(["Alpha"]);
		expect(await titles({ search: "100%_" })).toEqual([]);
		expect(await titles({ archived: true })).toEqual(["Old"]);
		const overdue = await caller.listing.list({ status: ["overdue"], clientName: "Acme" });
		expect(overdue).toMatchObject({ total: 1, counts: { overdue: 1, compliant: 1, unverified: 0 } });
	});

	it("loads any portfolio with five statements", async () => {
		await createTestPolicyRule();
		const { owner, caller } = await account();
		const counting = createCountingDb();
		try {
			const measure = async () => { counting.reset(); await loadPortfolio(owner.id, {}, { executor: counting.database }); return counting.statements.length; };
			await add(caller, 0, phone(34));
			expect(await measure()).toBe(5);
			for (let i = 1; i < 20; i++) await add(caller, i, phone(34));
			expect(await measure()).toBe(5);
		} finally {
			await counting.close();
		}
	});
});

describe("archive, restore, remove", () => {
	it("archives and restores once, with one event each", async () => {
		const { caller } = await account();
		const { listingId } = await add(caller, 1);
		expect(await caller.listing.archive({ listingId })).toEqual({ changed: true });
		expect(await caller.listing.archive({ listingId })).toEqual({ changed: false });
		expect(await caller.listing.restore({ listingId })).toEqual({ changed: true });
		expect(await caller.listing.restore({ listingId })).toEqual({ changed: false });
		expect((await events(listingId)).map((event) => event.type)).toEqual(["listing_created", "listing_archived", "listing_restored"]);
		await expect(caller.listing.archive({ listingId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("removes one listing with everything below it", async () => {
		const { caller } = await account();
		const { listingId } = await add(caller, 1, phone(34));
		expect(await caller.listing.remove({ listingId })).toEqual({ success: true });
		expect(await db.$count(listingTarget)).toBe(0);
		await expect(caller.listing.one({ listingId })).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	it("acts on many at once and reports what changed", async () => {
		const { caller } = await account();
		const [a, b] = [await add(caller, 1), await add(caller, 2)];
		const listingIds = [a.listingId, b.listingId, "unknown"];
		expect((await caller.listing.bulkArchive({ listingIds })).listingIds.sort()).toEqual([a.listingId, b.listingId].sort());
		expect((await caller.listing.bulkArchive({ listingIds })).listingIds).toEqual([]);
		expect((await caller.listing.bulkRemove({ listingIds })).listingIds).toHaveLength(2);
		expect(await db.select().from(playListing)).toEqual([]);
		expect(await db.select().from(listingEvent)).toEqual([]);
	});
});

describe("the listing limit", () => {
	const { max } = ACCOUNT_CAPS.listings;
	const fill = (userId: string, count: number, archivedAt: string | null = null) =>
		db.insert(playListing).values(Array.from({ length: count }, (_, i) => ({ userId, packageName: pkg(`${archivedAt ? "old" : "new"}${i}`), title: "x", archivedAt })));

	it("counts active and archived listings together and names the limit", async () => {
		const { owner, caller } = await account();
		await fill(owner.id, max - 2);
		await fill(owner.id, 1, "2026-01-01T00:00:00.000Z");
		const { listingId } = await add(caller, "last");
		await expect(add(caller, "extra")).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining(String(max)) });
		// Archiving frees no place and restoring needs none.
		await caller.listing.archive({ listingId });
		await expect(add(caller, "extra")).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await caller.listing.restore({ listingId });
		expect((await caller.listing.list({})).usage).toEqual({ active: max - 1, archived: 1, limit: max });
		await caller.listing.remove({ listingId });
		await add(caller, "extra");
	});

	it("cannot be exceeded by parallel requests", async () => {
		const { owner, caller } = await account();
		await fill(owner.id, max - 3);
		const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => add(caller, i)));
		expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
		expect(await db.$count(playListing, eq(playListing.userId, owner.id))).toBe(max);
	});
});

describe("targets", () => {
	it("adds, changes, ignores a no-op and removes", async () => {
		const { caller } = await account();
		const { listingId } = await add(caller, 1);
		const created = await caller.listing.target.upsert({ listingId, formFactor: "xr", targetSdk: 33, versionName: "1.0" });
		expect(created.changed).toBe(true);
		expect(await caller.listing.target.upsert({ listingId, formFactor: "xr", targetSdk: 33 })).toEqual({ ...created, changed: false });
		expect(await caller.listing.target.upsert({ listingId, formFactor: "xr", targetSdk: 34, versionName: null })).toEqual(created);
		await caller.listing.target.remove({ listingTargetId: created.listingTargetId });
		expect((await events(listingId)).slice(1)).toEqual([
			{ type: "target_added", actor: "user", before: null, after: { formFactor: "xr", source: "manual", targetSdk: 33, versionName: "1.0" } },
			{ type: "target_updated", actor: "user", before: { formFactor: "xr", targetSdk: 33, versionName: "1.0" }, after: { formFactor: "xr", targetSdk: 34, versionName: null } },
			{ type: "target_removed", actor: "user", before: { formFactor: "xr", targetSdk: 34 }, after: null },
		]);
	});
});

describe("bundle dates", () => {
	const tomorrowEverywhere = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
	const todayInKiritimati = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);

	it("refuses a date that has not begun anywhere, on create, edit and target upsert", async () => {
		await createTestPolicyRule();
		const { caller } = await account();
		await expect(add(caller, 1, phone(34, { bundleDate: tomorrowEverywhere() }))).rejects.toMatchObject({ code: "BAD_REQUEST", cause: { field: "targets.phone_tablet.bundleDate", translationKey: "validation.bundleDateFuture" } });
		const { listingId } = await add(caller, 1, phone(34, { bundleDate: "2026-06-01" }));
		await expect(caller.listing.target.upsert({ listingId, formFactor: "phone_tablet", bundleDate: tomorrowEverywhere() })).rejects.toMatchObject({ cause: { field: "bundleDate" } });
		await expect(caller.listing.target.upsert({ listingId, formFactor: "wear_os", targetSdk: 34, bundleDate: tomorrowEverywhere() })).rejects.toMatchObject({ cause: { field: "bundleDate" } });
	});

	it("accepts the day that has begun at UTC+14, ahead of the account's own day", async () => {
		await createTestPolicyRule();
		const { caller } = await account();
		const { listingId } = await add(caller, 1, phone(34, { bundleDate: todayInKiritimati() }));
		expect((await caller.listing.one({ listingId })).targets[0]!.bundleDate).toBe(todayInKiritimati());
	});

	it("keeps a stored future date when the edit does not change it", async () => {
		await createTestPolicyRule();
		const { caller } = await account();
		const { listingId } = await add(caller, 1, phone(34, { bundleDate: "2026-06-01" }));
		await db.update(listingTarget).set({ bundleDate: "2090-01-01" }).where(eq(listingTarget.listingId, listingId));
		await expect(caller.listing.target.upsert({ listingId, formFactor: "phone_tablet", targetSdk: 36, bundleDate: "2090-01-01" })).resolves.toMatchObject({ changed: true });
	});
});

describe("extensions and evidence", () => {
	async function withTarget(ruleFields: Parameters<typeof createTestPolicyRule>[0] = { extensionUntil: null }) {
		const rule = await createTestPolicyRule(ruleFields);
		const { owner, caller } = await account();
		const { listingId } = await add(caller, 1, phone(34));
		const listingTargetId = (await caller.listing.one({ listingId })).targets[0]!.listingTargetId;
		return { rule, owner, caller, listingId, listingTargetId };
	}
	const future = "2090-01-01";

	it("counts an approval only once it is confirmed", async () => {
		const { rule, owner, caller, listingId, listingTargetId } = await withTarget();
		const { extensionId } = await caller.listing.extension.add({ listingTargetId, policyRuleId: rule.policyRuleId, state: "approved", approvedUntil: future });
		const status = async () => { const { status: value, reason } = await caller.listing.one({ listingId }); return [value, reason]; };
		// The target is unverified, but an unconfirmed approval never makes the listing calmer than overdue.
		expect(await status()).toEqual(["overdue", "below_existing_minimum"]);
		expect(await caller.listing.one({ listingId })).toMatchObject({ unverifiedCount: 1, targets: [{ deadline: { status: "unverified", reason: "extension_unconfirmed", underlying: { status: "overdue" } } }] });
		expect(await caller.listing.extension.update({ extensionId, state: "approved", approvedUntil: future, confirmed: true })).toEqual({ changed: true });
		expect(await caller.listing.extension.update({ extensionId, state: "approved", approvedUntil: future, confirmed: true })).toEqual({ changed: false });
		expect(await status()).toEqual(["extended", "extension_running"]);
		const listing = await caller.listing.one({ listingId });
		expect(listing.targets[0]!.extensions).toMatchObject([{ extensionId, cycle: "2026", state: "approved", approvedUntil: future, confirmedBy: owner.email }]);
		expect(listing.headline).toMatchObject({ governingDate: future, ruleId: rule.policyRuleId });
		await caller.listing.extension.remove({ extensionId });
		expect(await status()).toEqual(["overdue", "below_existing_minimum"]);
		expect((await events(listingId)).slice(2).map((event) => event.type)).toEqual(["extension_added", "extension_updated", "extension_removed"]);
	});

	it("refuses an approval that ends outside the rule's window, on add and on edit", async () => {
		const { rule, caller, listingId, listingTargetId } = await withTarget({ extensionUntil: "2026-11-01" });
		const add = (approvedUntil: string) => caller.listing.extension.add({ listingTargetId, policyRuleId: rule.policyRuleId, state: "approved", approvedUntil, confirmed: true });
		for (const approvedUntil of ["2026-11-02", "2026-08-30"]) {
			await expect(add(approvedUntil)).rejects.toMatchObject({ code: "BAD_REQUEST", cause: { field: "approvedUntil", translationKey: "validation.extensionWindow" } });
		}
		const { extensionId } = await add("2026-11-01");
		await expect(caller.listing.extension.update({ extensionId, state: "approved", approvedUntil: "2026-11-02", confirmed: true })).rejects.toMatchObject({ cause: { field: "approvedUntil" } });
		// A request or denial has no end date to check.
		await expect(caller.listing.extension.update({ extensionId, state: "requested" })).resolves.toEqual({ changed: true });
		expect((await caller.listing.one({ listingId })).status).toBe("overdue");
	});

	it("refuses to keep a stored out-of-range date by editing only the note, and flags it", async () => {
		const { rule, caller, listingId, listingTargetId } = await withTarget({ extensionUntil: "2026-11-01" });
		const [stored] = await db
			.insert(listingExtension)
			.values({ userId: (await db.select({ userId: listingTarget.userId }).from(listingTarget).where(eq(listingTarget.listingTargetId, listingTargetId)))[0]!.userId, listingTargetId, policyRuleId: rule.policyRuleId, state: "approved", approvedUntil: "2090-01-01", confirmedBy: "x@example.com", confirmedAt: "2026-09-01T00:00:00.000Z" })
			.returning();
		const listing = await caller.listing.one({ listingId });
		expect(listing).toMatchObject({ status: "overdue", unverifiedCount: 1, targets: [{ deadline: { status: "unverified", reason: "extension_out_of_range", underlying: { status: "overdue" } } }] });
		await expect(caller.listing.extension.update({ extensionId: stored!.extensionId, state: "approved", approvedUntil: "2090-01-01", note: "only the note" })).rejects.toMatchObject({ cause: { field: "approvedUntil" } });
	});

	it("names only the lower bound when the rule has no extension limit", async () => {
		const { rule, caller, listingTargetId } = await withTarget({ extensionUntil: null });
		await expect(caller.listing.extension.add({ listingTargetId, policyRuleId: rule.policyRuleId, state: "approved", approvedUntil: "2026-08-01" })).rejects.toMatchObject({ cause: { field: "approvedUntil", translationKey: "validation.extensionAfter" } });
	});

	it("refuses a rule of another form factor, a retired one and a full history", async () => {
		const { owner, rule, caller, listingTargetId } = await withTarget();
		const wear = await createTestPolicyRule({ formFactor: "wear_os" });
		const old = await createTestPolicyRule({ version: 9, state: "retired" });
		const request = (policyRuleId: string) => caller.listing.extension.add({ listingTargetId, policyRuleId, state: "requested" });
		await expect(request(wear.policyRuleId)).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("form factor") });
		await expect(request(old.policyRuleId)).rejects.toMatchObject({ code: "NOT_FOUND" });
		await db.insert(listingExtension).values(Array.from({ length: ACCOUNT_CAPS.extensionsPerTarget.max }, () => ({ userId: owner.id, listingTargetId, policyRuleId: rule.policyRuleId, state: "denied" as const })));
		await expect(request(rule.policyRuleId)).rejects.toMatchObject({ message: expect.stringContaining("50") });
	});

	it("records evidence as text and pages the trail", async () => {
		const { caller, listingId } = await withTarget();
		const url = "https://github.com/acme/app/pull/7";
		const { evidenceId } = await caller.listing.evidence.add({ listingId, kind: "pull_request", url, targetSdkClaimed: 36 });
		expect((await caller.listing.one({ listingId })).evidence).toMatchObject([{ evidenceId, kind: "pull_request", url, note: null, targetSdkClaimed: 36 }]);
		await expect(caller.listing.evidence.add({ listingId, kind: "other", url: "http://example.com" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await caller.listing.evidence.remove({ evidenceId });
		const trail = await caller.listing.events({ listingId, limit: 2 });
		expect(trail).toMatchObject({ total: 4, items: [{ type: "evidence_removed" }, { type: "evidence_added", after: { kind: "pull_request", url, targetSdkClaimed: 36 } }] });
		expect((await caller.listing.events({ listingId, limit: 2, offset: 2 })).items.map((item) => item.type)).toEqual(["target_added", "listing_created"]);
	});

	it("edits evidence in place, keeping its date, with the removed and added pair in the trail", async () => {
		const { caller, listingId } = await withTarget();
		const url = "https://github.com/acme/app/pull/7";
		const { evidenceId } = await caller.listing.evidence.add({ listingId, kind: "pull_request", url, targetSdkClaimed: 36 });
		const [stored] = (await caller.listing.one({ listingId })).evidence;
		const before = (await caller.listing.events({ listingId })).total;
		// The same entry again changes nothing and writes no event.
		expect(await caller.listing.evidence.update({ evidenceId, kind: "pull_request", url, targetSdkClaimed: 36 })).toEqual({ changed: false });
		expect((await caller.listing.events({ listingId })).total).toBe(before);
		// A change keeps the id and the recorded date, and writes evidence_removed + evidence_added.
		expect(await caller.listing.evidence.update({ evidenceId, kind: "build", note: "Built with 36", targetSdkClaimed: 36, formFactor: "phone_tablet" })).toEqual({ changed: true });
		const [edited] = (await caller.listing.one({ listingId })).evidence;
		expect(edited).toMatchObject({ evidenceId, kind: "build", url: null, note: "Built with 36", formFactor: "phone_tablet", recordedAt: stored!.recordedAt });
		const trail = await caller.listing.events({ listingId, limit: 2 });
		expect(trail.total).toBe(before + 2);
		expect(trail.items).toMatchObject([
			{ type: "evidence_added", before: null, after: { kind: "build", note: "Built with 36", formFactor: "phone_tablet" } },
			{ type: "evidence_removed", before: { kind: "pull_request", url, targetSdkClaimed: 36 }, after: null },
		]);
		// The same field rules as Add: https only, a link or a note, one of the listing's own form factors.
		await expect(caller.listing.evidence.update({ evidenceId, kind: "other", url: "http://example.com" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(caller.listing.evidence.update({ evidenceId, kind: "other" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(caller.listing.evidence.update({ evidenceId, kind: "build", note: "Watch", formFactor: "wear_os" })).rejects.toMatchObject({
			code: "BAD_REQUEST",
			cause: { field: "formFactor", translationKey: "errors.evidenceFormFactor" },
		});
		// Another account's entry is the same NOT_FOUND as a missing one.
		const other = await account();
		await expect(other.caller.listing.evidence.update({ evidenceId, kind: "other", note: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect((await caller.listing.events({ listingId })).total).toBe(before + 2);
	});

	it("refuses unknown fields on an evidence edit, and writes the entry and its two events together or not at all", async () => {
		const { caller, listingId } = await withTarget();
		const { evidenceId } = await caller.listing.evidence.add({ listingId, kind: "other", note: "First" });
		const state = async () => ({ evidence: (await caller.listing.one({ listingId })).evidence, events: await events(listingId) });
		const before = await state();
		// The recorded date and the listing are not the caller's to set.
		for (const extra of [{ recordedAt: "2020-01-01T00:00:00.000Z" }, { listingId }, { userId: "someone" }]) {
			await expect(caller.listing.evidence.update({ evidenceId, kind: "other", note: "Second", ...extra } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
		}
		const writeEvents = vi.spyOn(accountWrites, "writeEvents").mockRejectedValueOnce(new Error("no trail"));
		try {
			await expect(caller.listing.evidence.update({ evidenceId, kind: "other", note: "Second" })).rejects.toThrow();
			expect(writeEvents).toHaveBeenCalledOnce();
		} finally {
			writeEvents.mockRestore();
		}
		expect(await state()).toEqual(before);
		// The same edit sent several times at once is one change: the account's writes run one after the other.
		const results = await Promise.all(Array.from({ length: 5 }, () => caller.listing.evidence.update({ evidenceId, kind: "other", note: "Second" })));
		expect(results.filter((result) => result.changed)).toHaveLength(1);
		expect((await events(listingId)).slice(before.events.length).map((event) => event.type)).toEqual(["evidence_removed", "evidence_added"]);
	});

	it("ties evidence to one of the listing's own form factors, or the whole listing", async () => {
		const { caller, listingId } = await withTarget();
		const tied = await caller.listing.evidence.add({ listingId, kind: "build", note: "Built with 36", targetSdkClaimed: 36, formFactor: "phone_tablet" });
		const whole = await caller.listing.evidence.add({ listingId, kind: "other", note: "Release note" });
		const evidence = (await caller.listing.one({ listingId })).evidence;
		expect(evidence.find((entry) => entry.evidenceId === tied.evidenceId)).toMatchObject({ formFactor: "phone_tablet" });
		expect(evidence.find((entry) => entry.evidenceId === whole.evidenceId)).toMatchObject({ formFactor: null });
		const [event] = (await caller.listing.events({ listingId, limit: 2 })).items.filter((item) => item.type === "evidence_added").slice(-1);
		expect(event!.after).toMatchObject({ formFactor: "phone_tablet", targetSdkClaimed: 36 });
		// A form factor the listing does not have is refused on its field, and nothing is written.
		await expect(caller.listing.evidence.add({ listingId, kind: "build", note: "Watch", formFactor: "wear_os" })).rejects.toMatchObject({
			code: "BAD_REQUEST",
			cause: { field: "formFactor", translationKey: "errors.evidenceFormFactor" },
		});
		await expect(caller.listing.evidence.add({ listingId, kind: "build", note: "Bad", formFactor: "watch" as never })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect((await caller.listing.one({ listingId })).evidence).toHaveLength(2);
	});

	it("names the rules and developer accounts the history refers to, never another account's", async () => {
		const { rule, caller, listingId, listingTargetId } = await withTarget();
		await caller.listing.extension.add({ listingTargetId, policyRuleId: rule.policyRuleId, state: "requested" });
		const { developerAccountId } = await caller.developerAccount.create({ label: "Main" });
		await caller.listing.update({ listingId, developerAccountId });
		// Another account's developer account id written into this account's trail resolves to nothing.
		const other = authedCaller(await createTestUser());
		const foreign = (await other.developerAccount.create({ label: "Theirs" })).developerAccountId;
		const userId = (await db.select({ userId: playListing.userId }).from(playListing).where(eq(playListing.listingId, listingId)))[0]!.userId;
		await db.insert(listingEvent).values({ userId, listingId, type: "listing_updated", actor: "user", before: { developerAccountId }, after: { developerAccountId: foreign } });
		const trail = await caller.listing.events({ listingId, limit: 25 });
		expect(trail.names).toEqual({ rules: { [rule.policyRuleId]: { cycle: rule.cycle, version: rule.version } }, developerAccounts: { [developerAccountId]: "Main" } });
	});
});

describe("developer accounts and reminder plan", () => {
	it("creates, renames, counts and refuses a repeated label", async () => {
		const { caller } = await account();
		const { developerAccountId } = await caller.developerAccount.create({ label: "Acme", playDeveloperId: "123" });
		await expect(caller.developerAccount.create({ label: "ACME" })).rejects.toMatchObject({ code: "CONFLICT" });
		expect(await caller.developerAccount.update({ developerAccountId, label: "Acme" })).toEqual({ changed: false });
		expect(await caller.developerAccount.update({ developerAccountId, label: "acme", note: "Main" })).toEqual({ changed: true });
		await add(caller, 1, { developerAccountId });
		expect(await caller.developerAccount.list()).toEqual([{ developerAccountId, label: "acme", playDeveloperId: "123", note: "Main", listings: 1 }]);
	});

	it("takes a Play developer ID of digits only, bounded, on create and update", async () => {
		const { caller } = await account();
		for (const playDeveloperId of ["dev-123", "12 34", "١٢٣", "1".repeat(PLAY_DEVELOPER_ID_MAX + 1)]) {
			await expect(caller.developerAccount.create({ label: "Acme", playDeveloperId }), playDeveloperId).rejects.toMatchObject({ code: "BAD_REQUEST" });
		}
		const { developerAccountId } = await caller.developerAccount.create({ label: "Acme", playDeveloperId: " 1".padEnd(PLAY_DEVELOPER_ID_MAX + 1, "0") });
		await expect(caller.developerAccount.update({ developerAccountId, playDeveloperId: "x9" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(await caller.developerAccount.update({ developerAccountId, playDeveloperId: "" })).toEqual({ changed: true });
		expect((await caller.developerAccount.list())[0]!.playDeveloperId).toBeNull();
	});

	// The dialog and the list judge with `isPlayDeveloperId`; create and update refuse exactly the
	// values it refuses, and a stored invalid value is refused when it is sent back with a new name.
	it("refuses on create and update exactly the developer IDs the web form refuses", async () => {
		const { caller, owner } = await account();
		const values = ["", "0", "123", "9".repeat(PLAY_DEVELOPER_ID_MAX), "9".repeat(PLAY_DEVELOPER_ID_MAX + 1), "abc!!", "12 34", "-1", "1.5", "١٢٣", "１２３", "12a"];
		for (const [index, value] of values.entries()) {
			const created = caller.developerAccount.create({ label: `Create ${index}`, playDeveloperId: value });
			if (isPlayDeveloperId(value)) await expect(created, value).resolves.toMatchObject({ developerAccountId: expect.any(String) });
			else await expect(created, value).rejects.toMatchObject({ code: "BAD_REQUEST" });
		}
		const { developerAccountId } = await caller.developerAccount.create({ label: "Target" });
		for (const value of values) {
			const updated = caller.developerAccount.update({ developerAccountId, playDeveloperId: value });
			if (isPlayDeveloperId(value)) await expect(updated, value).resolves.toBeDefined();
			else await expect(updated, value).rejects.toMatchObject({ code: "BAD_REQUEST" });
		}
		// A value stored before the rule (written directly): a rename that sends it back is refused.
		const [stored] = await db.insert(developerAccount).values({ userId: owner.id, label: "Old", playDeveloperId: "abc!!" }).returning();
		await expect(caller.developerAccount.update({ developerAccountId: stored!.developerAccountId, label: "Renamed", playDeveloperId: "abc!!" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(await caller.developerAccount.update({ developerAccountId: stored!.developerAccountId, label: "Renamed", playDeveloperId: null })).toEqual({ changed: true });
	});

	it("removal keeps the listings, clears the link and records it", async () => {
		const { caller } = await account();
		const { developerAccountId } = await caller.developerAccount.create({ label: "Acme" });
		const { listingId } = await add(caller, 1, { developerAccountId });
		expect((await caller.listing.one({ listingId })).developerAccount).toBe("Acme");
		await caller.developerAccount.remove({ developerAccountId });
		expect(await caller.listing.one({ listingId })).toMatchObject({ developerAccountId: null, developerAccount: null });
		expect((await events(listingId)).at(-1)).toMatchObject({ type: "listing_updated", before: { developerAccountId }, after: { developerAccountId: null } });
		expect(await db.select().from(developerAccount)).toEqual([]);
	});

	it("answers defaults, then the saved plan, changing only what is sent", async () => {
		const { caller } = await account();
		expect(await caller.reminderPlan.get()).toEqual({ stagesDays: [90, 60, 30, 14, 7, 1], enabled: true, includeOwnerEmail: false, overdueEveryDays: 7 });
		expect(await caller.reminderPlan.update({ stagesDays: [3, 45] })).toEqual({ stagesDays: [45, 3], enabled: true, includeOwnerEmail: false, overdueEveryDays: 7 });
		expect(await caller.reminderPlan.update({ enabled: false })).toEqual({ stagesDays: [45, 3], enabled: false, includeOwnerEmail: false, overdueEveryDays: 7 });
		expect(await caller.reminderPlan.update({ overdueEveryDays: 0 })).toMatchObject({ stagesDays: [45, 3], overdueEveryDays: 0 });
		expect(await caller.reminderPlan.update({ overdueEveryDays: 30 })).toMatchObject({ overdueEveryDays: 30 });
		await expect(caller.reminderPlan.update({ stagesDays: [7, 7] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(caller.reminderPlan.update({ overdueEveryDays: 31 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});

it("deleting the account deletes the whole portfolio", async () => {
	const { owner, caller } = await account();
	await add(caller, 1, phone(34));
	await db.delete(user).where(eq(user.id, owner.id));
	expect(await db.$count(playListing) + (await db.$count(listingTarget)) + (await db.$count(listingEvent))).toBe(0);
});
