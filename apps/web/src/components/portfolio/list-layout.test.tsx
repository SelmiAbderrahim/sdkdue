// The list's layout follows its container's width and the table's measured overflow, not the viewport alone.
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useListLayout } from "./portfolio-table";

vi.mock("react-i18next", async () => (await import("@/test/i18n-mock")).reactI18nextMock());

/** Width each table layout needs: wider than its container means sideways scroll. */
const NEEDS = { table: 1000, folded: 760 } as const;
let containerWidth = 0;
const observers: Array<() => void> = [];

beforeEach(() => {
	containerWidth = 0;
	observers.length = 0;
	vi.stubGlobal("ResizeObserver", class {
		constructor(private readonly callback: () => void) {}
		observe() { observers.push(this.callback); }
		disconnect() {}
	});
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
		return { width: this.dataset.container ? containerWidth : 0 } as DOMRect;
	});
	Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get(this: HTMLElement) { return Number(this.dataset.need ?? 0); } });
	Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get(this: HTMLElement) { return this.dataset.need ? containerWidth : 0; } });
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function Probe({ phone, rows }: { phone: boolean; rows: unknown }) {
	const { layout, container, scroller } = useListLayout(phone, rows);
	return (
		<div ref={container} data-container="yes">
			<p>{layout}</p>
			{layout !== "cards" && <div ref={scroller} data-need={NEEDS[layout]} />}
		</div>
	);
}
const resize = (width: number) => act(() => { containerWidth = width; for (const callback of observers) callback(); });

describe("useListLayout", () => {
	it("falls back to the viewport without a measured width", () => {
		const rows = [1];
		const { rerender } = render(<Probe phone={false} rows={rows} />);
		expect(screen.getByText("table")).toBeInTheDocument();
		rerender(<Probe phone rows={rows} />);
		expect(screen.getByText("cards")).toBeInTheDocument();
	});

	it("uses the full table, the folded table and the cards as the container narrows, and back", () => {
		const rows = [1];
		render(<Probe phone={false} rows={rows} />);
		resize(1200);
		expect(screen.getByText("table")).toBeInTheDocument();
		resize(900);
		expect(screen.getByText("folded")).toBeInTheDocument();
		resize(600);
		expect(screen.getByText("cards")).toBeInTheDocument();
		resize(1200);
		expect(screen.getByText("table")).toBeInTheDocument();
	});

	it("decides by the container, so an expanded sidebar at a wide viewport still folds", () => {
		render(<Probe phone={false} rows={[1]} />);
		resize(1094 - 256 - 48);
		expect(screen.getByText("folded")).toBeInTheDocument();
	});
});
