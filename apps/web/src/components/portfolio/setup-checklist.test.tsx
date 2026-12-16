// The setup checklist with its hooks and service; only the tRPC transport, the session, the router link and the guide
// bridge are faked.
import type { SetupProgress } from "@/services/engagement/engagementService";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { engagementKeys } from "@/hooks/engagement/queryKeys";

import { SetupChecklist, setupStepsDone } from "./setup-checklist";

const { trpcQuery, trpcMutation, requestGuide, warmGuide, guideBusy, live } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	requestGuide: vi.fn(),
	warmGuide: vi.fn(),
	guideBusy: { value: false },
	live: { on: true },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: { user: { id: "u1" } } }) }));
vi.mock("@/lib/guide/bridge", () => ({ requestGuide, warmGuide, useGuideBusy: () => guideBusy.value }));
vi.mock("@sdkdue/db/guide-ids", async (importActual) => {
	const actual = await importActual<typeof import("@sdkdue/db/guide-ids")>();
	return { ...actual, isLiveGuideId: (value: unknown) => live.on && actual.isLiveGuideId(value) };
});
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

const prefs = { setupChecklistDismissed: false, locale: "en", guideLauncher: true, guidesCompleted: [] };
const none = { listings: 0, remindersReady: false, registerExported: false, stepsDone: [] as SetupProgress["stepsDone"] };
let preferences: typeof prefs;
let progress: typeof none;

function renderChecklist(handlers = { onAddListing: vi.fn(), onExport: vi.fn() }, activeListings?: number, expectOpen?: boolean) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const view = render(
		<QueryClientProvider client={client}>
			<SetupChecklist {...handlers} activeListings={activeListings} expectOpen={expectOpen} />
		</QueryClientProvider>,
	);
	return { client, handlers, ...view };
}

const step = (name: string) => document.querySelector<HTMLElement>(`[data-step="${name}"]`)!;
const progressCalls = () => trpcQuery.mock.calls.filter((call) => call[1] === "setupProgress").length;

beforeEach(() => {
	vi.clearAllMocks();
	live.on = true;
	guideBusy.value = false;
	preferences = { ...prefs };
	progress = { ...none };
	trpcQuery.mockImplementation(async (_router: string, procedure: string) => (procedure === "preferences" ? preferences : progress));
	trpcMutation.mockImplementation(async () => ({ ...preferences, setupChecklistDismissed: true }));
});

describe("setupStepsDone", () => {
	it("ticks each step from stored data only", () => {
		expect(setupStepsDone(none)).toEqual({ listing: false, portfolio: false, reminders: false, export: false });
		expect(setupStepsDone({ ...none, listings: 1, remindersReady: true, registerExported: false })).toEqual({ listing: true, portfolio: false, reminders: true, export: false });
		expect(setupStepsDone({ ...none, listings: 3 })).toMatchObject({ listing: true, portfolio: true });
	});
});

