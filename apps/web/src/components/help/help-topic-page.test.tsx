import { CSV_COLUMNS, DEADLINE_STATUSES, DEFAULT_REMINDER_STAGES, stagesWithDayOf } from "@sdkdue/db/listing-constants";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ciSnippet } from "@/components/api-docs/api-reference";
import { reactI18nextMock } from "@/test/i18n-mock";

import { HelpTopicPage } from "./help-topic-page";

vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, params, ...rest }: { children?: React.ReactNode; to: string; params?: unknown }) => {
		void params;
		return <a href={to} {...rest}>{children}</a>;
	},
}));
vi.mock("@/components/marketing/marketing-not-found", () => ({ PageNotFound: () => <h1>not found</h1> }));
const rules = vi.hoisted(() => ({ data: undefined as unknown, isLoading: false, error: null as Error | null, refetch: vi.fn() }));
vi.mock("@/hooks/portfolio/usePortfolio", () => ({ usePolicyRules: () => rules }));

const rule = (over: Record<string, unknown>) => ({
	policyRuleId: "r1",
	version: 2,
	cycle: "2026",
	formFactor: "phone_tablet",
	newUpdateMinApi: 36,
	existingMinApi: 35,
	effectiveDate: "2026-08-31",
	extensionUntil: "2026-11-01",
	state: "published",
	sourceUrl: "https://support.google.com/googleplay/android-developer/answer/11926878",
	checkedAt: "2026-12-01",
	note: null,
	...over,
});

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(rules, { data: [], isLoading: false, error: null });
});

const back = () => screen.getByRole("link", { name: "back" });

