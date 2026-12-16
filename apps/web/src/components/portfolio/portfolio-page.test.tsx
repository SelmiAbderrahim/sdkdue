// The portfolio page with its hooks and service; only the tRPC transport and the form dialog are faked.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import type { ListingList, ListingRow } from "@/types/portfolio";

import { PortfolioPage } from "./portfolio-page";
import { cleanPortfolioSearch, type PortfolioSearch } from "./portfolio-search";

const { trpcQuery, trpcMutation, toast, confirm, media, checklist } = vi.hoisted(() => ({
	checklist: { open: false },
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() },
	confirm: vi.fn(),
	media: { phone: false },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@/lib/confirmation", () => ({ requestConfirmation: confirm }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, params, children, ...rest }: { to: string; params?: Record<string, string>; children: React.ReactNode }) => (
		<a href={params ? Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to) : to} {...rest}>{children}</a>
	),
}));
vi.mock("@/hooks/useMediaQuery", () => ({ useMediaQuery: () => media.phone }));
// The setup checklist has its own test (`setup-checklist.test.tsx`).
vi.mock("./setup-checklist", async () => {
	const { useEffect } = await import("react");
	return {
		SetupChecklist: ({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) => {
			useEffect(() => onOpenChange?.(checklist.open), [onOpenChange]);
			return checklist.open ? <section data-setup-checklist="open"><button type="button" data-guide="portfolio.add">actions.add</button></section> : null;
		},
	};
});
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: { user: { id: "u1" } } }) }));
vi.mock("./listing-form-dialog", () => ({ ListingFormDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog">listing form</div> : null) }));

const target = { listingTargetId: "t1", formFactor: "phone_tablet", targetSdk: 33, versionCode: 10, versionName: "1.0", bundleDate: null, source: "manual", sourceUpdatedAt: null, extensions: [] };
const headline = { status: "overdue", reason: "below_update_minimum", ruleId: "r1", ruleVersion: 1, ruleCycle: "2025", newUpdateMinApi: 35, existingMinApi: 33, governingDate: "2025-08-31", days: -10, next: null, formFactor: "phone_tablet" };

function listing(over: Record<string, unknown> = {}): ListingRow {
	return {
		listingId: "l1",
		packageName: "com.example.one",
		title: "One",
		developerAccountId: null,
		developerAccount: null,
		clientName: "Acme",
		ownerName: "Sam",
		ownerEmail: null,
		exempt: false,
		exemptReason: null,
		exemptConfirmedBy: null,
		exemptConfirmedAt: null,
		policyWarningSeen: null,
		policyWarningConfirmedBy: null,
		policyWarningConfirmedAt: null,
		note: null,
		archivedAt: null,
		createdAt: "2026-12-01T00:00:00.000Z",
		updatedAt: "2026-12-01T00:00:00.000Z",
		status: "overdue",
		reason: "below_update_minimum",
		headline,
		targets: [{ ...target, deadline: headline }],
		...over,
	} as unknown as ListingRow;
}

const counts = { exempt: 0, unverified: 0, overdue: 1, extended: 0, update_blocked: 0, due: 1, compliant: 0 };
let list: ListingList;
const page = (items: ListingRow[], over: Partial<ListingList> = {}): ListingList =>
	({ today: "2026-12-13", items, total: items.length, counts, matching: items.length, all: items.length, filters: { clients: ["Acme"], owners: ["Sam"] }, usage: { active: items.length, archived: 0, limit: 500 }, ...over }) as ListingList;

beforeEach(() => {
	vi.clearAllMocks();
	media.phone = false;
	checklist.open = false;
	window.localStorage.clear();
	list = page([
		listing(),
		listing({
			listingId: "l2",
			title: "Two",
			packageName: "com.example.two",
			clientName: null,
			ownerName: null,
			status: "due",
			reason: "extension_running",
			headline: { ...headline, status: "due", reason: "extension_running", governingDate: "2027-01-31", days: 49 },
			targets: [{ ...target, targetSdk: 35 }, { ...target, listingTargetId: "t2", formFactor: "wear_os" }],
		}),
	]);
	trpcQuery.mockImplementation(async (router: string) => (router === "listing" ? list : [{ developerAccountId: "a1", label: "Main" }]));
	trpcMutation.mockImplementation(async (_router: string, procedure: string, input: { listingIds?: string[] }) => (procedure.startsWith("bulk") ? { listingIds: input.listingIds } : { changed: true }));
	confirm.mockResolvedValue(true);
});

function mount(search: PortfolioSearch = {}) {
	const onSearchChange = vi.fn();
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	render(<QueryClientProvider client={client}><PortfolioPage search={search} onSearchChange={onSearchChange} /></QueryClientProvider>);
	return { user: userEvent.setup(), onSearchChange };
}

const listCalls = () => trpcQuery.mock.calls.filter((call) => call[0] === "listing").map((call) => call[2]);
const mutations = (procedure: string) => trpcMutation.mock.calls.filter((call) => call[1] === procedure).map((call) => call[2]);

describe("PortfolioPage states", () => {
	it("shows skeletons while the first load is pending", () => {
		trpcQuery.mockImplementation(() => new Promise(() => undefined));
		mount();
		expect(screen.getByRole("heading", { level: 1, name: "title" })).toBeInTheDocument();
		expect(screen.getByLabelText("states.loading")).toHaveAttribute("aria-busy", "true");
		expect(document.title).toBe("title | SDKDue");
	});

	it("loads in the shape it expects: empty without a hint, the list when the last visit had one", () => {
		trpcQuery.mockImplementation(() => new Promise(() => undefined));
		mount();
		expect(document.querySelector('[data-portfolio-skeleton="empty"]')).not.toBeNull();
		expect(screen.queryByRole("button", { name: "actions.add" })).toBeNull();
		expect(screen.queryByRole("region", { name: "summary.section" })).toBeNull();
		cleanup();
		window.localStorage.setItem("sdkdue:portfolio-shape:u1", "list");
		mount();
		expect(document.querySelector('[data-portfolio-skeleton="empty"]')).toBeNull();
		expect(screen.getByRole("button", { name: "actions.add" })).toBeInTheDocument();
		expect(screen.getByRole("region", { name: "summary.section" })).toBeInTheDocument();
	});

	it("remembers the shape it loaded, as a closed value", async () => {
		mount();
		await screen.findByRole("link", { name: "One" });
		await waitFor(() => expect(window.localStorage.getItem("sdkdue:portfolio-shape:u1")).toBe("list"));
		cleanup();
		list = page([], { counts: { ...counts, overdue: 0, due: 0 } });
		mount();
		await screen.findByRole("heading", { name: "firstRun.title" });
		await waitFor(() => expect(window.localStorage.getItem("sdkdue:portfolio-shape:u1")).toBe("empty"));
	});

	it("keeps the empty state to one line while the setup checklist offers the first steps", async () => {
		checklist.open = true;
		list = page([], { counts: { ...counts, overdue: 0, due: 0 } });
		mount();
		const line = await screen.findByText("firstRun.compact");
		expect(line).toHaveAttribute("data-guide", "portfolio.empty");
		expect(screen.queryByRole("heading", { name: "firstRun.title" })).toBeNull();
		expect(screen.queryByRole("link", { name: /actions.import/ })).toBeNull();
		// One "Add listing" on the page, the checklist's, carrying the guide's target.
		expect(document.querySelectorAll('[data-guide="portfolio.add"]')).toHaveLength(1);
		expect(screen.getByRole("button", { name: "actions.add" }).closest("[data-setup-checklist]")).not.toBeNull();
	});

	it("shows a retry after a failed load and recovers", async () => {
		trpcQuery.mockImplementation(async (router: string) => {
			if (router === "listing" && listCalls().length === 1) throw new Error("down");
			return router === "listing" ? list : [];
		});
		const { user } = mount();
		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("states.loadError");
		await user.click(within(alert).getByRole("button", { name: "common:actions.retry" }));
		expect(await screen.findByRole("link", { name: "One" })).toBeInTheDocument();
	});

	it("explains SDKDue on the first run with add, import and help", async () => {
		list = page([], { counts: { ...counts, overdue: 0, due: 0 } });
		const { user } = mount();
		expect(await screen.findByRole("heading", { name: "firstRun.title" })).toBeInTheDocument();
		expect(screen.getByText("firstRun.body")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /actions.import/ })).toHaveAttribute("href", "/dashboard/import");
		expect(screen.getByRole("link", { name: /helpTopics.statuses/ })).toHaveAttribute("href", "/dashboard/help/statuses");
		expect(screen.queryByRole("group", { name: "summary.label" })).not.toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "actions.add" }));
		expect(screen.getByRole("dialog")).toHaveTextContent("listing form");
	});

	it("says when no listing matches the filters and clears them", async () => {
		list = page([], { total: 0, usage: { active: 4, archived: 0, limit: 500 } });
		const { user, onSearchChange } = mount({ q: "zzz", status: ["due"], sort: "date" });
		expect(await screen.findByRole("heading", { name: "states.noMatchTitle" })).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "actions.clearFilters" }));
		expect(onSearchChange).toHaveBeenCalledWith({ archived: undefined, sort: "date", dir: undefined });
	});

	// The Filters panel's "Clear filters" is enabled by every filter and clears what the page's does.
	it.each([
		["a status only", { status: ["overdue", "unverified"] as PortfolioSearch["status"] }],
		["a search only", { q: "acme" }],
		["panel filters only", { formFactor: "xr" as const, client: "Acme" }],
		["reminder ids only", { ids: ["l1"] }],
	])("enables the panel's Clear filters with %s and leaves a clean URL", async (_name, filters) => {
		const { user, onSearchChange } = mount({ ...filters, sort: "date", dir: "desc" });
		await screen.findByRole("button", { name: /^actions\.filters/ });
		await user.click(screen.getByRole("button", { name: /^actions\.filters/ }));
		const panel = document.getElementById("portfolio-filters")!;
		const clear = within(panel).getByRole("button", { name: "actions.clearFilters" });
		expect(clear).toBeEnabled();
		await user.click(clear);
		expect(onSearchChange).toHaveBeenLastCalledWith({ archived: undefined, sort: "date", dir: "desc" });
		expect(cleanPortfolioSearch(onSearchChange.mock.lastCall![0])).toEqual({ sort: "date", dir: "desc" });
	});

	it("keeps the panel's Clear filters disabled without a filter, also in the archived view", async () => {
		const { user } = mount({ archived: true, sort: "date" });
		await user.click(await screen.findByRole("button", { name: /^actions\.filters/ }));
		expect(within(document.getElementById("portfolio-filters")!).getByRole("button", { name: "actions.clearFilters" })).toBeDisabled();
	});

	it("shows an empty archive and the way back", async () => {
		list = page([], { usage: { active: 2, archived: 0, limit: 500 } } as Partial<ListingList>);
		const { user, onSearchChange } = mount({ archived: true });
		expect(await screen.findByRole("heading", { name: "states.noArchivedTitle" })).toBeInTheDocument();
		expect(screen.getByRole("heading", { level: 1, name: "archivedTitle" })).toBeInTheDocument();
		await user.click(screen.getAllByRole("button", { name: "actions.showActive" })[0]!);
		expect(onSearchChange).toHaveBeenCalledWith({ archived: undefined, page: undefined });
	});

	it("says every listing is archived when none is active", async () => {
		list = page([], { usage: { active: 0, archived: 3, limit: 500 } } as Partial<ListingList>);
		mount();
		expect(await screen.findByRole("heading", { name: "states.noActiveTitle" })).toBeInTheDocument();
		// No active listing: Export is off with its stated reason, the checklist's predicate.
		const exportButton = screen.getByRole("button", { name: "actions.export" });
		expect(exportButton).toBeDisabled();
		const reason = document.getElementById(exportButton.getAttribute("aria-describedby")!)!;
		expect(reason).toHaveTextContent("register.blocked");
	});

	it("keeps Export on while a listing is active", async () => {
		mount();
		await screen.findByRole("link", { name: "One" });
		expect(screen.getByRole("button", { name: "actions.export" })).toBeEnabled();
		expect(document.querySelector("[data-export-blocked]")).toBeNull();
	});
});

