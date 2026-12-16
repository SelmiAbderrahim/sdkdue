/**
 * A sample portfolio for `make seed` and the browser QA: six listings, written
 * through the same services as the app, so the audit trail is real. Between them
 * the targets show every status the published rules can give today; `due` needs a
 * published date that is still ahead.
 */
import { calendarDate, db, playListing } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { getTranslator } from "../../lib/i18n";
import { currentRules } from "../policy/policy-service";
import type { Actor } from "./account";
import { createDeveloperAccount } from "./developer-accounts";
import { addEvidence, addExtension, createListing } from "./listing-service";
import { getListing } from "./portfolio";

const DAY_MS = 86_400_000;

/** Returns how many listings were added: none when the account already has some. */
export async function seedDemoPortfolio(actor: Actor, now = Date.now()): Promise<number> {
	const [existing] = await db.select({ id: playListing.listingId }).from(playListing).where(eq(playListing.userId, actor.userId)).limit(1);
	if (existing) return 0;
	const t = getTranslator("en");
	const day = (offset: number) => calendarDate(now + offset * DAY_MS, "UTC");
	const phoneRule = (await currentRules()).find((rule) => rule.formFactor === "phone_tablet" && rule.state === "published");
	if (!phoneRule) throw new Error("Seed the policy rules first");

	const { developerAccountId } = await createDeveloperAccount(actor.userId, { label: "Northwind Studio", playDeveloperId: "1234567890123456789" }, t);
	const client = { developerAccountId, clientName: "Harbor Group", ownerName: "Sam Example", ownerEmail: "sam@example.com" };
	const other = { developerAccountId, clientName: "City Services", ownerName: "Alex Example", ownerEmail: "alex@example.com" };

	// compliant
	const fitness = await createListing(actor, {
		...client, packageName: "com.example.harborfitness", title: "Harbor Fitness",
		targets: [
			{ formFactor: "phone_tablet", targetSdk: 36, versionCode: 412, versionName: "4.1.2", bundleDate: day(-20) },
			{ formFactor: "wear_os", targetSdk: 35, versionCode: 413, versionName: "4.1.2", bundleDate: day(-20) },
		],
	}, t);
	await addEvidence(actor, { listingId: fitness.listingId, kind: "release_note", url: "https://example.com/harbor-fitness/releases/4.1.2", note: "Target raised to API 36.", targetSdkClaimed: 36 }, t);

	// update blocked on phones; its Android XR target meets the current rule
	const notes = await createListing(actor, {
		...client, packageName: "com.example.ledgernotes", title: "Ledger Notes", policyWarningSeen: false,
		targets: [
			{ formFactor: "phone_tablet", targetSdk: 35, versionCode: 88, versionName: "2.8.0", bundleDate: day(-150) },
			{ formFactor: "xr", targetSdk: 34, versionCode: 89, versionName: "2.8.0", bundleDate: day(-150) },
		],
	}, t);
	await addEvidence(actor, { listingId: notes.listingId, kind: "pull_request", url: "https://example.com/ledger-notes/pull/214", note: "Edge-to-edge changes for API 36, in review.", targetSdkClaimed: 36 }, t);

	// overdue, its extension has ended
	const parking = await createListing(actor, {
		...other, packageName: "com.example.cityparking", title: "City Parking", policyWarningSeen: true,
		targets: [{ formFactor: "phone_tablet", targetSdk: 34, versionCode: 57, versionName: "1.9.3", bundleDate: day(-400) }],
	}, t);
	// extended while Google's extension window is still open; afterwards an extension can only have been requested
	const grocery = await createListing(actor, {
		...client, packageName: "com.example.grocerygo", title: "Grocery Go", policyWarningSeen: true,
		targets: [{ formFactor: "phone_tablet", targetSdk: 34, versionCode: 1204, versionName: "12.0.4", bundleDate: day(-210) }],
	}, t);
	// An approval always ends inside the window Google allows for the rule (from its effective date to its extension limit).
	const effective = phoneRule.effectiveDate ?? day(-60);
	const ended = phoneRule.extensionUntil && phoneRule.extensionUntil < day(0) ? phoneRule.extensionUntil : effective;
	const running = [day(30), ...(phoneRule.extensionUntil ? [phoneRule.extensionUntil] : [])].sort()[0]!;
	const grocerySeed = running > day(0) && running >= effective
		? { state: "approved" as const, approvedUntil: running, confirmed: true, note: "Sample data: an extension that is still running." }
		: { state: "requested" as const, note: "Sample data: an extension requested in Play Console." };
	for (const [listingId, extension] of [
		[parking.listingId, { state: "approved" as const, approvedUntil: ended, confirmed: true, note: "Approved in Play Console." }],
		[grocery.listingId, grocerySeed],
	] as const) {
		const { targets } = await getListing(actor.userId, listingId, t);
		await addExtension(actor, { listingTargetId: targets[0]!.listingTargetId, policyRuleId: phoneRule.policyRuleId, ...extension }, t);
	}

	// unverified: nobody has entered the target yet
	await createListing(actor, { ...other, packageName: "com.example.museumtv", title: "Museum TV", note: "Waiting for the build from the vendor.", targets: [{ formFactor: "android_tv" }] }, t);

	// exempt
	await createListing(actor, {
		...other, packageName: "com.example.fieldops", title: "Field Ops", exempt: true, exemptReason: "Permanently private app for City Services staff.", exemptConfirmed: true,
		targets: [{ formFactor: "phone_tablet", targetSdk: 33, versionCode: 31, versionName: "3.1.0", bundleDate: day(-500) }],
	}, t);
	return 6;
}
