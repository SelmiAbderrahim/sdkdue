// Where support mail goes and what it says. sendMail is mocked; no network is touched.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTranslator } from "../../../lib/i18n";
import { deliverSupportEmail, supportDelivery, type SupportEmailInput } from "../support-service";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("../../../lib/mail-transport", () => ({ sendMail: (...a: unknown[]) => sendMail(...a) }));

beforeEach(() => {
	vi.stubEnv("SUPPORT_INBOX_ADDRESS", "support@sdkdue.test");
	vi.stubEnv("RESEND_API_KEY", "re_test");
	vi.stubEnv("EMAIL_FROM", "SDKDue <ops@sdkdue.test>");
	sendMail.mockReset();
});
afterEach(() => {
	vi.unstubAllEnvs();
});

const input = (overrides: Partial<SupportEmailInput> = {}): SupportEmailInput => ({ t: getTranslator("en"), category: "technical", message: "Something is broken", userEmail: "user@example.com", ...overrides });

describe("supportDelivery", () => {
	it("needs an inbox and a mail key", () => {
		expect(supportDelivery()).toEqual({ inbox: "support@sdkdue.test", apiKey: "re_test", from: "SDKDue <ops@sdkdue.test>" });
		vi.stubEnv("RESEND_API_KEY", "");
		expect(supportDelivery()).toBeNull();
		vi.stubEnv("RESEND_API_KEY", "re_test");
		vi.stubEnv("SUPPORT_INBOX_ADDRESS", " ");
		expect(supportDelivery()).toBeNull();
	});
});

describe("deliverSupportEmail", () => {
	it("throws when the inbox is not configured", async () => {
		vi.stubEnv("SUPPORT_INBOX_ADDRESS", "");
		await expect(deliverSupportEmail(input())).rejects.toThrow(/not configured/i);
		expect(sendMail).not.toHaveBeenCalled();
	});

	it("sends the request to the inbox and escapes what the person wrote", async () => {
		await deliverSupportEmail(input({ message: "<script>alert(1)</script>" }));
		expect(sendMail).toHaveBeenCalledTimes(1);
		const mail = sendMail.mock.calls[0]![0] as { apiKey: string; from: string; to: string; subject: string; html: string };
		expect(mail).toMatchObject({ apiKey: "re_test", from: "SDKDue <ops@sdkdue.test>", to: "support@sdkdue.test", subject: expect.stringContaining("technical") });
		expect(mail.html).toContain("user@example.com");
		expect(mail.html).toContain("&lt;script&gt;");
		expect(mail.html).not.toContain("<script>");
	});
});