describe("HelpTopicPage", () => {
	it("renders the shared not-found page for an unknown topic", () => {
		render(<HelpTopicPage topic="not-a-topic" />);
		expect(screen.getByRole("heading", { name: "not found" })).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "back" })).not.toBeInTheDocument();
	});

	it("explains the seven statuses in order of precedence with meaning and next step", () => {
		render(<HelpTopicPage topic="statuses" />);
		expect(screen.getByRole("heading", { level: 1, name: "common:helpTopics.statuses" })).toBeInTheDocument();
		expect(document.title).toBe("common:helpTopics.statuses | SDKDue");
		expect(back()).toHaveAttribute("href", "/dashboard/help");
		const items = [...document.querySelectorAll("[data-help-status]")];
		expect(items.map((item) => item.getAttribute("data-help-status"))).toEqual([...DEADLINE_STATUSES]);
		for (const item of items) {
			const status = item.getAttribute("data-help-status")!;
			expect(item).toHaveTextContent(`deadlineStatus.${status}`);
			expect(item).toHaveTextContent(`common:deadlineStatusHint.${status}`);
			expect(item).toHaveTextContent(`common:deadline.nextStep.${status}`);
		}
		expect(screen.getByText("statuses.provisional")).toBeInTheDocument();
	});

	// The general overdue advice offers an extension only while a published window is open.
	it.each([
		["2026-10-31T12:00:00Z", "common:deadline.nextStepOverdue.helpOpen"],
		["2026-11-01T12:00:00Z", "common:deadline.nextStepOverdue.helpClosed"],
		["2026-11-02T12:00:00Z", "common:deadline.nextStepOverdue.helpClosed"],
	])("on %s the overdue advice is %s", (now, key) => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(now));
		try {
			rules.data = [rule({})];
			render(<HelpTopicPage topic="statuses" />);
			const overdue = document.querySelector("[data-help-status='overdue']")!;
			expect(overdue).toHaveTextContent(key);
		} finally {
			vi.useRealTimers();
		}
	});

	it("lists the rules in force with their version, source and the not-published wording, never a guess", () => {
		rules.data = [rule({}), rule({ policyRuleId: "r2", cycle: "2027", state: "provisional", newUpdateMinApi: null, existingMinApi: null, effectiveDate: null, extensionUntil: null, version: 1 })];
		render(<HelpTopicPage topic="rules" />);
		expect(screen.getByText("rules.provisional")).toBeInTheDocument();
		const table = screen.getByRole("table", { name: "rules.tableHeading" });
		const rows = within(table).getAllByRole("row");
		expect(rows).toHaveLength(3);
		expect(rows[1]).toHaveTextContent("36");
		expect(rows[1]).toHaveTextContent("rules.states.published");
		expect(within(rows[1]!).getByRole("link", { name: /rules.sourceLink/ })).toHaveAttribute("rel", "noopener noreferrer");
		expect(within(rows[2]!).getAllByText("rules.notPublished")).toHaveLength(4);
		expect(rows[2]).toHaveTextContent("rules.states.provisional");
	});

	it("puts a rule's note in its own full-width row under the rule, tied to it, and merges the rule and date columns", () => {
		rules.data = [rule({ formFactor: "android_tv", note: "Google's pages disagree; the stricter level is used." }), rule({ policyRuleId: "r2" })];
		render(<HelpTopicPage topic="rules" />);
		const table = screen.getByRole("table", { name: "rules.tableHeading" });
		expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["rules.formFactor", "rules.rule", "rules.updateMin", "rules.existingMin", "rules.dates", "rules.source"]);
		const note = table.querySelector("[data-rule-note] td")!;
		expect(note).toHaveAttribute("colspan", "6");
		expect(note).toHaveTextContent("stricter level");
		const header = within(table).getAllByRole("rowheader")[0]!;
		expect(header).toHaveAttribute("aria-describedby", note.id);
		expect(table.querySelector('[data-rule-row] a')?.closest("td")).not.toHaveTextContent("stricter level");
		// Numbers are end-aligned data, left to right.
		const level = within(table).getAllByText("36")[0]!;
		expect(level).toHaveClass("data");
		expect(level).toHaveAttribute("dir", "ltr");
		expect(level.closest("td")).toHaveClass("text-end");
		expect(table.querySelector("table, [class*='min-w-']")).toBeNull();
	});

	it("marks a rule's note as English text with the English label, in the table and the cards", () => {
		rules.data = [rule({ formFactor: "android_tv", note: "Google's pages disagree; the stricter level is used." })];
		render(<HelpTopicPage topic="rules" />);
		const texts = [...document.querySelectorAll("[data-rule-note-text]")];
		expect(texts.length).toBeGreaterThanOrEqual(2);
		for (const text of texts) {
			expect(text).toHaveAttribute("lang", "en");
			expect(text).toHaveAttribute("dir", "ltr");
			expect(text.parentElement).toHaveTextContent("rules.note");
		}
	});

	it("lets the rules table's headings wrap, so the table never passes its clipping card", () => {
		rules.data = [rule({})];
		render(<HelpTopicPage topic="rules" />);
		const headings = [...document.querySelectorAll<HTMLElement>("[data-rules-table] thead th")];
		expect(headings).toHaveLength(6);
		for (const heading of headings) expect(heading.style.whiteSpace).toBe("normal");
	});

	it("lists the rules as stacked cards below 768 px with cycle, version, source and check date", () => {
		rules.data = [rule({ note: "A note" })];
		render(<HelpTopicPage topic="rules" />);
		const cards = document.querySelector("[data-rules-cards]")!;
		expect(cards).toHaveClass("md:hidden");
		expect(document.querySelector("[data-rules-table]")).toHaveClass("hidden", "md:block");
		const card = cards.querySelector("li")!;
		expect(card).toHaveTextContent("deadline.rule");
		expect(card).toHaveTextContent("rules.checked");
		expect(card).toHaveTextContent("A note");
		expect(within(card as HTMLElement).getByRole("link", { name: /rules.sourceLink/ })).toHaveAttribute("target", "_blank");
	});

	it("uses one body colour for topic text and a callout for emphasis", () => {
		render(<HelpTopicPage topic="rules" />);
		expect(document.querySelectorAll("[data-help-page] p.text-muted-foreground.leading-6")).toHaveLength(0);
		expect(screen.getByText("rules.provisional")).toHaveAttribute("data-help-callout");
	});

	it("shows loading, error and empty states for the rules", () => {
		rules.isLoading = true;
		const first = render(<HelpTopicPage topic="rules" />);
		expect(document.querySelector("[data-rules-loading]")).not.toBeNull();
		first.unmount();
		Object.assign(rules, { isLoading: false, error: new Error("down"), data: undefined });
		const second = render(<HelpTopicPage topic="rules" />);
		fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "common:actions.retry" }));
		expect(rules.refetch).toHaveBeenCalled();
		second.unmount();
		Object.assign(rules, { error: null, data: [] });
		render(<HelpTopicPage topic="rules" />);
		expect(screen.getByText("rules.empty")).toBeInTheDocument();
	});

	it("documents every CSV column with whether it is required", () => {
		render(<HelpTopicPage topic="csv" />);
		expect(document.querySelector("[data-csv-table] table")?.className).not.toMatch(/min-w-/);
		expect([...document.querySelectorAll("[data-csv-card]")].map((card) => card.getAttribute("data-csv-card"))).toEqual([...CSV_COLUMNS]);
		const rows = [...document.querySelectorAll("[data-csv-column]")];
		expect(rows.map((row) => row.getAttribute("data-csv-column"))).toEqual([...CSV_COLUMNS]);
		expect(document.querySelector('[data-csv-column="package_name"]')).toHaveTextContent("csv.requiredValues.yes");
		expect(document.querySelector('[data-csv-column="title"]')).toHaveTextContent("csv.requiredValues.new");
		expect(document.querySelector('[data-csv-column="note"]')).toHaveTextContent("csv.requiredValues.no");
		expect(document.querySelector('[data-csv-column="form_factor"]')).toHaveTextContent("csv.formats.oneOf");
		expect(screen.getByRole("link", { name: "csv.importLink" })).toHaveAttribute("href", "/dashboard/import");
		// The exemption reason is a column, and the page says a file claims and never confirms.
		expect(document.querySelector('[data-csv-column="exempt_reason"]')).toHaveTextContent("csv.columns.exempt_reason");
		expect(document.querySelector('[data-csv-column="exempt_reason"]')).toHaveTextContent("csv.formats.text");
		expect(document.querySelector("[data-csv-claims]")).toHaveTextContent("csv.claims");
		// A column name never breaks inside the word, in the table or the cards.
		const names = [...document.querySelectorAll("[data-csv-name]")];
		expect(names.length).toBeGreaterThan(0);
		for (const name of names) {
			expect(name).toHaveClass("whitespace-nowrap");
			expect(name).not.toHaveClass("break-all");
		}
	});

	it("shows the CI step with links to the API docs and keys", () => {
		render(<HelpTopicPage topic="ci" />);
		expect(document.querySelector("[data-code-block] pre")?.textContent).toBe(ciSnippet());
		expect(screen.getByRole("link", { name: "ci.docsLink" })).toHaveAttribute("href", "/dashboard/api-docs");
		expect(screen.getByRole("link", { name: "ci.keysLink" })).toHaveAttribute("href", "/dashboard/api-keys");
	});

	it("explains reminder stages, the send time in the account zone, and links to the settings", () => {
		render(<HelpTopicPage topic="reminders" />);
		// The same stages the job uses, "On the date" included (one source).
		expect([...document.querySelectorAll<HTMLElement>("[data-reminder-stages] li")].map((item) => Number(item.dataset.stage))).toEqual(stagesWithDayOf(DEFAULT_REMINDER_STAGES));
		expect(document.querySelector("[data-reminder-stages] li:last-child")).toHaveTextContent("reminders.dayOf");
		expect(screen.getByText("reminders.after")).toBeInTheDocument();
		expect(screen.getByText("reminders.none")).toBeInTheDocument();
		expect(screen.getByText("reminders.when")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "reminders.settingsLink" })).toHaveAttribute("href", "/dashboard/settings/reminders");
		expect(screen.getByRole("link", { name: "reminders.channelsLink" })).toHaveAttribute("href", "/dashboard/settings/channels");
	});

	describe("the extension, evidence and exemption topics", () => {
		it("explains extensions with the states' own words and the window of each published rule from rule data", () => {
			rules.data = [rule({}), rule({ policyRuleId: "r2", formFactor: "wear_os", extensionUntil: null }), rule({ policyRuleId: "r3", formFactor: "tv", state: "provisional" })];
			render(<HelpTopicPage topic="extensions" />);
			expect(screen.getByRole("heading", { level: 1, name: "common:helpTopics.extensions" })).toBeInTheDocument();
			for (const state of ["requested", "approved", "denied"]) expect(document.querySelector(`[data-help-term="${state}"]`)).toHaveTextContent(`listing:extensions.states.${state}`);
			// Published rules only; a provisional rule has no window to show.
			expect([...document.querySelectorAll("[data-extension-window]")].map((item) => item.getAttribute("data-extension-window"))).toEqual(["phone_tablet", "wear_os"]);
			expect(screen.getByText("extensions.confirm")).toHaveAttribute("data-help-callout");
			expect(screen.getByRole("link", { name: "common:nav.portfolio" })).toHaveAttribute("href", "/dashboard");
		});

		it("says when no rule is published instead of a window", () => {
			rules.data = [rule({ state: "provisional" })];
			render(<HelpTopicPage topic="extensions" />);
			expect(document.querySelector("[data-extension-windows]")).toBeNull();
			expect(screen.getByText("rules.empty")).toBeInTheDocument();
		});

		it("lists every evidence kind and the link and note rules", () => {
			render(<HelpTopicPage topic="evidence" />);
			for (const kind of ["pull_request", "release_note", "build", "play_console", "other"]) expect(document.querySelector(`[data-help-term="${kind}"]`)).toHaveTextContent(`listing:evidence.kinds.${kind}`);
			expect(screen.getByText("evidence.links")).toBeInTheDocument();
			expect(screen.getByText("evidence.raise")).toBeInTheDocument();
		});

		it("explains exemptions: a claim, a confirmation, and that files and the API only claim", () => {
			render(<HelpTopicPage topic="exemptions" />);
			expect(screen.getByText("exemptions.claim")).toBeInTheDocument();
			expect(screen.getByText("exemptions.confirm")).toHaveAttribute("data-help-callout");
			expect(screen.getByText("exemptions.claims")).toBeInTheDocument();
		});
	});
});
