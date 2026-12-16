import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { schema, type Database } from "@sdkdue/db";

/**
 * A second Drizzle client on the test database whose logger counts every
 * statement Drizzle executes (transaction BEGIN/COMMIT are not statements of
 * the batch and are not counted). Used to prove fixed statement budgets.
 */
export function createCountingDb(): { database: Database; statements: string[]; reset(): void; close(): Promise<void> } {
	const client = postgres(process.env.DATABASE_URL!, { max: 4 });
	const statements: string[] = [];
	const database = drizzle(client, { schema, logger: { logQuery: (query) => void statements.push(query) } }) as unknown as Database;
	return {
		database,
		statements,
		reset: () => void statements.splice(0),
		close: () => client.end({ timeout: 5 }),
	};
}
