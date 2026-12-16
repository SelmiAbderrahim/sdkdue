/**
 * The register as PDF (Portfolio plans): landscape A4, white paper and ink text ("Ledger" theme).
 *
 * Every page: the mark and wordmark top-left (top-right in Arabic), the page number top-right in mono, and a footer
 * with the confirmation caveat and the non-affiliation notice. The first page adds the title, prepared-for, date,
 * rule set and check date, and filters. The table repeats its header on every page, with a 1.5 pt ink rule under it
 * and a hairline under each row; the summary line follows the table. Arabic is laid out right to left (columns
 * mirrored, text right-aligned) with shaping by fontkit; see `pdf-text.ts`.
 *
 * Fonts: the theme's own faces as TrueType (`apps/server/assets/fonts`), embedded as subsets.
 *
 * @module services/register/pdf
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import type { DeadlineStatus } from "@sdkdue/db";
import { type GlyphSource, PdfText, type TextDoc, type TextStyle } from "./pdf-text";
import { DATA_COLUMNS, type RegisterColumn, type RegisterDocument } from "./table";

const FONT_FILES = {
	"sans-400": "ibm-plex-sans-latin-400-normal.ttf",
	"sans-ext-400": "ibm-plex-sans-latin-ext-400-normal.ttf",
	"sans-600": "ibm-plex-sans-latin-600-normal.ttf",
	"sans-ext-600": "ibm-plex-sans-latin-ext-600-normal.ttf",
	"arabic-400": "ibm-plex-sans-arabic-arabic-400-normal.ttf",
	"arabic-600": "ibm-plex-sans-arabic-arabic-600-normal.ttf",
	"mono-400": "ibm-plex-mono-latin-400-normal.ttf",
	"mono-ext-400": "ibm-plex-mono-latin-ext-400-normal.ttf",
	"mono-500": "ibm-plex-mono-latin-500-normal.ttf",
	"mono-ext-500": "ibm-plex-mono-latin-ext-500-normal.ttf",
	"display-500": "newsreader-latin-500-normal.ttf",
	"display-600": "newsreader-latin-600-normal.ttf",
	"display-italic": "newsreader-latin-500-italic.ttf",
} as const;
type FontName = keyof typeof FONT_FILES;

function fontDirectory(): string {
	const here = dirname(fileURLToPath(import.meta.url));
	const candidates = [resolve(here, "../../../assets/fonts"), resolve(process.cwd(), "assets/fonts"), resolve(process.cwd(), "apps/server/assets/fonts")];
	const found = candidates.find((dir) => existsSync(join(dir, FONT_FILES["sans-400"])));
	if (!found) throw new Error("Register PDF fonts are missing");
	return found;
}

const STACK = {
	sans: ["sans-400", "sans-ext-400", "arabic-400"],
	sansBold: ["sans-600", "sans-ext-600", "arabic-600"],
	arabicFirst: ["arabic-400", "sans-400", "sans-ext-400"],
	arabicBold: ["arabic-600", "sans-600", "sans-ext-600"],
	mono: ["mono-400", "mono-ext-400", "sans-400", "arabic-400"],
	monoBold: ["mono-500", "mono-ext-500", "sans-600", "arabic-600"],
	display: ["display-500", "sans-400", "sans-ext-400", "arabic-400"],
} satisfies Record<string, FontName[]>;

const INK = "#14202E";
const MUTED = "#4A5868";
const RULE = "#CBD3DC";
const HEAD_FILL = "#E6EAEF";
const NAVY = "#1D3F6E";

/** Theme status pairs (light): fill and text. */
const STATUS_COLORS: Record<DeadlineStatus, [string, string]> = {
	compliant: ["#E3F4EA", "#14613A"],
	due: ["#FBEFD5", "#7A4A00"],
	overdue: ["#FBE4E1", "#9B1C13"],
	extended: ["#E9E6FA", "#4234A8"],
	update_blocked: ["#D9F0F2", "#0B5C63"],
	exempt: ["#E6EAEF", "#4A5868"],
	unverified: ["#FFFFFF", "#4A5868"],
};

/** Relative column widths (landscape A4, 13 columns). */
const WIDTHS: Record<RegisterColumn, number> = {
	listing: 1.35,
	packageName: 1.75,
	client: 0.95,
	formFactor: 0.95,
	targetApi: 0.7,
	requiredApi: 0.82,
	status: 1.05,
	governingDate: 0.95,
	days: 0.85,
	owner: 0.85,
	extension: 1,
	evidence: 1.3,
	note: 1.25,
};

const PAGE = { width: 841.89, height: 595.28, margin: 34 } as const;
const CELL_X = 4;
const CELL_Y = 4;
const FOOTER_HEIGHT = 34;
const TOP_BAND = 34;

