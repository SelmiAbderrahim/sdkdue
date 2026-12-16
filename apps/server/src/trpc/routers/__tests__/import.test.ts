import { describe, expect, it } from "vitest";
import { CSV_COLUMNS, CSV_MAX_ROWS, db, developerAccount, listingEvent, listingExtension, listingTarget, playListing } from "@sdkdue/db";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../../test/db";
import { authedCaller } from "../../../../test/trpc-caller";
import { ACCOUNT_CAPS } from "../../../lib/account-caps";
import { applyImport, closestColumn, editDistance, previewImport, UNKNOWN_COLUMNS_LISTED } from "../../../services/listings/import-service";
import { getTranslator } from "../../../lib/i18n";

useCleanDatabase();

/** An account with room for exactly three more listings. */
async function almostFull() {
	const owner = await createTestUser();
	await db.insert(playListing).values(Array.from({ length: ACCOUNT_CAPS.listings.max - 3 }, (_, i) => ({ userId: owner.id, packageName: `com.full.app${i}`, title: "x" })));
	return owner;
}

const HEADER = "package_name,title,client,form_factor,target_sdk";
const file = (...rows: string[]) => [HEADER, ...rows].join("\n");
type Caller = ReturnType<typeof authedCaller>;
async function apply(caller: Caller, csv: string) {
	const { token } = await caller.import.preview({ csv });
	return caller.import.applyPreview({ csv, token });
}
const counts = async () => [await db.$count(playListing), await db.$count(listingTarget), await db.$count(listingEvent)];

