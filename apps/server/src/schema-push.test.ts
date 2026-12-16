// The server applies the schema with `drizzle-kit push` before every start, with nobody there to answer a question.
// drizzle-kit asks one when it wants to add a unique constraint to a table with rows, and it misread the constraints of
// `reminder_log` as changed (patches/drizzle-kit@*.patch). A server that had stored a reminder could not start again.
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { db, listingTarget, reminderLog } from "@sdkdue/db";
import { expect, it } from "vitest";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../test/db";
import { authedCaller } from "../test/trpc-caller";

useCleanDatabase();

it("applies an unchanged schema to a database with stored reminders, without a question", async () => {
	const owner = await createTestUser();
	const rule = await createTestPolicyRule();
	const caller = authedCaller(owner);
	await caller.listing.create({ packageName: "com.example.push", title: "Push", targets: [{ formFactor: "phone_tablet", targetSdk: 34 }] });
	const [target] = await db.select().from(listingTarget);
	await db.insert(reminderLog).values({ userId: owner.id, listingTargetId: target!.listingTargetId, policyRuleId: rule.policyRuleId, stageDays: 7, ruleCycle: rule.cycle, governingDate: "2027-03-01" });

	const { stdout } = await promisify(execFile)("pnpm", ["push", "--force"], {
		cwd: resolve(import.meta.dirname, "../../../packages/db"),
		env: process.env,
		timeout: 60_000,
	});

	expect(stdout).not.toContain("unique constraint");
	expect(await db.select().from(reminderLog)).toHaveLength(1);
}, 70_000);