describe("PortfolioPage ledger", () => {
	it("draws every column and the counts", async () => {
		mount();
		const one = (await screen.findByRole("link", { name: "One" })).closest("tr")!;
		expect(screen.getByRole("link", { name: "One" })).toHaveAttribute("href", "/dashboard/listings/l1");
		expect(within(one).getByText("com.example.one")).toHaveAttribute("dir", "ltr");
		expect(within(one).getByText("Acme")).toBeInTheDocument();
		expect(within(one).getByText("formFactor.phone_tablet")).toBeInTheDocument();
		expect(within(one).getByText("33")).toBeInTheDocument();
		expect(within(one).getByText("35")).toBeInTheDocument();
		expect(within(one).getByText("deadline.daysPast")).toBeInTheDocument();
		expect(within(one).getByText("deadline.rule")).toBeInTheDocument();
		expect(one.querySelector('[data-status="overdue"]')).not.toBeNull();
		const two = screen.getByRole("link", { name: "Two" }).closest("tr")!;
		expect(within(two).getByText("table.moreFormFactors")).toBeInTheDocument();
		expect(within(two).getByText("common:deadline.customerConfirmed")).toBeInTheDocument();
		expect(within(two).getAllByText("—").length).toBeGreaterThanOrEqual(2);
		const summary = screen.getByRole("group", { name: "summary.label" });
		expect(within(summary).getAllByRole("button")).toHaveLength(7);
		expect(summary.querySelector('[data-summary="overdue"]')).toHaveTextContent("1");
		expect(listCalls()[0]).toEqual({ archived: false, sort: "status", direction: "asc", limit: 50, offset: 0 });
	});

	it("shows the same content as cards on phones", async () => {
		media.phone = true;
		const { user } = mount();
		const cards = await screen.findByRole("list", { name: "table.label" });
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
		const one = within(cards).getByRole("link", { name: "One" }).closest("li")!;
		expect(within(one).getByText("com.example.one")).toBeInTheDocument();
		expect(within(one).getByText("table.requiredApi")).toBeInTheDocument();
		expect(within(one).getByText("35")).toBeInTheDocument();
		await user.click(within(one).getByRole("checkbox", { name: "table.select" }));
		expect(screen.getByRole("toolbar")).toHaveTextContent("bulk.selected");
	});

	it("orders the chips as the status sort, Exempt last, and labels them as current results while filtered", async () => {
		mount({ q: "one", status: ["due"] });
		await screen.findByRole("link", { name: "One" });
		const summary = screen.getByRole("group", { name: "summary.label" });
		expect([...summary.querySelectorAll("[data-summary]")].map((chip) => chip.getAttribute("data-summary"))).toEqual(["overdue", "extended", "update_blocked", "unverified", "due", "compliant", "exempt"]);
		const results = document.querySelector("[data-summary-results]")!;
		expect(results).toHaveTextContent("summary.results");
		expect(summary).toHaveAttribute("aria-describedby", results.id);
		// The line stands after the search field, so typing a search never moves the field.
		const [searchField] = screen.getAllByRole("searchbox");
		if (!searchField) throw new Error("no search field");
		expect(searchField.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it("does not label the counts as results when only a status is chosen", async () => {
		mount({ status: ["due"] });
		await screen.findByRole("link", { name: "One" });
		expect(document.querySelector("[data-summary-results]")).toBeNull();
	});

	it("toggles a status filter from its count", async () => {
		const { user, onSearchChange } = mount({ status: ["due"], page: 3 });
		await screen.findByRole("link", { name: "One" });
		const summary = screen.getByRole("group", { name: "summary.label" });
		const due = summary.querySelector('[data-summary="due"]')!;
		expect(due).toHaveAttribute("aria-pressed", "true");
		await user.click(summary.querySelector('[data-summary="overdue"]')!);
		expect(onSearchChange).toHaveBeenLastCalledWith({ status: ["due", "overdue"], page: undefined });
		await user.click(due);
		expect(onSearchChange).toHaveBeenLastCalledWith({ status: [], page: undefined });
		expect(listCalls()[0]).toMatchObject({ status: ["due"], offset: 100 });
	});

	it("writes search, sort direction and filter panel changes to the URL", async () => {
		const { user, onSearchChange } = mount();
		await screen.findByRole("link", { name: "One" });
		await user.type(screen.getByRole("searchbox", { name: "search.label" }), "notes{Enter}");
		expect(onSearchChange).toHaveBeenLastCalledWith({ q: "notes", page: undefined });
		await user.click(screen.getByRole("button", { name: "sort.toDescending" }));
		expect(onSearchChange).toHaveBeenLastCalledWith({ dir: "desc", page: undefined });
		await user.click(screen.getByRole("button", { name: "actions.filters" }));
		await user.click(screen.getByRole("combobox", { name: "filters.client" }));
		await user.click(await screen.findByRole("option", { name: "Acme" }));
		expect(onSearchChange).toHaveBeenLastCalledWith({ client: "Acme", page: undefined });
	});

	it("pages through more than fifty listings", async () => {
		list = page([listing()], { total: 120 });
		const { user, onSearchChange } = mount({ page: 2 });
		const pages = await screen.findByRole("navigation", { name: "pagination.label" });
		expect(within(pages).getByText("pagination.range")).toBeInTheDocument();
		await user.click(within(pages).getByRole("button", { name: "pagination.next" }));
		expect(onSearchChange).toHaveBeenLastCalledWith({ page: 3 });
		await user.click(within(pages).getByRole("button", { name: "pagination.previous" }));
		expect(onSearchChange).toHaveBeenLastCalledWith({ page: 1 });
	});

	it("moves to the last page when the page asked for is past the end", async () => {
		list = page([], { total: 60 });
		const { onSearchChange } = mount({ page: 5 });
		await waitFor(() => expect(onSearchChange).toHaveBeenCalledWith({ page: 2 }));
	});
});

describe("PortfolioPage bulk actions", () => {
	it("archives the selected listings after a confirmation", async () => {
		const { user } = mount();
		await screen.findByRole("link", { name: "One" });
		await user.click(screen.getAllByRole("checkbox", { name: "table.select" })[0]!);
		const toolbar = screen.getByRole("toolbar", { name: "bulk.toolbar" });
		expect(toolbar).toHaveTextContent("bulk.selected");
		expect(document.documentElement.style.getPropertyValue("--bulk-toolbar-height")).not.toBe("");
		await user.click(within(toolbar).getByRole("button", { name: "bulk.archive" }));
		expect(confirm).toHaveBeenCalledWith("bulk.archiveBody", { title: "bulk.archiveTitle", action: "bulk.archive", destructive: false });
		await waitFor(() => expect(mutations("bulkArchive")).toEqual([{ listingIds: ["l1"] }]));
		expect(toast.success).toHaveBeenCalledWith("bulk.archived", { action: { label: "common:actions.undo", onClick: expect.any(Function) } });
		await waitFor(() => expect(screen.queryByRole("toolbar")).not.toBeInTheDocument());
		expect(document.documentElement.style.getPropertyValue("--bulk-toolbar-height")).toBe("");
		// Undo restores what was archived, through the same mutation, and offers no second Undo.
		const [, options] = toast.success.mock.calls.find(([message]) => message === "bulk.archived")! as [string, { action: { onClick: () => void } }];
		options.action.onClick();
		await waitFor(() => expect(mutations("restore")).toEqual([{ listingId: "l1" }]));
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("bulk.restored", undefined));
	});

	it("does nothing when the archive is not confirmed, and reports a partial archive", async () => {
		const { user } = mount();
		await screen.findByRole("link", { name: "One" });
		await user.click(screen.getByRole("checkbox", { name: "table.selectAll" }));
		confirm.mockResolvedValueOnce(false);
		await user.click(screen.getByRole("button", { name: "bulk.archive" }));
		expect(mutations("bulkArchive")).toEqual([]);
		trpcMutation.mockResolvedValueOnce({ listingIds: ["l1"] });
		await user.click(screen.getByRole("button", { name: "bulk.archive" }));
		await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("bulk.archivedPartial", { action: expect.objectContaining({ label: "common:actions.undo" }) }));
		expect(mutations("bulkArchive")).toEqual([{ listingIds: ["l1", "l2"] }]);
	});

	it("removes only after the typed confirmation", async () => {
		const { user } = mount();
		await screen.findByRole("link", { name: "One" });
		await user.click(screen.getByRole("checkbox", { name: "table.selectAll" }));
		await user.click(screen.getByRole("button", { name: "bulk.remove" }));
		const dialog = await screen.findByRole("alertdialog");
		expect(within(dialog).getByText("One")).toBeInTheDocument();
		expect(within(dialog).getByText("Two")).toBeInTheDocument();
		const action = within(dialog).getByRole("button", { name: "bulk.removeAction" });
		expect(action).toBeDisabled();
		await user.type(within(dialog).getByLabelText("bulk.removeConfirm"), "delete 2");
		expect(action).toBeEnabled();
		await user.click(action);
		await waitFor(() => expect(mutations("bulkRemove")).toEqual([{ listingIds: ["l1", "l2"] }]));
		expect(toast.success).toHaveBeenCalledWith("bulk.removed");
		await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
	});

	it("reports a failed removal and keeps the dialog", async () => {
		trpcMutation.mockRejectedValueOnce(new Error("Nope"));
		const { user } = mount();
		await screen.findByRole("link", { name: "One" });
		await user.click(screen.getAllByRole("checkbox", { name: "table.select" })[0]!);
		await user.click(screen.getByRole("button", { name: "bulk.remove" }));
		await user.type(screen.getByLabelText("bulk.removeConfirm"), "DELETE 1");
		await user.click(screen.getByRole("button", { name: "bulk.removeAction" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nope"));
		expect(screen.getByRole("alertdialog")).toBeInTheDocument();
	});

	it("restores archived listings one by one and reports what failed", async () => {
		trpcMutation.mockImplementation(async (_router: string, procedure: string, input: { listingId: string }) => {
			if (procedure === "restore" && input.listingId === "l2") throw new Error("Plan limit reached");
			return { changed: true };
		});
		const { user } = mount({ archived: true });
		await screen.findByRole("link", { name: "One" });
		await user.click(screen.getByRole("checkbox", { name: "table.selectAll" }));
		expect(screen.queryByRole("button", { name: "bulk.archive" })).not.toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "bulk.restore" }));
		await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("bulk.restoredPartial", { action: expect.objectContaining({ label: "common:actions.undo" }) }));
		expect(mutations("restore")).toEqual([{ listingId: "l1" }, { listingId: "l2" }]);
		// Undo archives again only the listing that was restored.
		const [, options] = toast.warning.mock.calls.find(([message]) => message === "bulk.restoredPartial")! as [string, { action: { onClick: () => void } }];
		options.action.onClick();
		await waitFor(() => expect(mutations("bulkArchive")).toEqual([{ listingIds: ["l1"] }]));
		trpcMutation.mockRejectedValue(new Error("Plan limit reached"));
		await user.click(screen.getAllByRole("checkbox", { name: "table.select" })[1]!);
		await user.click(screen.getByRole("button", { name: "bulk.restore" }));
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Plan limit reached"));
	});

	it("clears the selection when the query changes", async () => {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		const { rerender } = render(<QueryClientProvider client={client}><PortfolioPage search={{}} onSearchChange={vi.fn()} /></QueryClientProvider>);
		await screen.findByRole("link", { name: "One" });
		await userEvent.click(screen.getByRole("checkbox", { name: "table.selectAll" }));
		expect(screen.getByRole("toolbar")).toBeInTheDocument();
		rerender(<QueryClientProvider client={client}><PortfolioPage search={{ sort: "title" }} onSearchChange={vi.fn()} /></QueryClientProvider>);
		await waitFor(() => expect(screen.queryByRole("toolbar")).not.toBeInTheDocument());
	});
});