describe("import.preview", () => {
	it("reports every row and writes nothing", async () => {
		const caller = authedCaller(await createTestUser());
		await caller.listing.create({ packageName: "com.example.one", title: "One", targets: [{ formFactor: "phone_tablet", targetSdk: 35 }] });
		const before = await counts();
		const preview = await caller.import.preview({
			csv: file("com.example.one,One,,phone_tablet,35", "com.example.one,,Acme,wear_os,34", "com.example.two,Two,,xr,34", "com.example.three,,,xr,34", "bad name,Bad,,watch,350", "com.example.two,Two,,xr,33"),
		});
		expect(preview.counts).toEqual({ create: 1, update: 1, unchanged: 1, error: 3, over_limit: 0 });
		expect(preview.rows.map((row) => [row.line, row.packageName, row.formFactor, row.action])).toEqual([
			[2, "com.example.one", "phone_tablet", "unchanged"],
			[3, "com.example.one", "wear_os", "update"],
			[4, "com.example.two", "xr", "create"],
			[5, "com.example.three", "xr", "error"],
			[6, "bad name", "watch", "error"],
			[7, "com.example.two", "xr", "error"],
		]);
		expect(preview.rows[3]!.errors).toEqual([{ column: "title", message: "A new listing needs a title." }]);
		expect(preview.rows[4]!.errors.map((error) => error.column)).toEqual(["package_name", "form_factor", "target_sdk"]);
		expect(preview.rows[5]!.errors).toEqual([{ column: "form_factor", message: "Line 4 already sets this package and form factor." }]);
		expect(await counts()).toEqual(before);
	});

	it("explains each bad cell in the reader's language", async () => {
		const csv = `${CSV_COLUMNS.join(",")}\ncom.example.app,App,,,not-an-email,,phone_tablet,36.5,abc,,2026-02-30,approved,,maybe,`;
		const [row] = (await authedCaller({ ...(await createTestUser()), language: "de" }).import.preview({ csv })).rows;
		expect(Object.fromEntries(row!.errors.map((error) => [error.column, error.message]))).toMatchObject({
			owner_email: expect.stringContaining("E-Mail"),
			target_sdk: "Geben Sie ein API-Level von 1 bis 99 ein.",
			version_code: expect.any(String),
			bundle_date: expect.stringContaining("YYYY-MM-DD"),
			extension_until: expect.any(String),
			exempt: expect.stringContaining("yes, no"),
		});
	});

	it.each([
		["", /./],
		[HEADER, /no rows/],
		["package_name,form_factor,colour\na.b,xr,red", /colour/],
		["package_name,form_factor,title,title\na.b,xr,a,b", /title/],
		["package_name,title\na.b,x", /form_factor/],
		[`${HEADER}\n"open`, /quotation/],
		[file(...Array.from({ length: CSV_MAX_ROWS + 1 }, (_, i) => `com.example.a${i},A,,xr,34`)), /500/],
		[file(`com.example.app,${"a".repeat(1_000_001)},,xr,34`), /1 MB/],
		[file(`com.example.app,${"é".repeat(500_001)},,xr,34`), /1 MB/],
	])("refuses an unusable file (%#)", async (csv, message) => {
		await expect(authedCaller(await createTestUser()).import.preview({ csv })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringMatching(message) });
	});

	it("names every unknown column in one error, with the closest template name when one is near, writing nothing", async () => {
		const caller = authedCaller(await createTestUser());
		const csv = "package_name,form_factor,foo,targt_sdk,bar,Owner Email\na.b,xr,1,34,2,x@example.com";
		const error = await caller.import.preview({ csv }).catch((reason: unknown) => reason);
		expect(error).toMatchObject({ code: "BAD_REQUEST" });
		expect((error as Error).message).toBe(`Unknown columns: “foo”, “targt_sdk” (did you mean “target_sdk”?), “bar”, “owner email” (did you mean “owner_email”?). The valid columns are: ${CSV_COLUMNS.join(", ")}.`);
		expect(await db.$count(playListing)).toBe(0);
	});

	it("keeps the single-column sentence, cuts long names and counts what it does not list", async () => {
		const caller = authedCaller(await createTestUser());
		const one = await caller.import.preview({ csv: "package_name,form_factor,colour\na.b,xr,red" }).catch((reason: unknown) => reason);
		// The message names the valid columns as well as the closest match.
		expect((one as Error).message).toBe(`Unknown column “colour”. The valid columns are: ${CSV_COLUMNS.join(", ")}.`);
		const long = "x".repeat(60);
		const many = ["package_name", "form_factor", long, "c1", "c2", "c3", "c4", "c5", "c6"].join(",");
		const error = await caller.import.preview({ csv: `${many}\n${["a.b", "xr", "", "", "", "", "", "", ""].join(",")}` }).catch((reason: unknown) => reason);
		expect((error as Error).message).toContain(`“${"x".repeat(40)}”`);
		expect((error as Error).message).not.toContain("x".repeat(41));
		expect((error as Error).message).toContain(`and ${7 - UNKNOWN_COLUMNS_LISTED} more`);
	});

	it("translates the unknown-column message in the account's language", async () => {
		const t = getTranslator("de");
		const user = await createTestUser();
		await expect(previewImport({ userId: user.id, type: "user", label: user.email }, "package_name,form_factor,titel\na.b,xr,x", t)).rejects.toMatchObject({ message: `Unbekannte Spalte „titel“ (meinten Sie „title“?). Gültige Spalten sind: ${CSV_COLUMNS.join(", ")}.` });
	});

	it("suggests a column only within a small distance and only when one name is closest", () => {
		expect(editDistance("targte_sdk", "target_sdk")).toBe(1);
		expect(closestColumn("titel")).toBe("title");
		expect(closestColumn("package-name")).toBe("package_name");
		expect(closestColumn("colour")).toBeNull();
		expect(closestColumn("zz")).toBeNull();
	});

	it("marks the rows beyond the listing limit", async () => {
		const caller = authedCaller(await almostFull());
		const csv = file(...[1, 2, 3, 4, 5].map((n) => `com.example.a${n},A${n},,xr,34`), "com.example.a1,,,phone_tablet,36");
		const preview = await caller.import.preview({ csv });
		expect(preview.rows.map((row) => row.action)).toEqual(["create", "create", "create", "over_limit", "over_limit", "update"]);
		expect(preview.rows[3]!.errors[0]!.message).toContain(String(ACCOUNT_CAPS.listings.max));
		// Typed: the page names these rows and keeps Apply for the rest.
		expect(preview.rows.map((row) => row.reason ?? null)).toEqual([null, null, null, "over_limit", "over_limit", null]);
		// Counted apart from the rows with errors.
		expect(preview.counts).toEqual({ create: 3, update: 1, unchanged: 0, error: 0, over_limit: 2 });
		expect((await caller.import.applyPreview({ csv, token: preview.token })).counts).toMatchObject({ create: 3, error: 0, over_limit: 2 });
		expect(await db.$count(playListing)).toBe(ACCOUNT_CAPS.listings.max);
	});

	it("previews a file that mixes invalid and valid rows without a limit error and applies the rows that fit", async () => {
		const caller = authedCaller(await almostFull());
		await caller.listing.create({ packageName: "com.example.kept", title: "Kept", targets: [{ formFactor: "phone_tablet", targetSdk: 35 }] });
		const csv = file(
			"com.example.new1,New one,,phone_tablet,35",
			"com.example.new2,New two,,phone_tablet,35",
			"com.example.bad1,,,phone_tablet,35",
			"com.example.bad2,Bad two,,phone_tablet,9999",
			"not a package,Broken,,phone_tablet,35",
			"com.example.kept,,,phone_tablet,35",
		);
		const preview = await caller.import.preview({ csv });
		expect(preview.counts).toEqual({ create: 2, update: 0, unchanged: 1, error: 3, over_limit: 0 });
		expect(preview.rows.some((row) => row.reason === "over_limit")).toBe(false);
		expect((await caller.import.applyPreview({ csv, token: preview.token })).counts).toMatchObject({ create: 2, error: 3 });
		expect(await db.$count(playListing)).toBe(ACCOUNT_CAPS.listings.max);

		// The account is full now: every further create is marked, and only those rows.
		const more = file("com.example.new3,New three,,phone_tablet,35", "com.example.new4,New four,,phone_tablet,35");
		const next = await caller.import.preview({ csv: more });
		expect(next.rows.map((row) => [row.action, row.reason ?? null])).toEqual([["over_limit", "over_limit"], ["over_limit", "over_limit"]]);
	});
});

