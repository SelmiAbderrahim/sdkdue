import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index";
import { envInt } from "./env-int";

const DATABASE_URL = process.env.DATABASE_URL;

/* v8 ignore next 5 -- fail-fast guard; tests always run with DATABASE_URL set */
if (!DATABASE_URL) {
	throw new Error(
		"DATABASE_URL is not set. Copy .env.example to .env and configure it.",
	);
}

// Single shared postgres connection pool for the process. The scheduler (many
// concurrent background jobs), the tRPC API, and better-auth session lookups all
// draw from this pool, so size it for the expected load via
// DATABASE_POOL_MAX. Idle/connect timeouts keep the pool resilient to network
// blips instead of holding dead connections.
const POOL_MAX = envInt(process.env.DATABASE_POOL_MAX, 20, { min: 1, max: 1000 });

/**
 * Server-side bounds for every pooled session, so no request, check or job can
 * pin a connection: a runaway statement is cancelled, a lock wait gives up, and
 * a transaction left idle (a bug, or a crashed callback) is rolled back and its
 * locks released. Migrations and the scheduler-leader lock use their own
 * connections and are unaffected. Values are milliseconds; 0 disables a bound.
 */
export const SESSION_TIMEOUTS = {
	statement_timeout: envInt(process.env.DATABASE_STATEMENT_TIMEOUT_MS, 30_000, { min: 0 }),
	lock_timeout: envInt(process.env.DATABASE_LOCK_TIMEOUT_MS, 10_000, { min: 0 }),
	idle_in_transaction_session_timeout: envInt(process.env.DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS, 60_000, { min: 0 }),
};

const queryClient = postgres(DATABASE_URL, {
	max: POOL_MAX,
	idle_timeout: 20, // seconds before an idle connection is closed
	connect_timeout: 10, // seconds to wait for a new connection
	// Short OLTP queries over the 20M-row check log cross the default JIT cost
	// thresholds whenever statistics lag behind fresh rows; LLVM compilation then
	// costs 0.5–2 s for work that executes in under 100 ms. Never worth it here.
	connection: { jit: "off", application_name: "sdkdue-server", ...SESSION_TIMEOUTS },
});

/**
 * drizzle-orm sends every statement through postgres.js `unsafe()`, which never
 * prepares by default: each execution re-parses, re-describes and rebuilds its
 * column parsers. Measured on this project's production host, a one-row select
 * cost 2.9 ms of server CPU that way and about half as prepared
 * (docs/audits/2026-11-28-scale-performance). Opt drizzle's statements into
 * postgres.js named prepared statements (its default for tagged templates),
 * including inside transactions and savepoints. postgres.js re-prepares a
 * statement invalidated by DDL on its own.
 */
type Sql = typeof queryClient;
function preparedByDefault<T extends Pick<Sql, "unsafe">>(sql: T): T {
	const unsafe = sql.unsafe.bind(sql) as (query: string, params?: unknown[], options?: Record<string, unknown>) => ReturnType<Sql["unsafe"]>;
	(sql as { unsafe: unknown }).unsafe = (query: string, params?: unknown[], options?: Record<string, unknown>) => unsafe(query, params ?? [], { prepare: true, ...options });
	const scoped = sql as T & { savepoint?: (...args: unknown[]) => unknown };
	if (typeof scoped.savepoint === "function") {
		const savepoint = scoped.savepoint.bind(sql);
		scoped.savepoint = (...args: unknown[]) => {
			const callback = args.at(-1) as (inner: T) => unknown;
			return savepoint(...args.slice(0, -1), (inner: T) => callback(preparedByDefault(inner)));
		};
	}
	return sql;
}
preparedByDefault(queryClient);
const begin = queryClient.begin.bind(queryClient) as (...args: unknown[]) => ReturnType<Sql["begin"]>;
(queryClient as { begin: unknown }).begin = (...args: unknown[]) => {
	const callback = args.at(-1) as (sql: Sql) => unknown;
	return begin(...args.slice(0, -1), (sql: Sql) => callback(preparedByDefault(sql)));
};

export const db = drizzle(queryClient, { schema });

/**
 * Close the pool gracefully. Call during process shutdown so in-flight queries
 * finish (up to the timeout) and connections are released cleanly.
 */
export const closeDb = (): Promise<void> => queryClient.end({ timeout: 5 });

export type Database = typeof db;

// Transaction callback parameter type — lets services accept either the shared
// `db` or an in-flight transaction (`dbc: DbExecutor = db`).
export type DbTransaction = Parameters<
	Parameters<Database["transaction"]>[0]
>[0];
export type DbExecutor = Database | DbTransaction;

export { schema };