/** Draw the mark (calendar sheet with the rising arrow, theme section 12) at `size` points. */
function drawMark(doc: PDFKit.PDFDocument, x: number, y: number, size: number): void {
	const scale = size / 48;
	doc.save().translate(x, y).scale(scale);
	doc.roundedRect(7, 10, 34, 32, 5).lineWidth(3).strokeColor(NAVY).stroke();
	doc.path("M7 15a5 5 0 0 1 5-5h24a5 5 0 0 1 5 5v5H7z").fillColor(NAVY).fill();
	doc.path("M16 5v8M32 5v8").lineWidth(3).lineCap("round").strokeColor(NAVY).stroke();
	doc.path("M24 37V26.5M18.5 31.5l5.5-5.5 5.5 5.5").lineWidth(3.2).lineCap("round").lineJoin("round").strokeColor("#D98E04").stroke();
	doc.restore();
}

/** Mark + `SDK` (600) `Due` (500 italic, marigold underline); always left to right. Returns its width. */
function drawWordmark(doc: PDFKit.PDFDocument, x: number, y: number, rtl: boolean, pageWidth: number): void {
	const size = 15;
	const mark = size * 1.3;
	const sdk = doc.font("display-600").fontSize(size).widthOfString("SDK");
	const due = doc.font("display-italic").fontSize(size).widthOfString("Due");
	const total = mark + mark / 3 + sdk + due;
	const left = rtl ? pageWidth - PAGE.margin - total : x;
	drawMark(doc, left, y - 2, mark);
	const textX = left + mark + mark / 3;
	doc.fillColor(NAVY).font("display-600").fontSize(size).text("SDK", textX, y + 1, { lineBreak: false });
	doc.font("display-italic").fontSize(size).text("Due", textX + sdk, y + 1, { lineBreak: false });
	doc.rect(textX + sdk, y + 1 + size * 1.05, due, size / 12).fillColor("#E8A317").fill();
}

