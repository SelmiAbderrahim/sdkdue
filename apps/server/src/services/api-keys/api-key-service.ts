import { isFutureUtcExpiry } from "@sdkdue/db/api-key-expiry";
// ---------------------------------------------------------------------------
// API-key service.
//
// Keys authenticate the public `/api/v1` REST surface. The plaintext key
// (`sdk_<24 random bytes, base64url>`) is shown to the user exactly once at
// creation and NEVER persisted: only its SHA-256 hash is stored. Resolution is
// an indexed equality lookup on that hash — a high-entropy random token via a
// DB index, the same model as better-auth session tokens, so no
// `timingSafeEqual` is required.
// Keys are never logged and never returned after creation.
// ---------------------------------------------------------------------------

import { createHash, randomBytes } from "node:crypto";
import { type ApiKey, apiKey, db as defaultDb, type Database, user as userTable } from "@sdkdue/db";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, isNull, isNotNull, or, gt } from "drizzle-orm";
import { assertBelowCap } from "../../lib/account-caps";
import { getTranslator, type Translator } from "../../lib/i18n";

/** What one API key may do: nothing, read ("limited") or read and write ("full"). */
export type ApiAccessLevel = "none" | "limited" | "full";
export const API_ACCESS_RANK: Readonly<Record<ApiAccessLevel, number>> = { none: 0, limited: 1, full: 2 };

/** Plaintext key prefix that identifies a SDKDue API key. */
export const API_KEY_PREFIX = "sdk_";

/** Chars of the plaintext key surfaced to the UI (e.g. "sdk_AbCd"). */
const DISPLAY_PREFIX_LENGTH = 8;

/** A listed key with the secret hash stripped — the only shape the UI sees. */
export type MaskedApiKey = Pick<ApiKey, "apiKeyId" | "name" | "scope" | "keyPrefix" | "lastUsedAt" | "expiresAt" | "revokedAt" | "createdAt">;

export interface CreatedApiKey {
	/** The persisted row (without exposing the plaintext beyond `plaintext`). */
	row: MaskedApiKey;
	/** Full plaintext key — returned ONCE, never stored, never logged. */
	plaintext: string;
}

/** Outcome of resolving a Bearer token; `revoked` and `invalid` both 401. */
export type ResolvedApiKey =
	| {
			ok: true;
			user: { id: string };
			apiAccess: ApiAccessLevel;
			apiKeyId: string;
	  }
	| { ok: false; reason: "invalid" | "revoked" };

/** Generate a fresh plaintext key (192 bits of entropy, URL-safe). */
export function generateApiKey(): string {
	return API_KEY_PREFIX + randomBytes(24).toString("base64url");
}

/** SHA-256 hex digest of the plaintext key — the only stored form. */
export function hashApiKey(plaintext: string): string {
	return createHash("sha256").update(plaintext, "utf8").digest("hex");
}

function mask(row: ApiKey): MaskedApiKey {
  return { apiKeyId: row.apiKeyId, name: row.name, scope: row.scope, keyPrefix: row.keyPrefix,
    lastUsedAt: row.lastUsedAt, expiresAt: row.expiresAt, revokedAt: row.revokedAt, createdAt: row.createdAt };
}

/**
 * Create a key for `userId`. Returns the masked row plus the plaintext, which
 * the caller surfaces to the user exactly once.
 */
export async function createApiKey(
	userId: string,
	name: string,
	db: Database = defaultDb,
	t: Translator = getTranslator("en"),
  options: { scope?: "read" | "full"; expiresAt?: string | null } = {},
): Promise<CreatedApiKey> {
  if (options.expiresAt && !isFutureUtcExpiry(options.expiresAt)) throw new TRPCError({ code: "BAD_REQUEST", message: t("errors.apiKeyExpiry") });
	// Each key has its own rate-limit bucket, so unbounded keys would multiply the limit.
	const [live] = await db.select({ value: count() }).from(apiKey).where(and(eq(apiKey.userId, userId), isNull(apiKey.revokedAt), or(isNull(apiKey.expiresAt), gt(apiKey.expiresAt, new Date().toISOString()))));
	assertBelowCap(live?.value ?? 0, "apiKeys", t);
	const plaintext = generateApiKey();
	const hashedKey = hashApiKey(plaintext);
	const keyPrefix = plaintext.slice(0, DISPLAY_PREFIX_LENGTH);

	const [row] = await db
		.insert(apiKey)
		.values({ userId, name: name.trim(), keyPrefix, hashedKey, scope: options.scope ?? "full", expiresAt: options.expiresAt ?? null })
		.returning();

	/* v8 ignore next 6 -- unreachable: INSERT ... RETURNING yields the row or throws */
	if (!row) {
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: "Failed to create API key",
		});
	}

	return { row: mask(row), plaintext };
}

