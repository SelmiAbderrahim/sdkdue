# Dependencies

- Direct dependencies that are added or raised get an exact version. `pnpm-lock.yaml` fixes everything else, and the images install
  with `--frozen-lockfile`.
- `pnpm audit --prod --audit-level=high` must be clean. CI runs it.
- A fix for a package that we do not use directly goes into `pnpm.overrides` in `package.json`. Remove an override once the parent package
  asks for a fixed version itself.
- `better-auth` and `drizzle-orm` guard accounts and data. Raise them alone, read their release notes, run `make test` and
  `make generate`. The second must report that there is nothing to migrate.

## The patch

`patches/drizzle-kit@*.patch` changes how `drizzle-kit push` reads unique constraints from the database. Without it, push sees
`NULLS NOT DISTINCT` constraints and their column order wrongly, wants to add them again at every start, and waits for an answer that
nobody can give. `apps/server/src/schema-push.test.ts` fails when the patch is missing. When you raise `drizzle-kit`, carry the patch over or
drop it if the test passes without it.

## Open advisories

None is high or critical. The moderate ones that remain, and why:

| Advisory | Package | Why it stays |
|---|---|---|
| GHSA-6jcc-5g8w-32mx | `i18next` 23 | The fix needs four major versions. It is about merging translation files that an attacker wrote; the app loads only its own. |
| GHSA-67mh-4wv8-2f99 | `esbuild` 0.18, inside `drizzle-kit` | About esbuild's development server, which is never started. |
| GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | `minimatch`, inside the linter's parser and the test containers library | Only reads our own patterns, during development. |
| GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g | `glob`, inside the test containers library | Same. |
