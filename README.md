<p align="center"><img src="apps/web/public/logo.svg" alt="" width="72" height="72"></p>

<h1 align="center">SDKDue</h1>

<p align="center">Google Play target API level deadlines for a whole portfolio of Android apps.</p>

<p align="center">
  <a href="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/ci.yml"><img src="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/codeql.yml"><img src="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/codeql.yml/badge.svg" alt="CodeQL"></a>
  <a href="https://github.com/SelmiAbderrahim/sdkdue/releases"><img src="https://img.shields.io/github/v/release/SelmiAbderrahim/sdkdue" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs welcome"></a>
</p>

<p align="center"><a href="https://sdkdue.com">sdkdue.com</a></p>

![The portfolio: each app with its form factors, status and next deadline](docs/assets/portfolio.png)

> **Status:** in active development, before 1.0. Minor versions can contain breaking changes.

## Features

- A status for every app and form factor (phone, Wear OS, Android TV, Android Automotive, Android XR), computed from a versioned table of
  Google's published rules. Each status names the rule and its source.
- Extensions, exemptions, upgrade evidence and a history for each app.
- Entry by form, by CSV import, or from a CI pipeline through a REST API.
- Reminders before each date by email, Slack, Discord, Telegram or signed webhook.
- An exception register for clients as CSV or PDF.
- English, Arabic, French, German and Spanish.

What it does not do: it does not connect to Google Play, it has no teams, and it has no admin panel. Sending email needs a
[Resend](https://resend.com) key; without one everything else works.

**Privacy:** no analytics, no tracking, and no request from the browser to a third party.

## Tech stack

- **Web:** React, Vite, TanStack Router and Query, Tailwind CSS
- **Server:** Node.js, Express, tRPC, better-auth
- **Database:** PostgreSQL with Drizzle ORM
- **Runs in:** Docker Compose

## Quick start

You need Git, `make`, and Docker 25 or later with Compose 2.24 or later.

```bash
git clone https://github.com/SelmiAbderrahim/sdkdue.git
cd sdkdue
make setup    # creates .env with new random secrets
make start    # builds and starts everything; the first build takes several minutes
make seed     # adds a demo account with sample apps
```

Open <http://localhost:3620> and sign in with `demo@example.com` and `sdkdue-demo-1234`, or create your own account.

`make stop` stops it and keeps the data. `make help` lists every command.

## Configuration

`make setup` fills the three required values in `.env`:

| Variable | Purpose |
|---|---|
| `POSTGRES_PASSWORD` | Password of the database |
| `ENCRYPTION_KEY` | Encrypts the secrets of notification channels. Keep a copy of it |
| `BETTER_AUTH_SECRET` | Signs sessions |

[.env.example](.env.example) describes every other setting. To run a site that others can reach, follow
[docs/self-hosting.md](docs/self-hosting.md).

## Development

Everything runs in Docker, so nothing else is installed on your machine.

```bash
make start                                # build and run your changes
make qa-web-test TESTS="portfolio"        # focused web tests
make qa-server-check TESTS="src/services" # focused server tests and types
make lint translations-check              # lint, types and the five languages
make test                                 # every unit and integration test
```

## Documentation

| | |
|---|---|
| [Self-hosting](docs/self-hosting.md) | A public site: proxy, mail, backup, updates |
| [REST API](docs/api/README.md) and [webhooks](docs/api/webhooks.md) | Push targets from CI, receive reminders |
| [Policy rules](docs/operations/policy-rules.md) | How the rules are checked and updated |
| [Architecture](ARCHITECTURE.md) | How the parts work together |
| [Testing](docs/TESTING.md) | Every check and when to run it |

## Contributing, help and security

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). For questions see [SUPPORT.md](SUPPORT.md). Report a vulnerability
privately as [SECURITY.md](SECURITY.md) describes.

## License

[AGPL-3.0-or-later](LICENSE). If you change SDKDue and let others use it over a network, you must offer them your source code.
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists the fonts and code of others.

SDKDue is not affiliated with, endorsed by or sponsored by Google. Google Play and Android are trademarks of Google LLC.
