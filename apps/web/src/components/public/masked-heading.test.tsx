import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { headingLines, MaskedHeading } from "./masked-heading";

describe("MaskedHeading", () => {
	it("reads as one sentence: full accessible name, hidden visual lines, spaced text", () => {
		render(<MaskedHeading as="h1" text="Know before your customers do." lines={["Know before", "your customers do."]} />);
		const heading = screen.getByRole("heading", { level: 1, name: "Know before your customers do." });
		expect(heading.textContent).toBe("Know before your customers do.");
		const lines = heading.querySelectorAll(".l");
		expect(lines).toHaveLength(2);
		for (const line of lines) expect(line).toHaveAttribute("aria-hidden", "true");
	});

	it("falls back to one wrapping masked line when no split is translated", () => {
		render(<MaskedHeading text="A failed check is only the beginning." reveal />);
		const heading = screen.getByRole("heading", { level: 2 });
		expect(heading.querySelectorAll(".l")).toHaveLength(1);
		expect(heading).toHaveAttribute("data-reveal-mask");
	});

	it("only accepts a non-empty array of strings as a line split", () => {
		expect(headingLines(["a", "b"])).toEqual(["a", "b"]);
		expect(headingLines([])).toBeUndefined();
		expect(headingLines("hero.headlineLines")).toBeUndefined();
		expect(headingLines(["a", ""])).toBeUndefined();
	});
});
