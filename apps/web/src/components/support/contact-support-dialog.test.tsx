import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupportService } from "@/services/support/supportService";
import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";

vi.mock("react-i18next", () => reactI18nextMock());

vi.mock("@/lib/toast", () => ({
	toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

vi.mock("@/services/support/supportService", () => ({
	SupportService: { getInfo: vi.fn(), submit: vi.fn() },
}));

import { toast } from "@/lib/toast";

import { ContactSupportDialog } from "./contact-support-dialog";

const svc = vi.mocked(SupportService);
const mockToast = vi.mocked(toast);

const INFO = { available: true };

function renderDialog(onOpenChange = vi.fn()) {
	const { Wrapper } = createWrapper();
	render(<ContactSupportDialog open onOpenChange={onOpenChange} />, {
		wrapper: Wrapper,
	});
	return { onOpenChange };
}

beforeEach(() => {
	vi.clearAllMocks();
	svc.getInfo.mockResolvedValue(INFO);
	svc.submit.mockResolvedValue({ status: "delivered" });
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("ContactSupportDialog", () => {
	it("discloses attached account context and protects an edited draft on Escape", async () => {
		const { onOpenChange } = renderDialog();
		const message = screen.getByLabelText("Message");
		expect(message).toHaveAccessibleDescription(/account email/);
		await userEvent.type(message, "Keep this private draft");
		await userEvent.keyboard("{Escape}");
		expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
		expect(onOpenChange).not.toHaveBeenCalled();
		expect(message).toHaveValue("Keep this private draft");
		expect(svc.submit).not.toHaveBeenCalled();
	});
	it("never shows internal configuration wording", async () => {
		renderDialog();
		await screen.findByRole("button", { name: /send message/i });
		expect(document.body.textContent).not.toMatch(/not configured|instance/i);
	});

	it("shows a placeholder that follows the selected category", async () => {
		renderDialog();
		await screen.findByRole("button", { name: /send message/i });
		expect(screen.getByLabelText("Message")).toHaveAttribute("placeholder", "support.placeholder.technical");
		await userEvent.click(screen.getByRole("combobox"));
		await userEvent.click(screen.getByRole("option", { name: "Account" }));
		expect(screen.getByLabelText("Message")).toHaveAttribute("placeholder", "support.placeholder.account");
	});

	it("states an empty message under the field and focuses it, like every dashboard form", async () => {
		renderDialog();
		const sendButton = await screen.findByRole("button", { name: /send message/i });
		expect(sendButton).toBeEnabled();
		await userEvent.click(sendButton);
		const field = screen.getByLabelText("Message");
		await waitFor(() => expect(field).toHaveFocus());
		expect(field).toHaveAttribute("aria-invalid", "true");
		expect(field.getAttribute("aria-describedby")?.split(" ")).toEqual(["support-message-limit", "support-context", "support-message-validation-message"]);
		expect(document.getElementById("support-message-validation-message")).toHaveTextContent("formValidation.required");
		expect(svc.submit).not.toHaveBeenCalled();
		await userEvent.type(field, "Hello");
		await userEvent.click(sendButton);
		await waitFor(() => expect(svc.submit).toHaveBeenCalledTimes(1));
	});

	it("treats a whitespace-only message as no draft: not counted, closes without asking, refused as empty", async () => {
		const { onOpenChange } = renderDialog();
		const message = screen.getByLabelText("Message");
		await userEvent.type(message, "   {Enter}  ");
		expect(document.getElementById("support-message-limit")?.textContent).toMatch(/^0 \//);
		await userEvent.keyboard("{Escape}");
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("refuses a whitespace-only message as empty and counts only the trimmed text", async () => {
		renderDialog();
		const field = screen.getByLabelText("Message");
		await userEvent.type(field, "  Hi  ");
		expect(document.getElementById("support-message-limit")?.textContent).toMatch(/^2 \//);
		await userEvent.clear(field);
		await userEvent.type(field, "    ");
		await userEvent.click(await screen.findByRole("button", { name: /send message/i }));
		await waitFor(() => expect(field).toHaveFocus());
		expect(field).toHaveAttribute("aria-invalid", "true");
		expect(document.getElementById("support-message-validation-message")).toHaveTextContent("formValidation.required");
		expect(svc.submit).not.toHaveBeenCalled();
	});

	it("submits the selected category and shows the delivered toast", async () => {
		const { onOpenChange } = renderDialog();
		await screen.findByRole("button", { name: /send message/i });

		await userEvent.click(screen.getByRole("combobox"));
		await userEvent.click(screen.getByRole("option", { name: "Account" }));
		await userEvent.type(screen.getByLabelText("Message"), "I want to change my address");
		await userEvent.click(
			screen.getByRole("button", { name: /send message/i }),
		);

		await waitFor(() =>
			expect(svc.submit).toHaveBeenCalledWith({
				category: "account",
				message: "I want to change my address",
			}),
		);
		expect(mockToast.success).toHaveBeenCalledWith(
			"Your message was sent",
		);
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("surfaces an Error message on failure", async () => {
		svc.submit.mockRejectedValue(new Error("Server exploded"));
		renderDialog();
		await userEvent.type(screen.getByLabelText("Message"), "hi");
		await userEvent.click(
			screen.getByRole("button", { name: /send message/i }),
		);
		await waitFor(() =>
			expect(mockToast.error).toHaveBeenCalledWith("Server exploded"),
		);
	});

	it("keeps the written draft and the chosen send state when sending fails, shows the reason inline, and allows a retry", async () => {
		svc.submit.mockRejectedValueOnce(new Error("Server exploded")).mockResolvedValueOnce({ status: "delivered" });
		renderDialog();
		const field = screen.getByLabelText("Message") as HTMLTextAreaElement;
		await userEvent.type(field, "My careful description");
		await userEvent.click(screen.getByRole("button", { name: /send message/i }));
		expect(await screen.findByRole("alert")).toHaveTextContent("Server exploded");
		expect(field.value).toBe("My careful description");
		await userEvent.click(screen.getByRole("button", { name: /send message/i }));
		await waitFor(() => expect(svc.submit).toHaveBeenCalledTimes(2));
		await waitFor(() => expect(field.value).toBe(""));
	});

	it("sends once for a double click and caps the field at 5,000 characters", async () => {
		let resolve: (value: { status: "delivered" }) => void = () => undefined;
		svc.submit.mockImplementation(() => new Promise(done => { resolve = done; }));
		renderDialog();
		const field = screen.getByLabelText("Message");
		expect(field).toHaveAttribute("maxlength", "5000");
		await userEvent.type(field, "hello");
		await userEvent.dblClick(screen.getByRole("button", { name: /send message/i }));
		expect(svc.submit).toHaveBeenCalledTimes(1);
		resolve({ status: "delivered" });
	});

	it("falls back to a generic error for non-Error rejections", async () => {
		svc.submit.mockRejectedValue("boom");
		renderDialog();
		await userEvent.type(screen.getByLabelText("Message"), "hi");
		await userEvent.click(
			screen.getByRole("button", { name: /send message/i }),
		);
		await waitFor(() =>
			expect(mockToast.error).toHaveBeenCalledWith(
				"Could not send your message. Please try again.",
			),
		);
	});

	it("shows a spinner label while the submit is in flight", async () => {
		let resolveSubmit: (v: { status: "delivered" }) => void = () => {};
		svc.submit.mockReturnValue(
			new Promise((res) => {
				resolveSubmit = res;
			}),
		);
		renderDialog();
		await userEvent.type(screen.getByLabelText("Message"), "hi");
		await userEvent.click(
			screen.getByRole("button", { name: /send message/i }),
		);
		expect(await screen.findByText("Sending…")).toBeInTheDocument();
		resolveSubmit({ status: "delivered" });
		await waitFor(() => expect(mockToast.success).toHaveBeenCalled());
	});

	it("closes via the cancel button", async () => {
		const { onOpenChange } = renderDialog();
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});
});
