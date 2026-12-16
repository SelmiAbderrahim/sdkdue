import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The ledger header's default alignment has zero specificity, so a column's `text-end` (Manage, counts) lines its
// header up with its cells in both directions.
describe("ledger table header alignment", () => {
	const css = readFileSync("src/styles/globals.css", "utf8");

	it("sets text-align only through :where()", () => {
		const header = css.match(/\.ledger-table thead th \{([^}]*)\}/);
		expect(header?.[1]).not.toMatch(/text-align/);
		expect(css).toMatch(/:where\(\.ledger-table thead th\) \{ text-align: start; \}/);
	});
});

// A sort button inside a heading reads like the other headings (Tailwind's preflight resets both).
describe("ledger table sort buttons", () => {
	const css = readFileSync("src/styles/globals.css", "utf8");
	it("inherit the heading's capitals and letter-spacing", () => {
		const rule = css.match(/\.ledger-table thead th button \{([^}]*)\}/)?.[1] ?? "";
		expect(rule).toMatch(/letter-spacing: inherit/);
		expect(rule).toMatch(/text-transform: inherit/);
		// Arabic headings have neither, and the button inherits that.
		expect(css).toMatch(/:lang\(ar\) \.ledger-table thead th \{ letter-spacing: 0; text-transform: none;/);
	});
});
