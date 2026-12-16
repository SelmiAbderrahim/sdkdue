import { describe, expect, it } from "vitest";
import { csvCell, neutralise, registerCsv } from "./csv";
import type { RegisterDocument } from "./table";

describe("neutralise", () => {
	it.each([
		["=HYPERLINK(\"http://x\")", "'=HYPERLINK(\"http://x\")"],
		["+1", "'+1"],
		["-2", "'-2"],
		["@SUM(A1)", "'@SUM(A1)"],
		["\tcmd", "'\tcmd"],
		["\rcmd", "'\rcmd"],
		["Acme", "Acme"],
		["a=b", "a=b"],
		["", ""],
	])("%j → %j", (value, expected) => {
		expect(neutralise(value)).toBe(expected);
	});
});

describe("csvCell", () => {
	it("quotes commas, quotes and line breaks after neutralising", () => {
		expect(csvCell("a,b")).toBe("\"a,b\"");
		expect(csvCell("say \"hi\"")).toBe("\"say \"\"hi\"\"\"");
		expect(csvCell("one\ntwo")).toBe("\"one\ntwo\"");
		expect(csvCell("=1+1,2")).toBe("\"'=1+1,2\"");
	});
});

describe("registerCsv", () => {
	const document = {
		title: "Register",
		header: ["Prepared for: -Acme"],
		columns: [{ key: "listing", label: "Listing" }, { key: "client", label: "Client" }],
		rows: [{ status: "due", cells: { listing: "=cmd|' /C calc'!A0", client: "Ünïcødé, Inc." } }],
		summary: "1 listing",
		footer: ["Caveat", "Notice"],
		ruleVersion: "2026 v1",
	} as unknown as RegisterDocument;

	it("is UTF-8 with a BOM, CRLF line ends and neutralised cells", () => {
		const csv = registerCsv(document);
		expect(csv.startsWith("﻿")).toBe(true);
		expect(csv).toContain("\r\n");
		expect(csv.replaceAll("\r\n", "")).not.toContain("\n");
		expect(csv.slice(1).split("\r\n")).toEqual(["Register", "Prepared for: -Acme", "", "Listing,Client", "'=cmd|' /C calc'!A0,\"Ünïcødé, Inc.\"", "", "1 listing", "Caveat", "Notice", ""]);
	});
});
