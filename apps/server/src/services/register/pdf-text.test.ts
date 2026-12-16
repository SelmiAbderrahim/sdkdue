import { describe, expect, it } from "vitest";
import { autoRtl, bidiClass, PdfText, resolveClasses, runs, stripControls, visualOrder } from "./pdf-text";

const glyphs = { hasGlyph: (font: string, code: number) => (font === "arabic" ? code >= 0x600 && code <= 0x6ff : code < 0x600) };
const style = { stack: ["latin", "arabic"] };
const visual = (text: string, rtl: boolean) => visualOrder(runs(text, style, glyphs, rtl)).map((run) => run.text).join("");

describe("pdf-text bidi", () => {
	it("classes characters", () => {
		expect([bidiClass("a"), bidiClass("ب"), bidiClass(" "), bidiClass("3")]).toEqual(["L", "R", "N", "L"]); // digits read left to right
	});

	it("drops invisible direction marks", () => {
		expect(stripControls("‏مرحبا‎ (x)⁦y⁩؜")).toBe("مرحبا (x)y");
	});

	it("takes the direction from the first strong character, else the fallback", () => {
		expect(autoRtl("‏123 Acme", true)).toBe(false);
		expect(autoRtl("— عميل", false)).toBe(true);
		expect(autoRtl("— · —", true)).toBe(true);
	});

	it("pairs brackets with the paragraph direction when their content has it", () => {
		expect(resolveClasses([..."ab (cd)"], true)).toEqual(["L", "L", "L", "L", "L", "L", "L"]);
		expect(resolveClasses([..."أ (v1)"], true)).toEqual(["R", "R", "R", "L", "L", "R"]);
	});

	it("orders a mixed Arabic line right to left, keeping Latin runs readable and mirroring brackets", () => {
		expect(visual("القواعد (2026 v1)", true)).toBe("(2026 v1) القواعد");
		expect(visual("Field App · تطبيق", false)).toBe("Field App · تطبيق");
	});

	it("uses the first font of the stack that has the glyph", () => {
		expect(runs("aب", style, glyphs, false).map((run) => run.font)).toEqual(["latin", "arabic"]);
	});
});

describe("PdfText.lines", () => {
	// One unit per character, so widths are easy to reason about.
	const doc = { font() { return doc; }, fontSize() { return doc; }, widthOfString: (text: string) => [...text].length } as never;
	const text = new PdfText(doc, glyphs);
	const plain = { stack: ["latin"], size: 10 } as never;

	it("wraps on spaces and cuts long words after a dot or slash that fits", () => {
		expect(text.lines("one two three", plain, 7)).toEqual(["one two", "three"]);
		expect(text.lines("com.acme.field.service33", plain, 12)).toEqual(["com.acme.", "field.", "service33"]);
		expect(text.lines("see https://git.example.com/acme/pull/1", plain, 16)).toEqual(["see", "https://git.", "example.com/", "acme/pull/1"]);
		expect(text.lines("abcdefghij", plain, 4)).toEqual(["abcd", "efgh", "ij"]);
		expect(text.lines("a\nb", plain, 4)).toEqual(["a", "b"]);
	});
});
