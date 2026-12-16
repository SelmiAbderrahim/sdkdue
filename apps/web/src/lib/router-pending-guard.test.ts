import { createControlledPromise } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardPendingMatchPromises, PENDING_GUARD_RETRY_MS } from "./router-pending-guard";

type Match = { status: string; _nonReactive: { loadPromise?: ReturnType<typeof createControlledPromise<void>> } };

function routerWith(match: Match | undefined, storeStatus?: string) {
	return guardPendingMatchPromises({
		getMatch: (_id: string) => match,
		stores: {
			matchStores: { get: () => (storeStatus ? { get: () => ({ status: storeStatus }) } : undefined) },
			pendingMatchStores: { get: () => undefined },
		},
	});
}

describe("guardPendingMatchPromises", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("gives a pending match without a load promise a thenable, so rendering suspends instead of throwing undefined", async () => {
		const match: Match = { status: "pending", _nonReactive: {} };
		const router = routerWith(match);
		router.getMatch("m");
		const installed = match._nonReactive.loadPromise;
		expect(installed).toBeDefined();
		expect(typeof installed?.then).toBe("function");
		// The router chains and resolves it like its own promise.
		expect(typeof installed?.resolve).toBe("function");
		// A second read while it is in place keeps the same promise.
		router.getMatch("m");
		expect(match._nonReactive.loadPromise).toBe(installed);
	});

	it("settles and removes the promise after the retry delay, then re-arms while the match stays pending", async () => {
		const match: Match = { status: "pending", _nonReactive: {} };
		const router = routerWith(match);
		router.getMatch("m");
		const first = match._nonReactive.loadPromise!;
		const settled = vi.fn();
		void first.then(settled);
		await vi.advanceTimersByTimeAsync(PENDING_GUARD_RETRY_MS);
		expect(settled).toHaveBeenCalled();
		expect(match._nonReactive.loadPromise).toBeUndefined();
		router.getMatch("m");
		expect(match._nonReactive.loadPromise).not.toBe(first);
	});

	it("never replaces the router's own promise and leaves the replacement in place when the router swaps it", async () => {
		const own = createControlledPromise<void>();
		const match: Match = { status: "pending", _nonReactive: { loadPromise: own } };
		const router = routerWith(match);
		router.getMatch("m");
		expect(match._nonReactive.loadPromise).toBe(own);

		match._nonReactive.loadPromise = undefined;
		router.getMatch("m");
		const replacement = createControlledPromise<void>();
		match._nonReactive.loadPromise = replacement;
		await vi.advanceTimersByTimeAsync(PENDING_GUARD_RETRY_MS);
		expect(match._nonReactive.loadPromise).toBe(replacement);
	});

	it("leaves settled matches alone, unless the rendered copy in the store is still pending", () => {
		const done: Match = { status: "success", _nonReactive: {} };
		routerWith(done).getMatch("m");
		expect(done._nonReactive.loadPromise).toBeUndefined();

		const stale: Match = { status: "success", _nonReactive: {} };
		routerWith(stale, "pending").getMatch("m");
		expect(stale._nonReactive.loadPromise).toBeDefined();

		expect(routerWith(undefined).getMatch("missing")).toBeUndefined();
	});
});
