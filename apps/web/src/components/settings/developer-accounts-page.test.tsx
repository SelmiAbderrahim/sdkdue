// The developer accounts page with its dialog, hooks and service; only the tRPC transport is faked.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";
import type { DeveloperAccount } from "@/types/portfolio";

import { DeveloperAccountsPage } from "./developer-accounts-page";

const { trpcQuery, trpcMutation, toast, confirm } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
	confirm: vi.fn(),
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@/lib/confirmation", () => ({ requestConfirmation: confirm, requestDiscardConfirmation: vi.fn(async () => true) }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, search, children, className, ...rest }: { to: string; search?: Record<string, string>; children: React.ReactNode; className?: string }) => (
		<a href={search ? `${to}?${new URLSearchParams(search)}` : to} className={className} {...rest}>{children}</a>
	),
}));

const account = (over: Partial<DeveloperAccount> = {}): DeveloperAccount => ({ developerAccountId: "a1", label: "Acme Apps", playDeveloperId: "1234567890", note: null, listings: 4, ...over });

let rows: DeveloperAccount[];
let mutate: (procedure: string, input: unknown) => Promise<unknown>;

beforeEach(() => {
	vi.clearAllMocks();
	rows = [account(), account({ developerAccountId: "a2", label: "Beta Studio", playDeveloperId: null, listings: 0 })];
	mutate = async (procedure) => (procedure === "create" ? { developerAccountId: "a3" } : procedure === "update" ? { changed: true } : { success: true });
	trpcQuery.mockImplementation(async () => rows);
	trpcMutation.mockImplementation(async (_router: string, procedure: string, input: unknown) => mutate(procedure, input));
	confirm.mockResolvedValue(true);
});

function mount() {
	const { Wrapper } = createWrapper();
	render(<Wrapper><DeveloperAccountsPage /></Wrapper>);
	return userEvent.setup();
}

const calls = (procedure: string) => trpcMutation.mock.calls.filter((call) => call[0] === "developerAccount" && call[1] === procedure).map((call) => call[2]);
const rowOf = (name: string) => screen.getByText(name).closest("tr")!;

