# Architecture

How the parts of SDKDue work together. The rules of each area are in [docs/domain.md](docs/domain.md),
[docs/backend.md](docs/backend.md) and [docs/frontend.md](docs/frontend.md).

## Overview

```text
 browser ───────> your reverse proxy (TLS) ──> web     nginx: prerendered pages, the app, locale files
 CI pipeline ───>                               │ /api, /health
                                                v
                                              server   Express: tRPC, REST, sign-in, jobs
                                                │ │
                              PostgreSQL 16 <───┘ └──> Resend, Slack, Discord, Telegram, webhooks
```

A person enters Google Play listings with the target API level of each form factor, imports them from CSV, or lets a CI pipeline push
them. A pure function compares each target with a versioned table of Google's rules and returns a status. A job sends staged
reminders before each date. The register exports every app that needs attention as CSV or PDF.

There is no connection to Google Play, no team or role, and no administration page.

## Packages

| Package | Content | May import |
|---|---|---|
| `packages/db` | Drizzle schema, migrations, status engine, input contracts, shared constants | – |
| `apps/server` | Express server, services, jobs, mail texts, PDF fonts | `@sdkdue/db` |
| `apps/web` | React app, prerendered public pages, locale files | `@sdkdue/db` without the database client, and the server's router type |

The status engine runs in both apps, so the public deadline check and the dashboard always agree.

## Containers

| Service | What it runs | Port |
|---|---|---|
| `web` | nginx with the static build; passes `/api/` and `/health` to `server` | `127.0.0.1:3620` |
| `server` | Node with `tsx`; applies the schema, adds missing policy rules, then starts | `127.0.0.1:4620` |
| `postgres` | PostgreSQL 16 | none |

Volumes: `pgdata` (the database) and `web_assets` (hashed files of earlier builds, so an open tab keeps working after an update).

- `SERVER_WORKERS` starts more processes: one runs the jobs, the others answer requests.
- A PostgreSQL advisory lock elects the process that runs the jobs, so two servers at once are safe.
- `TRUST_PROXY_HOPS` says how many proxies to believe when the server reads a client's address.

## Requests

| Path | Purpose | Sign-in |
|---|---|---|
| `/api/trpc` | The web app | Session cookie. `policy.public.rules` is the only public procedure |
| `/api/v1` | REST API for CI ([contract](docs/api/openapi.yaml)) | Bearer API key with read or full scope |
| `/api/auth` | better-auth: email and password, sessions | – |
| `/api/channels/confirm`, `/api/owners/confirm`, `/api/owners/stop` | Links in mails. GET shows a button, POST acts | One-time or signed token |
| `/health` | Liveness | – |

| Router | Handles |
|---|---|
| `listing`, `developerAccount`, `import` | Portfolio, targets, extensions, evidence, CSV import |
| `policy` | The rules in force |
| `register` | CSV and PDF export |
| `reminderPlan`, `channel` | Reminder stages, listing owners, notification channels |
| `apiKey`, `config`, `engagement`, `support` | API keys, time zone, preferences and account deletion, contact form |

Routers check the input and call a service with the caller's id. REST routes and jobs use the same services.

## Data

Every table that belongs to a person has `userId` with cascade delete. [docs/domain.md](docs/domain.md) describes the portfolio tables.

The schema also holds tables that this version does not use: `customer`, `subscription`, `order`, `webhook_event`, `plan_invitation`,
`baseline_verification`, `visitor_session`, `visitor_day` and `admin_audit_log`. They belong to an earlier version. They stay because the server applies
the schema at start, and dropping a table from it would delete the rows of an installation that has them.

Conventions: snake_case tables, camelCase columns, nanoid text ids, ISO text timestamps, calendar dates as `YYYY-MM-DD`.

## Main flows

**Status.** `computeTargetStatus` takes a target, its extensions, the rules and today's date in the account's time zone. Nothing is stored;
each read computes it again.

**Policy rules.** `apps/server/policy-rules.json` is the reviewed source. The server adds missing cycles at start. `make policy-rules-apply` writes
changes as new versions, so every old status and export can be traced to the rule it used. The public pages are built with a snapshot of the
table and ask the server for the current rules after they load.

**Reminders.** Every 15 minutes the job looks for targets that reached a stage, claims them in `reminder_log`, and sends one
message per destination. Unique keys and leases mean that a crash or a second process does not send twice.

**Outgoing requests.** Every address that a person enters goes through `apps/server/src/lib/ssrf.ts`: private and internal addresses are refused,
and the DNS answer is pinned to the connection. Channel secrets are sealed with AES-256-GCM under `ENCRYPTION_KEY`.

## Web app

- Public pages are rendered at build time in five languages. nginx picks the file by `?lng=`; there is no server rendering.
- Signed-in pages are a TanStack Router app behind one shell file with a Content-Security-Policy.
- Filters, sorting and tabs live in the URL. Server state lives in TanStack Query.
- The live guides point at real controls. The public guide shows the same steps with pictures from `make guide-shots`.
- Who runs the site comes from `VITE_*` build settings (`apps/web/src/lib/operator.ts`).

## Settings and delivery

One `.env` file, described in [.env.example](.env.example). `VITE_*` values are built into the web image.

`make start` builds and starts everything. `make deploy` updates a site behind nginx without downtime
([ops/nginx/README.md](ops/nginx/README.md)). [docs/self-hosting.md](docs/self-hosting.md) covers the rest, and
[docs/TESTING.md](docs/TESTING.md) the checks and their CI jobs.
