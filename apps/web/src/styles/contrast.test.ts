// The checklist track's edge and the dashed empty-state borders reach 3:1 against what they
// stand on, in both themes, through tokens. Read from the stylesheet itself, so a token change is checked.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles/globals.css", "utf8");

function block(selector: string): string {
	const start = css.indexOf(`${selector} {`);
	expect(start).toBeGreaterThan(-1);
	return css.slice(start, css.indexOf("}", start));
}

function token(scope: string, name: string): [number, number, number] {
	const match = new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`).exec(block(scope));
	expect(match, `--${name} in ${scope}`).not.toBeNull();
	return [Number(match![1]), Number(match![2]), Number(match![3])];
}

function luminance([h, s, l]: [number, number, number]): number {
	const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
	const channel = (n: number) => {
		const k = (n + h / 30) % 12;
		const value = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

const ratio = (a: [number, number, number], b: [number, number, number]) => {
	const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (high! + 0.05) / (low! + 0.05);
};

describe.each([":root", ".dark"])("%s", (scope) => {
	it.each(["card", "background", "muted"])("--input stands at 3:1 or more against --%s", (surface) => {
		expect(ratio(token(scope, "input"), token(scope, surface))).toBeGreaterThanOrEqual(3);
	});
});

it("draws dashed borders with --input unless a colour is given", () => {
	expect(css).toMatch(/\.border-dashed \{ border-color: hsl\(var\(--input\)\); \}/);
});
