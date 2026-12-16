import { createControlledPromise } from "@tanstack/react-router";

/**
 * Works around a TanStack Router race (router-core 1.171): when a navigation
 * starts while an earlier one is still loading a match they share (the `_app`
 * layout, for example), the earlier load finishes by clearing
 * `_nonReactive.loadPromise` although the match is still `pending` for the new
 * navigation. `MatchInner` then runs `throw getMatchPromise(match, "loadPromise")`,
 * i.e. `throw undefined`; no error boundary can represent that value, so React
 * unmounts the whole app and the page goes blank.
 *
 * The guard installs a short-lived controlled promise on such a match, so the
 * render suspends (showing the pending skeleton inside the shell) and retries.
 * The promise settles after `RETRY_MS` and removes itself, so a match that stays
 * pending is re-checked at most every `RETRY_MS`; the router's own promise
 * handling (chaining in `executeBeforeLoad`, resolving at the end of a load)
 * keeps working because the installed value is a real `ControlledPromise`.
 */
export const PENDING_GUARD_RETRY_MS = 50;

interface GuardedMatch {
	status?: string;
	_nonReactive?: { loadPromise?: ReturnType<typeof createControlledPromise<void>> };
}

interface MatchStore {
	get(id: string): { get(): GuardedMatch | undefined } | undefined;
}

interface GuardableRouter {
	getMatch: (matchId: string) => unknown;
	stores?: { matchStores?: MatchStore; pendingMatchStores?: MatchStore };
}

function isPending(router: GuardableRouter, matchId: string, match: GuardedMatch): boolean {
	if (match.status === "pending") return true;
	return [router.stores?.matchStores, router.stores?.pendingMatchStores].some(
		(stores) => stores?.get(matchId)?.get()?.status === "pending",
	);
}

export function guardPendingMatchPromises<TRouter extends { getMatch: (matchId: string) => unknown }>(router: TRouter): TRouter {
	const view = router as unknown as GuardableRouter;
	const getMatch = router.getMatch.bind(router);
	view.getMatch = (matchId: string) => {
		const match = getMatch(matchId) as GuardedMatch | undefined;
		const state = match?._nonReactive;
		if (match && state && !state.loadPromise && isPending(view, matchId, match)) {
			const promise = createControlledPromise<void>();
			state.loadPromise = promise;
			setTimeout(() => {
				if (state.loadPromise === promise) state.loadPromise = undefined;
				promise.resolve();
			}, PENDING_GUARD_RETRY_MS);
		}
		return match;
	};
	return router;
}
