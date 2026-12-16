/**
 * In-process counting semaphore. Work beyond `limit` waits in memory (no socket,
 * no pooled connection) and is released in arrival order. A permit is returned
 * on every path, including rejection and synchronous throws.
 */
export function createSemaphore(limit: number) {
	if (!(limit >= 1)) throw new Error("Semaphore limit must be at least 1");
	let available = limit;
	const waiting: Array<() => void> = [];
	const release = () => {
		const next = waiting.shift();
		if (next) next();
		else available += 1;
	};
	return {
		async run<T>(work: () => Promise<T> | T): Promise<T> {
			if (available > 0) available -= 1;
			else await new Promise<void>(resolve => waiting.push(resolve));
			try { return await work(); } finally { release(); }
		},
		get available() { return available; },
		get waiting() { return waiting.length; },
	};
}