export async function registerPdf(document: RegisterDocument, options: { now?: Date } = {}): Promise<Buffer> {
	const rtl = document.language === "ar";
	const doc = new PDFDocument({
		size: "A4",
		layout: "landscape",
		margin: PAGE.margin,
		bufferPages: true,
		autoFirstPage: true,
		lang: document.language,
		displayTitle: true,
		info: { Title: document.title, Author: "SDKDue", Creator: "SDKDue", CreationDate: options.now ?? new Date() },
	});
	const dir = fontDirectory();
	for (const [name, file] of Object.entries(FONT_FILES)) doc.registerFont(name, join(dir, file));
	const glyphCache = new Map<string, boolean>();
	const glyphs: GlyphSource = {
		hasGlyph(font, code) {
			const key = `${font}|${code}`;
			let value = glyphCache.get(key);
			if (value === undefined) {
				if (code === 0x20 || code === 0xa0) value = !font.startsWith("arabic");
				else {
					doc.font(font);
					value = (doc as unknown as { _font: { font: { hasGlyphForCodePoint(code: number): boolean } } })._font.font.hasGlyphForCodePoint(code);
				}
				glyphCache.set(key, value);
			}
			return value;
		},
	};
	const chunks: Buffer[] = [];
	doc.on("data", (chunk: Buffer) => chunks.push(chunk));
	const done = new Promise<Buffer>((resolveDone, reject) => {
		doc.on("end", () => resolveDone(Buffer.concat(chunks)));
		doc.on("error", reject);
	});

	const text = new PdfText(doc as unknown as TextDoc, glyphs);
	const sans = rtl ? STACK.arabicFirst : STACK.sans;
	const sansBold = rtl ? STACK.arabicBold : STACK.sansBold;
	const style = (stack: readonly string[], size: number, color = INK, leading?: number): TextStyle => ({ stack, size, color, leading });
	const contentWidth = PAGE.width - PAGE.margin * 2;
	const left = PAGE.margin;
	const bottom = PAGE.height - PAGE.margin - FOOTER_HEIGHT;

	// Columns, mirrored for right-to-left.
	const totalWeight = document.columns.reduce((sum, column) => sum + WIDTHS[column.key], 0);
	const ordered = rtl ? [...document.columns].reverse() : document.columns;
	let cursor = left;
	const columns = ordered.map((column) => {
		const width = (WIDTHS[column.key] / totalWeight) * contentWidth;
		const placed = { ...column, x: cursor, width };
		cursor += width;
		return placed;
	});

	const headStyle = style(sansBold, 6.6, MUTED, 1.2);
	const cellStyle = (key: RegisterColumn) => style(DATA_COLUMNS.has(key) ? STACK.mono : sans, 7.2, INK, 1.25);
	const label = (value: string) => (rtl ? value : value.toUpperCase());

	const headerHeight = Math.max(...columns.map((column) => text.blockHeight(label(column.label), headStyle, column.width - CELL_X * 2, rtl))) + CELL_Y * 2;
	const drawTableHeader = (y: number) => {
		doc.rect(left, y, contentWidth, headerHeight).fillColor(HEAD_FILL).fill();
		for (const column of columns) text.block(label(column.label), headStyle, column.x + CELL_X, y + CELL_Y, column.width - CELL_X * 2, "start", rtl);
		doc.moveTo(left, y + headerHeight).lineTo(left + contentWidth, y + headerHeight).lineWidth(1.5).strokeColor(INK).stroke();
		return y + headerHeight;
	};

	const drawPageChrome = () => {
		drawWordmark(doc, left, PAGE.margin - 8, rtl, PAGE.width);
		// The page number is filled in at the end, once the total is known.
	};

	// First page: title block.
	drawPageChrome();
	let y = PAGE.margin + TOP_BAND;
	const titleStyle = rtl ? style(STACK.arabicBold, 20, INK, 1.3) : style(STACK.display, 22, INK, 1.25);
	y += text.block(document.title, titleStyle, left, y, contentWidth, "start", rtl) + 4;
	for (const line of document.header) y += text.block(line, style(sans, 9, MUTED, 1.4), left, y, contentWidth, "start", rtl);
	y += 10;

	y = drawTableHeader(y);
	for (const row of document.rows) {
		const heights = columns.map((column) =>
			column.key === "status"
				? text.blockHeight(row.cells.status, { ...cellStyle("status"), stack: sansBold }, column.width - CELL_X * 2 - 8, rtl) + 2
				: text.blockHeight(row.cells[column.key], cellStyle(column.key), column.width - CELL_X * 2, rtl),
		);
		const rowHeight = Math.max(...heights) + CELL_Y * 2;
		if (y + rowHeight > bottom) {
			doc.addPage();
			drawPageChrome();
			y = drawTableHeader(PAGE.margin + TOP_BAND);
		}
		for (const column of columns) {
			const value = row.cells[column.key];
			const x = column.x + CELL_X;
			const width = column.width - CELL_X * 2;
			if (column.key === "status") {
				const [fill, ink] = STATUS_COLORS[row.status];
				const chipStyle = { ...cellStyle("status"), stack: sansBold, color: ink };
				const chipWidth = Math.min(width, text.width(value, chipStyle, rtl) + 8);
				const chipX = rtl ? column.x + column.width - CELL_X - chipWidth : x;
				const chipHeight = text.blockHeight(value, chipStyle, chipWidth - 8, rtl) + 2;
				doc.rect(chipX, y + CELL_Y - 1.5, chipWidth, chipHeight).lineWidth(0.6);
				if (row.status === "unverified") doc.dash(1.5, { space: 1.5 }).fillAndStroke(fill, ink).undash();
				else doc.fillAndStroke(fill, fill);
				text.block(value, chipStyle, chipX + 4, y + CELL_Y, chipWidth - 8, "start", rtl);
				continue;
			}
			text.block(value, cellStyle(column.key), x, y + CELL_Y, width, "start", rtl, true);
		}
		y += rowHeight;
		doc.moveTo(left, y).lineTo(left + contentWidth, y).lineWidth(0.5).strokeColor(RULE).stroke();
	}
	if (!document.rows.length) {
		y += 6;
		y += text.block(document.summary, style(sans, 9, MUTED), left, y, contentWidth, "start", rtl);
	}

	const summaryStyle = style(sansBold, 9.5, INK, 1.4);
	const summaryHeight = text.blockHeight(document.summary, summaryStyle, contentWidth, rtl) + 10;
	if (y + summaryHeight > bottom) {
		doc.addPage();
		drawPageChrome();
		y = PAGE.margin + TOP_BAND;
	}
	if (document.rows.length) text.block(document.summary, summaryStyle, left, y + 8, contentWidth, "start", rtl);

	// Footer and page numbers on every page.
	const range = doc.bufferedPageRange();
	const footerStyle = style(sans, 7, MUTED, 1.35);
	for (let index = range.start; index < range.start + range.count; index += 1) {
		doc.switchToPage(index);
		const page = `${index + 1} / ${range.count}`;
		const numberStyle = style(STACK.mono, 8, MUTED);
		const numberWidth = text.width(page, numberStyle);
		text.drawLine(page, numberStyle, rtl ? left : left + contentWidth - numberWidth, PAGE.margin - 6, numberWidth, "start");
		let footerY = PAGE.height - PAGE.margin - FOOTER_HEIGHT + 6;
		doc.moveTo(left, footerY - 4).lineTo(left + contentWidth, footerY - 4).lineWidth(0.5).strokeColor(RULE).stroke();
		for (const line of document.footer) footerY += text.block(line, footerStyle, left, footerY, contentWidth, "start", rtl);
	}
	doc.end();
	return done;
}
