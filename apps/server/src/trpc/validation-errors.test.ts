import { describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import { z, ZodRealError } from "zod";
import { formatApiError, FieldValidationError } from "./validation-errors";
import { DICTIONARIES, getTranslator, SUPPORTED_LANGUAGES } from "../lib/i18n";
import { apiCreateChannel, MAX_CHANNEL_RECIPIENTS } from "@sdkdue/db";

const shape = { message: "raw failure", code: -32600, data: { code: "BAD_REQUEST", stack: "private stack", httpStatus: 400 } };

describe("safe structured validation errors", () => {
	it.each(SUPPORTED_LANGUAGES)("localizes field/form errors in %s without copying issue messages", lang => {
		const t = getTranslator(lang);
		const cause = new ZodRealError([
			{ code: "custom", path: ["name"], message: "Bad Slug--!! private input" },
			{ code: "custom", path: ["requestConfig", "headers", 0], message: "Authorization: secret" },
			{ code: "custom", path: [], message: "SQL private failure" },
		]);
		const result = formatApiError(shape, new TRPCError({ code: "BAD_REQUEST", cause }), t);
		expect(result.message).toBe(t("validation.reviewFields"));
		expect(result.data.validationErrors).toEqual({ fieldErrors: { name: [t("validation.invalidField")], requestConfig: [t("validation.invalidField")] }, formErrors: [t("validation.invalidField")] });
		expect(result.data).not.toHaveProperty("stack");
		for (const secret of ["private", "Authorization", "secret", "SQL", "Bad Slug"]) expect(JSON.stringify(result)).not.toContain(secret);
		for (const key of ["validation.reviewFields", "validation.invalidField"]) expect(DICTIONARIES[lang][key]).toBeTruthy();
	});
	it.each(SUPPORTED_LANGUAGES)("names the recipient limit in %s", lang => {
		const t = getTranslator(lang);
		const parsed = apiCreateChannel.safeParse({ type: "email", name: "Mail", recipients: Array.from({ length: MAX_CHANNEL_RECIPIENTS + 1 }, (_, i) => `a${i}@example.com`) });
		if (parsed.success) throw new Error("Fixture must exceed the recipient limit");
		const message = formatApiError(shape, new TRPCError({ code: "BAD_REQUEST", cause: parsed.error }), t).data.validationErrors?.fieldErrors.recipients?.[0];
		expect(message).toBe(t("validation.tooManyRecipients", { max: MAX_CHANNEL_RECIPIENTS }));
		expect(message).toContain(String(MAX_CHANNEL_RECIPIENTS));
		expect(message).not.toContain("{{");
	});
	it("maps nested Zod problems to the top-level control", () => {
		const parsed = z.object({ config: z.object({ count: z.number() }) }).safeParse({ config: { count: "secret" } });
		if (parsed.success) throw new Error("Fixture must fail");
		expect(formatApiError(shape, new TRPCError({ code: "BAD_REQUEST", cause: parsed.error })).data.validationErrors?.fieldErrors).toEqual({ config: [getTranslator("en")("validation.invalidField")] });
	});
	it("maps a service field error without exposing the submitted value", () => {
		const result = formatApiError(shape, new TRPCError({ code: "BAD_REQUEST", cause: new FieldValidationError("url", "errors.destinationBlocked") }));
		expect(result.data.validationErrors?.fieldErrors.url).toEqual([getTranslator("en")("errors.destinationBlocked")]);
	});
	it("preserves useful domain errors and masks internal errors", () => {
		expect(formatApiError({ ...shape, message: "Page changed. Reload before saving." }, new TRPCError({ code: "CONFLICT" })).message).toBe("Page changed. Reload before saving.");
		const result = formatApiError(shape, new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "database password" }));
		expect(result.message).toBe(getTranslator("en")("errors.internal"));
		expect(result.data.validationErrors).toBeNull();
		expect(result.data).not.toHaveProperty("stack");
	});
});
