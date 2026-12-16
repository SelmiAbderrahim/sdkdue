import { describe, expect, it } from "vitest";
import { authFailureKey } from "./auth-failure";

describe("authFailureKey", () => {
	it("recognises a rate limit and keeps the fallback for everything else", () => {
		expect(authFailureKey({ status: 429 }, "auth:login.error")).toBe("auth:ux.rateLimited");
		expect(authFailureKey({ status: "429" }, "auth:login.error")).toBe("auth:ux.rateLimited");
		for (const error of [{ status: 401 }, { status: 422 }, { status: 500 }, { message: "x" }, null, undefined, "429", 429]) expect(authFailureKey(error, "auth:login.error")).toBe("auth:login.error");
	});

	it("names an email that already has an account", () => {
		expect(authFailureKey({ status: 422, code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }, "auth:signup.error")).toBe("auth:signup.emailTaken");
		expect(authFailureKey({ status: 422, code: "USER_ALREADY_EXISTS" }, "auth:signup.error")).toBe("auth:signup.emailTaken");
		expect(authFailureKey({ status: 500, code: "FAILED_TO_CREATE_USER" }, "auth:signup.error")).toBe("auth:signup.error");
	});

	it("names invalid email and password-length failures", () => {
		expect(authFailureKey({ status: 400, code: "INVALID_EMAIL" }, "auth:signup.error")).toBe("auth:signup.emailInvalid");
		expect(authFailureKey({ status: 400, code: "INVALID_EMAIL_FORMAT" }, "auth:signup.error")).toBe("auth:signup.emailInvalid");
		expect(authFailureKey({ status: 400, code: "PASSWORD_TOO_SHORT" }, "auth:signup.error")).toBe("auth:ux.passwordRequirements");
		expect(authFailureKey({ status: 400, code: "PASSWORD_TOO_LONG" }, "auth:signup.error")).toBe("auth:signup.passwordTooLong");
	});
});
