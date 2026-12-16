import { db } from "@sdkdue/db";
import { inArray, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { setTimeout as delay } from "node:timers/promises";

/**
 * Retention delete in bounded batches: each batch is one short statement that
 * removes at most `batchSize` primary keys matching `where`, so no delete holds
 * a long lock or loads an unbounded id list. Stops when a batch comes back short,
 * when `signal` aborts (a job deadline) or after `maxBatches` (the next run continues).
 */
export async function deleteInBatches(
	table: PgTable,
	id: PgColumn,
	where: SQL,
	options: { batchSize?: number; maxBatches?: number; pauseMs?: number; signal?: AbortSignal } = {},
): Promise<number> {
	const batchSize = options.batchSize ?? 5000;
	const maxBatches = options.maxBatches ?? 200;
	let total = 0;
	for (let batch = 0; batch < maxBatches && !options.signal?.aborted; batch++) {
		const page = db.select({ id }).from(table).where(where).limit(batchSize);
		const removed = await db.delete(table).where(inArray(id, page)).returning({ id });
		total += removed.length;
		if (removed.length < batchSize) break;
		if (options.pauseMs) await delay(options.pauseMs);
	}
	return total;
}
