// The register export dialog with its hook and service; only the tRPC transport and the download are faked.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";

import { registerExceptionCount, registerExportAvailable } from "@/lib/portfolio/register-export";

import { downloadRegisterFile, RegisterExportDialog, registerInputFor } from "./register-export-dialog";

const { trpcQuery, trpcMutation, toast } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a> }));

const createObjectURL = vi.fn(() => "blob:register");

beforeEach(() => {
	vi.clearAllMocks();
	trpcQuery.mockImplementation(async () => []);
	trpcMutation.mockResolvedValue({ filename: "sdkdue-register-2026-12-13.csv", mimeType: "text/csv; charset=utf-8", content: "﻿a,b\r\n", encoding: "utf8", rows: 2 });
	Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
});

function mount(search = {}, exceptions?: number) {
	const { Wrapper } = createWrapper();
	const onOpenChange = vi.fn();
	render(<Wrapper><RegisterExportDialog open onOpenChange={onOpenChange} search={search} accounts={[{ developerAccountId: "acc-1", label: "Studio" } as never]} exceptions={exceptions} /></Wrapper>);
	return { user: userEvent.setup(), onOpenChange };
}

describe("an export without exceptions", () => {
	it("says the file will hold no rows when the view has no exception, and nothing otherwise", () => {
		mount({}, 0);
		expect(document.querySelector("[data-register-empty]")).toHaveTextContent("register.noRows");
	});

	it("says nothing when the count is unknown or above zero", () => {
		mount({}, 2);
		expect(document.querySelector("[data-register-empty]")).toBeNull();
	});
});

describe("registerExceptionCount", () => {
	const counts = { exempt: 0, overdue: 1, extended: 0, update_blocked: 0, unverified: 2, due: 0, compliant: 5 };
	it("counts the non-compliant listings of the view, within its status filter", () => {
		expect(registerExceptionCount(counts, {})).toBe(3);
		expect(registerExceptionCount(counts, { status: ["overdue", "compliant"] })).toBe(1);
		expect(registerExceptionCount({ ...counts, overdue: 0, unverified: 0 }, {})).toBe(0);
	});
	it("does not guess when the view has a filter the register ignores", () => {
		expect(registerExceptionCount(counts, { q: "x" })).toBeUndefined();
		expect(registerExceptionCount(counts, { owner: "Sam" })).toBeUndefined();
		expect(registerExceptionCount(counts, { archived: true })).toBeUndefined();
		expect(registerExceptionCount(undefined, {})).toBeUndefined();
		expect(registerExportAvailable(undefined)).toBe(false);
		expect(registerExportAvailable(0)).toBe(false);
		expect(registerExportAvailable(1)).toBe(true);
	});
});

describe("registerInputFor", () => {
	it("takes client, account, form factor and the non-compliant statuses from the view", () => {
		expect(registerInputFor({ client: "Acme", account: "acc-1", formFactor: "wear_os", status: ["compliant", "due"], q: "maps", owner: "Lena" })).toEqual({
			client: "Acme",
			developerAccountId: "acc-1",
			formFactor: "wear_os",
			statuses: ["due"],
		});
		expect(registerInputFor({ status: ["compliant"] })).toEqual({});
	});
});

describe("downloadRegisterFile", () => {
	it("saves base64 content as bytes under the server's file name", () => {
		const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
		downloadRegisterFile({ filename: "r.pdf", mimeType: "application/pdf", content: btoa("%PDF-1.3"), encoding: "base64", rows: 0 });
		expect(click).toHaveBeenCalledOnce();
		const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
		expect(blob.type).toBe("application/pdf");
		expect(blob.size).toBe(8);
	});
});

describe("RegisterExportDialog", () => {
	it("exports CSV with the view's filters and the prepared-for text, then reports rows only", async () => {
		const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
		const { user, onOpenChange } = mount({ client: "Acme", account: "acc-1", q: "maps" });
		expect(screen.getByText("register.filterClient")).toBeInTheDocument();
		expect(screen.getByText("register.filterAccount")).toBeInTheDocument();
		expect(screen.getByText("register.ignored")).toBeInTheDocument();
		await user.type(screen.getByLabelText("register.preparedFor"), "  Acme board ");
		await user.click(screen.getByRole("button", { name: "register.export.csv" }));
		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		expect(trpcMutation).toHaveBeenCalledWith("register", "exportCsv", { client: "Acme", developerAccountId: "acc-1", preparedFor: "Acme board" });
		expect(click).toHaveBeenCalledOnce();
		expect(toast.success).toHaveBeenCalledWith("register.done");
	});

	it("exports PDF for every account", async () => {
		vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
		const { user } = mount();
		await user.click(await screen.findByRole("radio", { name: /^register\.format\.pdf/ }));
		await user.click(screen.getByRole("button", { name: "register.export.pdf" }));
		await waitFor(() => expect(trpcMutation).toHaveBeenCalledWith("register", "exportPdf", {}));
	});

	it("keeps the dialog open and says so when the export fails", async () => {
		trpcMutation.mockRejectedValueOnce(new Error("limit"));
		const { user, onOpenChange } = mount();
		await user.click(screen.getByRole("button", { name: "register.export.csv" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalled());
		expect(onOpenChange).not.toHaveBeenCalledWith(false);
	});
});
