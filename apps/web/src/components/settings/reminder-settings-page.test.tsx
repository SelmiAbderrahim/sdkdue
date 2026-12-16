// The reminder settings page with its hooks and service; only the tRPC transport is faked.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { createWrapper } from "@/test/query-wrapper";
import type { ReminderPlan } from "@/types/portfolio";

import { ReminderSettingsPage, sortStages } from "./reminder-settings-page";

const { trpcQuery, trpcMutation, toast } = vi.hoisted(() => ({
	trpcQuery: vi.fn(),
	trpcMutation: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/lib/api/trpc", () => ({ trpcQuery, trpcMutation }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, hash, children, className }: { to: string; hash?: string; children: React.ReactNode; className?: string }) => <a href={hash ? `${to}#${hash}` : to} className={className}>{children}</a> }));

let plan: ReminderPlan;
let saveResult: (input: ReminderPlan) => Promise<ReminderPlan>;

beforeEach(() => {
	vi.clearAllMocks();
	plan = { stagesDays: [30, 90, 7], enabled: true, includeOwnerEmail: false, overdueEveryDays: 7 };
	saveResult = async (input) => ({ ...plan, ...input });
	trpcQuery.mockImplementation(async (router: string, procedure: string) => {
		if (router === "reminderPlan" && procedure === "owners.list") return [];
		return plan;
	});
	trpcMutation.mockImplementation(async (_router: string, _procedure: string, input: ReminderPlan) => saveResult(input));
});

function mount() {
	const { Wrapper } = createWrapper();
	render(<Wrapper><ReminderSettingsPage /></Wrapper>);
	return userEvent.setup();
}

const stages = () => Array.from(document.querySelectorAll<HTMLElement>("[data-stage]:not([data-fixed-stage])")).map((chip) => Number(chip.dataset.stage));
const chip = (days: number) => document.querySelector<HTMLElement>(`[data-stage="${days}"]`)!;
const saveButton = () => screen.getByRole("button", { name: "common:actions.save" });
const saveBar = () => document.querySelector("[data-reminder-save-bar]");
const dayField = () => screen.getByLabelText("reminders.stages.addLabel");
const saves = () => trpcMutation.mock.calls.filter((call) => call[0] === "reminderPlan" && call[1] === "update").map((call) => call[2]);

async function addDays(user: ReturnType<typeof userEvent.setup>, value: string) {
	await user.clear(dayField());
	await user.type(dayField(), `${value}{Enter}`);
}

describe("sortStages", () => {
	it("keeps each stage once, most days first", () => {
		expect(sortStages([7, 90, 30, 7, 1])).toEqual([90, 30, 7, 1]);
	});
});

describe("ReminderSettingsPage", () => {
	it("shows a skeleton while loading", () => {
		trpcQuery.mockImplementation(() => new Promise(() => undefined));
		mount();
		expect(screen.getByTestId("reminders-skeleton")).toBeInTheDocument();
		expect(screen.getByRole("heading", { level: 1, name: "reminders.title" })).toBeInTheDocument();
	});

	it("shows an error with a retry", async () => {
		trpcQuery.mockRejectedValueOnce(new Error("down"));
		const user = mount();
		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("reminders.loadError");
		await user.click(within(alert).getByRole("button", { name: "common:actions.retry" }));
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
	});

	it("shows the saved plan: sorted stages, switches, schedule and links", async () => {
		mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		expect(screen.getByRole("switch", { name: "reminders.enabled" })).toBeChecked();
		expect(screen.getByRole("switch", { name: "reminders.ownerEmail" })).not.toBeChecked();
		expect(document.querySelector("[data-reminder-schedule]")).toHaveTextContent("reminders.schedule");
		expect(screen.getByRole("link", { name: "reminders.channels" })).toHaveAttribute("href", "/dashboard/settings/channels");
		expect(screen.getByRole("link", { name: "helpTopics.reminders" })).toBeInTheDocument();
		// Nothing changed: no save bar at all.
		expect(saveBar()).toBeNull();
	});

	it("draws each stage chip in the body font with its remove button flush to the end", async () => {
		mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		const label = chip(30).querySelector("span")!;
		expect(label).not.toHaveClass("data");
		expect(label).toHaveClass("whitespace-nowrap");
		expect(chip(30)).toHaveClass("ps-3");
		expect(chip(30)).not.toHaveClass("gap-1");
		expect(within(chip(30)).getByRole("button")).toHaveClass("h-11", "w-11");
	});

	// Part 7 (do not break): a changed plan is a draft the app's navigation guard asks about before leaving the page.
	it("registers its changed plan with the navigation guard until Discard", async () => {
		const { hasRegisteredDraft } = await import("@/lib/draft-guards");
		const user = mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		expect(hasRegisteredDraft()).toBe(false);
		await addDays(user, "45");
		expect(hasRegisteredDraft()).toBe(true);
		await user.click(within(saveBar() as HTMLElement).getByRole("button", { name: "common:actions.discard" }));
		expect(hasRegisteredDraft()).toBe(false);
	});

	it("shows a sticky save bar with Discard and Save only while there are changes", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		await addDays(user, "45");
		const bar = saveBar()!;
		expect(bar).toHaveAttribute("data-sticky-form-footer");
		expect(within(bar as HTMLElement).getByRole("status")).toHaveTextContent("reminders.unsaved");
		await user.click(within(bar as HTMLElement).getByRole("button", { name: "common:actions.discard" }));
		expect(stages()).toEqual([90, 30, 7]);
		expect(saveBar()).toBeNull();
		expect(saves()).toHaveLength(0);
	});

	it("adds a stage in order and saves the plan", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		await addDays(user, "45");
		expect(stages()).toEqual([90, 45, 30, 7]);
		expect(dayField()).toHaveValue("");
		expect(saveButton()).toBeEnabled();
		await user.click(screen.getByRole("switch", { name: "reminders.ownerEmail" }));
		await user.click(saveButton());
		await waitFor(() => expect(saves()).toEqual([{ stagesDays: [90, 45, 30, 7], enabled: true, includeOwnerEmail: true, overdueEveryDays: 7 }]));
		expect(toast.success).toHaveBeenCalledWith("reminders.saved");
		await waitFor(() => expect(saveBar()).toBeNull());
	});

	it("goes back to pristine when a change is undone", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		const enabled = screen.getByRole("switch", { name: "reminders.enabled" });
		await user.click(enabled);
		expect(saveButton()).toBeEnabled();
		await user.click(enabled);
		expect(saveBar()).toBeNull();
	});

	it.each([["0"], ["366"], ["abc"], ["2.5"]])("refuses %s days", async (value) => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		await addDays(user, value);
		expect(screen.getByText("reminders.stages.errorRange")).toHaveAttribute("role", "alert");
		expect(dayField()).toHaveAttribute("aria-invalid", "true");
		expect(stages()).toEqual([90, 30, 7]);
	});

	it("refuses a stage that is already there", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		await user.type(dayField(), "30");
		await user.click(screen.getByRole("button", { name: "reminders.stages.add" }));
		expect(screen.getByText("reminders.stages.errorDuplicate")).toBeInTheDocument();
		expect(stages()).toEqual([90, 30, 7]);
	});

	it("removes a stage from the keyboard and keeps the focus in the list", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		const remove = within(chip(30)).getByRole("button", { name: "reminders.stages.remove" });
		remove.focus();
		await user.keyboard("{Enter}");
		expect(stages()).toEqual([90, 7]);
		await waitFor(() => expect(within(chip(7)).getByRole("button")).toHaveFocus());
	});

	it("will not save without a stage", async () => {
		plan = { stagesDays: [7], enabled: true, includeOwnerEmail: false, overdueEveryDays: 7 };
		const user = mount();
		await waitFor(() => expect(stages()).toEqual([7]));
		await user.click(within(chip(7)).getByRole("button"));
		expect(screen.getByText("reminders.stages.empty")).toBeInTheDocument();
		await user.click(saveButton());
		expect(await screen.findByRole("alert")).toHaveTextContent(/reminders\.stages\.errorNone/);
		expect(saves()).toHaveLength(0);
	});

	it("stops adding at the maximum number of stages", async () => {
		plan = { stagesDays: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], enabled: true, includeOwnerEmail: false, overdueEveryDays: 7 };
		mount();
		await waitFor(() => expect(stages()).toHaveLength(10));
		expect(dayField()).toBeDisabled();
		expect(screen.getByRole("button", { name: "reminders.stages.add" })).toBeDisabled();
		expect(screen.getByText("reminders.stages.errorFull")).toBeInTheDocument();
	});

	it("restores the default stages", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		await user.click(screen.getByRole("button", { name: "reminders.stages.restore" }));
		expect(stages()).toEqual([90, 60, 30, 14, 7, 1]);
	});

	it("keeps the draft and says so when saving fails", async () => {
		saveResult = async () => {
			throw new Error("network down");
		};
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		fireEvent.click(screen.getByRole("switch", { name: "reminders.enabled" }));
		await user.click(saveButton());
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("network down"));
		expect(screen.getByRole("switch", { name: "reminders.enabled" })).not.toBeChecked();
		expect(saveButton()).toBeEnabled();
	});

	it("lets every account switch owner emails on", async () => {
		mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		expect(screen.getByRole("switch", { name: "reminders.ownerEmail" })).toBeEnabled();
		expect(document.querySelector("[data-plan-lock]")).toBeNull();
	});
});

