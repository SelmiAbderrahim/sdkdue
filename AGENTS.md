# Contributor guide for people and coding agents

SDKDue tracks Google Play's target API level deadlines for a portfolio of Android apps. React single-page app, Express server with
tRPC and a REST API, PostgreSQL. Everything runs in Docker.

## Where things are

```text
apps/web/       React app and prerendered public pages
apps/server/    tRPC (/api/trpc), REST (/api/v1), sign-in (/api/auth), jobs; policy-rules.json
packages/db/    schema, migrations, status engine, shared constants and input contracts
docker/         Dockerfiles and Compose files
scripts/        deployment, SEO check, translation check, size budget
tests/qa/       browser suites and their fixtures
docs/           domain, backend, frontend, testing, self-hosting, API
```

Read the document of the area before you change it: [domain](docs/domain.md), [backend](docs/backend.md),
[frontend](docs/frontend.md). [ARCHITECTURE.md](ARCHITECTURE.md) explains how the parts work together.

## Rules that are never broken

1. **Every row belongs to one account.** Every query filters by `userId`, through every join. `policy_rule` is the only shared table
   that people read. `policy.public.rules` is the only public procedure.
2. **Rules are data.** Never write one of Google's API levels or dates into code, copy or a document. They come from the rule table.
   Never guess an unannounced one.
3. **One status engine.** Only `packages/db/src/schema/deadline-status.ts` decides a status, and only `DeadlineStatus` draws it.
4. **Every input has a strict Zod schema.** No SQL strings, no `as any` on input.
5. **Secrets stay secret.** Sealed or hashed in the database, never logged, never returned again. No default for a missing secret.
6. **Five languages.** Text is added in en, ar, fr, de and es together, and layouts work from right to left.
7. **No request to another host from a page.** No analytics, no external fonts.
8. **Tables are kept.** Dropping a table or column from the schema deletes the data of every installation. Never edit an old migration.
9. **No new dependency without a reason**, and always an exact version.

## Working on it

```bash
cp .env.example .env      # then fill the three secrets, see README.md
make start                # build and start everything
make seed                 # a demo account with a portfolio, for local use
make help                 # every target
```

Run checks through `make`, not on your machine. [docs/TESTING.md](docs/TESTING.md) says which ones a change needs. A pull request needs:

```bash
make typecheck lint eslint-check translations-check test build-checked
```

Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org). See
[CONTRIBUTING.md](CONTRIBUTING.md).
