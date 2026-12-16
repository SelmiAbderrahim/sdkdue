/**
 * Bounded storage for better-auth's rate limiter: at most `capacity` keys, evicting expired windows first and then
 * the oldest key, so a stream of new client addresses cannot grow the process.
 */
interface Entry { count: number; lastRequest: number; expiresAt: number }

export function createAuthRateLimitStore(capacity = 10_000, clock: () => number = Date.now) {
	const entries = new Map<string, Entry>();
	return {
		/** Counts one request for `key` and says whether it is allowed; `window` in seconds. */
		async consume(key: string, rule: { window: number; max: number }): Promise<{ allowed: boolean; retryAfter: number | null }> {
			const now = clock();
			const window = rule.window * 1000;
			const entry = entries.get(key);
			const running = entry && now - entry.lastRequest < window ? entry : undefined;
			if (running && running.count >= rule.max) return { allowed: false, retryAfter: Math.ceil((running.lastRequest + window - now) / 1000) };
			entries.delete(key);
			if (entries.size >= capacity) {
				for (const [stored, other] of entries) if (other.expiresAt <= now) entries.delete(stored);
				if (entries.size >= capacity) { const oldest = entries.keys().next().value; if (oldest !== undefined) entries.delete(oldest); }
			}
			entries.set(key, { count: (running?.count ?? 0) + 1, lastRequest: now, expiresAt: now + window });
			return { allowed: true, retryAfter: null };
		},
		get size() { return entries.size; },
	};
}

/** Header the server sets (overwriting any client copy) with the proxy-aware client address. */
export const TRUSTED_CLIENT_IP_HEADER = "x-sdkdue-client-ip";
