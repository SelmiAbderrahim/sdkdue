// The CSV import page with its hooks and service; only the tRPC transport is faked.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";
import type { ImportApplied, ImportPreview, ImportRow } from "@/types/portfolio";

import { ImportPage } from "./import-page";

const { trpcQuery, trpcMutation, toast } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) => <a href={to} className={className}>{children}</a> }));

const CSV = "package_name,form_factor,title\ncom.example.one,phone_tablet,One\n";
const FUTURE = new Date(Date.now() + 30 * 60_000).toISOString();

const row = (over: Partial<ImportRow> = {}): ImportRow => ({ line: 2, packageName: "com.example.one", formFactor: "phone_tablet", action: "create", errors: [], changes: [], ...over });
const preview = (over: Partial<ImportPreview> = {}): ImportPreview => ({
	rows: [row()],
	counts: { create: 1, update: 0, unchanged: 0, error: 0, over_limit: 0 },
	newDeveloperAccounts: [],
	names: { rules: {}, developerAccounts: {} },
	token: "signed.token.value",
	expiresAt: FUTURE,
	...over,
});
const trpcError = (message: string, code: string) => Object.assign(new Error(message), { data: { code, httpStatus: code === "CONFLICT" ? 409 : 400 } });

let usage: { active: number; archived: number; limit: number };
let previewResult: () => Promise<ImportPreview>;
let applyResult: () => Promise<ImportApplied>;

beforeEach(() => {
	vi.clearAllMocks();
	Element.prototype.scrollIntoView = vi.fn();
	usage = { active: 1, archived: 0, limit: 3 };
	previewResult = async () => preview();
	applyResult = async () => ({ rows: [row()], counts: { create: 1, update: 0, unchanged: 0, error: 0, over_limit: 0 }, newDeveloperAccounts: ["Acme"], names: { rules: {}, developerAccounts: {} } });
	trpcQuery.mockImplementation(async (router: string, procedure: string) => {
		if (router === "listing" && procedure === "list") return { today: "2026-12-13", items: [], total: 0, counts: {}, filters: { clients: [], owners: [] }, usage };
		if (router === "import" && procedure === "template") return { fileName: "sdkdue-import-template.csv", content: "package_name\r\n" };
		throw new Error(`unexpected query ${router}.${procedure}`);
	});
	trpcMutation.mockImplementation(async (router: string, procedure: string) => {
		if (router === "import" && procedure === "preview") return previewResult();
		if (router === "import" && procedure === "applyPreview") return applyResult();
		throw new Error(`unexpected mutation ${router}.${procedure}`);
	});
});

afterEach(() => vi.restoreAllMocks());

function mount() {
	const { Wrapper } = createWrapper();
	const view = render(<Wrapper><ImportPage /></Wrapper>);
	return { user: userEvent.setup(), ...view };
}

async function pasteAndPreview(user: ReturnType<typeof userEvent.setup>, text = CSV) {
	fireEvent.change(screen.getByLabelText("file.pasteLabel"), { target: { value: text } });
	await user.click(screen.getByRole("button", { name: "preview.action" }));
	return screen.findByRole("heading", { name: "preview.heading" });
}

const mutations = (procedure: string) => trpcMutation.mock.calls.filter((call) => call[1] === procedure).map((call) => call[2]);

