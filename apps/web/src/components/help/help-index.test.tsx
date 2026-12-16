import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HELP_TOPICS } from "@/lib/help-topics";
import { reactI18nextMock } from "@/test/i18n-mock";

import { HelpIndexPage } from "./help-index";

const support = vi.hoisted(() => ({ available: true }));
const operator = vi.hoisted(() => ({ SOURCE_REPOSITORY_URL: null as string | null }));
vi.mock("@/lib/operator", () => operator);
vi.mock("react-i18next", () => reactI18nextMock());
vi.mock("@/hooks/support/useSupport", () => ({ useSupportInfo: () => ({ data: { available: support.available } }) }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, params, ...rest }: { children?: React.ReactNode; to: string; params?: { topic: string } }) => <a href={params ? to.replace("$topic", params.topic) : to} {...rest}>{children}</a>,
}));
vi.mock("@/components/support/contact-support-dialog", () => ({ ContactSupportDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog">support</div> : null) }));

describe("HelpIndexPage", () => {
	it("links every help topic with its title and summary", () => {
		render(<HelpIndexPage />);
		expect(screen.getByRole("heading", { level: 1, name: "common:nav.help" })).toBeInTheDocument();
		expect(document.title).toBe("common:nav.help | SDKDue");
		for (const topic of HELP_TOPICS) {
			const link = screen.getByRole("link", { name: new RegExp(`common:helpTopics\\.${topic}`) });
			expect(link).toHaveAttribute("href", `/dashboard/help/${topic}`);
			expect(link).toHaveTextContent(`index.summary.${topic}`);
		}
	});

	it("offers contact support only where this installation can send the message", () => {
		const { unmount } = render(<HelpIndexPage />);
		expect(screen.getByRole("heading", { name: "common:help.supportTitle" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "common:support.entryLabel" }));
		expect(screen.getByRole("dialog")).toHaveTextContent("support");
		unmount();
		support.available = false;
		render(<HelpIndexPage />);
		support.available = true;
		expect(screen.queryByRole("heading", { name: "common:help.supportTitle" })).toBeNull();
		expect(screen.queryByRole("button", { name: "common:support.entryLabel" })).toBeNull();
	});

	it("links the source code only where the operator named its repository", () => {
		const { unmount } = render(<HelpIndexPage />);
		expect(screen.queryByRole("link", { name: "common:sourceCode" })).toBeNull();
		unmount();
		operator.SOURCE_REPOSITORY_URL = "https://git.example.org/team/app";
		render(<HelpIndexPage />);
		operator.SOURCE_REPOSITORY_URL = null;
		expect(screen.getByRole("link", { name: "common:sourceCode" })).toHaveAttribute("href", "https://git.example.org/team/app");
	});

	it("filters the topics by title and summary, says how many match, and keeps the term in the URL", () => {
		const onQueryChange = vi.fn();
		render(<HelpIndexPage onQueryChange={onQueryChange} />);
		const filter = screen.getByLabelText("index.filterLabel");
		fireEvent.change(filter, { target: { value: `summary.${HELP_TOPICS[1]}` } });
		expect(onQueryChange).toHaveBeenLastCalledWith(`summary.${HELP_TOPICS[1]}`);
		expect(screen.getAllByRole("link").filter((link) => link.hasAttribute("data-help-topic"))).toHaveLength(1);
		expect(screen.getByRole("status")).toHaveTextContent("index.results");
	});

	it("opens with the term from the URL and offers a way out when nothing matches", () => {
		const onQueryChange = vi.fn();
		render(<HelpIndexPage q="zzz-nothing" onQueryChange={onQueryChange} />);
		expect(screen.getByLabelText("index.filterLabel")).toHaveValue("zzz-nothing");
		expect(document.querySelector("[data-help-no-match]")).toHaveTextContent("index.noMatch");
		fireEvent.click(document.querySelector("[data-help-no-match] button")!);
		expect(onQueryChange).toHaveBeenLastCalledWith("");
		expect(document.querySelectorAll("[data-help-topic]")).toHaveLength(HELP_TOPICS.length);
	});

	it("shows its clear button whenever the field holds text, also on a load with ?q=", () => {
		const onQueryChange = vi.fn();
		render(<HelpIndexPage q="reminders" onQueryChange={onQueryChange} />);
		const clear = document.querySelector("[data-help-filter-clear]") as HTMLElement;
		expect(clear).toHaveAccessibleName("index.clearFilter");
		fireEvent.click(clear);
		expect(onQueryChange).toHaveBeenLastCalledWith("");
		expect(screen.getByLabelText("index.filterLabel")).toHaveValue("");
		expect(screen.getByLabelText("index.filterLabel")).toHaveFocus();
		expect(document.querySelector("[data-help-filter-clear]")).toBeNull();
		fireEvent.change(screen.getByLabelText("index.filterLabel"), { target: { value: "x" } });
		expect(document.querySelector("[data-help-filter-clear]")).not.toBeNull();
	});

	it("matches a topic by its page's words, not only its title and summary", () => {
		// The test translator returns the key: a topic's body is its key here, so a body-only term finds it.
		render(<HelpIndexPage q="exemptions" />);
		expect([...document.querySelectorAll("[data-help-topic]")].map((link) => link.getAttribute("data-help-topic"))).toEqual(["exemptions"]);
	});

	it("lists the extension, evidence and exemption topics", () => {
		render(<HelpIndexPage />);
		for (const topic of ["extensions", "evidence", "exemptions"]) expect(document.querySelector(`[data-help-topic="${topic}"]`)).not.toBeNull();
	});
});
