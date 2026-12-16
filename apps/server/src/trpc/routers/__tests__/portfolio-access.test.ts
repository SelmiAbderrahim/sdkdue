import { describe, expect, it } from "vitest";
import { db, schema } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";
import { appRouter } from "../../router";

// Account B tries every portfolio procedure with account A's real ids. The table
// below is compared with the router, so a new procedure fails until it is listed.

useCleanDatabase();

async function victim() {
	const rule = await createTestPolicyRule();
	const owner = await createTestUser();
	const caller = authedCaller(owner);
	const { developerAccountId } = await caller.developerAccount.create({ label: "Secret account" });
	const { listingId } = await caller.listing.create({ packageName: "com.victim.app", title: "Secret title", clientName: "Secret client", ownerName: "Secret owner", ownerEmail: "owner@victim.example", developerAccountId, targets: [{ formFactor: "phone_tablet", targetSdk: 34 }] });
	const { listingTargetId } = (await caller.listing.one({ listingId })).targets[0]!;
	const { extensionId } = await caller.listing.extension.add({ listingTargetId, policyRuleId: rule.policyRuleId, state: "requested" });
	const { evidenceId } = await caller.listing.evidence.add({ listingId, kind: "other", note: "Secret note" });
	await caller.reminderPlan.update({ stagesDays: [99] });
	return { rule, owner, caller, developerAccountId, listingId, listingTargetId, extensionId, evidenceId };
}
type Victim = Awaited<ReturnType<typeof victim>>;
type Caller = ReturnType<typeof authedCaller>;

const tables = ["developerAccount", "playListing", "listingTarget", "listingExtension", "listingEvidence", "listingEvent", "reminderPlan", "reminderLog", "ownerEmail", "registerExport"] as const;
const everything = async (userId: string) => Object.fromEntries(await Promise.all(tables.map(async (name) => [name, await db.select().from(schema[name]).where(eq(schema[name].userId, userId))])));

/** NOT_FOUND for a foreign id. */
const BY_ID: Record<string, (caller: Caller, v: Victim) => Promise<unknown>> = {
	"listing.one": (c, v) => c.listing.one({ listingId: v.listingId }),
	"listing.events": (c, v) => c.listing.events({ listingId: v.listingId }),
	"listing.reminders": (c, v) => c.listing.reminders({ listingId: v.listingId }),
	"reminderPlan.owners.request": (c) => c.reminderPlan.owners.request({ email: "owner@victim.example" }),
	"reminderPlan.owners.revoke": (c) => c.reminderPlan.owners.revoke({ email: "owner@victim.example" }),
	"listing.update": (c, v) => c.listing.update({ listingId: v.listingId, title: "Taken" }),
	"listing.archive": (c, v) => c.listing.archive({ listingId: v.listingId }),
	"listing.restore": (c, v) => c.listing.restore({ listingId: v.listingId }),
	"listing.remove": (c, v) => c.listing.remove({ listingId: v.listingId }),
	"listing.create": (c, v) => c.listing.create({ packageName: "com.attacker.app", title: "x", developerAccountId: v.developerAccountId }),
	"listing.target.upsert": (c, v) => c.listing.target.upsert({ listingId: v.listingId, formFactor: "phone_tablet", targetSdk: 1 }),
	"listing.target.remove": (c, v) => c.listing.target.remove({ listingTargetId: v.listingTargetId }),
	"listing.extension.add": (c, v) => c.listing.extension.add({ listingTargetId: v.listingTargetId, policyRuleId: v.rule.policyRuleId, state: "denied" }),
	"listing.extension.update": (c, v) => c.listing.extension.update({ extensionId: v.extensionId, state: "denied" }),
	"listing.extension.remove": (c, v) => c.listing.extension.remove({ extensionId: v.extensionId }),
	"listing.evidence.add": (c, v) => c.listing.evidence.add({ listingId: v.listingId, kind: "other", note: "x" }),
	"listing.evidence.remove": (c, v) => c.listing.evidence.remove({ evidenceId: v.evidenceId }),
	"listing.evidence.update": (c, v) => c.listing.evidence.update({ evidenceId: v.evidenceId, kind: "other", note: "changed" }),
	"developerAccount.update": (c, v) => c.developerAccount.update({ developerAccountId: v.developerAccountId, label: "Taken" }),
	"developerAccount.remove": (c, v) => c.developerAccount.remove({ developerAccountId: v.developerAccountId }),
};

