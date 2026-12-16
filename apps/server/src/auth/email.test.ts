import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock the Resend SDK so no real email is sent. `sendMock` is the stand-in for
// `new Resend(key).emails.send(...)`.
const { sendMock, resendCtor } = vi.hoisted(() => ({
	sendMock: vi.fn(),
	resendCtor: vi.fn(),
}));

vi.mock("resend", () => ({
	Resend: resendCtor.mockImplementation(() => ({
		emails: { send: sendMock },
	})),
}));

beforeEach(() => {
	vi.resetModules();
	sendMock.mockReset();
	// Re-apply the constructor implementation each run (afterEach restores mocks).
	resendCtor.mockReset();
	resendCtor.mockImplementation(function () { return { emails: { send: sendMock } }; });
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

const email = {
	to: "user@example.com",
	subject: "Verify your SDKDue email",
	html: "<p>hi</p>",
};

describe("sendAuthEmail", () => {
	it("logs instead of sending when RESEND_API_KEY is unset", async () => {
		vi.stubEnv("RESEND_API_KEY", undefined);
		const info = vi.spyOn(console, "info").mockImplementation(() => {});
		const { sendAuthEmail } = await import("./email");

		await sendAuthEmail(email);

		expect(sendMock).not.toHaveBeenCalled();
		expect(info).toHaveBeenCalledTimes(2);
		expect(info.mock.calls[0]?.[0]).toContain("RESEND_API_KEY unset");
		expect(JSON.stringify(info.mock.calls)).not.toContain(email.to);
	});

	it.each([undefined, "", "  "])("sends nothing and says so with a key but EMAIL_FROM %j", async (from) => {
		vi.stubEnv("RESEND_API_KEY", "re_test");
		vi.stubEnv("EMAIL_FROM", from);
		const info = vi.spyOn(console, "info").mockImplementation(() => {});
		const { sendAuthEmail } = await import("./email");

		await sendAuthEmail(email);

		expect(resendCtor).not.toHaveBeenCalled();
		expect(sendMock).not.toHaveBeenCalled();
		expect(info.mock.calls[0]?.[0]).toContain("EMAIL_FROM unset");
		expect(JSON.stringify(info.mock.calls)).not.toContain(email.to);
	});

	it("sends from EMAIL_FROM and caches the client", async () => {
		vi.stubEnv("RESEND_API_KEY", "re_test");
		vi.stubEnv("EMAIL_FROM", "Alerts <alerts@sdkdue.test>");
		sendMock.mockResolvedValue({ error: null });
		const { sendAuthEmail } = await import("./email");

		await sendAuthEmail(email);
		await sendAuthEmail(email);

		expect(sendMock).toHaveBeenCalledTimes(2);
		expect(sendMock.mock.calls[0]?.[0]).toMatchObject({
			from: "Alerts <alerts@sdkdue.test>",
			to: email.to,
			subject: email.subject,
		});
		// Client is created once and reused across calls.
		expect(resendCtor).toHaveBeenCalledTimes(1);
	});

	it("throws when the provider returns an error", async () => {
		vi.stubEnv("RESEND_API_KEY", "re_test");
		vi.stubEnv("EMAIL_FROM", "Alerts <alerts@sdkdue.test>");
		sendMock.mockResolvedValue({ error: { message: "rate limited" } });
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		const { sendAuthEmail } = await import("./email");

		await expect(sendAuthEmail(email)).rejects.toThrow(/rate limited/);
		expect(err).toHaveBeenCalled();
	});

	it("gives up on a provider that never answers", async () => {
		vi.useFakeTimers();
		vi.stubEnv("RESEND_API_KEY", "re_test");
		vi.stubEnv("EMAIL_FROM", "Alerts <alerts@sdkdue.test>");
		sendMock.mockImplementation(() => new Promise(() => undefined));
		const { sendAuthEmail } = await import("./email");
		const pending = sendAuthEmail(email);
		const assertion = expect(pending).rejects.toMatchObject({ code: "ETIMEDOUT" });
		await vi.advanceTimersByTimeAsync(15_000);
		await assertion;
		vi.useRealTimers();
	});
});
