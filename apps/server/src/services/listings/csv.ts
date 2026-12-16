/**
 * RFC 4180 reading: quoted cells, doubled quotes, line breaks inside quotes, LF
 * or CRLF. The separator is a comma, or a semicolon when the header has no comma
 * (spreadsheets in several European locales export that). Returns null for text
 * that is not CSV: a quote left open, or text right after a closing quote.
 */
export interface CsvLine {
	/** Line in the file, 1-based, where the record starts. */
	line: number;
	cells: string[];
}

export function parseCsv(input: string): CsvLine[] | null {
	const text = input.startsWith("﻿") ? input.slice(1) : input;
	const header = /^[^\r\n]*/.exec(text)![0];
	const separator = !header.includes(",") && header.includes(";") ? ";" : ",";
	const lines: CsvLine[] = [];
	let cells: string[] = [];
	let line = 1;
	let start = 1;
	let at = 0;

	const endRecord = () => {
		// A blank line is not a record.
		if (cells.length > 1 || cells[0]!.trim() !== "") lines.push({ line: start, cells });
		cells = [];
	};

	while (at < text.length) {
		let cell = "";
		if (text[at] === '"') {
			at += 1;
			for (;;) {
				const quote = text.indexOf('"', at);
				if (quote === -1) return null;
				cell += text.slice(at, quote);
				at = quote + 1;
				if (text[at] !== '"') break;
				cell += '"';
				at += 1;
			}
			line += cell.split("\n").length - 1;
			if (at < text.length && text[at] !== separator && text[at] !== "\r" && text[at] !== "\n") return null;
		} else {
			const from = at;
			while (at < text.length && text[at] !== separator && text[at] !== "\r" && text[at] !== "\n") at += 1;
			cell = text.slice(from, at);
		}
		cells.push(cell);
		if (text[at] === separator) {
			at += 1;
			if (at === text.length) cells.push("");
			else continue;
		}
		endRecord();
		if (text[at] === "\r") at += 1;
		if (text[at] === "\n") at += 1;
		line += 1;
		start = line;
	}
	return lines;
}
