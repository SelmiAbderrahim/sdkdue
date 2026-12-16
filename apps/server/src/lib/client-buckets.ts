import { clientRateLimitKey } from "./client-ip";

/**
 * Fixed-window per-client admission with a bounded table. Keys go through
 * `clientRateLimitKey` (IPv6 grouped by /64). When the table is full, expired
 * windows are dropped first and then the oldest client, so a flood of fresh
 * addresses can neither grow memory nor lock out a new legitimate client.
 */
export function createClientBuckets(options: { limit: number; windowMs: number; capacity?: number; clock?: () => number }) {
	const capacity = options.capacity ?? 1024;
	const clock = options.clock ?? Date.now;
	const buckets = new Map<string, { until: number; count: number }>();
	return {
		/** True when this request is within the client's allowance. */
		admit(address: string): boolean {
			const now = clock();
			const key = clientRateLimitKey(address);
			let bucket = buckets.get(key);
			if (!bucket || bucket.until <= now) {
				if (bucket) buckets.delete(key);
				if (buckets.size >= capacity) for (const [entry, value] of buckets) if (value.until <= now) buckets.delete(entry);
				if (buckets.size >= capacity) { const oldest = buckets.keys().next().value; if (oldest !== undefined) buckets.delete(oldest); }
				bucket = { until: now + options.windowMs, count: 0 };
				buckets.set(key, bucket);
			}
			return ++bucket.count <= options.limit;
		},
		/** True when the client used up its allowance in the current window; counts nothing. */
		exceeded(address: string): boolean {
			const bucket = buckets.get(clientRateLimitKey(address));
			return Boolean(bucket && bucket.until > clock() && bucket.count >= options.limit);
		},
		get size() { return buckets.size; },
	};
}