// Rows over the listing limit are counted apart and still meet the duplicate check.
describe("rows over the listing limit", () => {
	it("reports a second identical new row as a duplicate of the first, not as a second over-limit row", async () => {
		const caller = authedCaller(await almostFull());
		for (const n of [1, 2, 3]) await caller.listing.create({ packageName: `com.example.f${n}`, title: `F${n}` });
		const csv = file("com.example.new,New,,xr,34", "com.example.new,New,,xr,34", "com.example.f1,,Acme,xr,34");
		const preview = await caller.import.preview({ csv });
		expect(preview.rows.map((row) => row.action)).toEqual(["over_limit", "error", "update"]);
		expect(preview.rows[1]!.errors).toEqual([{ column: "form_factor", message: "Line 2 already sets this package and form factor." }]);
		expect(preview.counts).toEqual({ create: 0, update: 1, unchanged: 0, error: 1, over_limit: 1 });
		// The rows that fit can still be applied.
		const applied = await caller.import.applyPreview({ csv, token: preview.token });
		expect(applied.counts).toEqual({ create: 0, update: 1, unchanged: 0, error: 1, over_limit: 1 });
		expect(await db.$count(listingTarget)).toBe(1);
	});
});

// Every row says what it changes, from the comparison that writes the events.
describe("row changes", () => {
	it("returns each changed field of an update with its value before and after, the same as History", async () => {
		const caller = authedCaller(await createTestUser());
		const { listingId } = await caller.listing.create({ packageName: "com.example.one", title: "Old title", targets: [{ formFactor: "xr", targetSdk: 33 }] });
		const csv = file("com.example.one,New title,,xr,34");
		const preview = await caller.import.preview({ csv });
		expect(preview.rows[0]!.action).toBe("update");
		expect(preview.rows[0]!.changes).toEqual([
			{ type: "listing_updated", before: { title: "Old title" }, after: { title: "New title" } },
			{ type: "target_updated", before: { formFactor: "xr", targetSdk: 33 }, after: { formFactor: "xr", targetSdk: 34 } },
		]);
		await caller.import.applyPreview({ csv, token: preview.token });
		const history = await caller.listing.events({ listingId, limit: 25, offset: 0 });
		const written = history.items.filter((event) => event.actor === "csv").map(({ type, before, after }) => ({ type, before, after }));
		expect(written.sort((a, b) => a.type.localeCompare(b.type))).toEqual([...preview.rows[0]!.changes].sort((a, b) => a.type.localeCompare(b.type)));
	});

	it("gives a new listing's main values, names a developer account the file creates, and leaves unchanged rows empty", async () => {
		const caller = authedCaller(await createTestUser());
		await caller.listing.create({ packageName: "com.example.same", title: "Same", targets: [{ formFactor: "xr", targetSdk: 34 }] });
		const csv = "package_name,title,client,owner,developer_account,form_factor,target_sdk,version_name,bundle_date\ncom.example.new,New,Acme,Rita,Studio One,phone_tablet,35,1.2.0,2026-06-30\ncom.example.same,,,,,xr,34,,";
		const preview = await caller.import.preview({ csv });
		const [created, same] = preview.rows;
		expect(created!.changes.map((change) => change.type)).toEqual(["listing_created", "target_added"]);
		expect(created!.changes[0]!.after).toMatchObject({ packageName: "com.example.new", title: "New", clientName: "Acme", ownerName: "Rita", developerAccountId: "new:Studio One" });
		expect(created!.changes[1]!.after).toEqual({ formFactor: "phone_tablet", targetSdk: 35, versionName: "1.2.0", bundleDate: "2026-06-30" });
		expect(preview.names.developerAccounts).toMatchObject({ "new:Studio One": "Studio One" });
		expect(same!.changes).toEqual([]);
		// A new account's random id never enters the signed outcome: the same file applies.
		expect((await caller.import.applyPreview({ csv, token: preview.token })).counts.create).toBe(1);
	});

	it("shows a confirmation the change would drop, without the automatic timestamps", async () => {
		const owner = await createTestUser();
		const caller = authedCaller(owner);
		await caller.listing.create({ packageName: "com.example.one", title: "One", exempt: true, exemptReason: "Internal only", exemptConfirmed: true });
		const preview = await caller.import.preview({ csv: "package_name,form_factor,exempt,exempt_reason\ncom.example.one,xr,yes,Staff app" });
		const listing = preview.rows[0]!.changes.find((change) => change.type === "listing_updated")!;
		expect(listing.before).toEqual({ exemptReason: "Internal only", exemptConfirmedBy: owner.email });
		expect(listing.after).toEqual({ exemptReason: "Staff app", exemptConfirmedBy: null });
	});

	it("answers CONFLICT when a stored value changed after the preview, even if the row is still an update", async () => {
		const caller = authedCaller(await createTestUser());
		const { listingId } = await caller.listing.create({ packageName: "com.example.one", title: "Seen" });
		const csv = file("com.example.one,From file,,xr,34");
		const { token } = await caller.import.preview({ csv });
		await caller.listing.update({ listingId, title: "Changed after the preview" });
		await expect(caller.import.applyPreview({ csv, token })).rejects.toMatchObject({ code: "CONFLICT" });
		expect((await caller.listing.one({ listingId })).title).toBe("Changed after the preview");
	});

	it("names only the account's own developer accounts", async () => {
		const other = authedCaller(await createTestUser());
		await other.developerAccount.create({ label: "Theirs" });
		const caller = authedCaller(await createTestUser());
		await caller.developerAccount.create({ label: "Mine" });
		const preview = await caller.import.preview({ csv: file("com.example.one,One,,xr,34") });
		expect(Object.values(preview.names.developerAccounts)).toEqual(["Mine"]);
	});
});

