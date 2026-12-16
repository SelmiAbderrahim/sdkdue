import { API_LEVEL_MAX, API_LEVEL_MIN } from "@sdkdue/db/listing-constants";
import type { TRPCError } from "@trpc/server";
import { type core, ZodError } from "zod";
import { getTranslator, type Translator } from "../lib/i18n";

export class SupportRequestError extends Error {
  constructor(readonly requestId: string) { super("Request failed"); }
}

/** A service constraint tied to a field, with a server-owned translation key. */
export class FieldValidationError extends Error {
	constructor(
		readonly field: string,
		readonly translationKey: string,
		/** Values for the message: formatted dates and numbers only, never user input. */
		readonly vars?: Record<string, string | number>,
	) {
		super("Field validation failed");
	}
}

/** Schema messages that are translation keys. Anything else in an issue may hold input and is dropped. */
const ISSUE_KEYS: Readonly<Record<string, Record<string, number>>> = {
	"validation.required": {},
	"validation.packageName": {},
	"validation.apiLevel": { min: API_LEVEL_MIN, max: API_LEVEL_MAX },
	"validation.date": {},
	"validation.httpsUrl": {},
	"validation.existingAboveUpdate": {},
};

/** The localized sentence for one Zod issue; never the issue's own text. */
export function issueMessage(issue: core.$ZodIssue, t: Translator): string {
	const vars = Object.hasOwn(ISSUE_KEYS, issue.message) ? ISSUE_KEYS[issue.message] : undefined;
	if (vars) return t(issue.message, vars);
	if (issue.path[0] === "botToken") return t("errors.telegramBotToken");
	if (issue.path[0] === "chatId") return t("errors.telegramChatId");
	if (issue.code === "invalid_format" && issue.format === "email") return t("validation.email");
	if (issue.code === "too_big" && issue.origin === "array" && issue.path[0] === "recipients") return t("validation.tooManyRecipients", { max: Number(issue.maximum) });
	if (issue.code === "too_small" && issue.origin === "string" && issue.minimum === 1) return t("validation.required");
	return t("validation.invalidField");
}

export interface ValidationErrors { fieldErrors: Record<string, string[] | undefined>; formErrors: string[] }

export function validationErrors(error: TRPCError, t: Translator): ValidationErrors | null {
	if (error.cause instanceof FieldValidationError) {
		return { fieldErrors: { [error.cause.field]: [t(error.cause.translationKey, error.cause.vars)] }, formErrors: [] };
	}
	if (!(error.cause instanceof ZodError)) return null;
	// flatten preserves field/form mapping. Never copy issue.message: custom
	// refinements and enum/type issues can embed input values or credentials.
	return error.cause.flatten((issue) => issueMessage(issue, t));
}

export function formatApiError<T extends { message: string; data: { code: string; stack?: string } }>(
	shape: T, error: TRPCError, t: Translator = getTranslator("en"), requestId?: string,
) {
	const validation = validationErrors(error, t);
	const { stack: _stack, ...data } = shape.data;
	return {
		...shape,
		message: validation ? t("validation.reviewFields")
			: error.code === "INTERNAL_SERVER_ERROR" ? error.cause instanceof SupportRequestError ? t("errors.requestFailed",{requestId:error.cause.requestId}) : requestId ? t("errors.requestFailed", { requestId }) : t("errors.internal") : shape.message,
		data: { ...data, ...(requestId ? { requestId } : {}), validationErrors: validation, ...(error.cause instanceof SupportRequestError ? {requestId:error.cause.requestId} : {}) },
	};
}
