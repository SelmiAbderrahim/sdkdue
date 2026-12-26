# Testing

Every check is a `make` target and runs in Docker; nothing but Docker and `make` is needed on your machine. Checks that
start services use disposable Compose projects with their own databases and remove them afterwards, also after a failure.

No check needs a real secret or reaches a real provider. Mail, Slack, Discord, Telegram and webhooks are local sinks and
doubles.

## Which checks to run

| You changed | Run |
|---|---|
| Text in a locale file or the server dictionary | `make translations-check` |
| Server or database code | `make qa-server-check TESTS="src/services/reminders"` for the area, then `make test` |
| A web component | `make qa-web-test TESTS="portfolio"`, then `make lint` |
| The status engine or a contract | `make qa-db-test`, then `make test` |
| A public page, the prerender or nginx | `make seo-check qa-public-pages` |
| A signed-in page | `make qa-dashboard qa-responsive` |
| A control that a live guide points at | `make guide-check qa-guide` |
| A policy rule | `make policy-rules-check` |

A pull request needs all gates below. CI runs them for you.

## Gates

| Gate | What it proves |
|---|---|
| `make typecheck` | The three packages compile against each other, and every web unit and component test passes |
| `make lint` | No lint error or warning in any source file; the server, database and web checks of `typecheck` |
| `make eslint-check` | The lint rules against native selects, file inputs and dialogs hold, and still catch a planted fault |
| `make translations-check` | All five languages have the same keys, variables and plurals, no untranslated English and Latin digits |
| `make test` | The server and database tests against a real PostgreSQL: account isolation, public procedures, the status engine, policy rules, CSV import, limits, the REST API, reminders, the register, channels and outbound requests |
| `make build-checked` | Both images build, the web image only with passing checks and inside its size budget |
| `make seo-audit-test` | The SEO check itself finds what it is meant to find |
| `make seo-check` | Every public page in five languages, read without JavaScript: addresses, status codes, heads, language links, structured data, robots, sitemap, headers and icons |

## Browser checks

| Target | What it proves |
|---|---|
| `make qa-browser` | Sign-in, the app shell, account security and the REST API work end to end; axe finds no WCAG 2.1 A or AA problem; the app can be used with the keyboard |
| `make qa-public-pages` | Heads stay the same after JavaScript starts, languages redirect correctly, layouts do not shift, and no page contacts another host or stores a visitor id |
| `make qa-responsive` | Every signed-in page in five languages at five widths: no sideways scroll, no cut-off label, navigation in reach |
| `make qa-translations` | The same for the public and sign-in pages, with Arabic type and heading order |
| `make qa-journeys` | Eight journeys from start to end: first visit, account limits, portfolio work, reminders, register, pushes from CI, a changed policy rule, account settings. `make qa-journey-3` runs one |
| `make qa-dashboard` | Every dashboard page, empty and filled, light and dark, with real presses on every control. `QA_DASHBOARD_PART` picks from `matrix, cls, show-me, actions, audit, bugs, dialogs` |
| `make guide-check` | Each pictured guide step has its picture and its control is on screen |
| `make qa-guide` | Every live guide can be walked to its end; the card never covers what it points at |
| `make qa-reminders` | Three simulated stage days with a crashed worker and two runners: every destination gets each message once |
| `make register-pdf-check` | The register PDF in English and Arabic: pages, embedded fonts, headers and rows. Images go to `artifacts/` |
| `make qa-evidence-check` | The logs and pictures that the browser checks keep in `artifacts/qa/` hold no password, token or secret |

## Documents, secrets and dependencies

| Target | What it proves |
|---|---|
| `make docs-check` | Links, headings, `make` targets and paths in the Markdown files exist |
| `make secrets-check` | No secret is in a file that Git would publish |
| `make dependencies-check` | No high or critical advisory, and every license is listed in `THIRD_PARTY_NOTICES.md`. Needs the network |

## In CI

`.github/workflows/ci.yml` runs the same targets on every pull request and on `master`, without any secret.

| Job | Targets |
|---|---|
| `check` | `docs-check`, `translations-check`, `eslint-check`, `lint`, `typecheck` |
| `test` | `test`, `qa-db-test` |
| `build` | `build-checked` |
| `seo` | `seo-audit-test`, `seo-check` |
| `security` | `secrets-check`, `dependencies-check` |
| `browser` | One run each for `qa-browser`, `qa-responsive`, `qa-translations`, `qa-public-pages`, `qa-journeys`, `qa-dashboard`, `guide-check` with `qa-guide`, and `qa-reminders` with `register-pdf-check`. `qa-evidence-check` decides whether logs and pictures may be kept |
| `ci-ok` | Passes when all the others passed |

CodeQL, the dependency review and the check of the pull request title are workflows of their own.

## More targets

| Target | Use |
|---|---|
| `make qa-web-check TESTS="prerender seo"` | Web build, focused tests and typecheck |
| `make qa-web-typecheck` | Web typecheck on the current source |
| `make qa-public-shots`, `make qa-screens` | Screenshots of every page under `artifacts/` |
| `make guide-shots` | Take the pictures of the public guide again |
| `make seo-lab` | Loading and layout-shift measurements on a slow connection and CPU |
| `make seo-check-live` | The SEO gate, read-only, against a running site. Set `SEO_LIVE_URL` |

## Good to know

- The first build takes several minutes; later ones use the cache. Run one target at a time on a small machine.
- `QA_PREFIX` changes the name prefix of the disposable projects, so two checkouts can be tested side by side.
- The server tests create and use their own database, named after yours with `_test` at the end.