describe("import.applyPreview", () => {
	it("upserts by package and form factor, with one csv event per change", async () => {
		await createTestPolicyRule({ extensionUntil: null });
		const owner = await createTestUser();
		const caller = authedCaller(owner);
		const { listingId } = await caller.listing.create({ packageName: "com.example.one", title: "One", clientName: "Acme", targets: [{ formFactor: "phone_tablet", targetSdk: 34, versionCode: 5 }] });
		const csv = `${CSV_COLUMNS.join(",")}\r\ncom.example.one,,,Sam,sam@example.com,Main,phone_tablet,35,,,,approved,2090-01-01,,,"Line one\nline two"\r\ncom.example.two,"Two, the app",Other,,,MAIN,xr,34,10,1.0,2026-06-30,,,yes,\r\n`;
		const result = await apply(caller, csv);
		expect(result).toMatchObject({ counts: { create: 1, update: 1, unchanged: 0, error: 0 }, newDeveloperAccounts: ["Main"] });

		const one = await caller.listing.one({ listingId });
		expect(one).toMatchObject({
			title: "One", clientName: "Acme", ownerName: "Sam", ownerEmail: "sam@example.com", developerAccount: "Main", note: "Line one\nline two",
			targets: [{ targetSdk: 35, versionCode: 5, source: "csv", extensions: [{ state: "approved", approvedUntil: "2090-01-01", confirmedAt: null }], deadline: { status: "unverified", reason: "extension_unconfirmed", underlying: { status: "update_blocked" } } }],
			// A file claims, it never confirms: the unconfirmed approval leaves the listing as it really is.
			status: "update_blocked", unverifiedCount: 1,
		});
		const two = (await caller.listing.list({ search: "two" })).items[0]!;
		expect(two).toMatchObject({ title: "Two, the app", developerAccount: "Main", exempt: true, exemptConfirmedAt: null, status: "unverified", reason: "exemption_unconfirmed" });
		expect(await db.$count(developerAccount)).toBe(1);
		const trail = (await db.select().from(listingEvent)).filter((event) => event.actor === "csv");
		expect(trail.map((event) => event.type).sort()).toEqual(["extension_added", "listing_created", "listing_updated", "target_added", "target_updated"]);
		expect(trail.every((event) => event.userId === owner.id)).toBe(true);
	});

	it("claims an exemption and its reason, never confirms one, and a changed claim drops the confirmation", async () => {
		await createTestPolicyRule({ extensionUntil: null });
		const caller = authedCaller(await createTestUser());
		const header = "package_name,title,form_factor,target_sdk,exempt,exempt_reason";
		const claim = `${header}\ncom.example.one,One,phone_tablet,30,yes,Internal staff app`;
		await apply(caller, claim);
		const [listing] = (await caller.listing.list({})).items;
		// The unconfirmed claim marks the target; the listing still shows what it really is.
		expect(listing).toMatchObject({ exempt: true, exemptReason: "Internal staff app", exemptConfirmedAt: null, status: "overdue", unverifiedCount: 1, targets: [{ deadline: { status: "unverified", reason: "exemption_unconfirmed" } }] });

		// Confirmed in the app; the same file again changes nothing and keeps it, an empty cell keeps it too.
		await caller.listing.update({ listingId: listing!.listingId, exemptConfirmed: true });
		expect((await apply(caller, claim)).counts).toMatchObject({ unchanged: 1, update: 0 });
		expect((await apply(caller, `${header}\ncom.example.one,,phone_tablet,30,,`)).counts).toMatchObject({ unchanged: 1, update: 0 });
		expect((await caller.listing.list({})).items[0]).toMatchObject({ status: "exempt", exemptConfirmedAt: expect.any(String) });

		// Another reason is another claim: the confirmation goes, and the file cannot give it back.
		await apply(caller, claim.replace("Internal staff app", "Kiosk devices"));
		expect((await caller.listing.list({})).items[0]).toMatchObject({ exemptReason: "Kiosk devices", exemptConfirmedAt: null, exemptConfirmedBy: null, status: "overdue", targets: [{ deadline: { status: "unverified", reason: "exemption_unconfirmed" } }] });

		// A reason on a row that says "not exempt" contradicts itself; "no" clears the claim and its reason.
		const contradicting = await caller.import.preview({ csv: `${header}\ncom.example.one,,phone_tablet,30,no,Kiosk devices` });
		expect(contradicting.rows[0]!.errors.map((error) => error.column)).toEqual(["exempt_reason"]);
		await apply(caller, `${header}\ncom.example.one,,phone_tablet,30,no,`);
		expect((await caller.listing.list({})).items[0]).toMatchObject({ exempt: false, exemptReason: null, exemptConfirmedAt: null });
		expect((await caller.listing.list({})).items[0]!.status).not.toBe("exempt");
	});

	it("has no column that confirms a claim or answers the Play warning", async () => {
		expect(CSV_COLUMNS.filter((column) => /confirm|warning/.test(column))).toEqual([]);
		const { content } = await authedCaller(await createTestUser()).import.template();
		expect(content.split("\r\n")[0]!.replace("\uFEFF", "").split(",")).toEqual([...CSV_COLUMNS]);
	});

	it("changes nothing when the same file is imported again, and keeps confirmations", async () => {
		const rule = await createTestPolicyRule({ extensionUntil: null });
		const caller = authedCaller(await createTestUser());
		const csv = "package_name,title,form_factor,target_sdk,extension_state,extension_until,exempt\ncom.example.one,One,phone_tablet,34,approved,2090-01-01,no";
		await apply(caller, csv);
		const target = (await caller.listing.list({})).items[0]!.targets[0]!;
		await caller.listing.extension.update({ extensionId: target.extensions[0]!.extensionId, state: "approved", approvedUntil: "2090-01-01", confirmed: true });
		const before = await counts();
		expect((await apply(caller, csv)).counts).toEqual({ create: 0, update: 0, unchanged: 1, error: 0, over_limit: 0 });
		expect(await counts()).toEqual(before);
		expect((await caller.listing.list({})).items[0]!.status).toBe("extended");
		// Another end date is another claim.
		await apply(caller, csv.replace("2090-01-01", "2091-01-01"));
		expect(await db.select().from(listingExtension)).toMatchObject([{ policyRuleId: rule.policyRuleId, approvedUntil: "2091-01-01", confirmedAt: null }]);
	});

	it("refuses a future bundle date and an extension outside the rule's window, in the preview and the apply", async () => {
		await createTestPolicyRule({ extensionUntil: "2026-11-01" });
		const caller = authedCaller(await createTestUser());
		const ahead = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
		const csv = [
			"package_name,title,form_factor,target_sdk,bundle_date,extension_state,extension_until",
			`com.example.one,One,phone_tablet,34,${ahead},,`,
			"com.example.two,Two,phone_tablet,34,,approved,2026-11-02",
			"com.example.three,Three,phone_tablet,34,,approved,2026-11-01",
		].join("\n");
		const preview = await caller.import.preview({ csv });
		expect(preview.rows.map((row) => [row.action, row.errors.map((error) => error.column)])).toEqual([["error", ["bundle_date"]], ["error", ["extension_until"]], ["create", []]]);
		expect(preview.rows[0]!.errors[0]!.message).toContain("future");
		const result = await caller.import.applyPreview({ csv, token: preview.token });
		expect(result.counts).toMatchObject({ create: 1, error: 2 });
		expect(await db.$count(playListing)).toBe(1);
	});

	it("refuses another account, another file, an expired or a made-up token", async () => {
		const owner = await createTestUser();
		const caller = authedCaller(owner);
		const stranger = authedCaller(await createTestUser());
		const csv = file("com.example.one,One,,xr,34");
		const { token } = await caller.import.preview({ csv });
		const refused = (promise: Promise<unknown>) => expect(promise).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("preview") });
		const [expires, outcomes, signature] = token.split(".");
		await refused(stranger.import.applyPreview({ csv, token }));
		await refused(caller.import.applyPreview({ csv: csv.replace("34", "33"), token }));
		await refused(caller.import.applyPreview({ csv, token: [String(Number(expires) + 1), outcomes, signature].join(".") }));
		await refused(caller.import.applyPreview({ csv, token: "x" }));
		await refused(caller.import.applyPreview({ csv, token: `${token}.x` }));
		const actor = { userId: owner.id, type: "csv" as const, label: owner.email };
		const old = await previewImport(actor, csv, getTranslator("en"), Date.now() - 31 * 60_000);
		await refused(applyImport(actor, csv, old.token, getTranslator("en")));
		expect(await counts()).toEqual([0, 0, 0]);
	});

	it("asks for a new preview when the portfolio changed in between, also after a first apply", async () => {
		const caller = authedCaller(await createTestUser());
		const csv = file("com.example.one,One,,xr,34", "com.example.two,Two,,xr,34");
		const { token } = await caller.import.preview({ csv });
		await caller.listing.create({ packageName: "com.example.one", title: "Mine" });
		await expect(caller.import.applyPreview({ csv, token })).rejects.toMatchObject({ code: "CONFLICT" });
		expect(await db.$count(playListing)).toBe(1);
		const next = await caller.import.preview({ csv });
		await caller.import.applyPreview({ csv, token: next.token });
		const after = await counts();
		await expect(caller.import.applyPreview({ csv, token: next.token })).rejects.toMatchObject({ code: "CONFLICT" });
		expect(await counts()).toEqual(after);
	});

	it("applies one preview once when it is sent twice at the same moment", async () => {
		const caller = authedCaller(await createTestUser());
		const csv = file("com.example.one,One,,xr,34");
		const { token } = await caller.import.preview({ csv });
		const results = await Promise.allSettled([caller.import.applyPreview({ csv, token }), caller.import.applyPreview({ csv, token })]);
		expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
		expect(await counts()).toEqual([1, 1, 2]);
	});

	it("needs a published rule for an extension and respects the stored caps", async () => {
		const owner = await createTestUser();
		const caller = authedCaller(owner);
		const csv = "package_name,title,form_factor,extension_state,developer_account\ncom.example.one,One,xr,requested,\ncom.example.two,Two,xr,,New label";
		await db.insert(developerAccount).values(Array.from({ length: ACCOUNT_CAPS.developerAccounts.max }, (_, i) => ({ userId: owner.id, label: `L${i}` })));
		const { rows } = await caller.import.preview({ csv });
		expect(rows.map((row) => row.errors[0]!.column)).toEqual(["extension_state", "developer_account"]);
	});

	it("imports its own template, and 500 rows in one go", async () => {
		await createTestPolicyRule();
		const caller = authedCaller(await createTestUser());
		const template = await caller.import.template();
		expect(template.fileName).toMatch(/\.csv$/);
		expect((await apply(caller, template.content)).counts).toEqual({ create: 1, update: 0, unchanged: 0, error: 0, over_limit: 0 });
		const rows = Array.from({ length: 49 }, (_, i) => ["phone_tablet", "wear_os", "android_tv", "automotive", "xr"].map((factor) => `com.example.b${i},B${i},,${factor},34`)).flat();
		expect((await apply(caller, file(...rows))).counts).toEqual({ create: 49, update: 196, unchanged: 0, error: 0, over_limit: 0 });
		expect((await caller.listing.list({})).usage.active).toBe(50);
	});
});