describe("reminder settings: the date itself and after it", () => {
	it("shows 'On the date' as a fixed stage that cannot be removed", async () => {
		mount();
		await waitFor(() => expect(stages()).toEqual([90, 30, 7]));
		const fixed = document.querySelector<HTMLElement>("[data-fixed-stage]")!;
		expect(fixed).toHaveTextContent("reminders.stages.dayOf");
		expect(fixed.dataset.stage).toBe("0");
		expect(within(fixed).queryByRole("button")).toBeNull();
		expect(screen.getByText(/reminders\.stages\.dayOfHint/)).toBeInTheDocument();
	});

	it("turns after-date reminders off and on and changes the interval through the save bar", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		const toggle = screen.getByRole("switch", { name: "reminders.overdue.switch" });
		expect(toggle).toBeChecked();
		expect(screen.getByLabelText("reminders.overdue.every")).toHaveValue("7");
		await user.click(toggle);
		expect(screen.queryByLabelText("reminders.overdue.every")).toBeNull();
		await user.click(saveButton());
		await waitFor(() => expect(saves().at(-1)).toMatchObject({ overdueEveryDays: 0 }));
		await waitFor(() => expect(saveBar()).toBeNull());
		await user.click(screen.getByRole("switch", { name: "reminders.overdue.switch" }));
		const every = screen.getByLabelText("reminders.overdue.every");
		await user.clear(every);
		await user.type(every, "14");
		await user.click(saveButton());
		await waitFor(() => expect(saves().at(-1)).toMatchObject({ overdueEveryDays: 14 }));
	});

	it("refuses an interval outside the range and states the range once, from the constants", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		expect(screen.getAllByText(/reminders\.overdue\.range/)).toHaveLength(1);
		const every = screen.getByLabelText("reminders.overdue.every");
		await user.clear(every);
		await user.type(every, "31");
		await user.click(saveButton());
		expect(await screen.findByText(/reminders\.overdue\.errorRange/)).toBeInTheDocument();
		expect(every).toHaveAttribute("aria-invalid", "true");
		expect(saves()).toHaveLength(0);
	});

	it("Discard brings back the saved interval", async () => {
		const user = mount();
		await waitFor(() => expect(stages()).toHaveLength(3));
		const every = screen.getByLabelText("reminders.overdue.every");
		await user.clear(every);
		await user.type(every, "3");
		await user.click(screen.getByRole("button", { name: "common:actions.discard" }));
		expect(screen.getByLabelText("reminders.overdue.every")).toHaveValue("7");
		expect(saveBar()).toBeNull();
	});
});