describe("PortfolioPage listing limit", () => {
	it("opens the form at the limit and shows no usage: the server decides", async () => {
		list = page([listing()], { usage: { active: 500, archived: 0, limit: 500 } });
		const { user } = mount();
		await screen.findByRole("link", { name: "One" });
		expect(document.querySelector("[data-add-usage], [data-usage]")).toBeNull();
		await user.click(screen.getByRole("button", { name: "actions.add" }));
		expect(screen.getByRole("dialog")).toHaveTextContent("listing form");
	});
});

describe("PortfolioPage table at laptop widths", () => {
	it("puts Status second and sorts from the column headers through the URL state", async () => {
		const { user, onSearchChange } = mount();
		await screen.findByRole("link", { name: "One" });
		const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
		expect(headers.slice(1, 3)).toEqual(["table.listing", "table.status"]);
		const status = document.querySelector('[data-sort-column="status"]')!;
		expect(status).toHaveAttribute("aria-sort", "ascending");
		expect(document.querySelector('[data-sort-column="title"]')).not.toHaveAttribute("aria-sort");
		expect([...document.querySelectorAll("[data-sort-column]")].map((cell) => cell.getAttribute("data-sort-column"))).toEqual(["title", "status", "client", "date"]);
		await user.click(within(status as HTMLElement).getByRole("button"));
		expect(onSearchChange).toHaveBeenLastCalledWith({ dir: "desc", page: undefined });
		await user.click(within(document.querySelector('[data-sort-column="date"]') as HTMLElement).getByRole("button"));
		expect(onSearchChange).toHaveBeenLastCalledWith({ sort: "date", dir: undefined, page: undefined });
	});

	it("marks a descending sort on its header", async () => {
		mount({ sort: "date", dir: "desc" });
		await screen.findByRole("link", { name: "One" });
		expect(document.querySelector('[data-sort-column="date"]')).toHaveAttribute("aria-sort", "descending");
		expect(document.querySelector('[data-sort-column="status"]')).not.toHaveAttribute("aria-sort");
	});
});