/** No id to guess, or ids that are silently ignored: the answer holds nothing of A. */
const OWN_ONLY: Record<string, (caller: Caller, v: Victim) => Promise<unknown>> = {
	"listing.list": (c) => c.listing.list({}),
	"listing.bulkArchive": (c, v) => c.listing.bulkArchive({ listingIds: [v.listingId] }),
	"listing.bulkRemove": (c, v) => c.listing.bulkRemove({ listingIds: [v.listingId] }),
	"developerAccount.list": (c) => c.developerAccount.list(),
	"developerAccount.create": (c) => c.developerAccount.create({ label: "Secret account" }).then(() => null),
	"reminderPlan.get": (c) => c.reminderPlan.get(),
	"reminderPlan.update": (c) => c.reminderPlan.update({ enabled: false }),
	"reminderPlan.sendSample": (c) => c.reminderPlan.sendSample(),
	"reminderPlan.owners.list": (c) => c.reminderPlan.owners.list(),
	"register.exportCsv": (c, v) => c.register.exportCsv({ developerAccountId: v.developerAccountId }),
	"register.exportPdf": async (c) => {
		const file = await c.register.exportPdf({});
		expect(file.rows).toBe(0);
		return { rows: file.rows };
	},
	"import.template": (c) => c.import.template(),
	"import.preview": (c) => c.import.preview({ csv: "package_name,form_factor,target_sdk\ncom.victim.app,phone_tablet,1" }).then(({ rows }) => {
		expect(rows[0]).toMatchObject({ action: "error", errors: [{ column: "title" }] });
	}),
	"import.applyPreview": async (c) => {
		const csv = "package_name,title,form_factor,target_sdk\ncom.victim.app,Mine,phone_tablet,1";
		expect((await c.import.applyPreview({ csv, token: (await c.import.preview({ csv })).token })).counts.create).toBe(1);
	},
	"policy.rules": (c) => c.policy.rules(),
};

const PUBLIC = ["policy.public.rules"];

describe("portfolio authorisation", () => {
	it("covers every procedure of the portfolio routers", () => {
		const mounted = Object.keys(appRouter._def.procedures).filter((path) => /^(listing|developerAccount|reminderPlan|import|register|policy)\./.test(path));
		expect([...Object.keys(BY_ID), ...Object.keys(OWN_ONLY), ...PUBLIC].sort()).toEqual(mounted.sort());
	});

	it.each(Object.keys(BY_ID))("%s answers NOT_FOUND for another account's id and changes nothing", async (path) => {
		const v = await victim();
		const before = await everything(v.owner.id);
		await expect(BY_ID[path]!(authedCaller(await createTestUser()), v)).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(await everything(v.owner.id)).toEqual(before);
	});

	it.each(Object.keys(OWN_ONLY))("%s neither shows nor touches another account's rows", async (path) => {
		const v = await victim();
		const before = await everything(v.owner.id);
		const answer = JSON.stringify((await OWN_ONLY[path]!(authedCaller(await createTestUser()), v)) ?? null);
		for (const secret of ["Secret", v.listingId, v.listingTargetId, v.owner.id, "99,"]) expect(answer).not.toContain(secret);
		expect(await everything(v.owner.id)).toEqual(before);
	});

	it("needs a session everywhere but the public rules", async () => {
		const v = await victim();
		const anonymous = publicCaller() as unknown as Caller;
		for (const [path, call] of Object.entries({ ...BY_ID, ...OWN_ONLY })) await expect(call(anonymous, v), path).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	it("has exactly one public procedure", async () => {
		const open: string[] = [];
		for (const path of Object.keys(appRouter._def.procedures)) {
			const call = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], publicCaller()) as (input?: unknown) => Promise<unknown>;
			// Validation runs after the session check, so any answer but UNAUTHORIZED means the door is open.
			const code = await call(undefined).then(() => "ok", (error: { code?: string }) => error.code);
			if (code !== "UNAUTHORIZED") open.push(path);
		}
		expect(open.sort()).toEqual(["policy.public.rules"]);
	});
});
