/**
 * The register as CSV: UTF-8 with a byte-order mark, CRLF line ends, RFC 4180 quoting. A cell that begins with `=`,
 * `+`, `-`, `@`, a tab or a carriage return is neutralised with a leading apostrophe, so no spreadsheet runs it as
 * a formula. Header lines, the table, the summary and the footer, in that order.
 *
 * @module services/register/csv
 */
import type { RegisterDocument } from "./table";

const BOM = "﻿";
const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralise(value: string): string {
	return FORMULA_START.test(value) ? `'${value}` : value;
}

export function csvCell(value: string): string {
	const safe = neutralise(value);
	return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const line = (values: readonly string[]) => values.map(csvCell).join(",");

export function registerCsv(document: RegisterDocument): string {
	const lines = [
		line([document.title]),
		...document.header.map((text) => line([text])),
		"",
		line(document.columns.map((column) => column.label)),
		...document.rows.map((row) => line(document.columns.map((column) => row.cells[column.key]))),
		"",
		line([document.summary]),
		...document.footer.map((text) => line([text])),
	];
	return `${BOM}${lines.join("\r\n")}\r\n`;
}
