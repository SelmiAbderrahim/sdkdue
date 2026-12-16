import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { GuideStepCard, type GuideStepCardProps } from "./guide-cards";

vi.mock("react-i18next", () => reactI18nextMock());
afterEach(cleanup);

const base: GuideStepCardProps = {
	n: 5, total: 7, title: "Close the settings", text: "Select Done.", commit: false,
	buttons: { back: true, forward: "next", skip: false, later: false },
	onNext: vi.fn(), onDo: vi.fn(), onBack: vi.fn(), onSkip: vi.fn(), onLater: vi.fn(), onStop: vi.fn(), mode: "floating", placed: true, dir: "ltr",
};

it("says how many steps were already done and offers to show them", async () => {
	const onReviewPast = vi.fn();
	render(<GuideStepCard {...base} alreadyDone={4} onReviewPast={onReviewPast} />);
	expect(document.querySelector("[data-guide-already-done]")).not.toBeNull();
	await userEvent.click(document.querySelector("[data-guide-review-past]") as HTMLElement);
	expect(onReviewPast).toHaveBeenCalledOnce();
});

it("adds that a navigation item is the lit icon when the sidebar shows icons only", () => {
	const { rerender } = render(<GuideStepCard {...base} />);
	expect(document.querySelector("[data-guide-icon-only]")).toBeNull();
	rerender(<GuideStepCard {...base} iconOnly />);
	expect(document.querySelector("[data-guide-icon-only]")?.textContent).toContain("live.navIcon");
});

it("shows Do it for me disabled while the step's control cannot be pressed yet", async () => {
	const onDo = vi.fn();
	const doing = { ...base, buttons: { ...base.buttons, forward: "do" as const }, onDo };
	const { rerender } = render(<GuideStepCard {...doing} doDisabled />);
	const button = document.querySelector("[data-guide-do]") as HTMLButtonElement;
	expect(button.disabled).toBe(true);
	rerender(<GuideStepCard {...doing} doDisabled={false} />);
	await userEvent.click(document.querySelector("[data-guide-do]") as HTMLElement);
	expect(onDo).toHaveBeenCalledOnce();
});

it("names the listing \"Do it for me\" opened, isolated in <bdi>, and nothing otherwise", () => {
	const { rerender } = render(<GuideStepCard {...base} />);
	expect(document.querySelector("[data-guide-opened]")).toBeNull();
	rerender(<GuideStepCard {...base} openedName="Field Notes" />);
	const line = document.querySelector("[data-guide-opened]");
	expect(line?.textContent).toContain("live.opened");
	expect(line?.querySelector("bdi")?.textContent).toBe("Field Notes");
});

it("gives the card's close (stop) button a 44 × 44 px target", () => {
	render(<GuideStepCard {...base} />);
	expect(document.querySelector("[data-guide-stop]")).toHaveClass("h-[44px]", "w-[44px]");
});
