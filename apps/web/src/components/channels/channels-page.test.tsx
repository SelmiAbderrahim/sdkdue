// The Channels page with its dialog, hooks and service; only the tRPC transport is faked.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import type { ChannelTestResult, NotificationChannel } from "@/types/channel";

import { parseRecipients } from "./channel-form-dialog";
import { ChannelsPage } from "./channels-page";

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
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children, params, ...rest }: { to: string; children: React.ReactNode; params?: unknown }) => { void params; return <a href={to} {...rest}>{children}</a>; } }));

vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: { user: { id: "u1", email: "lead@agency.test" } } }) }));

const channel = (over: Partial<NotificationChannel>): NotificationChannel => ({
	channelId: "c1",
	type: "email",
	name: "Owner",
	enabled: true,
	createdAt: "2026-12-01T00:00:00.000Z",
	destination: null,
	recipients: [],
	...over,
});

let rows: NotificationChannel[];
let testResult: ChannelTestResult;
let signingSecret: string | undefined;

beforeEach(() => {
	vi.clearAllMocks();
	rows = [];
	testResult = { status: "sent" };
	signingSecret = undefined;
	trpcQuery.mockImplementation(async () => rows);
	trpcMutation.mockImplementation(async (_router: string, procedure: string) => {
		if (procedure === "test") return testResult;
		if (procedure === "create") return { channelId: "new", signingSecret };
		return { success: true };
	});
	confirm.mockResolvedValue(true);
});

function mount() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	render(<QueryClientProvider client={client}><ChannelsPage /></QueryClientProvider>);
	return userEvent.setup();
}

const calls = (procedure: string) => trpcMutation.mock.calls.filter((call) => call[1] === procedure).map((call) => call[2]);
const row = (name: string) => screen.getByRole("heading", { name }).closest("li")!;

async function openAdd() {
	const user = mount();
	await user.click(await screen.findByRole("button", { name: "add" }));
	return { user, dialog: await screen.findByRole("dialog") };
}

async function pickType(user: ReturnType<typeof userEvent.setup>, type: string) {
	await user.click(screen.getByRole("combobox", { name: "form.type" }));
	await user.click(await screen.findByRole("option", { name: `types.${type}` }));
}

describe("parseRecipients", () => {
	it("splits on any separator, lower-cases and removes duplicates", () => {
		expect(parseRecipients(" A@x.io, b@x.io;a@x.io\nc@x.io،d@x.io，")).toEqual(["a@x.io", "b@x.io", "c@x.io", "d@x.io"]);
		expect(parseRecipients("  \n ")).toEqual([]);
	});
});

