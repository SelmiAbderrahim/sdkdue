// ---------------------------------------------------------------------------
// support.* router integration tests (real Postgres, mocked email delivery).
//
// Covers: delivery success and failure, the unconfigured form, validation,
// throttle, user scoping and support.info.
// ---------------------------------------------------------------------------

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

import { db, supportRequest } from "@sdkdue/db";

import {
	createTestSupportRequest,
	createTestUser,
	useCleanDatabase,
} from "../../../../test/db";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));

vi.mock("../../../lib/mail-transport", () => ({ sendMail: (...a: unknown[]) => sendMail(...a) }));

useCleanDatabase();

const originalEnv = { ...process.env };

function configureInbox(): void {
	process.env.SUPPORT_INBOX_ADDRESS = "support@sdkdue.test";
	process.env.RESEND_API_KEY = "re_test";
	process.env.EMAIL_FROM = "SDKDue <ops@sdkdue.test>";
}

beforeEach(() => {
	configureInbox();
	sendMail.mockReset();
	sendMail.mockResolvedValue(undefined);
});

afterEach(() => {
	process.env = { ...originalEnv };
	vi.restoreAllMocks();
});

describe("support.submit", () => {
	it("stores the request, mails it and stamps the delivery", async () => {
		const u = await createTestUser({ email: "person@sdkdue.test" });
		expect(await authedCaller({ id: u.id, email: u.email }).support.submit({ category: "technical", message: "Export stuck" })).toEqual({ status: "delivered" });
		const [row] = await db.select().from(supportRequest).where(eq(supportRequest.userId, u.id));
		expect(row).toMatchObject({ category: "technical", message: "Export stuck", deliveredAt: expect.any(String) });
		expect(sendMail.mock.calls[0]?.[0]).toMatchObject({ to: "support@sdkdue.test", html: expect.stringContaining("person@sdkdue.test") });
	});

	it("keeps the request and says it was not sent when the mail fails", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		sendMail.mockRejectedValueOnce(new Error("Resend 500"));
		const u = await createTestUser({ email: "private-person@sdkdue.test" });
		await expect(authedCaller({ id: u.id, email: u.email }).support.submit({ category: "account", message: "Please help" })).rejects.toMatchObject({ message: "Your message could not be sent. Try again in a few minutes." });
		const rows = await db.select().from(supportRequest).where(eq(supportRequest.userId, u.id));
		expect(rows).toMatchObject([{ message: "Please help", deliveredAt: null }]);
		const line = String(error.mock.calls[0]?.[0]);
		expect(JSON.parse(line)).toEqual({ event: "support.delivery_failed", error: "Error" });
		expect(line).not.toContain("private-person");
		sendMail.mockRejectedValueOnce("odd");
		await expect(authedCaller({ id: u.id, email: u.email }).support.submit({ category: "account", message: "Again" })).rejects.toThrow();
		expect(JSON.parse(String(error.mock.calls[1]?.[0]))).toMatchObject({ error: "unknown" });
	});

	it.each(["SUPPORT_INBOX_ADDRESS", "RESEND_API_KEY"])("refuses and stores nothing without %s", async (name) => {
		delete process.env[name];
		const u = await createTestUser();
		await expect(authedCaller({ id: u.id, email: u.email }).support.submit({ category: "other", message: "Just saying hi" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: "The support form is not available on this site." });
		expect(sendMail).not.toHaveBeenCalled();
		expect(await db.$count(supportRequest)).toBe(0);
	});

	it("escapes HTML in the delivered email body", async () => {
		configureInbox();
		const u = await createTestUser();
		await authedCaller({ id: u.id, email: u.email }).support.submit({
			category: "technical",
			message: "<script>alert('xss')</script>",
		});
		const html = sendMail.mock.calls[0]?.[0].html as string;
		expect(html).not.toContain("<script>alert('xss')</script>");
		expect(html).toContain("&lt;script&gt;");
	});

	it("rejects an empty message", async () => {
		const u = await createTestUser();
		await expect(
			authedCaller({ id: u.id, email: u.email }).support.submit({
				category: "technical",
				message: "",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	it("enforces the 5,000-character limit on the server, not just in the browser", async () => {
		const u = await createTestUser();
		const caller = authedCaller({ id: u.id, email: u.email });
		await expect(
			caller.support.submit({ category: "technical", message: "x".repeat(5001) }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			caller.support.submit({ category: "technical", message: "   \n\t  " }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		const accepted = await caller.support.submit({ category: "technical", message: "y".repeat(5000) });
		expect(accepted.status).toBe("delivered");
	});

	it("rejects an invalid category", async () => {
		const u = await createTestUser();
		await expect(
			authedCaller({ id: u.id, email: u.email }).support.submit({
				// @ts-expect-error — exercising runtime validation
				category: "nonsense",
				message: "hello",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	it("throttles rapid repeat submissions per user", async () => {
		const u = await createTestUser();
		// Three recent rows fill the rolling window.
		await createTestSupportRequest(u.id);
		await createTestSupportRequest(u.id);
		await createTestSupportRequest(u.id);

		await expect(
			authedCaller({ id: u.id, email: u.email }).support.submit({
				category: "technical",
				message: "rate me",
			}),
		).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
	});

	it("scopes the throttle and rows to the caller", async () => {
		const u = await createTestUser({ email: "a@sdkdue.test" });
		const other = await createTestUser({ email: "b@sdkdue.test" });
		// Another user's requests must not count against this caller.
		await createTestSupportRequest(other.id);
		await createTestSupportRequest(other.id);
		await createTestSupportRequest(other.id);

		const res = await authedCaller({ id: u.id, email: u.email }).support.submit({
			category: "technical",
			message: "still allowed",
		});
		expect(res.status).toBe("delivered");

		const mine = await db.query.supportRequest.findMany({
			where: and(eq(supportRequest.userId, u.id)),
		});
		expect(mine).toHaveLength(1);
	});

	it("requires authentication", async () => {
		await expect(
			publicCaller().support.submit({ category: "technical", message: "hi" }),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});
});

describe("support.info", () => {
	it("says whether the form can be offered, and nothing about the inbox", async () => {
		const u = await createTestUser();
		const caller = authedCaller({ id: u.id, email: u.email });
		expect(await caller.support.info()).toEqual({ available: true });
		delete process.env.SUPPORT_INBOX_ADDRESS;
		expect(await caller.support.info()).toEqual({ available: false });
	});

	it("requires authentication", async () => {
		await expect(publicCaller().support.info()).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
	});
});
