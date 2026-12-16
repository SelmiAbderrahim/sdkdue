export {
	db,
	schema,
	closeDb,
	SESSION_TIMEOUTS,
	type Database,
	type DbTransaction,
	type DbExecutor,
} from "./client";
export * from "./schema/index";
export { envInt } from "./env-int";

// Inferred row types for convenience across the server.
import type { user, session } from "./schema/index";

export type UserRow = typeof user.$inferSelect;
export type SessionRow = typeof session.$inferSelect;
