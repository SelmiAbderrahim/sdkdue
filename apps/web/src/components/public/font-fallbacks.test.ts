import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// On a slow visit the web faces swap in after the first paint. Without a local face of the
// same width the first screen wrapped again (CLS 0.130 on /terms in Arabic, 0.08 on /privacy in French).
describe("metric-matched fallback faces of the public pages", () => {
	const css = readFileSync("src/components/public/public.css", "utf8");
	const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((match) => ({ name: /font-family: "([^"]+)"/.exec(match[1] ?? "")?.[1] ?? "", rule: match[1] ?? "" }));
	const arabic = faces.filter((face) => face.name.startsWith("Arabic Fallback"));
	const stacks = (name: string) => [...css.matchAll(new RegExp(`--${name}: ([^;]*);`, "g"))].map((match) => match[1] ?? "");

	it("are local files with a width of their own", () => {
		expect(arabic.length).toBeGreaterThan(0);
		for (const { name, rule } of faces) {
			expect(rule, name).toMatch(/src: local\(/);
			expect(rule, name).not.toMatch(/url\(/);
			expect(rule, name).toMatch(/size-adjust: [\d.]+%/);
		}
	});

	it("cover Arabic letters only and stand right behind IBM Plex Sans Arabic in its three stacks", () => {
		for (const { name, rule } of arabic) {
			expect(rule, name).toMatch(/unicode-range: U\+06/);
			expect(stacks("arabic-fallback")[0]).toContain(`"${name}"`);
		}
		for (const stack of ["font-display", "font-sans", "font-mono"]) {
			const value = stacks(stack).find((entry) => entry.includes("Arabic")) ?? "";
			expect(value, stack).toMatch(/"IBM Plex Sans Arabic",(?: "IBM Plex Sans", "Text Space", "Text Fallback",)? var\(--arabic-fallback\), (?:ui-monospace|sans-serif)/);
		}
	});

	it("fit spaces apart from letters, for the text and the display face", () => {
		for (const name of ["Text Space", "Display Space"]) expect(faces.find((face) => face.name === name)?.rule, name).toMatch(/unicode-range: U\+0020, U\+00A0;/);
		for (const { name, rule } of faces.filter((face) => /^(?:Text|Display) Fallback/.test(face.name))) expect(rule, name).toMatch(/unicode-range: U\+0021-/);
		expect(stacks("font-sans").some((entry) => entry.startsWith('"IBM Plex Sans", "Text Space", "Text Fallback",'))).toBe(true);
	});

	it("give Georgia and Times each their own width behind Newsreader", () => {
		expect(stacks("font-display").some((entry) => entry.startsWith('Newsreader, "Display Space", "Display Fallback Georgia", "Display Fallback Times",'))).toBe(true);
		for (const { name, rule } of faces) expect(/Georgia/.test(rule.replace(name, "")) && /Times/.test(rule.replace(name, "")), name).toBe(false);
		// `ch` follows the face in use: a cap in `ch` moves with the swap.
		expect(/\.pp-page-hero \.pp-h1 \{([^}]*)\}/.exec(css)?.[1]).toMatch(/max-width: [\d.]+em;/);
	});
});
