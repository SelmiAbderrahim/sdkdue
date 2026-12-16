import { describe, expect, it } from "vitest";
import { createSemaphore } from "./semaphore";

describe("createSemaphore", () => {
	it("never runs more than the limit and releases on every path", async () => {
		const gate = createSemaphore(2);
		let active = 0, peak = 0;
		const task = (fail: boolean) => gate.run(async () => {
			active++; peak = Math.max(peak, active);
			await new Promise(resolve => setTimeout(resolve, 5));
			active--;
			if (fail) throw new Error("boom");
			return "ok";
		});
		const results = await Promise.allSettled([task(false), task(true), task(false), task(true), task(false)]);
		expect(peak).toBe(2);
		expect(results.filter(result => result.status === "rejected")).toHaveLength(2);
		await expect(gate.run(() => { throw new Error("sync"); })).rejects.toThrow("sync");
		expect(gate.available).toBe(2);
		expect(gate.waiting).toBe(0);
	});

	it("rejects a non-positive limit", () => {
		expect(() => createSemaphore(0)).toThrow();
	});
});