describe("SetupChecklist", () => {
	// An empty portfolio's checklist arrived after the preferences and pushed the page down
	// (layout shift 0.15). A page that expects it holds its place; one that does not draws nothing until it knows.
	it("holds its place while the preferences load only when the page expects it", async () => {
		trpcQuery.mockImplementation(() => new Promise(() => undefined));
		const expected = renderChecklist(undefined, 0, true);
		expect(expected.container.querySelector('[data-setup-checklist="loading"]')).not.toBeNull();
		expected.unmount();
		const other = renderChecklist(undefined, 4, false);
		expect(other.container.querySelector("[data-setup-checklist]")).toBeNull();
	});

	it("shows a skeleton while the progress loads", async () => {
		trpcQuery.mockImplementation(async (_router: string, procedure: string) => (procedure === "preferences" ? preferences : new Promise(() => undefined)));
		renderChecklist();
		expect(await screen.findByLabelText("setup.loading")).toHaveAttribute("aria-busy", "true");
	});

	it("shows every step with its state in words, a way to the page and Show me for open steps", async () => {
		progress = { ...none, listings: 1, remindersReady: true, registerExported: false };
		const { handlers } = renderChecklist(undefined, 1);
		await screen.findByRole("heading", { name: "setup.title" });
		expect(screen.getByText("setup.requiredProgress")).toBeInTheDocument();
		// The status stands beside the title and wraps under it instead of being cut.
		const status = within(step("portfolio")).getByText("setup.status.todo");
		expect(status).toHaveClass("whitespace-nowrap");
		expect(status.parentElement).toHaveClass("flex-wrap");
		expect(within(step("listing")).getByText("setup.status.done")).toBeInTheDocument();
		expect(within(step("reminders")).getByText("setup.status.done")).toBeInTheDocument();
		expect(within(step("portfolio")).getByText("setup.status.todo")).toBeInTheDocument();
		expect(within(step("portfolio")).getByText("setup.steps.portfolio.count")).toBeInTheDocument();
		// Done steps offer nothing more.
		expect(within(step("listing")).queryByRole("button")).toBeNull();
		expect(within(step("reminders")).queryByRole("link")).toBeNull();
		// Open steps: a direct way to the page.
		expect(within(step("portfolio")).getByRole("link", { name: /setup.steps.portfolio.action/ })).toHaveAttribute("href", "/dashboard/import");
		await userEvent.click(within(step("export")).getByRole("button", { name: /setup.steps.export.action/ }));
		expect(handlers.onExport).toHaveBeenCalledTimes(1);
		expect(within(step("portfolio")).getByRole("button", { name: "setup.showMeLabel" })).toBeInTheDocument();
	});

	it("keeps its step markers out of the Tab order and without a control role", async () => {
		renderChecklist();
		await screen.findByRole("heading", { name: "setup.title" });
		// The track's edge comes from --input (3:1; ratio proven in styles/contrast.test.ts).
		expect(document.querySelector("[data-setup-track]")).toHaveClass("border", "border-input");
		for (const row of document.querySelectorAll<HTMLElement>("[data-step]")) {
			for (const marker of row.querySelectorAll(":scope > div > svg, [data-step-status]")) {
				expect(marker.closest("button, a")).toBeNull();
				expect(marker.getAttribute("tabindex")).toBeNull();
				expect(["radio", "button", "checkbox"]).not.toContain(marker.getAttribute("role"));
			}
		}
	});

	it("starts the matching live guide from Show me with the checklist as its source", async () => {
		const { handlers } = renderChecklist();
		await screen.findByRole("heading", { name: "setup.title" });
		await userEvent.click(within(step("listing")).getByRole("button", { name: "setup.showMeLabel" }));
		expect(requestGuide).toHaveBeenLastCalledWith("add-your-first-listing", "checklist");
		await userEvent.click(within(step("reminders")).getByRole("button", { name: "setup.showMeLabel" }));
		expect(requestGuide).toHaveBeenLastCalledWith("set-reminder-stages-and-a-channel", "checklist");
		await userEvent.click(within(step("portfolio")).getByRole("button", { name: "setup.showMeLabel" }));
		expect(requestGuide).toHaveBeenLastCalledWith("import-a-portfolio-from-csv", "checklist");
		await userEvent.click(within(step("listing")).getByRole("button", { name: /^actions.add/ }));
		expect(handlers.onAddListing).toHaveBeenCalledTimes(1);
	});

	it("starts the export guide once a listing exists", async () => {
		progress = { ...none, listings: 1 };
		renderChecklist(undefined, 1);
		await screen.findByRole("heading", { name: "setup.title" });
		await userEvent.click(within(step("export")).getByRole("button", { name: "setup.showMeLabel" }));
		expect(requestGuide).toHaveBeenLastCalledWith("export-the-exception-register", "checklist");
	});

	it("keeps Export off with its reason while no listing is active, from the page's usage", async () => {
		// Archived listings count toward the setup step but not the export: the page's active count decides.
		progress = { ...none, listings: 1 };
		const { handlers } = renderChecklist(undefined, 0);
		await screen.findByRole("heading", { name: "setup.title" });
		const action = within(step("export")).getByRole("button", { name: /setup.steps.export.action/ });
		expect(action).toBeDisabled();
		const reason = within(step("export")).getByText("register.blocked");
		expect(action).toHaveAttribute("aria-describedby", reason.id);
		expect(within(step("export")).queryByRole("button", { name: "setup.showMeLabel" })).toBeNull();
		await userEvent.click(action);
		expect(handlers.onExport).not.toHaveBeenCalled();
	});

	it("shows Show me as a button with an icon, pending from the press until the guide runs, and warms the guide first", async () => {
		const view = renderChecklist();
		await screen.findByRole("heading", { name: "setup.title" });
		const showMe = within(step("listing")).getByRole("button", { name: "setup.showMeLabel" });
		expect(showMe.querySelector(".lucide-circle-help")).not.toBeNull();
		await userEvent.hover(showMe);
		expect(warmGuide).toHaveBeenCalled();
		await userEvent.click(showMe);
		expect(showMe).toHaveAttribute("aria-busy", "true");
		expect(showMe.querySelector(".animate-spin")).not.toBeNull();
		await userEvent.click(showMe);
		expect(requestGuide).toHaveBeenCalledTimes(1);
		guideBusy.value = true;
		view.rerender(<QueryClientProvider client={view.client}><SetupChecklist {...view.handlers} /></QueryClientProvider>);
		await waitFor(() => expect(showMe).not.toHaveAttribute("aria-busy"));
	});

	it("offers no Show me when the guide is not in this build", async () => {
		live.on = false;
		renderChecklist();
		await screen.findByRole("heading", { name: "setup.title" });
		expect(screen.queryByRole("button", { name: "setup.showMeLabel" })).toBeNull();
		expect(screen.getByRole("button", { name: /^actions.add/ })).toBeInTheDocument();
	});

	it("is dismissed for good through the existing mutation", async () => {
		renderChecklist();
		await userEvent.click(await screen.findByRole("button", { name: "setup.dismiss" }));
		expect(trpcMutation).toHaveBeenCalledWith("engagement", "dismissSetupChecklist");
		await waitFor(() => expect(screen.queryByRole("heading", { name: "setup.title" })).toBeNull());
	});

	it("renders nothing and reads no progress once dismissed", async () => {
		preferences = { ...prefs, setupChecklistDismissed: true };
		const { container } = renderChecklist();
		await waitFor(() => expect(trpcQuery).toHaveBeenCalledWith("engagement", "preferences"));
		expect(container).toBeEmptyDOMElement();
		expect(progressCalls()).toBe(0);
	});

	it("shows the done state once when the last step ticks, then closes", async () => {
		progress = { ...none, listings: 3, remindersReady: true, registerExported: false };
		const { client } = renderChecklist();
		await screen.findByRole("heading", { name: "setup.title" });
		expect(trpcMutation).not.toHaveBeenCalled();
		// The export succeeded elsewhere: its hook invalidates the progress.
		progress = { ...progress, registerExported: true };
		await client.invalidateQueries({ queryKey: engagementKeys.setupProgresses() });
		expect(await screen.findByRole("heading", { name: "setup.doneTitle" })).toBeInTheDocument();
		// Dismissed on the server at once, so it never shows again; the done state stays until closed.
		expect(trpcMutation).toHaveBeenCalledWith("engagement", "dismissSetupChecklist");
		await waitFor(() => expect(client.getQueryData<typeof prefs>(engagementKeys.preferences("u1"))?.setupChecklistDismissed).toBe(true));
		expect(screen.getByRole("heading", { name: "setup.doneTitle" })).toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "setup.close" }));
		expect(screen.queryByRole("heading", { name: "setup.doneTitle" })).toBeNull();
	});
});
