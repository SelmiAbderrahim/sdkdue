#!/usr/bin/env sh
set -e

echo "[entrypoint] Applying database schema (drizzle-kit push)..."
# Idempotent schema sync. Generated migrations (pnpm db:generate) can be used
# instead in production; push is the zero-config bootstrap path.
pnpm --filter @sdkdue/db push --force 2>/dev/null || pnpm --filter @sdkdue/db push || {
	echo "[entrypoint] schema push failed; retrying once after short wait..."
	sleep 3
	pnpm --filter @sdkdue/db push --force || true
}

# Built-in policy rules: adds what the table has never held and changes nothing else.
# Before the server starts, so the first request already has rules to compute from.
echo "[entrypoint] Adding missing policy rules..."
pnpm --filter @sdkdue/server seed:policy || echo "[entrypoint] policy-rule seed failed; run 'make migrate'"

echo "[entrypoint] Starting SDKDue server..."
exec pnpm --filter @sdkdue/server start