describe("ChannelsPage list", () => {
	it("shows the empty state with one add button", async () => {
		mount();
		expect(await screen.findByText("empty")).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: "add" })).toHaveLength(1);
	});

	it("shows the built-in account address as a read-only destination above the channels", async () => {
		mount();
		await screen.findByText("empty");
		const builtIn = screen.getByRole("region", { name: "builtIn.title" });
		expect(builtIn).toHaveTextContent("types.email");
		expect(builtIn).toHaveTextContent("builtIn.active");
		expect(within(builtIn).getByText("lead@agency.test").closest("bdi")).toHaveAttribute("dir", "ltr");
		// No action: nothing to edit, test, switch or remove, and it is not one of the channels.
		expect(within(builtIn).queryByRole("button")).toBeNull();
		expect(within(builtIn).queryByRole("switch")).toBeNull();
		expect(builtIn.compareDocumentPosition(screen.getByText("empty")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(screen.queryAllByRole("listitem")).toHaveLength(0);
	});

	it("shows a retry after a failed load and recovers", async () => {
		trpcQuery.mockRejectedValueOnce(new Error("down"));
		const user = mount();
		expect(await screen.findByRole("alert")).toHaveTextContent("loadError");
		expect(screen.queryByText("empty")).not.toBeInTheDocument();
		await user.click(within(screen.getByRole("alert")).getByRole("button", { name: "common:actions.retry" }));
		expect(await screen.findByText("empty")).toBeInTheDocument();
	});

	it("shows masked destinations, recipients with their state and the account address", async () => {
		rows = [
			channel({ channelId: "a", name: "Plain" }),
			channel({ channelId: "b", name: "Team", recipients: [{ email: "in@x.io", confirmed: true }, { email: "out@x.io", confirmed: false }] }),
			channel({ channelId: "c", name: "Ops", type: "slack", destination: "hooks.slack.com/…", enabled: false }),
		];
		mount();
		await screen.findByRole("heading", { name: "Plain" });
		expect(within(row("Plain")).getByText("accountAddress")).toBeInTheDocument();
		expect(within(row("Team")).getByText("confirmed")).toBeInTheDocument();
		expect(within(row("Team")).getByText("pending")).toBeInTheDocument();
		expect(within(row("Ops")).getByText("hooks.slack.com/…")).toHaveAttribute("dir", "ltr");
		expect(within(row("Ops")).getByText("off")).toBeInTheDocument();
	});

	it("switches a channel off and reports a failed switch", async () => {
		rows = [channel({ name: "Owner" })];
		const user = mount();
		await user.click(await screen.findByRole("switch"));
		await waitFor(() => expect(calls("update")).toEqual([{ channelId: "c1", enabled: false }]));
		trpcMutation.mockRejectedValueOnce(new Error("no"));
		await waitFor(() => expect(screen.getByRole("switch")).toBeEnabled());
		await user.click(screen.getByRole("switch"));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("no"));
	});

	it.each([
		[{ status: "sent" }, "success", "test.sent"],
		[{ status: "logged" }, "message", "test.logged"],
		[{ status: "failed", reason: "rejected", httpStatus: 404 }, "error", "test.failed.rejected"],
		[{ status: "failed", reason: "blocked" }, "error", "test.failed.blocked"],
	] as const)("reports a %o test result", async (result, kind, message) => {
		rows = [channel({})];
		testResult = result;
		const user = mount();
		await user.click(await screen.findByRole("button", { name: "test.button: Owner" }));
		await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(message));
		expect(calls("test")).toEqual([{ channelId: "c1" }]);
	});

	it("reports a test that could not be run", async () => {
		rows = [channel({})];
		const user = mount();
		await screen.findByRole("heading", { name: "Owner" });
		trpcMutation.mockRejectedValueOnce(new Error("limit"));
		await user.click(screen.getByRole("button", { name: "test.button: Owner" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("limit"));
	});

	it("removes only after confirmation, dropping the row at once", async () => {
		rows = [channel({})];
		confirm.mockResolvedValueOnce(false);
		const user = mount();
		await user.click(await screen.findByRole("button", { name: "remove.action: Owner" }));
		expect(calls("remove")).toEqual([]);
		trpcMutation.mockImplementationOnce(async () => {
			rows = [];
			return { success: true };
		});
		await user.click(screen.getByRole("button", { name: "remove.action: Owner" }));
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("toast.removed"));
		expect(calls("remove")).toEqual([{ channelId: "c1" }]);
		expect(await screen.findByText("empty")).toBeInTheDocument();
	});

	it("puts the row back when removing fails", async () => {
		rows = [channel({})];
		const user = mount();
		await screen.findByRole("heading", { name: "Owner" });
		trpcMutation.mockRejectedValueOnce(new Error("no"));
		await user.click(screen.getByRole("button", { name: "remove.action: Owner" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("no"));
		expect(screen.getByRole("heading", { name: "Owner" })).toBeInTheDocument();
	});
});

describe("ChannelsPage loading", () => {
	it("shows skeletons while channels load", async () => {
		trpcQuery.mockImplementation(() => new Promise(() => undefined));
		mount();
		expect(document.querySelector("[data-channels-loading]")).not.toBeNull();
		expect(screen.getByRole("heading", { level: 1, name: "title" })).toBeInTheDocument();
	});
});

describe("ChannelFormDialog add", () => {
	it("adds an email channel with no extra recipient", async () => {
		const { user, dialog } = await openAdd();
		await user.type(within(dialog).getByLabelText("form.name"), "  Mine ");
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("toast.created"));
		expect(calls("create")).toEqual([{ type: "email", name: "Mine" }]);
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});

	it("lists two problems in the summary and states each under its field", async () => {
		const { user, dialog } = await openAdd();
		const recipients = within(dialog).getByLabelText("form.recipients formValidation.optional");
		await user.click(recipients);
		await user.paste(Array.from({ length: 11 }, (_, index) => `p${index}@x.io`).join(" "));
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		const summary = await within(dialog).findByText("formValidation.summary");
		expect(summary.closest("[role=alert]")!.querySelectorAll("li")).toHaveLength(2);
		await waitFor(() => expect(within(dialog).getByLabelText("form.name")).toHaveFocus());
		expect(document.getElementById(`${recipients.id}-validation-message`)).toHaveTextContent(/form\.tooMany/);
		expect(calls("create")).toEqual([]);
	});

	it("sends the parsed recipients and refuses more than the cap", async () => {
		const { user, dialog } = await openAdd();
		await user.type(within(dialog).getByLabelText("form.name"), "Team");
		const recipients = within(dialog).getByLabelText("form.recipients formValidation.optional");
		await user.click(recipients);
		await user.paste(Array.from({ length: 11 }, (_, index) => `p${index}@x.io`).join(" "));
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		expect(await within(dialog).findAllByText(/form\.tooMany/)).not.toHaveLength(0);
		expect(calls("create")).toEqual([]);
		await user.clear(recipients);
		await user.type(recipients, "A@x.io, b@x.io");
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(calls("create")).toEqual([{ type: "email", name: "Team", recipients: ["a@x.io", "b@x.io"] }]));
	});

	it("does not submit an incomplete form", async () => {
		const { user, dialog } = await openAdd();
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		expect(calls("create")).toEqual([]);
		expect(within(dialog).getByLabelText("form.name")).toHaveAttribute("aria-invalid", "true");
	});

	it.each([
		["slack", { "form.webhookUrl": "https://hooks.slack.com/services/a/b/c" }, { webhookUrl: "https://hooks.slack.com/services/a/b/c" }],
		["discord", { "form.webhookUrl": "https://discord.com/api/webhooks/1/t" }, { webhookUrl: "https://discord.com/api/webhooks/1/t" }],
		["telegram", { "form.botToken": "123:abc", "form.chatId": "-100" }, { botToken: "123:abc", chatId: "-100" }],
	])("adds a %s channel with its own destination fields", async (type, fields, expected) => {
		const { user, dialog } = await openAdd();
		await pickType(user, type);
		await user.type(within(dialog).getByLabelText("form.name"), "Ops");
		for (const [label, value] of Object.entries(fields)) await user.type(within(dialog).getByLabelText(label), value);
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(calls("create")).toEqual([{ type, name: "Ops", ...expected }]));
	});

	it("shows a new webhook's signing secret once, masked until revealed", async () => {
		signingSecret = "s3cret-value";
		const { user, dialog } = await openAdd();
		await pickType(user, "webhook");
		await user.type(within(dialog).getByLabelText("form.name"), "Hook");
		await user.type(within(dialog).getByLabelText("form.url"), "https://example.com/hook");
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		const secret = await screen.findByLabelText("secret.label");
		expect(secret).toHaveAttribute("type", "password");
		expect(secret).toHaveValue("s3cret-value");
		await user.click(screen.getByRole("button", { name: "copyValue.show" }));
		expect(secret).toHaveAttribute("type", "text");
		await user.click(screen.getByRole("button", { name: "secret.done" }));
		await waitFor(() => expect(screen.queryByDisplayValue("s3cret-value")).not.toBeInTheDocument());
		await user.click(screen.getByRole("button", { name: "add" }));
		expect(screen.queryByDisplayValue("s3cret-value")).not.toBeInTheDocument();
	});

	it("maps a server field error to its field, and reports any other failure", async () => {
		const { user, dialog } = await openAdd();
		await pickType(user, "webhook");
		await user.type(within(dialog).getByLabelText("form.name"), "Hook");
		await user.type(within(dialog).getByLabelText("form.url"), "https://10.0.0.1/hook");
		trpcMutation.mockRejectedValueOnce({ data: { validationErrors: { fieldErrors: { url: ["Destination blocked"] } } } });
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		expect(await within(dialog).findAllByText(/Destination blocked/)).not.toHaveLength(0);
		expect(toast.error).not.toHaveBeenCalled();
		trpcMutation.mockRejectedValueOnce(new Error("boom"));
		await user.click(within(dialog).getByRole("button", { name: "form.add" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("boom"));
		expect(screen.getByRole("dialog")).toBeInTheDocument();
	});

	it("offers every channel type to every account", async () => {
		const { user, dialog } = await openAdd();
		expect(within(dialog).getByLabelText("form.recipients formValidation.optional")).toBeEnabled();
		await user.click(screen.getByRole("combobox", { name: "form.type" }));
		for (const type of ["email", "slack", "discord", "telegram", "webhook"]) expect(await screen.findByRole("option", { name: `types.${type}` })).not.toHaveAttribute("aria-disabled", "true");
	});

	it("closes on cancel", async () => {
		const { user, dialog } = await openAdd();
		await user.click(within(dialog).getByRole("button", { name: "common:actions.cancel" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});
});

describe("ChannelFormDialog edit", () => {
	async function openEdit(existing: NotificationChannel) {
		rows = [existing];
		const user = mount();
		await user.click(await screen.findByRole("button", { name: `common:actions.edit: ${existing.name}` }));
		return { user, dialog: await screen.findByRole("dialog") };
	}

	it("keeps Save off until something changes and sends only the new name", async () => {
		const { user, dialog } = await openEdit(channel({ type: "slack", name: "Ops", destination: "hooks.slack.com/…" }));
		const save = within(dialog).getByRole("button", { name: "form.save" });
		expect(save).toBeDisabled();
		expect(within(dialog).getByLabelText("form.webhookUrl")).toHaveValue("");
		expect(within(dialog).getByText("form.keepHint")).toBeInTheDocument();
		await user.type(within(dialog).getByLabelText("form.name"), "!");
		await user.click(save);
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("toast.updated"));
		expect(calls("update")).toEqual([{ channelId: "c1", name: "Ops!" }]);
	});

	it("sends a typed destination", async () => {
		const { user, dialog } = await openEdit(channel({ type: "webhook", name: "Hook", destination: "example.com/…" }));
		await user.type(within(dialog).getByLabelText("form.url"), "https://example.com/new ");
		await user.click(within(dialog).getByRole("button", { name: "form.save" }));
		await waitFor(() => expect(calls("update")).toEqual([{ channelId: "c1", name: "Hook", url: "https://example.com/new" }]));
	});

	it("sends recipients only when they changed", async () => {
		const existing = channel({ name: "Team", recipients: [{ email: "a@x.io", confirmed: true }] });
		const { user, dialog } = await openEdit(existing);
		await user.type(within(dialog).getByLabelText("form.recipients formValidation.optional"), "\nb@x.io");
		await user.click(within(dialog).getByRole("button", { name: "form.save" }));
		await waitFor(() => expect(calls("update")).toEqual([{ channelId: "c1", name: "Team", recipients: ["a@x.io", "b@x.io"] }]));
	});

	it("removes every saved recipient when the field is emptied", async () => {
		const { user, dialog } = await openEdit(channel({ name: "Team", recipients: [{ email: "a@x.io", confirmed: false }] }));
		await user.clear(within(dialog).getByLabelText("form.recipients formValidation.optional"));
		await user.click(within(dialog).getByRole("button", { name: "form.save" }));
		await waitFor(() => expect(calls("update")).toEqual([{ channelId: "c1", name: "Team", recipients: [] }]));
	});

	it("closes an untouched dialog on Escape", async () => {
		const { user } = await openEdit(channel({ name: "Team" }));
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
		expect(calls("update")).toEqual([]);
	});

	it("sends one request while a save is in flight", async () => {
		const { user, dialog } = await openEdit(channel({ name: "Team" }));
		let finish!: (value: unknown) => void;
		trpcMutation.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
		await user.type(within(dialog).getByLabelText("form.name"), "2");
		const form = dialog.querySelector("form")!;
		fireEvent.submit(form);
		await waitFor(() => expect(within(dialog).getByRole("button", { name: "form.save" })).toBeDisabled());
		fireEvent.submit(form);
		expect(calls("update")).toHaveLength(1);
		finish({ success: true });
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});
});

describe("ChannelsPage pending test", () => {
	it("blocks further tests while one is running", async () => {
		rows = [channel({ channelId: "a", name: "One" }), channel({ channelId: "b", name: "Two" })];
		let finish!: (value: unknown) => void;
		trpcMutation.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
		const user = mount();
		await user.click(await screen.findByRole("button", { name: "test.button: One" }));
		await waitFor(() => expect(screen.getByRole("button", { name: "test.button: Two" })).toBeDisabled());
		expect(screen.getByRole("button", { name: "test.button: One" }).querySelector(".animate-spin")).not.toBeNull();
		expect(screen.getByRole("button", { name: "test.button: Two" }).querySelector(".animate-spin")).toBeNull();
		finish({ status: "sent" });
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("test.sent"));
	});
});
