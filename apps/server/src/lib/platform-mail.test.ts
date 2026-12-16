import { afterEach, describe, expect, it, vi } from "vitest";
import { missingMailSetting, platformMailConfigured, platformMailSettings } from "./platform-mail";

afterEach(() => void vi.unstubAllEnvs());

function setMail(key: string | undefined, from: string | undefined) {
	vi.stubEnv("RESEND_API_KEY", key);
	vi.stubEnv("EMAIL_FROM", from);
}

describe("platform mail settings", () => {
	it.each([
		[undefined, undefined, "RESEND_API_KEY"],
		["", "Ops <ops@sdkdue.test>", "RESEND_API_KEY"],
		["re_key", undefined, "EMAIL_FROM"],
		["re_key", " ", "EMAIL_FROM"],
	])("is off with key %j and sender %j, and names what is missing", (key, from, missing) => {
		setMail(key, from);
		expect(platformMailSettings()).toBeNull();
		expect(platformMailConfigured()).toBe(false);
		expect(missingMailSetting()).toBe(missing);
	});

	it("is on with both values", () => {
		setMail("re_key", "Ops <ops@sdkdue.test>");
		expect(platformMailSettings()).toEqual({ apiKey: "re_key", from: "Ops <ops@sdkdue.test>" });
		expect(platformMailConfigured()).toBe(true);
		expect(missingMailSetting()).toBeNull();
	});
});
