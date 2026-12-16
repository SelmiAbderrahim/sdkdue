import { db, DEADLINE_STATUSES, registerExport } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestPolicyRule, createTestUser, useCleanDatabase } from "../../../test/db";
import { authedCaller } from "../../../test/trpc-caller";
import { getTranslator } from "../../lib/i18n";
import { exportRegister } from "./export-service";
import { REGISTER_COLUMNS } from "./table";

useCleanDatabase();

const NOW = new Date("2027-01-30T10:00:00Z");

beforeEach(async () => {
	await createTestPolicyRule({ cycle: "2026", newUpdateMinApi: 35, existingMinApi: 34, effectiveDate: "2027-03-01", extensionUntil: "2027-11-01", checkedAt: "2027-01-15" });
});
afterEach(() => {
	vi.unstubAllEnvs();
});

async function portfolio(name = "Studio Nord") {
	const owner = await createTestUser({ name });
	const caller = authedCaller(owner);
	const add = (title: string, clientName: string, targetSdk: number, formFactor: "phone_tablet" | "wear_os" = "phone_tablet") =>
		caller.listing.create({ packageName: `com.${name.toLowerCase().replace(/[^a-z]/g, "")}.${title.toLowerCase().replace(/[^a-z]/g, "")}`, title, clientName, ownerName: "Lena", targets: [{ formFactor, targetSdk }] });
	await add("Field App", "Acme", 33);
	await add("=HYPERLINK(1)", "Acme", 35);
	await add("Shop App", "Beta", 34);
	return { owner, caller };
}

const csvLines = (content: string) => content.slice(1).split("\r\n");

describe("register exports", () => {
	it("builds the CSV with the spec's 13 columns, header, summary and footer, and logs it without client text", async () => {
		const { owner } = await portfolio();
		const file = await exportRegister(owner.id, "csv", { preparedFor: "Acme board" }, getTranslator("en"), NOW);
		expect(file).toMatchObject({ filename: "sdkdue-register-2027-01-30.csv", encoding: "utf8", mimeType: "text/csv; charset=utf-8", rows: 2 });
		expect(REGISTER_COLUMNS).toHaveLength(13);
		const lines = csvLines(file.content);
		expect(file.content.startsWith("﻿")).toBe(true);
		expect(lines.join("\n")).toContain("Prepared for: Acme board");
		expect(lines.join("\n")).toContain("2026");
		const header = lines.find((line) => line.startsWith("Listing,"))!;
		expect(header.split(",")).toEqual(["Listing", "Package name", "Client", "Form factor", "Target API", "Required API", "Status", "Date", "Days", "Owner", "Extension", "Latest evidence", "Note"]);
		expect(lines.join("\n")).not.toContain("HYPERLINK"); // compliant listings are not exceptions
		expect(lines.join("\n")).toContain("not affiliated");

		const [logged] = await db.select().from(registerExport).where(eq(registerExport.userId, owner.id));
		expect(logged).toMatchObject({ format: "csv", rowCount: 2, filters: { preparedFor: true } });
		expect(JSON.stringify(logged)).not.toContain("Acme");
	});

	it("filters by client, form factor and status", async () => {
		const { owner } = await portfolio();
		const t = getTranslator("en");
		expect((await exportRegister(owner.id, "csv", { client: "Beta" }, t, NOW)).rows).toBe(1);
		expect((await exportRegister(owner.id, "csv", { formFactor: "wear_os" }, t, NOW)).rows).toBe(0);
		expect((await exportRegister(owner.id, "csv", { statuses: ["compliant"] }, t, NOW)).rows).toBe(0);
		expect((await exportRegister(owner.id, "csv", { statuses: DEADLINE_STATUSES.filter((status) => status !== "compliant") }, t, NOW)).rows).toBe(2);
	});

	it("never exports another account's rows", async () => {
		const { owner } = await portfolio("Studio Nord");
		const victim = await portfolio("Victim Labs");
		const account = await victim.caller.developerAccount.create({ label: "Victim console" });
		const theirs = await exportRegister(owner.id, "csv", { developerAccountId: account.developerAccountId }, getTranslator("en"), NOW);
		expect(theirs.rows).toBe(0);
		expect(theirs.content).not.toContain("Victim console");
		const all = await exportRegister(owner.id, "csv", {}, getTranslator("en"), NOW);
		expect(all.rows).toBe(2);
		expect(all.content).not.toContain("victimlabs");
	});

	it("writes PDF with fonts embedded, in English and Arabic", async () => {
		const { owner } = await portfolio();
		for (const language of ["en", "ar"] as const) {
			const file = await exportRegister(owner.id, "pdf", { preparedFor: "عميل" }, getTranslator(language), NOW);
			const bytes = Buffer.from(file.content, "base64");
			expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
			expect(bytes.toString("latin1")).toContain("/FontFile2");
			expect(file).toMatchObject({ filename: "sdkdue-register-2027-01-30.pdf", mimeType: "application/pdf", rows: 2 });
		}
		expect(await db.$count(registerExport, eq(registerExport.format, "pdf"))).toBe(2);
	});

	it("limits exports per account", async () => {
		const { owner } = await portfolio();
		const t = getTranslator("en");
		for (let index = 0; index < 20; index += 1) await exportRegister(owner.id, "csv", {}, t, NOW);
		await expect(exportRegister(owner.id, "csv", {}, t, NOW)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
		expect(await db.$count(registerExport)).toBe(20);
	});
});
