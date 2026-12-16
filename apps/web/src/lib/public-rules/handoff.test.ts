import { afterEach, describe, expect, it } from "vitest";
import { PACKAGE_NAME_MAX } from "@sdkdue/db/listing-constants";
import { packageNameSchema } from "@sdkdue/db/validation-listing";

import { clearHandoff, HANDOFF_KEY, HANDOFF_MAX_AGE_MS, isPackageName, PACKAGE_NAME_PATTERN, parseHandoff, readHandoff, saveHandoff, type HandoffApp } from "./handoff";

const NOW = new Date("2026-12-13T10:00:00.000Z");
const app = (over: Partial<HandoffApp> = {}): HandoffApp => ({ title: "Shop", packageName: "com.example.shop", formFactor: "phone_tablet", targetSdk: 34, ...over });
const store = (value: unknown) => window.sessionStorage.setItem(HANDOFF_KEY, typeof value === "string" ? value : JSON.stringify(value));

afterEach(() => window.sessionStorage.clear());

describe("package name pattern", () => {
	it("is the server schema's pattern", () => {
		const checks = (packageNameSchema.def.checks ?? []).map((check) => check._zod.def as { check: string; pattern?: RegExp; maximum?: number });
		expect(checks.find((check) => check.pattern)?.pattern?.source).toBe(PACKAGE_NAME_PATTERN.source);
		expect(checks.find((check) => check.check === "max_length")?.maximum).toBe(PACKAGE_NAME_MAX);
	});

	it("accepts and refuses what the server does", () => {
		const samples = ["com.example.app", "a.b", "Com.Ex_1.App2", "com", "1com.app", "com..app", "com.1app", "com.app.", "com-app.x", `a.${"b".repeat(PACKAGE_NAME_MAX)}`];
		for (const sample of samples) expect(isPackageName(sample), sample).toBe(packageNameSchema.safeParse(sample).success);
	});
});

describe("saveHandoff / readHandoff", () => {
	it("round-trips the apps under one key, with a version and a timestamp", () => {
		expect(saveHandoff([app(), app({ title: "Watch", packageName: "com.example.watch", formFactor: "wear_os", targetSdk: 33 })], NOW)).toBe(true);
		const raw = JSON.parse(window.sessionStorage.getItem(HANDOFF_KEY)!);
		expect(raw).toEqual({ v: 1, savedAt: NOW.toISOString(), apps: [app(), app({ title: "Watch", packageName: "com.example.watch", formFactor: "wear_os", targetSdk: 33 })] });
		expect(readHandoff(new Date(NOW.getTime() + 60_000))).toEqual(raw);
	});

	it("refuses to save invalid apps", () => {
		expect(saveHandoff([app({ packageName: "nope" })], NOW)).toBe(false);
		expect(saveHandoff([], NOW)).toBe(false);
		expect(saveHandoff([app(), app({ packageName: "a.b" }), app({ packageName: "c.d" }), app({ packageName: "e.f" })], NOW)).toBe(false);
		expect(window.sessionStorage.getItem(HANDOFF_KEY)).toBeNull();
	});

	it("ignores and removes a record older than a day", () => {
		saveHandoff([app()], NOW);
		expect(readHandoff(new Date(NOW.getTime() + HANDOFF_MAX_AGE_MS + 1))).toBeNull();
		expect(window.sessionStorage.getItem(HANDOFF_KEY)).toBeNull();
	});

	it.each([
		["not JSON", "{oops"],
		["another version", { v: 2, savedAt: NOW.toISOString(), apps: [app()] }],
		["an extra field", { v: 1, savedAt: NOW.toISOString(), apps: [app()], email: "a@b.c" }],
		["an extra app field", { v: 1, savedAt: NOW.toISOString(), apps: [{ ...app(), note: "x" }] }],
		["a bad package name", { v: 1, savedAt: NOW.toISOString(), apps: [app({ packageName: "com" })] }],
		["an unknown form factor", { v: 1, savedAt: NOW.toISOString(), apps: [{ ...app(), formFactor: "fridge" }] }],
		["a level out of range", { v: 1, savedAt: NOW.toISOString(), apps: [app({ targetSdk: 100 })] }],
		["a fractional level", { v: 1, savedAt: NOW.toISOString(), apps: [app({ targetSdk: 34.5 })] }],
		["an empty title", { v: 1, savedAt: NOW.toISOString(), apps: [app({ title: "" })] }],
		["a duplicate package", { v: 1, savedAt: NOW.toISOString(), apps: [app(), app()] }],
		["no apps", { v: 1, savedAt: NOW.toISOString(), apps: [] }],
		["a bad date", { v: 1, savedAt: "yesterday", apps: [app()] }],
		["a date in the future", { v: 1, savedAt: new Date(NOW.getTime() + 3_600_000).toISOString(), apps: [app()] }],
	])("reads %s as nothing and removes it", (_name, value) => {
		store(value);
		expect(readHandoff(NOW)).toBeNull();
		expect(window.sessionStorage.getItem(HANDOFF_KEY)).toBeNull();
	});

	it("parses only the exact shape", () => {
		expect(parseHandoff(null)).toBeNull();
		expect(parseHandoff([])).toBeNull();
		expect(parseHandoff({ v: 1, savedAt: NOW.toISOString(), apps: [app()] })).toEqual({ v: 1, savedAt: NOW.toISOString(), apps: [app()] });
	});

	it("clears the record", () => {
		saveHandoff([app()], NOW);
		clearHandoff();
		expect(readHandoff(NOW)).toBeNull();
	});

	it("survives a browser that refuses storage", () => {
		const original = Object.getOwnPropertyDescriptor(window, "sessionStorage")!;
		Object.defineProperty(window, "sessionStorage", { configurable: true, get: () => { throw new Error("denied"); } });
		try {
			expect(saveHandoff([app()], NOW)).toBe(false);
			expect(readHandoff(NOW)).toBeNull();
			expect(() => clearHandoff()).not.toThrow();
		} finally {
			Object.defineProperty(window, "sessionStorage", original);
		}
	});
});
