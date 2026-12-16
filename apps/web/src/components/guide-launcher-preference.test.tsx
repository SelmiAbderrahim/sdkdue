import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";

const mutate = vi.fn();
const state: { data?: { guideLauncher: boolean }; isError: boolean } = { data: { guideLauncher: true }, isError: false };
vi.mock("react-i18next", () => reactI18nextMock());
const ids = vi.hoisted(() => ["add-an-item"]);
vi.mock("@sdkdue/db/guide-ids", async (original) => (await import("@/test/guide-fixtures/ids")).mockGuideIds(await original<object>(), ids));
vi.mock("@/hooks/engagement/useEngagement", () => ({
	useAccountPreferences: () => ({ data: state.data }),
	useSetGuideLauncher: () => ({ mutate, isPending: false, isError: state.isError }),
}));

const { GuideLauncherPreference } = await import("./guide-launcher-preference");

it("is a labelled switch that saves the choice at once and says when saving failed", async () => {
	const { rerender } = render(<GuideLauncherPreference />);
	const control = screen.getByRole("switch", { name: "preferences.guide.label" });
	expect(control).toHaveAttribute("aria-checked", "true");
	expect(control).toHaveAccessibleDescription("preferences.guide.hint");
	await userEvent.click(control);
	expect(mutate).toHaveBeenCalledWith(false);
	expect(control.className).not.toMatch(/min-[hw]-\[44px\]/);
	state.isError = true;
	rerender(<GuideLauncherPreference />);
	expect(screen.getByRole("alert")).toHaveTextContent("preferences.guide.error");
});

it("draws nothing until the account's preferences arrive", () => {
	state.data = undefined;
	const { container } = render(<GuideLauncherPreference />);
	expect(container).toBeEmptyDOMElement();
});

it("draws nothing while the registry holds no live guide", () => {
	state.data = { guideLauncher: true };
	ids.length = 0;
	const { container } = render(<GuideLauncherPreference />);
	expect(container).toBeEmptyDOMElement();
	ids.push("add-an-item");
});
