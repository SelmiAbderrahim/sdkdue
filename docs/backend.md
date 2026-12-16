# Backend rules

Rules for `apps/server` and `packages/db`. Read [ARCHITECTURE.md](../ARCHITECTURE.md) for the system and
[domain.md](domain.md) for the product's own rules.

## Layers

```text
tRPC router (trpc/routers)  →  service (services/<area>)  →  Drizzle (@sdkdue/db)
REST route  (api/v1)        →  the same service
job         (lib/jobs.ts)   →  the same service
```

Routers validate, pick the procedure kind and call a service with `ctx.user.id` and `ctx.t`. Logic, scoping and limits live
in the service, so tRPC, REST and jobs share one implementation.

## Per-account scoping

There are no organizations, teams or roles. Every row that belongs to an account carries its own `userId`.

- Every statement filters by `userId` on **every** table it touches, joins and sub-selects included. Never rely on "the
  parent was already checked".
- A child is read by its id **and** `userId`. An id of another account answers the same NOT_FOUND as a missing one.
- An id that comes from the input (a developer account, a rule) is checked before it is stored.
- `policy.public.rules` is the only `publicProcedure`. Everything else uses `protectedProcedure`.
- `trpc/routers/__tests__/portfolio-access.test.ts` runs every portfolio procedure as a second account with the first
  account's ids. Add a new procedure there; the test fails when one is missing.
- The confirmation routes outside tRPC (`/api/channels/confirm`, `/api/owners/confirm`, `/api/owners/stop`) are keyed by a
  one-time token or an HMAC and answer the same 404 for unknown, used and expired links.

## Input

- Every procedure and every REST route with input has a strict Zod schema. Shared contracts are in
  `packages/db/src/schema/validation-*.ts`, so the form, tRPC, CSV and REST validate the same way.
- No SQL strings. Use Drizzle or the `sql` template.
- No `as any` and no object spread of input that was not validated. No regular expression built from input.
- Customer text in an HTML mail goes through `escapeHtml` (`lib/html.ts`).

## Secrets and tokens

- `ENCRYPTION_KEY` and `BETTER_AUTH_SECRET` have no default. Code that needs them throws when they are missing.
- Channel configuration (webhook URLs, bot tokens, signing secrets) is sealed with AES-256-GCM (`lib/crypto.ts`,
  `services/channels/config.ts`) and opened only to send. Responses are built field by field and hold a masked label at
  most. A signing secret is returned once, when the channel is created.
- API keys and one-time links are random and stored hashed. Compare with `timingSafeEqual`.
- Never log an address, a link, a token or message text. Log names and codes.

## Outbound requests

Accounts choose webhook destinations, so every such request goes through `lib/ssrf.ts` (`safeFetch`): validated and pinned
DNS answers, checked redirects, private and internal targets refused. There is no opt-out. Vendor channels accept only
their vendor's hosts. Every call has a deadline with real cancellation, and no call runs inside a database transaction.

## Text and languages

- User-facing text is a key in `lib/i18n.ts`, in five languages, with the same `{{variables}}`. Zod messages are keys too.
- A request uses the account's stored language, then `Accept-Language`, then English. Jobs and mail use the account's.
- Digits are Latin in every language. Numbers and dates are passed in as formatted variables.
- `make translations-check` checks keys, variables, plurals, digits and terms, for the server and the web files.

## Mail

All mail goes through `lib/platform-mail.ts` (Resend). Without a key, mail is counted in the log and not sent; code must
work in that state. Links are built from `PUBLIC_WEB_URL`. Mail has an HTML and a text part and loads no image from
another site. An address that is not the account's own gets nothing before it confirmed.

## Jobs and processes

- Register recurring work with `registerJob` (`lib/job-runner.ts`): a name, a schedule, a deadline, and `leaderOnly` when a
  second server would repeat it. It gives single flight, an abort signal and a clean stop. Never use `setInterval`; a test
  fails on it.
- One server holds leadership through a PostgreSQL lock. That is not a correctness guarantee: work that must happen once
  claims rows with a lease, as `reminder_log` does.
- `SERVER_WORKERS` runs several processes on one machine: one scheduler, the rest serve requests. In-memory limits are
  per process.

## Database

- The schema is in `packages/db/src/schema/`, the migrations in `packages/db/drizzle/`. After a schema change run
  `make generate` and commit the migration. Never edit an existing one.
- The server applies the schema when it starts. A table or column that leaves the schema is dropped **with its data**, so
  unused ones stay. `billing.ts`, `visitors.ts` and others say at the top that their tables are unused.
- Sessions have statement, lock and idle timeouts (`packages/db/src/client.ts`).
- A hot read keeps a constant number of statements. The portfolio load uses five for any number of listings.
- Everything an account can grow has a cap (`lib/account-caps.ts`), and per-client tables in memory are bounded
  (`lib/client-buckets.ts`).

## Checks

`make qa-server-check TESTS="<paths>"` for the area, then `make test`.
New code comes with tests: a procedure with a second-account test, a job with a repeated run.
