import { describe, expect, it } from "vitest";
import { createAuthRateLimitStore } from "./rate-limit-store";

describe("createAuthRateLimitStore", () => {
	it("allows the maximum, then says when the window frees up", async () => {
		let now = 1_000;
		const store = createAuthRateLimitStore(10, () => now);
		const rule = { window: 10, max: 2 };
		expect(await store.consume("a", rule)).toEqual({ allowed: true, retryAfter: null });
		now += 1_000;
		expect(await store.consume("a", rule)).toEqual({ allowed: true, retryAfter: null });
		now += 4_000;
		expect(await store.consume("a", rule)).toEqual({ allowed: false, retryAfter: 6 });
		expect(await store.consume("b", rule)).toEqual({ allowed: true, retryAfter: null });
		now += 6_000;
		expect(await store.consume("a", rule)).toEqual({ allowed: true, retryAfter: null });
	});

	it("lets no simultaneous request pass the limit", async () => {
		const store = createAuthRateLimitStore();
		const answers = await Promise.all(Array.from({ length: 10 }, () => store.consume("a", { window: 10, max: 3 })));
		expect(answers.filter((answer) => answer.allowed)).toHaveLength(3);
	});

	it("stays bounded under many distinct clients, dropping the oldest", async () => {
		let now = 0;
		const store = createAuthRateLimitStore(100, () => now);
		const rule = { window: 10, max: 1 };
		for (let index = 0; index < 1000; index++) { await store.consume(`ip-${index}`, rule); now++; }
		expect(store.size).toBe(100);
		expect((await store.consume("ip-999", rule)).allowed).toBe(false);
		expect((await store.consume("ip-0", rule)).allowed).toBe(true);
	});

	it("drops expired windows before live ones", async () => {
		let now = 0;
		const store = createAuthRateLimitStore(2, () => now);
		await store.consume("long", { window: 60, max: 1 });
		await store.consume("short", { window: 1, max: 1 });
		now = 2_000;
		await store.consume("new", { window: 10, max: 1 });
		expect((await store.consume("long", { window: 60, max: 1 })).allowed).toBe(false);
	});
});
