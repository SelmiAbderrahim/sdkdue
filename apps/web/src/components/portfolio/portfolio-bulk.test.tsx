// The bulk toolbar publishes the room it takes from the window's foot, so the list's last row scrolls clear of it.
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BULK_TOOLBAR_GAP, BulkListingsToolbar } from "./portfolio-bulk";

vi.mock("react-i18next", async () => (await import("@/test/i18n-mock")).reactI18nextMock());

afterEach(() => vi.restoreAllMocks());

describe("BulkListingsToolbar", () => {
	it("reserves its height, its offset from the bottom edge and a gap", () => {
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(60);
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 60, bottom: window.innerHeight - 16, top: window.innerHeight - 76 } as DOMRect);
		const { unmount } = render(<BulkListingsToolbar count={2} archived={false} busy={false} onClear={vi.fn()} onArchive={vi.fn()} onRestore={vi.fn()} onRemove={vi.fn()} />);
		expect(document.documentElement.style.getPropertyValue("--bulk-toolbar-height")).toBe(`${60 + 16 + BULK_TOOLBAR_GAP}px`);
		unmount();
		expect(document.documentElement.style.getPropertyValue("--bulk-toolbar-height")).toBe("");
	});

	// The launcher hides while a selection exists through the CSS rule on
	// `[data-bulk-toolbar]`; the toolbar used to lack the attribute, so the launcher stayed on screen.
	it("carries the attribute the launcher's hiding rule reads", () => {
		render(<BulkListingsToolbar count={1} archived={false} busy={false} onClear={vi.fn()} onArchive={vi.fn()} onRestore={vi.fn()} onRemove={vi.fn()} />);
		expect(screen.getByRole("toolbar")).toHaveAttribute("data-bulk-toolbar");
		const css = readFileSync("src/styles/globals.css", "utf8");
		expect(css).toMatch(/body:has\([^)]*\[data-bulk-toolbar\]\) \[data-guide-launcher\] \{ display: none; \}/);
	});
});