/** List a user's keys, newest first, with the secret hash stripped. */
export async function listApiKeys(
	userId: string,
	db: Database = defaultDb,
): Promise<MaskedApiKey[]> {
	const rows = await db.query.apiKey.findMany({
		where: and(eq(apiKey.userId, userId), isNull(apiKey.removedAt)),
		orderBy: desc(apiKey.createdAt),
	});
  return rows.map(mask);
}

/**
 * Revoke a key the user owns. Returns `false` when no matching live key exists
 * (wrong owner, already revoked, or unknown id) so the caller can localize a
 * NOT_FOUND — never revealing which case it was.
 */
export async function revokeApiKey(
	userId: string,
	apiKeyId: string,
	db: Database = defaultDb,
): Promise<boolean> {
	const revoked = await db
		.update(apiKey)
		.set({ revokedAt: new Date().toISOString() })
		.where(
			and(
				eq(apiKey.apiKeyId, apiKeyId),
				eq(apiKey.userId, userId),
				isNull(apiKey.revokedAt),
			),
		)
		.returning({ apiKeyId: apiKey.apiKeyId });
	return revoked.length > 0;
}

/**
 * Resolve a plaintext Bearer token to its owner and what its scope allows.
 * Hash → indexed lookup → reject revoked/expired. On success the key's
 * `lastUsedAt` is bumped.
 */
export async function resolveApiKey(
	plaintext: string,
	db: Database = defaultDb,
): Promise<ResolvedApiKey> {
	if (!plaintext.startsWith(API_KEY_PREFIX)) {
		return { ok: false, reason: "invalid" };
	}

	const row = await db.query.apiKey.findFirst({
		where: eq(apiKey.hashedKey, hashApiKey(plaintext)),
	});
	if (!row) {
		return { ok: false, reason: "invalid" };
	}
	if (row.revokedAt) {
		return { ok: false, reason: "revoked" };
	}
	if (row.expiresAt && (!Number.isFinite(Date.parse(row.expiresAt)) || Date.parse(row.expiresAt) <= Date.now())) {
		return { ok: false, reason: "invalid" };
	}

	// A platform ban deletes sessions; it must also stop API access, which does not
	// depend on a session. Same answer as an unknown key, so a ban is not disclosed.
	const [owner] = await db.select({ banned: userTable.banned }).from(userTable).where(eq(userTable.id, row.userId)).limit(1);
	if (!owner || owner.banned) {
		return { ok: false, reason: "invalid" };
	}

	// Bump last-used. A single indexed UPDATE — cheap enough to await, which
	// also keeps it observable/testable.
	await db
		.update(apiKey)
		.set({ lastUsedAt: new Date().toISOString() })
		.where(and(eq(apiKey.apiKeyId, row.apiKeyId), eq(apiKey.userId, row.userId)));

	return {
		ok: true,
		user: { id: row.userId },
		apiAccess: row.scope === "read" ? "limited" : "full",
		apiKeyId: row.apiKeyId,
	};
}

/** Soft-remove only an owned, revoked key; retain its credential and audit timestamps. */
export async function removeApiKey(userId: string, apiKeyId: string, db: Database = defaultDb): Promise<boolean> {
  const rows = await db.update(apiKey).set({ removedAt: new Date().toISOString() })
    .where(and(eq(apiKey.apiKeyId, apiKeyId), eq(apiKey.userId, userId), isNotNull(apiKey.revokedAt), isNull(apiKey.removedAt)))
    .returning({ apiKeyId: apiKey.apiKeyId });
  return rows.length > 0;
}
