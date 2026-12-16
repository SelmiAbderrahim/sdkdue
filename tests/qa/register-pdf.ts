// Exception register PDF fixture (`make register-pdf-check`): renders the register from the shared document builder
// in English and Arabic with a fixed clock and 34 mixed-script rows, so several pages, the repeated table header
// and the page numbers are exercised. Mounted as apps/server/qa-register-pdf.ts; writes to /out. No database.
import { writeFileSync } from "node:fs";
import { registerDocument } from "./src/services/register/table";
import { registerPdf } from "./src/services/register/pdf";
import { registerCsv } from "./src/services/register/csv";

const rows = Array.from({ length: 34 }, (_, i) => ({
	title: i % 3 === 0 ? "تطبيق المتجر" : `Field Service ${i}`,
	packageName: `com.acme.field.service${i}`,
	client: i % 2 ? "Acme Logistics GmbH" : "مؤسسة النور",
	owner: i % 4 ? "Lena Fischer" : null,
	evidence: i % 5 ? { kind: "pull_request" as const, url: `https://git.example.com/acme/app/pull/${i}`, note: null, recordedAt: "2026-11-20T10:00:00.000Z" } : null,
	note: i % 6 ? "Waiting for SDK 35 support in the maps library (v4.2)." : null,
	formFactor: "phone_tablet" as const,
	targetSdk: 33 + (i % 2),
	extension: i % 7 === 0 ? { state: "approved" as const, approvedUntil: "2027-11-01", confirmed: i % 2 === 0 } : null,
	requiredSdk: 35,
	existingMinSdk: 34,
	status: (["due", "overdue", "extended", "unverified", "update_blocked"] as const)[i % 5],
	reason: "rule_ahead",
	governingDate: "2027-08-31",
	days: 260 - i * 20,
	rule: { cycle: "2026", version: 1 },
}));
const register = { date: "2026-12-13", ruleSet: [{ cycle: "2026", formFactor: "phone_tablet", version: 1, checkedAt: "2026-12-01", sourceUrl: "https://x" }], compliantCount: 12, rows } as never;
for (const language of ["en", "ar"] as const) {
	const doc = registerDocument(register, { language, preparedFor: language === "ar" ? "شركة الأفق" : "Acme Logistics GmbH", filters: [] });
	writeFileSync(`/out/register-${language}.pdf`, await registerPdf(doc, { now: new Date("2026-12-13T10:00:00Z") }));
	writeFileSync(`/out/register-${language}.csv`, registerCsv(doc));
}
console.log("ok");