describe("ImportPage", () => {
	it("lights the file button and the text box together for the guide's file step", () => {
		mount();
		const source = document.querySelector('[data-guide="import.csv"]')!;
		expect(source.querySelector('input[type="file"]')).not.toBeNull();
		expect(source.querySelector("textarea")).not.toBeNull();
	});

	it("shows the page, the help link and the file limits", () => {
		mount();
		expect(screen.getByRole("heading", { level: 1, name: "page.title" })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "helpTopics.csv" })).toBeInTheDocument();
		expect(screen.getByText("file.limits")).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "preview.heading" })).not.toBeInTheDocument();
	});

	it("downloads the template as a file", async () => {
		const createObjectURL = vi.fn(() => "blob:template");
		const revokeObjectURL = vi.fn();
		Object.assign(URL, { createObjectURL, revokeObjectURL });
		const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
		const { user } = mount();
		await user.click(screen.getByRole("button", { name: "template.download" }));
		await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
		expect(trpcQuery).toHaveBeenCalledWith("import", "template");
		expect(createObjectURL).toHaveBeenCalledTimes(1);
		expect(revokeObjectURL).toHaveBeenCalledWith("blob:template");
		expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe("sdkdue-import-template.csv");
	});

	it("reports a template that cannot be fetched", async () => {
		trpcQuery.mockImplementation(async (router: string) => {
			if (router === "import") throw new Error("offline");
			return { usage };
		});
		const { user } = mount();
		await user.click(screen.getByRole("button", { name: "template.download" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("offline"));
	});

	it("loads a chosen CSV file into the text field", async () => {
		mount();
		const input = document.getElementById("import-file-input") as HTMLInputElement;
		const file = new File([CSV], "listings.csv", { type: "text/csv" });
		fireEvent.change(input, { target: { files: [file] } });
		await waitFor(() => expect(screen.getByLabelText("file.pasteLabel")).toHaveValue(CSV));
		expect(screen.getByText("file.chosen")).toBeInTheDocument();
	});

	it("refuses a file that is not CSV or is too large", async () => {
		mount();
		const input = document.getElementById("import-file-input") as HTMLInputElement;
		fireEvent.change(input, { target: { files: [new File(["x"], "listings.xlsx")] } });
		expect(await screen.findByText("file.notCsv")).toHaveAttribute("role", "alert");
		const big = new File(["x"], "big.csv");
		Object.defineProperty(big, "size", { value: 1_000_001 });
		fireEvent.change(input, { target: { files: [big] } });
		expect(await screen.findByText("file.tooLarge")).toBeInTheDocument();
		expect(screen.getByLabelText("file.pasteLabel")).toHaveValue("");
	});

	it("asks for a file before previewing", async () => {
		const { user } = mount();
		await user.click(screen.getByRole("button", { name: "preview.action" }));
		// The message belongs to the whole file-or-paste group, not to the paste field.
		const group = screen.getByRole("group", { name: "file.heading" });
		const message = await within(group).findByRole("alert");
		expect(message).toHaveTextContent("file.required");
		expect(group).toHaveAttribute("aria-describedby", expect.stringContaining(message.id));
		expect(group).toHaveFocus();
		expect(screen.getByLabelText("file.pasteLabel")).not.toHaveAttribute("aria-invalid", "true");
		expect(screen.queryByRole("link", { name: /file\.required/ })).toBeNull();
		expect(mutations("preview")).toHaveLength(0);
		fireEvent.change(screen.getByLabelText("file.pasteLabel"), { target: { value: "package_name\ncom.example" } });
		expect(within(group).queryByRole("alert")).toBeNull();
	});

	it("shows a file-level error from the server", async () => {
		previewResult = async () => {
			throw trpcError("The file has no rows below the header.", "BAD_REQUEST");
		};
		const { user } = mount();
		fireEvent.change(screen.getByLabelText("file.pasteLabel"), { target: { value: "package_name\n" } });
		await user.click(screen.getByRole("button", { name: "preview.action" }));
		const alert = await screen.findByText("The file has no rows below the header.");
		expect(alert.closest("[role=alert]")).toHaveTextContent("preview.errorTitle");
		// Scrolled into view with the least movement and focused on its heading, one alert only.
		const heading = screen.getByText("preview.errorTitle");
		await waitFor(() => expect(heading).toHaveFocus());
		expect(heading).toHaveAttribute("tabindex", "-1");
		expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
		expect(screen.getAllByRole("alert")).toHaveLength(1);
	});

	it("previews rows with errors, names the lines that will be skipped and filters them", async () => {
		previewResult = async () =>
			preview({
				rows: [row(), row({ line: 3, packageName: "com.example.two", formFactor: "watch", action: "error", errors: [{ column: "form_factor", message: "Use one of these values." }] }), row({ line: 4, packageName: "", formFactor: "wear_os", action: "error", errors: [{ column: null, message: "This row has more cells than the header." }] })],
				counts: { create: 1, update: 0, unchanged: 0, error: 2, over_limit: 0 },
				newDeveloperAccounts: ["Acme"],
			});
		const { user } = mount();
		await pasteAndPreview(user);
		expect(mutations("preview")).toEqual([{ csv: CSV }]);
		const tiles = screen.getAllByLabelText("preview.heading")[0]!;
		expect(within(tiles).getByText("counts.error").nextSibling).toHaveTextContent("2");
		expect(screen.getByText("Acme")).toBeInTheDocument();
		const table = screen.getByRole("table", { name: "table.caption" });
		expect(within(table).getAllByRole("row")).toHaveLength(4);
		expect(within(table).getByText("common:formFactor.phone_tablet")).toBeInTheDocument();
		expect(within(table).getByText("watch")).toBeInTheDocument();
		expect(within(table).getByText("form_factor")).toBeInTheDocument();
		expect(within(table).getByText(/Use one of these values\./)).toBeInTheDocument();
		const skipped = document.querySelector("[data-import-skipped]")!;
		expect(skipped).toHaveTextContent("partial.skipped");
		expect(within(skipped as HTMLElement).getByText("3, 4")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "apply.action" })).toHaveAttribute("aria-describedby", "import-skipped");
		expect(screen.getByRole("button", { name: "preview.again" })).toBeInTheDocument();

		const chip = screen.getByRole("button", { name: "table.onlyErrors" });
		await user.click(chip);
		expect(chip).toHaveAttribute("aria-pressed", "true");
		expect(within(table).getAllByRole("row")).toHaveLength(3);
	});

	it("applies the valid rows of a preview with errors and skips the others", async () => {
		previewResult = async () =>
			preview({
				rows: [row(), row({ line: 3, packageName: "com.example.two", action: "error", errors: [{ column: "title", message: "A new listing needs a title." }] })],
				counts: { create: 1, update: 0, unchanged: 0, error: 1, over_limit: 0 },
			});
		applyResult = async () => ({ rows: [row(), row({ line: 3, action: "error" })], counts: { create: 1, update: 0, unchanged: 0, error: 1, over_limit: 0 }, newDeveloperAccounts: [], names: { rules: {}, developerAccounts: {} } });
		const { user } = mount();
		await pasteAndPreview(user);
		expect(screen.getByText("partial.skipped")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "apply.action" }));
		expect(await screen.findByRole("heading", { name: "result.heading" })).toBeInTheDocument();
		expect(screen.getByText("result.body")).toHaveAttribute("role", "alert");
		expect(mutations("applyPreview")).toEqual([{ csv: CSV, token: "signed.token.value" }]);
		const tiles = screen.getAllByLabelText("result.heading").find((element) => element.tagName === "DL")!;
		// After Apply the counters say what happened, not what was planned.
		expect(within(tiles).getByText("countsApplied.error").nextSibling).toHaveTextContent("1");
		expect(within(tiles).getByText("countsApplied.create")).toBeInTheDocument();
		expect(within(tiles).queryByText("counts.create")).not.toBeInTheDocument();
	});

	it("blocks applying when only error rows would change anything", async () => {
		previewResult = async () =>
			preview({
				rows: [row({ action: "unchanged" }), row({ line: 3, action: "error", errors: [{ column: "title", message: "A new listing needs a title." }] })],
				counts: { create: 0, update: 0, unchanged: 1, error: 1, over_limit: 0 },
			});
		const { user } = mount();
		await pasteAndPreview(user);
		// A blocker needs attention: an alert, not a polite status.
		expect(screen.getByText("blocked.onlyErrors")).toHaveAttribute("role", "alert");
		expect(screen.queryByRole("button", { name: "apply.action" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "preview.again" })).toBeInTheDocument();
	});

	it("says when there is nothing to apply", async () => {
		previewResult = async () => preview({ rows: [row({ action: "unchanged" })], counts: { create: 0, update: 0, unchanged: 1, error: 0, over_limit: 0 } });
		const { user } = mount();
		await pasteAndPreview(user);
		expect(screen.getByText("blocked.nothing")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "apply.action" })).not.toBeInTheDocument();
	});

	it("applies a clean preview and shows the result with a link to the portfolio", async () => {
		const { user } = mount();
		await pasteAndPreview(user);
		expect(screen.getByText("preview.validUntil")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "apply.action" }));
		const heading = await screen.findByRole("heading", { name: "result.heading" });
		expect(mutations("applyPreview")).toEqual([{ csv: CSV, token: "signed.token.value" }]);
		await waitFor(() => expect(heading).toHaveFocus());
		expect(screen.getByText("result.accounts")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "result.open" })).toHaveAttribute("href", "/dashboard");

		await user.click(screen.getByRole("button", { name: "result.again" }));
		expect(screen.getByLabelText("file.pasteLabel")).toHaveValue("");
		expect(screen.queryByRole("heading", { name: "result.heading" })).not.toBeInTheDocument();
	});

	it("asks for a new preview when the portfolio changed since the preview", async () => {
		applyResult = async () => {
			throw trpcError("Your portfolio changed since the preview. Preview the file again.", "CONFLICT");
		};
		const { user } = mount();
		await pasteAndPreview(user);
		await user.click(screen.getByRole("button", { name: "apply.action" }));
		expect(await screen.findByText("apply.conflict")).toBeInTheDocument();
		expect(screen.getByText("apply.conflictTitle").closest("[role=alert]")).not.toBeNull();
		await waitFor(() => expect(screen.getByText("apply.conflictTitle").closest("[role=alert]")).toHaveFocus());
		expect(screen.queryByRole("button", { name: "apply.action" })).not.toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "preview.again" }));
		await waitFor(() => expect(mutations("preview")).toHaveLength(2));
		expect(await screen.findByRole("button", { name: "apply.action" })).toBeInTheDocument();
		expect(screen.queryByText("apply.conflict")).not.toBeInTheDocument();
	});

	it("shows the server's sentence when the token no longer matches", async () => {
		applyResult = async () => {
			throw trpcError("This preview has expired or does not match the file. Preview the file again.", "BAD_REQUEST");
		};
		const { user } = mount();
		await pasteAndPreview(user);
		await user.click(screen.getByRole("button", { name: "apply.action" }));
		const message = await screen.findByText("This preview has expired or does not match the file. Preview the file again.");
		expect(message).toHaveAttribute("role", "alert");
		await waitFor(() => expect(message).toHaveFocus());
		expect(screen.getByRole("button", { name: "preview.again" })).toBeInTheDocument();
	});

	it("reports an unexpected apply failure in a toast", async () => {
		applyResult = async () => {
			throw new Error("network down");
		};
		const { user } = mount();
		await pasteAndPreview(user);
		await user.click(screen.getByRole("button", { name: "apply.action" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("network down"));
	});

	it("says when a preview has expired and offers to preview again", async () => {
		previewResult = async () => preview({ expiresAt: new Date(Date.now() - 1000).toISOString() });
		const { user } = mount();
		await pasteAndPreview(user);
		expect(screen.getByText("preview.expired")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "apply.action" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "preview.again" })).toBeInTheDocument();
	});

	it("asks for a new preview when the text changed after the preview", async () => {
		const { user } = mount();
		await pasteAndPreview(user);
		fireEvent.change(screen.getByLabelText("file.pasteLabel"), { target: { value: `${CSV}com.example.two,phone_tablet,Two\n` } });
		// A blocker needs attention: an alert, not a polite status.
		expect(screen.getByText("preview.stale")).toHaveAttribute("role", "alert");
		expect(screen.queryByRole("button", { name: "apply.action" })).not.toBeInTheDocument();
	});

	it("marks only the rows over the listing limit and keeps Apply for the rows that fit", async () => {
		usage = { active: 2, archived: 0, limit: 3 };
		previewResult = async () =>
			preview({
				rows: [
					row(),
					row({ line: 3, packageName: "com.example.two", action: "over_limit", reason: "over_limit", errors: [{ column: "package_name", message: "An account holds up to 3 listings." }] }),
					row({ line: 4, packageName: "bad name", action: "error", errors: [{ column: "package_name", message: "Invalid package name." }] }),
				],
				counts: { create: 1, update: 0, unchanged: 0, error: 1, over_limit: 1 },
			});
		const { user } = mount();
		await waitFor(() => expect(trpcQuery).toHaveBeenCalledWith("listing", "list", { limit: 1 }, expect.anything()));
		await pasteAndPreview(user);
		const notice = document.querySelector<HTMLElement>("[data-import-limit]")!;
		expect(notice).toHaveTextContent("limit.title");
		expect(notice).toHaveTextContent("limit.body");
		expect(notice).toHaveTextContent("limit.rows");
		// Names exactly the over-limit line, not the invalid package name.
		expect(notice.querySelector("bdi")).toHaveTextContent(/^3$/);
		expect(document.querySelector('[data-row-reason="over_limit"]')).toHaveTextContent("action.over_limit");
		expect(document.querySelectorAll('[data-row-reason="over_limit"]')).toHaveLength(1);
		expect(screen.queryByText("blocked.limit")).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "apply.action" })).toBeEnabled();
		// Bug 8: counted, filtered and named apart from the row with an error.
		expect(document.querySelector('[data-count="over_limit"] dd')).toHaveTextContent("1");
		expect(document.querySelector('[data-count="error"] dd')).toHaveTextContent("1");
		expect(document.querySelector("[data-import-skipped]")).toHaveTextContent("partial.skipped");
		expect(document.querySelector("[data-import-skipped-limit]")).toHaveTextContent(/partial\.overLimit\s*3$/);
		await user.click(screen.getByRole("button", { name: "table.onlyOverLimit" }));
		expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
		expect(document.querySelector("tbody tr")).toHaveAttribute("data-row-action", "over_limit");
		await user.click(screen.getByRole("button", { name: "table.onlyErrors" }));
		expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
		expect(document.querySelector("tbody tr")).toHaveAttribute("data-row-action", "error");
	});

	it("says the listing limit, not an error, when only over-limit rows would write", async () => {
		usage = { active: 3, archived: 0, limit: 3 };
		previewResult = async () =>
			preview({
				rows: [row({ action: "over_limit", reason: "over_limit", errors: [{ column: "package_name", message: "Limit." }] })],
				counts: { create: 0, update: 0, unchanged: 0, error: 0, over_limit: 1 },
			});
		const { user } = mount();
		await pasteAndPreview(user);
		expect(screen.getByText("blocked.overLimit")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "apply.action" })).not.toBeInTheDocument();
		expect(document.querySelector('[data-count="over_limit"]')).not.toBeNull();
	});

	it("shows what each row changes, old value to new value, with History's words", async () => {
		previewResult = async () =>
			preview({
				rows: [
					row({
						action: "update",
						changes: [
							{ type: "listing_updated", before: { title: "Old", developerAccountId: "acc-1" }, after: { title: "New", developerAccountId: "new:Studio" } },
							{ type: "target_updated", before: { formFactor: "phone_tablet", targetSdk: 33 }, after: { formFactor: "phone_tablet", targetSdk: 34 } },
						],
					}),
					row({ line: 3, packageName: "com.example.two", action: "unchanged" }),
				],
				names: { rules: {}, developerAccounts: { "acc-1": "Old studio", "new:Studio": "Studio" } },
				counts: { create: 0, update: 1, unchanged: 1, error: 0, over_limit: 0 },
			});
		const { user } = mount();
		await pasteAndPreview(user);
		const changes = document.querySelector("[data-row-changes]")!;
		expect(changes.querySelectorAll("[data-change]")).toHaveLength(2);
		expect(changes.querySelector('[data-change="listing_updated"]')).toHaveTextContent("history.types.listing_updated");
		const title = changes.querySelector('[data-field="title"]')!;
		expect(title.querySelector("[data-before]")).toHaveTextContent("Old");
		expect(title.querySelector("[data-after]")).toHaveTextContent("New");
		const account = changes.querySelector('[data-field="developerAccountId"]')!;
		expect(account.querySelector("[data-before]")).toHaveTextContent("Old studio");
		expect(account.querySelector("[data-after]")).toHaveTextContent("Studio");
		expect(changes.querySelector('[data-field="targetSdk"] [data-before]')).toHaveTextContent("value.api");
		expect(changes.querySelector('[data-field="targetSdk"] [data-after]')).toHaveTextContent("value.api");
		// An unchanged row shows no change list.
		expect(document.querySelectorAll("[data-row-changes]")).toHaveLength(1);
	});

	it("shows no limit notice when an invalid package name comes with creates that exactly fill the account", async () => {
		usage = { active: 1, archived: 0, limit: 3 };
		previewResult = async () =>
			preview({
				rows: [
					row(),
					row({ line: 3, packageName: "com.example.two" }),
					row({ line: 4, packageName: "com.example.three", action: "error", errors: [{ column: "title", message: "Title missing." }] }),
					row({ line: 5, packageName: "com.example.four", action: "error", errors: [{ column: "target_sdk", message: "Out of range." }] }),
					row({ line: 6, packageName: "bad name", action: "error", errors: [{ column: "package_name", message: "Invalid package name." }] }),
					row({ line: 7, packageName: "com.example.kept", action: "unchanged" }),
				],
				counts: { create: 2, update: 0, unchanged: 1, error: 3, over_limit: 0 },
			});
		const { user } = mount();
		await pasteAndPreview(user);
		expect(document.querySelector("[data-import-limit]")).toBeNull();
		expect(screen.getByRole("button", { name: "apply.action" })).toBeEnabled();
	});

	it("does not show the limit for package errors below the limit", async () => {
		previewResult = async () => preview({ rows: [row({ action: "error", errors: [{ column: "package_name", message: "Invalid package name." }] })], counts: { create: 0, update: 0, unchanged: 0, error: 1, over_limit: 0 } });
		const { user } = mount();
		await pasteAndPreview(user);
		expect(screen.queryByText("limit.title")).not.toBeInTheDocument();
	});
});
