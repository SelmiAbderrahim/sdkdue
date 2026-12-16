import { describe, expect, it } from "vitest";
import { createClientBuckets } from "./client-buckets";

describe("createClientBuckets", () => {
	it("limits one client per window and resets after it", () => {
		let now = 0;
		const buckets = createClientBuckets({ limit: 2, windowMs: 1000, clock: () => now });
		expect([buckets.admit("192.0.2.1"), buckets.admit("192.0.2.1"), buckets.admit("192.0.2.1")]).toEqual([true, true, false]);
		now = 1000;
		expect(buckets.admit("192.0.2.1")).toBe(true);
	});

	it("stays bounded and never refuses a new client when the table is full", () => {
		const buckets = createClientBuckets({ limit: 1, windowMs: 60_000, capacity: 8, clock: () => 0 });
		for (let index = 0; index < 100; index++) expect(buckets.admit(`198.51.100.${index}`)).toBe(true);
		expect(buckets.size).toBe(8);
	});

	it("treats an IPv6 /64 as one client", () => {
		const buckets = createClientBuckets({ limit: 3, windowMs: 60_000, clock: () => 0 });
		const results = Array.from({ length: 5 }, (_, index) => buckets.admit(`2001:db8:1:2::${index + 1}`));
		expect(results).toEqual([true, true, true, false, false]);
		expect(buckets.admit("2001:db8:1:3::1")).toBe(true);
	});

	it("evicts expired windows before live ones", () => {
		let now = 0;
		const buckets = createClientBuckets({ limit: 1, windowMs: 1000, capacity: 2, clock: () => now });
		buckets.admit("192.0.2.1");
		now = 500; buckets.admit("192.0.2.2");
		now = 1200; buckets.admit("192.0.2.3"); // 192.0.2.1 expired and is dropped first
		expect(buckets.admit("192.0.2.2")).toBe(false);
	});
});

describe("exceeded", () => {
	it("reports a used-up allowance without counting, and forgets it when the window ends", () => {
		let now = 0;
		const buckets = createClientBuckets({ limit: 2, windowMs: 1_000, clock: () => now });
		expect(buckets.exceeded("192.0.2.1")).toBe(false);
		buckets.admit("192.0.2.1");
		expect(buckets.exceeded("192.0.2.1")).toBe(false);
		buckets.admit("192.0.2.1");
		expect(buckets.exceeded("192.0.2.1")).toBe(true);
		expect(buckets.exceeded("192.0.2.1")).toBe(true);
		expect(buckets.exceeded("192.0.2.2")).toBe(false);
		now = 1_000;
		expect(buckets.exceeded("192.0.2.1")).toBe(false);
	});
});
