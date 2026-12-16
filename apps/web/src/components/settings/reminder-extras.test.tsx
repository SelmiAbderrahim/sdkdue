// Owner addresses and "send me a sample"; only the tRPC transport is faked.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";

import { OwnerAddresses, SampleReminder } from "./reminder-extras";

const { trpcQuery, trpcMutation, toast, confirm } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
	confirm: vi.fn(),
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@/lib/confirmation", () => ({ requestConfirmation: confirm }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a> }));

const owners = [
	{ email: "lena@example.com", listings: 2, state: "unconfirmed", requestedAt: null, confirmedAt: null },
	{ email: "rita@example.com", listings: 1, state: "confirmed", requestedAt: "2026-12-01T09:00:00.000Z", confirmedAt: "2026-12-02T09:00:00.000Z" },
];

beforeEach(() => {
	vi.clearAllMocks();
	confirm.mockResolvedValue(true);
	trpcQuery.mockImplementation(async (router: string, procedure: string) => {
		if (router === "reminderPlan" && procedure === "owners.list") return owners;
		throw new Error(`unexpected ${router}.${procedure}`);
	});
	trpcMutation.mockResolvedValue({ success: true });
});

function mount(node: React.ReactNode) {
	const { Wrapper } = createWrapper();
	render(<Wrapper>{node}</Wrapper>);
	return userEvent.setup();
}

describe("OwnerAddresses", () => {
	it("lists owners with their state and sends or removes a confirmation", async () => {
		const user = mount(<OwnerAddresses />);
		expect(await screen.findByText("lena@example.com")).toBeInTheDocument();
		expect(document.querySelector('[data-owner-state="unconfirmed"]')).toHaveTextContent("reminders.owners.state.unconfirmed");
		expect(document.querySelector('[data-owner-state="confirmed"]')).toHaveTextContent("reminders.owners.state.confirmed");
		await user.click(screen.getByRole("button", { name: "reminders.owners.send" }));
		await waitFor(() => expect(trpcMutation).toHaveBeenCalledWith("reminderPlan", "owners.request", { email: "lena@example.com" }));
		expect(toast.success).toHaveBeenCalledWith("reminders.owners.sent");
		await user.click(screen.getByRole("button", { name: "reminders.owners.remove" }));
		await waitFor(() => expect(trpcMutation).toHaveBeenCalledWith("reminderPlan", "owners.revoke", { email: "rita@example.com" }));
	});
});

describe("SampleReminder", () => {
	it("sends one sample per press", async () => {
		trpcMutation.mockResolvedValue({ status: "sent", listings: 3 });
		const user = mount(<SampleReminder />);
		await user.click(screen.getByRole("button", { name: "reminders.sample.action" }));
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("reminders.sample.sent"));
		expect(trpcMutation).toHaveBeenCalledTimes(1);
		expect(trpcMutation.mock.calls[0]?.slice(0, 2)).toEqual(["reminderPlan", "sendSample"]);
	});

	it("says when the server only logged it, and reports a refusal", async () => {
		trpcMutation.mockResolvedValueOnce({ status: "logged", listings: 0 }).mockRejectedValueOnce(new Error("limit"));
		const user = mount(<SampleReminder />);
		await user.click(screen.getByRole("button", { name: "reminders.sample.action" }));
		await waitFor(() => expect(toast.message).toHaveBeenCalledWith("reminders.sample.logged"));
		await user.click(screen.getByRole("button", { name: "reminders.sample.action" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalled());
	});
});
