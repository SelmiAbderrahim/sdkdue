/**
 * Text for the register PDF: per-character font fallback across the theme's subset faces, line wrapping, and a
 * small bidirectional layout for Arabic.
 *
 * pdfkit hands each string to fontkit, which shapes Arabic (joining forms, ligatures) and lays a right-to-left
 * script out in visual order by itself. What neither does is mix directions in one line or pick a font per
 * character, so this module:
 *
 * 1. splits a line into runs by font (the first face in the stack that has the glyph) and by class: R (Arabic
 *    letters), L (other letters and all digits: data stays in Latin digits) and N (spaces, punctuation);
 * 2. resolves N between two runs of the same class to that class, otherwise to the paragraph direction;
 * 3. gives runs embedding levels (paragraph LTR: L 0, R 1; paragraph RTL: R 1, L 2) and reverses every maximal
 *    sequence at or above each level from the highest down to 1 (Unicode rule L2), mirroring brackets at odd levels;
 * 4. draws the runs left to right at measured positions with pdfkit's own wrapping turned off.
 *
 * This is the subset of the Unicode bidirectional algorithm the register needs (one paragraph per cell, no explicit
 * embeddings); no shaping or bidi dependency is added.
 *
 * @module services/register/pdf-text
 */

/** The part of a pdfkit document this module uses. */
export interface TextDoc {
	font(name: string): TextDoc;
	fontSize(size: number): TextDoc;
	fillColor(color: string): TextDoc;
	widthOfString(text: string): number;
	text(text: string, x: number, y: number, options?: Record<string, unknown>): TextDoc;
}

export interface GlyphSource {
	hasGlyph(font: string, codePoint: number): boolean;
}

export interface TextStyle {
	/** Font names in fallback order (registered with the document). */
	stack: readonly string[];
	size: number;
	color: string;
	/** Line height as a multiple of the size. */
	leading?: number;
}

type BidiClass = "L" | "R" | "N";

export interface Run {
	text: string;
	font: string;
	bidi: BidiClass;
	level: number;
}

