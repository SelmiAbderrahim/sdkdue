import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { requestGuidePicker, resetGuideBridge } from "@/lib/guide/bridge";
import { GuidePicker, type GuidePickerRow } from "./guide-picker";
import { fixtureId } from "@/test/guide-fixtures/ids";
import type { LiveGuideId } from "@sdkdue/db/guide-ids";

vi.mock("react-i18next", () => reactI18nextMock());
// One fixed entry of what SDKDue does not have, pointing at a fixture guide, keeps this test apart from SDKDue's own list.
vi.mock("@/lib/guide/search", async (original) => {
	const actual = await original<typeof import("@/lib/guide/search")>();
	const listed = [{ id: "sms", guide: "connect-a-channel" as LiveGuideId }];
	return { ...actual, GUIDE_UNSUPPORTED: listed, guideUnsupportedIn: (query: string, terms: (id: string) => readonly string[]) => actual.guideUnsupportedIn(query, terms, listed) };
});

const rows: GuidePickerRow[] = [
	{ id: fixtureId("add-an-item"), title: "Add an item", keywords: ["website"], group: "items", groupName: "Items", steps: 8, resumeAt: 2 },
	{ id: fixtureId("connect-a-channel"), title: "Connect Slack or Discord", keywords: ["chat"], group: "alerts", groupName: "Alerts", steps: 6 },
	{ id: fixtureId("close-a-ticket"), title: "Close a ticket", keywords: [], group: "tickets", groupName: "Tickets", steps: 4 },
];

afterEach(() => {
	cleanup();
	resetGuideBridge();
});

function show(onStart = vi.fn()) {
	render(<GuidePicker rows={rows} suggested={[fixtureId("connect-a-channel")]} onStart={onStart} onClose={vi.fn()} readAllHref="/guide?lng=fr" />);
	return onStart;
}

it("lists the suggestion, every guide in its own group too, and starts from a row, a suggestion or a stopped place", async () => {
	const onStart = show();
	const dialog = screen.getByRole("dialog");
	const suggested = dialog.querySelector("[data-guide-suggested]") as HTMLElement;
	expect(within(suggested).getByText("Connect Slack or Discord")).toBeInTheDocument();
	// A suggested guide is also in its group, so no guide is only under "Suggested".
	expect(dialog.querySelectorAll('[data-guide-row="connect-a-channel"]')).toHaveLength(2);
	expect([...dialog.querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["Items", "Alerts", "Tickets"]);
	for (const row of rows) expect(dialog.querySelector(`[data-group] [data-guide-row="${row.id}"]`)).not.toBeNull();
	await userEvent.click(within(suggested).getByRole("button", { name: /Connect Slack/ }));
	expect(onStart).toHaveBeenLastCalledWith("connect-a-channel", { source: "suggestion" });
	await userEvent.click(dialog.querySelector("[data-guide-resume]") as HTMLElement);
	expect(onStart).toHaveBeenLastCalledWith("add-an-item", { source: "resume", fromStep: 2 });
});

it("searches titles and keywords, and offers the public guide when nothing matches", async () => {
	show();
	const search = screen.getByRole("searchbox");
	expect(search).toHaveFocus();
	await userEvent.type(search, "websit");
	expect(screen.queryByText("Connect Slack or Discord")).toBeNull();
	expect(screen.getByText("Add an item")).toBeInTheDocument();
	await userEvent.clear(search);
	await userEvent.type(search, "zzzz");
	expect(screen.getByRole("link")).toHaveAttribute("href", "/guide?lng=fr");
	expect(screen.getByRole("link")).toHaveAttribute("target", "_blank");
	// Nothing matches every word: the closest guides are listed above the link.
	await userEvent.clear(search);
	await userEvent.type(search, "chat zzzz");
	expect(within(document.querySelector("[data-guide-closest]") as HTMLElement).getByText("Connect Slack or Discord")).toBeInTheDocument();
});

it("says In progress and Done truthfully, with both the step count and Restart", async () => {
	const onStart = vi.fn();
	const mine: GuidePickerRow[] = [{ ...rows[0]!, resumeAt: 0 }, { ...rows[1]!, done: true }];
	render(<GuidePicker rows={mine} suggested={[]} onStart={onStart} onClose={vi.fn()} readAllHref="/guide" />);
	const first = document.querySelector('[data-guide-row="add-an-item"]') as HTMLElement;
	// A guide paused at its first step is in progress too.
	expect(first.querySelector("[data-guide-resume]")).not.toBeNull();
	await userEvent.click(first.querySelector("[data-guide-start]") as HTMLElement);
	expect(onStart).toHaveBeenLastCalledWith("add-an-item", { source: "resume", fromStep: 0 });
	await userEvent.click(first.querySelector("[data-guide-restart]") as HTMLElement);
	expect(onStart).toHaveBeenLastCalledWith("add-an-item", { source: "picker" });
	const slack = document.querySelector('[data-guide-row="connect-a-channel"]') as HTMLElement;
	expect(slack.querySelector("[data-guide-row-state]")?.textContent).toContain("picker.doneSteps");
	expect(slack.querySelector("[data-guide-restart]")).not.toBeNull();
});

it("puts the finished guides at the end of their group", () => {
	const start: GuidePickerRow[] = [
		{ id: fixtureId("tour-the-items-page"), title: "A tour of the items page", keywords: [], group: "start", groupName: "Get started", steps: 5, done: true },
		{ id: fixtureId("read-an-item"), title: "Read an item", keywords: [], group: "start", groupName: "Get started", steps: 3 },
	];
	render(<GuidePicker rows={start} suggested={[]} onStart={vi.fn()} onClose={vi.fn()} readAllHref="/guide" />);
	expect([...document.querySelectorAll('[data-group="start"] [data-guide-row]')].map((row) => row.getAttribute("data-guide-row"))).toEqual(["read-an-item", "tour-the-items-page"]);
});

it("moves through the list with the keys, and a typed letter goes back to the field", async () => {
	show();
	const search = screen.getByRole("searchbox");
	await userEvent.keyboard("{ArrowDown}");
	const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-guide-list] button[data-guide-start]:not(:disabled)")];
	expect(document.activeElement).toBe(buttons[0]);
	await userEvent.keyboard("{End}");
	expect(document.activeElement).toBe(buttons[buttons.length - 1]);
	await userEvent.keyboard("{Home}");
	expect(document.activeElement).toBe(buttons[0]);
	await userEvent.keyboard("{ArrowDown}");
	expect(document.activeElement).toBe(buttons[1]);
	await userEvent.keyboard("{ArrowUp}{ArrowUp}");
	expect(search).toHaveFocus();
	await userEvent.keyboard("{ArrowDown}w");
	expect(search).toHaveFocus();
	expect(search).toHaveValue("w");
});