describe("DeveloperAccountsPage", () => {
	it("shows a skeleton while loading", () => {
		trpcQuery.mockImplementation(() => new Promise(() => undefined));
		mount();
		expect(screen.getByTestId("developer-accounts-skeleton")).toBeInTheDocument();
		expect(screen.getByRole("heading", { level: 1, name: "developerAccounts.title" })).toBeInTheDocument();
	});

	it("shows an error with a retry", async () => {
		trpcQuery.mockRejectedValueOnce(new Error("down"));
		const user = mount();
		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("developerAccounts.loadError");
		await user.click(within(alert).getByRole("button", { name: "common:actions.retry" }));
		expect(await screen.findByText("Acme Apps")).toBeInTheDocument();
	});

	it("shows the empty state with an add button", async () => {
		rows = [];
		const user = mount();
		expect(await screen.findByText("developerAccounts.empty")).toBeInTheDocument();
		// One note about CSV import, with the column as code.
		expect(screen.getAllByText(/developerAccounts.importHint/)).toHaveLength(1);
		const column = screen.getByText("developer_account");
		expect(column.tagName).toBe("CODE");
		expect(column).toHaveAttribute("dir", "ltr");
		await user.click(screen.getByRole("button", { name: "developerAccounts.add" }));
		expect(await screen.findByRole("dialog")).toHaveTextContent("developerAccounts.form.addTitle");
	});

	it("lists every account with its Play ID and listing count", async () => {
		mount();
		const table = await screen.findByRole("table", { name: "developerAccounts.table.caption" });
		expect(within(table).getAllByRole("row")).toHaveLength(3);
		expect(within(rowOf("Acme Apps")).getByText("1234567890")).toBeInTheDocument();
		expect(within(rowOf("Acme Apps")).getByText("4")).toBeInTheDocument();
		expect(within(rowOf("Beta Studio")).getByText("0")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "developerAccounts.importLink" })).toHaveAttribute("href", "/dashboard/import");
	});

	it("links a count to the portfolio filtered by the account, plain at zero, and calls the row action Edit", async () => {
		mount();
		await screen.findByText("Acme Apps");
		expect(within(rowOf("Acme Apps")).getByRole("link", { name: "developerAccounts.listingsFor" })).toHaveAttribute("href", "/dashboard?account=a1");
		expect(within(rowOf("Beta Studio")).queryByRole("link")).not.toBeInTheDocument();
		expect(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.editFor" })).toHaveTextContent("developerAccounts.edit");
		expect(screen.queryByText("developerAccounts.rename")).not.toBeInTheDocument();
		// The Manage header is end-aligned like its buttons (`text-end` wins over the ledger header's `start`).
		expect(screen.getByRole("columnheader", { name: "developerAccounts.table.actions" })).toHaveClass("text-end");
	});

	it("adds an account after validating its name", async () => {
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(screen.getByRole("button", { name: "developerAccounts.add" }));
		const dialog = await screen.findByRole("dialog");
		await user.click(within(dialog).getByRole("button", { name: "developerAccounts.form.create" }));
		// One problem: stated inline and announced, no summary list.
		expect(await within(dialog).findByRole("alert")).toHaveTextContent(/formValidation\.required/);
		expect(within(dialog).queryByRole("link")).toBeNull();
		expect(calls("create")).toHaveLength(0);

		await user.type(within(dialog).getByLabelText("developerAccounts.form.label"), "  Gamma Games ");
		await user.click(within(dialog).getByRole("button", { name: "developerAccounts.form.create" }));
		await waitFor(() => expect(calls("create")).toEqual([{ label: "Gamma Games", playDeveloperId: null }]));
		expect(toast.success).toHaveBeenCalledWith("developerAccounts.created");
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});

	it("shows a duplicate name on the name field", async () => {
		mutate = async () => {
			throw Object.assign(new Error("You already have a developer account with this name."), { data: { code: "CONFLICT", httpStatus: 409 } });
		};
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(screen.getByRole("button", { name: "developerAccounts.add" }));
		const dialog = await screen.findByRole("dialog");
		await user.type(within(dialog).getByLabelText("developerAccounts.form.label"), "acme apps");
		await user.click(within(dialog).getByRole("button", { name: "developerAccounts.form.create" }));
		expect(await within(dialog).findByRole("alert")).toHaveTextContent(/You already have a developer account with this name\./);
		expect(within(dialog).getByLabelText("developerAccounts.form.label")).toHaveAttribute("aria-invalid", "true");
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("refuses a Play developer ID that is not digits, also a stored one, until it is corrected", async () => {
		rows = [account({ playDeveloperId: "dev-acme" })];
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.editFor" }));
		const dialog = await screen.findByRole("dialog");
		const playId = within(dialog).getByLabelText(/developerAccounts\.form\.playId/);
		expect(playId).toHaveValue("dev-acme");
		expect(playId).toHaveAttribute("inputmode", "numeric");
		const name = within(dialog).getByLabelText("developerAccounts.form.label");
		await user.type(name, " 2");
		await user.click(within(dialog).getByRole("button", { name: "developerAccounts.form.save" }));
		expect(await within(dialog).findByRole("alert")).toHaveTextContent(/developerAccounts\.form\.playIdInvalid/);
		expect(playId).toHaveAttribute("aria-invalid", "true");
		expect(calls("update")).toHaveLength(0);
		await user.clear(playId);
		await user.type(playId, "4711");
		await user.click(within(dialog).getByRole("button", { name: "developerAccounts.form.save" }));
		await waitFor(() => expect(calls("update")).toEqual([{ developerAccountId: "a1", label: "Acme Apps 2", playDeveloperId: "4711" }]));
	});

	// A stored ID that breaks the rule is stated on open and in the list.
	it("states a stored invalid developer ID as soon as the dialog opens, and saves once it is emptied", async () => {
		rows = [account({ playDeveloperId: "abc!!" })];
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.editFor" }));
		const dialog = await screen.findByRole("dialog");
		const playId = within(dialog).getByLabelText(/developerAccounts\.form\.playId/);
		// No submit and no edit yet.
		await waitFor(() => expect(playId).toHaveAttribute("aria-invalid", "true"));
		expect(dialog).toHaveTextContent(/developerAccounts\.form\.playIdInvalid/);
		expect(calls("update")).toHaveLength(0);
		await user.clear(playId);
		await user.click(within(dialog).getByRole("button", { name: "developerAccounts.form.save" }));
		await waitFor(() => expect(calls("update")).toEqual([{ developerAccountId: "a1", label: "Acme Apps", playDeveloperId: null }]));
	});

	it("says nothing on open for a valid or empty developer ID", async () => {
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.editFor" }));
		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByLabelText(/developerAccounts\.form\.playId/)).not.toHaveAttribute("aria-invalid", "true");
		expect(dialog).not.toHaveTextContent(/playIdInvalid/);
	});

	it("flags only the accounts whose stored developer ID breaks the rule", async () => {
		rows = [account({ playDeveloperId: "abc!!" }), account({ developerAccountId: "a2", label: "Beta Studio", playDeveloperId: "123" }), account({ developerAccountId: "a3", label: "Gamma", playDeveloperId: "9".repeat(21) })];
		mount();
		await screen.findByText("Acme Apps");
		expect(rowOf("Acme Apps").querySelector("[data-invalid-play-id]")).toHaveTextContent("developerAccounts.invalidPlayId");
		expect(rowOf("Beta Studio").querySelector("[data-invalid-play-id]")).toBeNull();
		expect(rowOf("Gamma").querySelector("[data-invalid-play-id]")).not.toBeNull();
	});

	// Below 1024 px the accounts are cards with the same content and accessible names.
	it("lists the accounts as cards on narrow screens, with Edit, Remove and the listing link", async () => {
		const original = window.matchMedia;
		window.matchMedia = ((query: string) => ({ matches: query.includes("max-width: 1023px"), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
		try {
			const user = mount();
			await screen.findByText("Acme Apps");
			expect(document.querySelector("table")).toBeNull();
			const cards = document.querySelector<HTMLElement>("[data-account-cards]")!;
			const acme = within(cards).getByText("Acme Apps").closest("li")!;
			expect(within(acme).getByRole("button", { name: "developerAccounts.editFor" })).toHaveClass("min-h-11");
			expect(within(acme).getByRole("button", { name: "developerAccounts.remove.actionFor" })).toHaveClass("min-h-11");
			expect(within(acme).getByRole("link", { name: "developerAccounts.listingsFor" })).toHaveAttribute("href", "/dashboard?account=a1");
			expect(acme).toHaveTextContent("1234567890");
			await user.click(within(acme).getByRole("button", { name: "developerAccounts.editFor" }));
			expect(await screen.findByRole("dialog")).toBeInTheDocument();
		} finally {
			window.matchMedia = original;
		}
	});

	it("renames an account; Save waits for a change", async () => {
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.editFor" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("developerAccounts.form.editTitle");
		const name = within(dialog).getByLabelText("developerAccounts.form.label");
		expect(name).toHaveValue("Acme Apps");
		const save = within(dialog).getByRole("button", { name: "developerAccounts.form.save" });
		expect(save).toBeDisabled();
		await user.clear(name);
		await user.type(name, "Acme Mobile");
		expect(save).toBeEnabled();
		await user.click(save);
		await waitFor(() => expect(calls("update")).toEqual([{ developerAccountId: "a1", label: "Acme Mobile", playDeveloperId: "1234567890" }]));
		expect(toast.success).toHaveBeenCalledWith("developerAccounts.saved");
	});

	it("removes an account after saying what happens to its listings", async () => {
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.remove.actionFor" }));
		expect(confirm).toHaveBeenCalledWith("developerAccounts.remove.description", { title: "developerAccounts.remove.title", action: "developerAccounts.remove.action" });
		await waitFor(() => expect(calls("remove")).toEqual([{ developerAccountId: "a1" }]));
		expect(toast.success).toHaveBeenCalledWith("developerAccounts.remove.done");
	});

	it("says an unused account changes no listing, and keeps it when cancelled", async () => {
		confirm.mockResolvedValue(false);
		const user = mount();
		await screen.findByText("Beta Studio");
		await user.click(within(rowOf("Beta Studio")).getByRole("button", { name: "developerAccounts.remove.actionFor" }));
		expect(confirm).toHaveBeenCalledWith("developerAccounts.remove.descriptionUnused", expect.anything());
		expect(calls("remove")).toHaveLength(0);
	});

	it("reports a failed removal", async () => {
		mutate = async () => {
			throw new Error("Developer account not found.");
		};
		const user = mount();
		await screen.findByText("Acme Apps");
		await user.click(within(rowOf("Acme Apps")).getByRole("button", { name: "developerAccounts.remove.actionFor" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Developer account not found."));
	});
});