const ARABIC = /[؀-ٟ٪-ۯۺ-ۿݐ-ݿࡰ-࢟ࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;
const STRONG_LTR = /[\p{L}\p{N}]/u;

export function bidiClass(char: string): BidiClass {
	if (ARABIC.test(char)) return "R";
	return STRONG_LTR.test(char) ? "L" : "N";
}

const MIRROR: Record<string, string> = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«" };

/** Invisible direction marks (LRM, RLM, ALM, embeddings, isolates): the layout below decides direction itself. */
const CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;
export const stripControls = (text: string) => text.replace(CONTROLS, "");

const OPENING: Record<string, string> = { "(": ")", "[": "]", "{": "}", "«": "»" };

/** The paragraph direction of a line by its first strong character (`dir="auto"`); `fallback` when it has none. */
export function autoRtl(text: string, fallback: boolean): boolean {
	for (const char of stripControls(text)) {
		const bidi = bidiClass(char);
		if (bidi !== "N") return bidi === "R";
	}
	return fallback;
}

/**
 * Per-character classes resolved as in UBA rules N0 (paired brackets, simplified), N1 and N2: a bracket pair takes
 * the paragraph direction when its content has it, else the opposite direction when its content and the context
 * before it have that one; other neutrals between two strong characters of one class take it, the rest the
 * paragraph direction.
 */
export function resolveClasses(chars: readonly string[], rtl: boolean): BidiClass[] {
	const base: BidiClass = rtl ? "R" : "L";
	const classes = chars.map(bidiClass);
	const stack: { char: string; index: number }[] = [];
	for (let index = 0; index < chars.length; index += 1) {
		const char = chars[index]!;
		if (OPENING[char]) stack.push({ char, index });
		else {
			const at = stack.map((entry) => OPENING[entry.char]).lastIndexOf(char);
			if (at < 0) continue;
			const open = stack[at]!.index;
			stack.length = at;
			const inside = classes.slice(open + 1, index).filter((value) => value !== "N");
			let value: BidiClass | null = null;
			if (inside.includes(base)) value = base;
			else if (inside.length) {
				const before = classes.slice(0, open).filter((item) => item !== "N").at(-1) ?? base;
				value = before === inside[0] ? inside[0]! : base;
			}
			if (value) classes[open] = classes[index] = value;
		}
	}
	return classes.map((value, index) => {
		if (value !== "N") return value;
		const before = classes.slice(0, index).reverse().find((item) => item !== "N");
		const after = classes.slice(index + 1).find((item) => item !== "N");
		return before && before === after ? before : base;
	});
}

/** Runs of one line in logical order, with resolved classes and levels. */
export function runs(text: string, style: Pick<TextStyle, "stack">, glyphs: GlyphSource, rtl: boolean): Run[] {
	const chars = [...stripControls(text)];
	const resolved = resolveClasses(chars, rtl);
	const pieces: Run[] = [];
	chars.forEach((char, index) => {
		const code = char.codePointAt(0)!;
		const font = style.stack.find((name) => glyphs.hasGlyph(name, code)) ?? style.stack[0]!;
		const original = bidiClass(char);
		const bidi = resolved[index]!;
		const level = rtl ? (bidi === "R" ? 1 : 2) : bidi === "R" ? 1 : 0;
		// Neutral characters keep their own run, so brackets at an odd level can be mirrored.
		const kind: BidiClass = original === "N" ? "N" : bidi;
		const last = pieces.at(-1);
		if (last && last.font === font && last.level === level && last.bidi === kind) last.text += char;
		else pieces.push({ text: char, font, bidi: kind, level });
	});
	return pieces;
}

/** Unicode rule L2 over runs: visual order, left to right. Brackets in odd-level neutral runs are mirrored. */
export function visualOrder(items: readonly Run[]): Run[] {
	const order = [...items];
	const max = Math.max(0, ...order.map((item) => item.level));
	for (let level = max; level >= 1; level -= 1) {
		let start = 0;
		while (start < order.length) {
			if (order[start]!.level < level) {
				start += 1;
				continue;
			}
			let end = start;
			while (end < order.length && order[end]!.level >= level) end += 1;
			const slice = order.slice(start, end).reverse();
			order.splice(start, end - start, ...slice);
			start = end;
		}
	}
	return order.map((item) =>
		item.level % 2 === 1 && item.bidi === "N" ? { ...item, text: [...item.text].reverse().map((char) => MIRROR[char] ?? char).join("") } : item,
	);
}

export class PdfText {
	private readonly widths = new Map<string, number>();

	constructor(
		private readonly doc: TextDoc,
		private readonly glyphs: GlyphSource,
	) {}

	private measure(text: string, font: string, size: number): number {
		const key = `${font}|${size}|${text}`;
		let width = this.widths.get(key);
		if (width === undefined) {
			width = this.doc.font(font).fontSize(size).widthOfString(text);
			this.widths.set(key, width);
		}
		return width;
	}

	width(text: string, style: TextStyle, rtl = false): number {
		return runs(text, style, this.glyphs, rtl).reduce((sum, run) => sum + this.measure(run.text, run.font, style.size), 0);
	}

	/**
	 * Wrap one paragraph (or several, split on line breaks) to `maxWidth`. A word longer than a line is cut after the
	 * last `.`, `/`, `-` or `_` that fits (package names, links), else between characters.
	 */
	lines(text: string, style: TextStyle, maxWidth: number, rtl = false): string[] {
		const fits = (value: string) => this.width(value, style, rtl) <= maxWidth + 0.01;
		const cut = (word: string): string[] => {
			const pieces: string[] = [];
			let rest = word;
			while (rest && !fits(rest)) {
				let end = 1;
				while (end < rest.length && fits(rest.slice(0, end + 1))) end += 1;
				const head = rest.slice(0, end);
				const soft = Math.max(head.lastIndexOf("."), head.lastIndexOf("/"), head.lastIndexOf("-"), head.lastIndexOf("_"));
				const at = soft > 0 ? soft + 1 : end;
				pieces.push(rest.slice(0, at));
				rest = rest.slice(at);
			}
			if (rest) pieces.push(rest);
			return pieces;
		};
		const out: string[] = [];
		for (const paragraph of text.split(/\r?\n/)) {
			let current = "";
			for (const word of paragraph.split(/(\s+)/).filter((part) => part.length)) {
				const space = /^\s+$/.test(word);
				if (fits(current + word)) {
					current += word;
					continue;
				}
				if (space) {
					out.push(current.trimEnd());
					current = "";
					continue;
				}
				if (current.trim()) out.push(current.trimEnd());
				const pieces = cut(word);
				out.push(...pieces.slice(0, -1));
				current = pieces.at(-1) ?? "";
			}
			out.push(current.trimEnd());
		}
		return out;
	}

	lineHeight(style: TextStyle): number {
		return style.size * (style.leading ?? 1.3);
	}

	/**
	 * Draw one line inside [x, x + width]. `rtl` is the document direction: it sets the alignment (`start` is the
	 * right edge in a right-to-left document) and the paragraph direction; with `auto` (customer data) each line's
	 * paragraph direction comes from its first strong character instead (`dir="auto"`).
	 */
	drawLine(text: string, style: TextStyle, x: number, y: number, width: number, align: "start" | "end" | "center", rtl = false, auto = false): void {
		const ordered = visualOrder(runs(text, style, this.glyphs, auto ? autoRtl(text, rtl) : rtl));
		const total = ordered.reduce((sum, run) => sum + this.measure(run.text, run.font, style.size), 0);
		const left = align === "center" ? x + (width - total) / 2 : (align === "start") !== rtl ? x : x + width - total;
		let cursor = left;
		this.doc.fillColor(style.color);
		for (const run of ordered) {
			this.doc.font(run.font).fontSize(style.size).text(run.text, cursor, y, { lineBreak: false });
			cursor += this.measure(run.text, run.font, style.size);
		}
	}

	/** Draw wrapped text; returns the height used. */
	block(text: string, style: TextStyle, x: number, y: number, width: number, align: "start" | "end" | "center" = "start", rtl = false, auto = false): number {
		const lines = this.lines(text, style, width, rtl);
		const height = this.lineHeight(style);
		lines.forEach((line, index) => this.drawLine(line, style, x, y + index * height, width, align, rtl, auto));
		return lines.length * height;
	}

	blockHeight(text: string, style: TextStyle, width: number, rtl = false): number {
		return this.lines(text, style, width, rtl).length * this.lineHeight(style);
	}
}
