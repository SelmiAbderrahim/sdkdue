import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";

const cells = (text: string) => parseCsv(text)?.map((row) => row.cells);

describe("parseCsv", () => {
	it("reads LF and CRLF, a byte-order mark, a missing last line break and empty cells", () => {
		expect(cells("a,b\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]);
		expect(cells("﻿a,b\r\n1,\r\n,2")).toEqual([["a", "b"], ["1", ""], ["", "2"]]);
		expect(cells("a,b\n1,")).toEqual([["a", "b"], ["1", ""]]);
	});

	it("reads quoted separators, quotes and line breaks, and keeps file line numbers", () => {
		const rows = parseCsv('a,b\n"x, ""y""","two\nlines"\n\n3,4\n')!;
		expect(rows).toEqual([
			{ line: 1, cells: ["a", "b"] },
			{ line: 2, cells: ['x, "y"', "two\nlines"] },
			{ line: 5, cells: ["3", "4"] },
		]);
	});

	it("accepts a semicolon file, by its header only", () => {
		expect(cells("a;b\n1,5;2\n")).toEqual([["a", "b"], ["1,5", "2"]]);
		expect(cells("a,b\n1;5,2\n")).toEqual([["a", "b"], ["1;5", "2"]]);
	});

	it("refuses an open quote and text after a closing quote", () => {
		expect(parseCsv('a,b\n"1,2\n')).toBeNull();
		expect(parseCsv('a,b\n"1"x,2\n')).toBeNull();
	});

	it("has no record in an empty or blank file", () => {
		expect(parseCsv("")).toEqual([]);
		expect(parseCsv("\n\n  \n")).toEqual([]);
	});
});