it("names what SDKDue does not have and the nearest real guide", async () => {
	const onStart = vi.fn();
	render(<GuidePicker rows={rows} suggested={[]} onStart={onStart} onClose={vi.fn()} readAllHref="/guide" search={{ unsupportedTerms: (id) => (id === "sms" ? ["sms"] : []) }} />);
	await userEvent.type(screen.getByRole("searchbox"), "sms");
	const note = document.querySelector('[data-guide-unsupported="sms"]') as HTMLElement;
	expect(note).not.toBeNull();
	await userEvent.click(note.querySelector("[data-guide-nearest]") as HTMLElement);
	expect(onStart).toHaveBeenLastCalledWith("connect-a-channel", { source: "picker" });
});

it("closes on a press outside and lets no click reach the page under it", async () => {
	const onClose = vi.fn();
	const page = vi.fn();
	render(<><button type="button" onClick={page}>Add item</button><GuidePicker rows={rows} suggested={[]} onStart={vi.fn()} onClose={onClose} readAllHref="/guide" /></>);
	const under = screen.getByRole("button", { name: "Add item", hidden: true });
	// Radix listens for a press outside from the next task after it opens.
	await new Promise((resolve) => setTimeout(resolve, 10));
	under.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
	under.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
	expect(onClose).toHaveBeenCalled();
	expect(page).not.toHaveBeenCalled();
});

it("keeps the keys typed while it was loading", () => {
	requestGuidePicker();
	for (const key of "sla") document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
	show();
	expect(screen.getByRole("searchbox")).toHaveValue("sla");
});

it("shows one state per guide: Done wins, a place past the end is ignored, an unreachable place says Start again", async () => {
	const onStart = vi.fn();
	render(
		<GuidePicker
			rows={[
				{ id: fixtureId("add-an-item"), title: "Add an item", keywords: [], group: "items", groupName: "Items", steps: 8, resumeAt: 4, done: true },
				{ id: fixtureId("connect-a-channel"), title: "Connect a channel", keywords: [], group: "alerts", groupName: "Alerts", steps: 6, resumeAt: 6 },
				{ id: fixtureId("read-an-item"), title: "Read an item", keywords: [], group: "items", groupName: "Items", steps: 9, resumeAt: 3, resumable: false },
			]}
			suggested={[]}
			onStart={onStart}
			onClose={vi.fn()}
			readAllHref="/guide"
		/>,
	);
	const done = document.querySelector('[data-guide-row="add-an-item"]') as HTMLElement;
	expect(within(done).getByText("picker.doneSteps")).toBeInTheDocument();
	expect(done.querySelector("[data-guide-resume]")).toBeNull();
	expect(within(done).getByRole("button", { name: "picker.restart" })).toBeInTheDocument();
	const past = document.querySelector('[data-guide-row="connect-a-channel"]') as HTMLElement;
	expect(past.querySelector("[data-guide-resume], [data-guide-restart]")).toBeNull();
	const far = document.querySelector('[data-guide-row="read-an-item"]') as HTMLElement;
	expect(far.querySelector("[data-guide-resume]")).toBeNull();
	expect(within(far).getByText("picker.stoppedAt")).toBeInTheDocument();
	await userEvent.click(within(far).getByRole("button", { name: "picker.startAgain" }));
	expect(onStart).toHaveBeenLastCalledWith("read-an-item", { source: "picker" });
	// The row itself starts from the beginning too.
	await userEvent.click(within(far).getByRole("button", { name: /Read an item/ }));
	expect(onStart).toHaveBeenLastCalledWith("read-an-item", { source: "picker" });
});

it("sizes to its content up to its maximum height, only the list scrolling", () => {
	render(<GuidePicker rows={[]} suggested={[]} onStart={vi.fn()} onClose={vi.fn()} readAllHref="/guide" />);
	const dialog = screen.getByRole("dialog");
	expect(dialog).toHaveClass("h-auto", "!max-h-[85dvh]", "md:!max-h-[min(34rem,calc(100dvh-7rem))]", "flex-col");
	expect(dialog.className).not.toMatch(/(^|\s)(md:)?h-\[/);
	const list = dialog.querySelector("[data-guide-list]")!;
	expect(list).toHaveClass("overflow-y-auto", "min-h-0");
	expect(list).not.toHaveClass("flex-1");
});
