import { sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { beforeEach } from "vitest";
import { createHash } from "node:crypto";
import {
	apiKey,
	db,
	policyRule,
	supportRequest,
	user,
} from "@sdkdue/db";

// ---------------------------------------------------------------------------
// DB-backed test helpers. DATABASE_URL is provisioned by global-setup.ts, so a
// static `@sdkdue/db` import here is safe (the worker imports this after env is
// set). Pure-unit test files simply don't import this module and never touch a
// database.
// ---------------------------------------------------------------------------

export { db };

// Every table the suite writes to, in an order safe for TRUNCATE ... CASCADE.
const ALL_TABLES = [
	"admin_audit_log",
	"reminder_log",
	"reminder_plan",
	"register_export",
	"owner_email",
	"baseline_verification",
	"listing_event",
	"listing_evidence",
	"listing_extension",
	"listing_target",
	"play_listing",
	"developer_account",
	"policy_rule",
	"account_preference",
	"visitor_session",
	"visitor_day",
	"channel_email_recipient",
	"notification_channel",
	"api_key",
	"support_request",
	"order",
	"webhook_event",
	"plan_invitation",
	"subscription",
	"customer",
	"session",
	"account",
	"verification",
	"user",
];

/** Wipe all rows so each test starts from a clean, isolated state. */
export async function resetDb(): Promise<void> {
	await db.execute(
		sql.raw(
			`TRUNCATE TABLE ${ALL_TABLES.map((t) => `"${t}"`).join(
				", ",
			)} RESTART IDENTITY CASCADE`,
		),
	);
}

/**
 * Register a `beforeEach` truncation for the calling test file. DB-backed
 * suites call this once at top level for isolation.
 */
export function useCleanDatabase(): void {
	beforeEach(resetDb);
}

// ---------------------------------------------------------------------------
// Factories — minimal, deterministic rows. Pass overrides to vary a field.
// ---------------------------------------------------------------------------

export async function createTestUser(
	overrides: Partial<typeof user.$inferInsert> = {},
): Promise<typeof user.$inferSelect> {
	const id = overrides.id ?? `user_${nanoid()}`;
	const [row] = await db
		.insert(user)
		.values({
			id,
			name: overrides.name ?? "Test User",
			email: overrides.email ?? `${id}@sdkdue.test`,
			emailVerified: overrides.emailVerified ?? true,
			...overrides,
		})
		.returning();
	if (!row) throw new Error("createTestUser failed");
	return row;
}

/** Support request of the "technical" category. */
export async function createTestSupportRequest(
	userId: string,
	overrides: Partial<typeof supportRequest.$inferInsert> = {},
): Promise<typeof supportRequest.$inferSelect> {
	const [row] = await db
		.insert(supportRequest)
		.values({
			category: overrides.category ?? "technical",
			message: overrides.message ?? "Test support message",
			planId: overrides.planId ?? "free",
			...overrides,
			userId,
		})
		.returning();
	if (!row) throw new Error("createTestSupportRequest failed");
	return row;
}

/**
 * Insert an API key for `userId`. Returns the row plus the plaintext token so
 * tests can present it as a Bearer credential. Pass `{ plaintext }` to control
 * the token, or `{ revokedAt }` / `{ expiresAt }` to exercise rejection paths.
 */
export async function createTestApiKey(
	userId: string,
	overrides: Partial<typeof apiKey.$inferInsert> & { plaintext?: string } = {},
): Promise<{ row: typeof apiKey.$inferSelect; plaintext: string }> {
	const { plaintext: plaintextOverride, ...rest } = overrides;
	const plaintext = plaintextOverride ?? `sdk_${nanoid()}${nanoid()}`;
	const hashedKey =
		rest.hashedKey ??
		createHash("sha256").update(plaintext, "utf8").digest("hex");
	const keyPrefix = rest.keyPrefix ?? plaintext.slice(0, 8);

	const [row] = await db
		.insert(apiKey)
		.values({
			name: rest.name ?? "Test Key",
			...rest,
			keyPrefix,
			hashedKey,
			userId,
		})
		.returning();
	if (!row) throw new Error("createTestApiKey failed");
	return { row, plaintext };
}

/** A published phone rule with fixed dates (2026 levels). Pass overrides to vary it. */
export async function createTestPolicyRule(overrides: Partial<typeof policyRule.$inferInsert> = {}): Promise<typeof policyRule.$inferSelect> {
	const [row] = await db
		.insert(policyRule)
		.values({
			cycle: "2026",
			formFactor: "phone_tablet",
			newUpdateMinApi: 36,
			existingMinApi: 35,
			effectiveDate: "2026-08-31",
			extensionUntil: "2026-11-01",
			state: "published",
			sourceUrl: "https://example.com/policy",
			checkedAt: "2026-12-12",
			...overrides,
		})
		.returning();
	if (!row) throw new Error("createTestPolicyRule failed");
	return row;
}
