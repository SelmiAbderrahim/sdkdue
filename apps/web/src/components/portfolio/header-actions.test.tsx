import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { guideTarget } from "@/lib/guide/entry";

import { fittingActions, HEADER_TITLE_YIELD, HeaderActions } from "./header-actions";

vi.mock("react-i18next", async () => (await import("@/test/i18n-mock")).reactI18nextMock());

// The header keeps its actions on one line; the lowest-priority ones go into "More" (44 px) when room runs out.
describe("fittingActions", () => {
	const widths = [130, 150, 120]; // add, export, import (priority order)

	it("shows every action when they fit, without a More button", () => {
		expect(fittingActions(130 + 150 + 120 + 16, widths)).toBe(3);
	});

	it("moves the lowest-priority actions first, leaving room for More", () => {
		const four = [...widths, 200];
		expect(fittingActions(130 + 150 + 8 + 44 + 8, four)).toBe(2);
		expect(fittingActions(130 + 150 + 8, four)).toBe(1);
	});

	it("never folds one lone action whose button fits in the room the title can give up", () => {
		// One action short: the title yields up to its allowance, so no menu holds "Import CSV" alone.
		expect(fittingActions(130 + 150 + 120 + 16 - 60, widths, 96)).toBe(3);
		// With two actions to fold the allowance is not used.
		expect(fittingActions(130 + 8 + 44 + 8, widths, 96)).toBe(1);
		expect(fittingActions(130 + 150 + 120 + 16 - 90, [130, 150, 120, 200], 300)).toBe(1);
	});

	it("folds two where the last button does not fit: on a phone, and past the title's allowance", () => {
		// Room for add, export and More, but not for import.
		expect(fittingActions(130 + 150 + 8 + 44 + 8, widths)).toBe(1);
		expect(fittingActions(130 + 150 + 8 + 44 + 8, widths, 50)).toBe(1);
	});

	it("never leaves one lone action at any room, with a short or a long primary button", () => {
		for (const set of [[125, 152, 128], [195, 152, 128], [170, 190, 160], [130, 150, 120, 200]]) {
			for (const yieldRoom of [0, HEADER_TITLE_YIELD]) {
				for (let room = 0; room <= 900; room += 1) {
					const shown = fittingActions(room, set, yieldRoom);
					expect(set.length - shown, `${set} in ${room} px, yield ${yieldRoom}`).not.toBe(1);
				}
			}
		}
	});

	it("always keeps the primary action", () => {
		expect(fittingActions(10, widths)).toBe(1);
		expect(fittingActions(10, [130])).toBe(1);
		// Two actions in all: the primary must show, so the other one folds rather than overflow the line.
		expect(fittingActions(200, [130, 150])).toBe(1);
	});
});

describe("HeaderActions on a phone", () => {
	afterEach(() => vi.restoreAllMocks());

	// The room of a 375 px phone. With payments on "Add listing" also says "N of M used", so it is wider.
	it.each([["payments off", 125], ["payments on", 195]])("%s: import and export fold together, behind the guide's opener", async (_mode, add) => {
		const widths: Record<string, number> = { add, export: 152, import: 128 };
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			const width = this.tagName === "HEADER" ? 343 : (widths[this.dataset.headerAction ?? ""] ?? 0);
			return { width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0 } as DOMRect;
		});
		render(
			<header>
				<HeaderActions
					actions={[
						{ id: "add", priority: 3, button: <button type="button">Add</button>, item: null },
						{ id: "import", priority: 1, button: <button type="button">Import</button>, item: <DropdownMenuItem>Import</DropdownMenuItem> },
						{ id: "export", priority: 2, button: <button type="button">Export</button>, item: <DropdownMenuItem {...guideTarget("portfolio.export")}>Export</DropdownMenuItem> },
					]}
				/>
			</header>,
		);
		expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
		const more = screen.getByRole("button", { name: "actions.more" });
		expect(more).toHaveAttribute("data-guide", "portfolio.more");
		await userEvent.click(more);
		const items = within(await screen.findByRole("menu")).getAllByRole("menuitem");
		expect(items.map((item) => item.textContent)).toEqual(["Import", "Export"]);
		expect(items[1]).toHaveAttribute("data-guide", "portfolio.export");
	});
});
