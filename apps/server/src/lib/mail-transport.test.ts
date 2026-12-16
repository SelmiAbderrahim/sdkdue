import { afterEach, describe, expect, it, vi } from "vitest";
import { resendErrorReason, sendMail } from "./mail-transport";

afterEach(() => vi.restoreAllMocks());

const input = { apiKey: "re_secret", from: "SDKDue <a@sdkdue.test>", to: "b@example.com", subject: "S", html: "<p>h</p>" };

describe("sendMail", () => {
	it("posts to Resend and returns the message id", async () => {
		const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "m1" })));
		await expect(sendMail({ ...input, text: "t", headers: { "List-Unsubscribe": "<x>" }, idempotencyKey: "k" })).resolves.toBe("m1");
		const [url, init] = fetch.mock.calls[0]!;
		expect(url).toBe("https://api.resend.com/emails");
		expect((init!.headers as Record<string, string>)["Idempotency-Key"]).toBe("k");
		expect(JSON.parse(init!.body as string)).toMatchObject({ to: ["b@example.com"], text: "t", headers: { "List-Unsubscribe": "<x>" } });
	});

	it("returns null when the provider sends no id", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("not json"));
		await expect(sendMail(input)).resolves.toBeNull();
	});

	it("throws with the status and a safe reason, never the provider's text", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ name: "invalid_api_key", message: "b@example.com bad" }), { status: 401 }));
		const error = await sendMail(input).catch((caught: Error & { httpStatus?: number }) => caught);
		expect(error).toMatchObject({ httpStatus: 401, message: "Resend API error (401, invalid_api_key): the Resend API key is invalid" });
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>", { status: 500 }));
		await expect(sendMail(input)).rejects.toThrow("Resend API error (500): check sender, credentials and provider limits");
	});
});

describe("resendErrorReason", () => {
	it("recognises named and unnamed failures", () => {
		expect(resendErrorReason("x")).toBeNull();
		expect(resendErrorReason("{}")).toBeNull();
		expect(resendErrorReason('{"name":"Bad Name"}')).toBeNull();
		expect(resendErrorReason('{"message":"The domain is not verified"}')?.code).toBe("domain_not_verified");
		expect(resendErrorReason('{"message":"You can only send testing emails"}')?.code).toBe("testing_recipient_only");
		expect(resendErrorReason('{"name":"some_other_error"}')).toEqual({ code: "some_other_error", hint: undefined });
	});
});
