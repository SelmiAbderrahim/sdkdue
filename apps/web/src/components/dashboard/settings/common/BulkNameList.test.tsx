import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BulkNameList } from "./BulkNameList";

const many = Array.from({ length: 250 }, (_, index) => ({ id: `id-${index}`, name: `Item ${index}` }));

describe("BulkNameList", () => {
	it("lists every name, with its detail and a visible or spoken label", () => {
		const { rerender } = render(<BulkNameList items={[{ id: "a", name: "Alpha", detail: "in use" }, { id: "b", name: "Bravo" }]} label="Affected" />);
		expect(screen.getByRole("region", { name: "Affected" })).toHaveAttribute("tabindex", "0");
		expect(screen.queryByText("Affected")).not.toBeInTheDocument();
		expect(screen.getByText("in use")).toBeInTheDocument();
		expect(screen.getAllByRole("listitem")).toHaveLength(2);
		rerender(<BulkNameList items={[{ id: "a", name: "Alpha" }]} label="Affected" showLabel />);
		expect(screen.getByText("Affected")).toBeVisible();
		expect(screen.getByRole("region", { name: "Affected" })).toHaveAttribute("aria-labelledby");
	});

	it("renders only the rows in view for a long list and keeps their positions", () => {
		render(<BulkNameList items={many} label="Affected" />);
		expect(screen.getByText("Item 0")).toBeInTheDocument();
		expect(screen.queryByText("Item 200")).not.toBeInTheDocument();
		expect(screen.getAllByRole("listitem")[0]).toHaveAttribute("aria-setsize", "250");
		fireEvent.scroll(screen.getByRole("region"), { target: { scrollTop: 28 * 200 } });
		expect(screen.getByText("Item 200").closest("li")).toHaveAttribute("aria-posinset", "201");
		expect(screen.queryByText("Item 0")).not.toBeInTheDocument();
		fireEvent.scroll(screen.getByRole("region"), { target: { scrollTop: 28 * 250 } });
		expect(screen.getByText("Item 249")).toBeInTheDocument();
	});
});
