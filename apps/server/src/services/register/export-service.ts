/**
 * `register.exportCsv` / `register.exportPdf`: the exception register as a file, built from the shared row builder
 * (`buildRegister`, also behind `GET /api/v1/register`), logged in `register_export` and limited per account.
 *
 * The language is the account's.
 *
 * @module services/register/export-service
 */
import { accountPreference, db, developerAccount, type RegisterExportInput, registerExport, user } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { createClientBuckets } from "../../lib/client-buckets";
import { getEffectiveLanguage, getTranslator, type SupportedLanguage, type Translator } from "../../lib/i18n";
import { buildRegister } from "../listings/register";
import { registerCsv } from "./csv";
import { markSetupSteps } from "../engagement/setup-progress";
import { registerPdf } from "./pdf";
import { registerDocument } from "./table";

/** 20 exports per account per hour, both formats together. */
export const registerExports = createClientBuckets({ limit: 20, windowMs: 60 * 60_000, capacity: 4096 });

export interface RegisterFile {
	filename: string;
	mimeType: string;
	/** UTF-8 text for CSV, base64 for PDF. */
	content: string;
	encoding: "utf8" | "base64";
	rows: number;
}

async function account(userId: string, developerAccountId: string | undefined) {
	const [[row], [devAccount]] = await Promise.all([
		db.select({ name: user.name, locale: accountPreference.locale }).from(user).leftJoin(accountPreference, eq(accountPreference.userId, user.id)).where(eq(user.id, userId)),
		developerAccountId
			? db
					.select({ label: developerAccount.label })
					.from(developerAccount)
					.where(and(eq(developerAccount.userId, userId), eq(developerAccount.developerAccountId, developerAccountId)))
			: Promise.resolve([]),
	]);
	return { name: row?.name ?? "", language: getEffectiveLanguage({ userPreference: row?.locale }), developerAccount: devAccount?.label ?? null };
}

function filterText(t: Translator, input: RegisterExportInput, developerAccountLabel: string | null): string[] {
	return [
		...(input.client ? [t("register.filter.client", { value: input.client })] : []),
		...(developerAccountLabel ? [t("register.filter.account", { value: developerAccountLabel })] : []),
		...(input.formFactor ? [t("register.filter.formFactor", { value: t(`formFactor.${input.formFactor}`) })] : []),
		...(input.statuses?.length ? [t("register.filter.status", { value: input.statuses.map((status) => t(`status.${status}`)).join(", ") })] : []),
	];
}

export async function exportRegister(userId: string, format: "csv" | "pdf", input: RegisterExportInput, t: Translator, now = new Date()): Promise<RegisterFile> {
	if (!registerExports.admit(userId)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: t("errors.registerExportLimit") });
	const owner = await account(userId, input.developerAccountId);
	const register = await buildRegister(
		userId,
		{ client: input.client, developerAccountId: input.developerAccountId, formFactor: input.formFactor, statuses: input.statuses },
		now,
	);
	const language: SupportedLanguage = owner.language;
	const document = registerDocument(register, {
		language,
		preparedFor: input.preparedFor ?? owner.name,
		filters: filterText(getTranslator(language), input, owner.developerAccount),
	});
	const file =
		format === "csv"
			? { content: registerCsv(document), encoding: "utf8" as const, mimeType: "text/csv; charset=utf-8" }
			: { content: (await registerPdf(document, { now })).toString("base64"), encoding: "base64" as const, mimeType: "application/pdf" };
	await db.insert(registerExport).values({
		userId,
		format,
		filters: {
			...(input.statuses ? { statuses: input.statuses } : {}),
			...(input.formFactor ? { formFactor: input.formFactor } : {}),
			...(input.client ? { client: true } : {}),
			...(input.developerAccountId ? { developerAccountId: input.developerAccountId } : {}),
			...(input.preparedFor ? { preparedFor: true } : {}),
		},
		rowCount: register.rows.length,
		ruleVersion: document.ruleVersion,
		createdAt: now.toISOString(),
		updatedAt: now.toISOString(),
	});
	await markSetupSteps(userId, ["export"]);
	return { filename: `sdkdue-register-${register.date}.${format}`, ...file, rows: register.rows.length };
}
