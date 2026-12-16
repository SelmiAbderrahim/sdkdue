import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { useConfirmation } from "./use-confirmation";

vi.mock("react-i18next", () => reactI18nextMock());

let api: ReturnType<typeof useConfirmation>;
function Host() {
	api = useConfirmation();
	return <>{api.dialog}</>;
}

const ask = { title: "Remove channel", description: "It stops receiving messages.", action: "Remove", destructive: true };

describe("useConfirmation", () => {
	it("holds one decision at a time and settles it", async () => {
		render(<Host />);
		let first!: Promise<boolean>;
		act(() => {
			first = api.confirm(ask);
		});
		await expect(api.confirm(ask)).resolves.toBe(false);
		await userEvent.click(screen.getByRole("button", { name: "Remove" }));
		await expect(first).resolves.toBe(true);
	});

	it("refuses a description that only repeats the title", async () => {
		render(<Host />);
		await expect(api.confirm({ ...ask, description: ask.title })).rejects.toThrow(/title distinct/);
	});

	it("waits for the exact name when one is required", async () => {
		render(<Host />);
		let answer!: Promise<boolean>;
		act(() => {
			answer = api.confirm({ ...ask, destructive: false, confirmationName: "Ops" });
		});
		const action = screen.getByRole("button", { name: "Remove" });
		expect(action).toBeDisabled();
		await userEvent.type(screen.getByRole("textbox"), "Ops");
		await userEvent.click(action);
		await expect(answer).resolves.toBe(true);
	});

	it("answers no when the host goes away", async () => {
		const view = render(<Host />);
		let answer!: Promise<boolean>;
		act(() => {
			answer = api.confirm(ask);
		});
		view.unmount();
		await expect(answer).resolves.toBe(false);
	});

	it("answers no on Escape", async () => {
		render(<Host />);
		let answer!: Promise<boolean>;
		act(() => {
			answer = api.confirm(ask);
		});
		await userEvent.keyboard("{Escape}");
		await expect(answer).resolves.toBe(false);
	});
});
