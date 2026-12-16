import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { VerifyEmailBanner } from "./verify-email-banner";

vi.mock("react-i18next", () => reactI18nextMock());

const useSession = vi.fn();
const sendVerificationEmail = vi.fn();
vi.mock("@/lib/auth-client", () => ({
	useSession: () => useSession(),
	authClient: {
		sendVerificationEmail: (args: unknown) => sendVerificationEmail(args),
	},
}));

const useConfig = vi.fn();
vi.mock("@/hooks/useConfig", () => ({
	useConfig: () => useConfig(),
}));

const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock("@/lib/toast", () => ({
	toast: {
		error: (m: unknown) => toastError(m),
		success: (m: unknown) => toastSuccess(m),
	},
}));

function setSession(user: Record<string, unknown> | null) {
	useSession.mockReturnValue({ data: user ? { user } : null });
}

beforeEach(() => {
	vi.clearAllMocks();
	window.sessionStorage.clear();
	useConfig.mockReturnValue({ data: { requireEmailVerification: true } });
});

describe("VerifyEmailBanner visibility", () => {
	it("renders when verification is required and the user is unverified", () => {
		setSession({ email: "a@b.com", emailVerified: false });
		render(<VerifyEmailBanner />);
		expect(
			screen.getByText("auth:verifyBanner.title"),
		).toBeInTheDocument();
	});

	it("renders nothing when verification is not required", () => {
		useConfig.mockReturnValue({ data: { requireEmailVerification: false } });
		setSession({ email: "a@b.com", emailVerified: false });
		const { container } = render(<VerifyEmailBanner />);
		expect(container).toBeEmptyDOMElement();
	});

	it("renders nothing when the email is already verified", () => {
		setSession({ email: "a@b.com", emailVerified: true });
		const { container } = render(<VerifyEmailBanner />);
		expect(container).toBeEmptyDOMElement();
	});

	it("renders nothing when there is no email", () => {
		setSession({ email: undefined, emailVerified: false });
		const { container } = render(<VerifyEmailBanner />);
		expect(container).toBeEmptyDOMElement();
	});

	it("holds its place while the policy loads for an unverified account, and nothing for a verified one", () => {
		useConfig.mockReturnValue({ data: undefined, isLoading: true });
		setSession({ email: "a@b.com", emailVerified: false });
		const { container, unmount } = render(<VerifyEmailBanner />);
		expect(container.querySelector('[data-verify-banner="pending"]')).toHaveClass("min-h-11");
		unmount();
		setSession({ email: "a@b.com", emailVerified: true });
		expect(render(<VerifyEmailBanner />).container).toBeEmptyDOMElement();
	});

	it("is one compact line: the description only from sm, a 44 px Resend", () => {
		setSession({ email: "a@b.com", emailVerified: false });
		render(<VerifyEmailBanner />);
		expect(screen.getByText(/auth:verifyBanner.description/)).toHaveClass("hidden", "sm:inline");
		expect(screen.getByRole("button", { name: "auth:verifyBanner.resend" })).toHaveClass("h-11");
	});

	it("closes for this browser session and stays closed on the next render", async () => {
		setSession({ email: "a@b.com", emailVerified: false });
		const { container, unmount } = render(<VerifyEmailBanner />);
		await userEvent.click(screen.getByRole("button", { name: "auth:verifyBanner.dismiss" }));
		expect(container).toBeEmptyDOMElement();
		expect(window.sessionStorage.getItem("sdkdue:verify-email-banner")).toBe("dismissed");
		unmount();
		expect(render(<VerifyEmailBanner />).container).toBeEmptyDOMElement();
		window.sessionStorage.clear();
		render(<VerifyEmailBanner />);
		expect(screen.getByText("auth:verifyBanner.title")).toBeInTheDocument();
	});

	it("defaults emailVerified to true and requireVerification to false when config/session absent", () => {
		useConfig.mockReturnValue({ data: undefined });
		setSession(null);
		const { container } = render(<VerifyEmailBanner />);
		expect(container).toBeEmptyDOMElement();
	});
});

describe("VerifyEmailBanner resend", () => {
	beforeEach(() => {
		setSession({ email: "a@b.com", emailVerified: false });
	});

	it("sends the verification email, says so once and rests for the cooldown", async () => {
		sendVerificationEmail.mockResolvedValue({ error: null });
		vi.useFakeTimers({ shouldAdvanceTime: true });
		try {
			render(<VerifyEmailBanner />);
			await userEvent.click(screen.getByRole("button", { name: "auth:verifyBanner.resend" }));
			const button = await screen.findByRole("button", { name: "auth:verifyBanner.resendIn" });
			expect(button).toBeDisabled();
			expect(sendVerificationEmail).toHaveBeenCalledWith({ email: "a@b.com", callbackURL: "/dashboard" });
			const status = screen.getByRole("status");
			expect(status).toHaveTextContent("auth:verifyBanner.sent");
			const said = status.textContent;
			const tick = async (seconds: number) => {
				for (let index = 0; index < seconds; index += 1) await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
			};
			await tick(5);
			// The live region does not change with the ticking seconds.
			expect(status.textContent).toBe(said);
			await tick(56);
			expect(screen.getByRole("button", { name: "auth:verifyBanner.resend" })).toBeEnabled();
			expect(status).toBeEmptyDOMElement();
			expect(toastSuccess).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("shows the error message returned by the auth client", async () => {
		sendVerificationEmail.mockResolvedValue({
			error: { message: "rate limited" },
		});
		render(<VerifyEmailBanner />);
		await userEvent.click(
			screen.getByRole("button", { name: "auth:verifyBanner.resend" }),
		);
		await waitFor(() => expect(toastError).toHaveBeenCalledWith("rate limited"));
		expect(screen.getByRole("button", { name: "auth:verifyBanner.resend" })).toBeEnabled();
	});

	it("falls back to a generic error when the returned error has no message", async () => {
		sendVerificationEmail.mockResolvedValue({ error: {} });
		render(<VerifyEmailBanner />);
		await userEvent.click(
			screen.getByRole("button", { name: "auth:verifyBanner.resend" }),
		);
		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("auth:verifyBanner.resendError"),
		);
	});

	it("handles a thrown error during resend", async () => {
		sendVerificationEmail.mockRejectedValue(new Error("network down"));
		render(<VerifyEmailBanner />);
		await userEvent.click(
			screen.getByRole("button", { name: "auth:verifyBanner.resend" }),
		);
		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith("network down"),
		);
	});
});
