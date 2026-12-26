# Contributing

Thank you for helping. Bug reports, corrections of policy rules, translations and code are all welcome. Everyone here follows the
[code of conduct](CODE_OF_CONDUCT.md).

For a larger change, open an issue first, so that we agree on it before you do the work. Report vulnerabilities privately, as
[SECURITY.md](SECURITY.md) says.

## Setup

You need Git, `make` and Docker. Follow the [quick start](README.md#quick-start). Nothing is installed on your machine, and no check
needs a secret or a paid account.

Read [AGENTS.md](AGENTS.md) for the rules of the code and the document of the area that you change:
[domain](docs/domain.md), [backend](docs/backend.md) or [frontend](docs/frontend.md).

## Making a change

1. Create a branch from `master`.
2. Make the change with its tests and documents.
3. Run the checks that [docs/TESTING.md](docs/TESTING.md) names for it. Before you open a pull request, run at least:

   ```bash
   make typecheck lint eslint-check translations-check docs-check test
   ```

4. Open a pull request. Its title follows [Conventional Commits](https://www.conventionalcommits.org), because it becomes the commit on `master` and
   the line in the changelog: `fix(reminders): send the overdue reminder once`. Allowed types: `feat`, `fix`, `docs`, `refactor`, `perf`,
   `test`, `build`, `ci`, `chore`, `revert`. A `!` after the type marks a breaking change.

CI runs all checks, including the browser suites. A maintainer reviews every pull request. Small ones are reviewed faster.

By contributing you agree that your work is licensed under the [AGPL-3.0-or-later](LICENSE).

## Translations

The app speaks English, Arabic, French, German and Spanish. New text needs all five at once; `make translations-check` finds what is
missing. If you do not speak a language, say so in the pull request, and somebody else can look at it.

Texts are in `apps/web/public/locales/<language>/` for the web app and in `apps/server/src/lib/i18n.ts` for mail and exports.

## Correcting a policy rule

Every status depends on `apps/server/policy-rules.json`. If it disagrees with Google:

- Open a [policy rule correction](https://github.com/SelmiAbderrahim/sdkdue/issues/new?template=policy-rule.yml), or change the file and send a pull request.
- Link the page on `developer.android.com` or `support.google.com` that shows it. News sites and blogs do not count.
- Do not guess. A cycle without published levels stays `provisional`.

[docs/operations/policy-rules.md](docs/operations/policy-rules.md) explains the file.

## Dependencies and the database

- A new dependency needs a reason in the pull request. See [docs/dependency-policy.md](docs/dependency-policy.md).
- Change the schema only by adding to it, and run `make generate` for the migration file. Never edit an old migration or drop a table or
  column: the server applies the schema at start, and the rows of every installation would be lost.
