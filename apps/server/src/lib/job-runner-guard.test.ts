import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Recurring server work must go through lib/job-runner.ts (single flight,
// deadline, error isolation, unref, shutdown/leadership cancellation, health).
// A bare node-schedule job or setInterval silently skips all of that.
const SRC = join(__dirname, "..");
const ALLOWED = new Set(["lib/job-runner.ts"]);
const RECURRING = /\bscheduleJob\s*\(|\bsetInterval\s*\(|\bfrom\s+["']node-schedule["'][^;]*\bscheduleJob\b|\{[^}]*\bscheduleJob\b[^}]*\}\s*from\s+["']node-schedule["']/;

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap(name => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
		return name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.endsWith(".d.ts") ? [path] : [];
	});
}

describe("recurring work guard", () => {
	it("schedules recurring work only through the job runner", () => {
		const offenders = sources(SRC)
			.map(path => relative(SRC, path))
			.filter(path => !ALLOWED.has(path))
			.filter(path => RECURRING.test(readFileSync(join(SRC, path), "utf8")));
		expect(offenders).toEqual([]);
	});

	it("detects the patterns it forbids", () => {
		expect(RECURRING.test('import { scheduleJob } from "node-schedule";')).toBe(true);
		expect(RECURRING.test("const timer = setInterval(() => tick(), 1000);")).toBe(true);
		expect(RECURRING.test("scheduleJob('x', '* * * * *', run)")).toBe(true);
		expect(RECURRING.test('import { RecurrenceRule } from "node-schedule";')).toBe(false);
		expect(RECURRING.test("setTimeout(resolve, 10).unref();")).toBe(false);
	});
});