describe("PortfolioPage archived view", () => {
	it("has its own subtitle, no checklist, no create or export actions, a badge and Restore on every row", async () => {
		checklist.open = true;
		trpcMutation.mockImplementation(async () => ({ changed: true }));
		const { user } = mount({ archived: true });
		await screen.findByRole("link", { name: "One" });
		expect(screen.getByRole("heading", { level: 1, name: "archivedTitle" })).toBeInTheDocument();
		expect(screen.getByText("archivedDescription")).toBeInTheDocument();
		expect(document.querySelector("[data-setup-checklist]")).toBeNull();
		expect(document.querySelector("[data-header-actions]")).toBeNull();
		for (const name of ["actions.add", "actions.import", "actions.export"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
		expect(document.querySelectorAll("[data-archived-badge]")).toHaveLength(2);
		await user.click(screen.getAllByRole("button", { name: "table.restoreListing" })[0]!);
		await waitFor(() => expect(mutations("restore")).toEqual([{ listingId: "l1" }]));
		expect(toast.success).toHaveBeenCalledWith("bulk.restored", { action: expect.objectContaining({ label: "common:actions.undo" }) });
	});

	it("explains the plan limit when a row's Restore passes it", async () => {
		trpcMutation.mockRejectedValue(new Error("Plan limit reached"));
		media.phone = true;
		const { user } = mount({ archived: true });
		const cards = await screen.findByRole("list", { name: "table.label" });
		expect(within(cards).getAllByText("table.archivedBadge")).toHaveLength(2);
		await user.click(within(cards).getAllByRole("button", { name: "table.restoreListing" })[1]!);
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Plan limit reached"));
		expect(mutations("restore")).toEqual([{ listingId: "l2" }]);
	});

	it("keeps the active view's header actions and no badge or row Restore", async () => {
		mount();
		await screen.findByRole("link", { name: "One" });
		expect(screen.getByRole("button", { name: "actions.export" })).toBeInTheDocument();
		expect(document.querySelector("[data-archived-badge]")).toBeNull();
		expect(document.querySelector("[data-row-restore]")).toBeNull();
	});
});
