<p align="center"><img src="apps/web/public/logo.svg" alt="SDKDue logo" width="72" height="72"></p>

<h1 align="center">SDKDue</h1>

<h3 align="center">Open-source Google Play target API deadline tracker</h3>

<p align="center">
  See which Android apps in your portfolio are blocked from updating, hidden from new users or still unknown,<br>
  for every client, owner and form factor, in one place.
</p>

<p align="center">
  <a href="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/ci.yml?query=branch%3Amaster"><img src="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI status"></a>
  <a href="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/codeql.yml?query=branch%3Amaster"><img src="https://github.com/SelmiAbderrahim/sdkdue/actions/workflows/codeql.yml/badge.svg?branch=master" alt="CodeQL status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue" alt="License: AGPL-3.0-or-later"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="Pull requests welcome"></a>
</p>

<p align="center">
  <a href="https://sdkdue.com/deadline-check"><b>Try the free deadline checker</b></a>
  &nbsp;·&nbsp;
  <a href="#quick-start"><b>Self-host with Docker</b></a>
  &nbsp;·&nbsp;
  <a href="#cloud-or-self-hosted">Prefer it hosted?</a>
</p>

![A portfolio of 15 fictional apps, sorted by urgency, with status, client, form factor, target API, deadline and owner](docs/assets/portfolio.png)

> **Status:** in active development, before 1.0. No release is tagged yet; you install from `master`, and updates can contain breaking
> changes. The [changelog](CHANGELOG.md) lists what is there.

## The problem

Google Play raises its target API level requirements in yearly cycles. For one app that is a calendar entry. Now take an agency with 15
listings: phone apps, watch companions, TV and car builds, three clients, six owners, and some apps that a former agency built. Each form
factor has its own levels, and missing one of them has different consequences.

The screenshots show that agency, with fictional data from [docs/examples/portfolio.csv](docs/examples/portfolio.csv). SDKDue keeps
apart three situations that a spreadsheet tends to mix up:

| Status | What it means | What to do |
|---|---|---|
| **Update blocked** | The app stays visible to new users, but Google Play rejects an update that keeps this target. | Raise the target before the next release. |
| **Overdue** | Availability is restricted: the app is hidden from new users on newer Android versions. Updates below the required level are rejected too. | Ship an update with a higher target. |
| **Unverified** | The target is unknown, or a claim such as an extension is not confirmed. SDKDue does not guess. | Find the value, or confirm the claim. |

The others are **Due** (a published date is ahead), **Extended**, **Exempt** and **Compliant**, which here means only that the published
target API rules are met. [docs/domain.md](docs/domain.md#deadline-statuses) defines each one.

### The report for your client

The exception register lists only what needs attention, as PDF or CSV. This is a real export of the portfolio above, with numbers added:

![Exception register PDF with ten exceptions and seven numbered notes](docs/assets/exception-register.png)

1. The rule version behind every row, and the day it was last checked against Google's pages.
2. Overdue: below the level that keeps an existing app visible to new users.
3. Update blocked: the same app has a phone row and a car row, each measured against its own rule.
4. Unverified: nobody has entered the target yet, so there is no date and no guess.
5. An extension that was only requested changes nothing. The app stays overdue.
6. The latest evidence, here a link to the pull request that raises the target.
7. The report says that its data is what you entered and confirmed.

## Features

- **Three ways in.** A form, a CSV import with a preview before anything is written, or a REST API for your release pipeline.
- **Rules with sources.** Statuses come from a [versioned rule table](docs/operations/policy-rules.md), where each rule links Google's page
  and the day it was checked. Cycles that Google has not published stay empty.
- **Five form factors.** Phones and tablets, Wear OS, Android TV, Android Automotive OS and Android XR.
- **Extensions, exemptions and evidence.** Claims count only after a person confirms them, and each listing keeps a history.
- **Staged reminders.** Before the date, on the date and while an app stays overdue, by email, Slack, Discord, Telegram or
  [signed webhook](docs/api/webhooks.md).
- **Five languages.** English, Arabic, French, German and Spanish, with a full right-to-left layout.

<details>
<summary>The same portfolio in Arabic, from right to left</summary>

![The portfolio page in Arabic with a mirrored layout](docs/assets/portfolio-ar.png)

</details>

### What it does not do

- It does not connect to Google Play or read your Play Console. You enter, import or push the data.
- It tracks target API levels only, not other Google Play policies, and it cannot say whether Google will accept an update.
- It has no teams or shared accounts, and no admin panel.

**Privacy:** this repository contains no analytics and no tracking, and its pages make no request to a third party.

## Quick start

You need Git, `make`, and Docker 25 or later with Compose 2.24 or later.

```bash
git clone https://github.com/SelmiAbderrahim/sdkdue.git
cd sdkdue
make setup    # creates .env with new random secrets
make start    # builds and starts everything; the first build takes several minutes
```

Open <http://localhost:3620> and create an account. No email service is needed.

To look around with sample apps first, add the demo account:

```bash
make seed     # local demo only
```

Then sign in with `demo@example.com` and `sdkdue-demo-1234`.

> [!WARNING]
> `make seed` is for your own machine. Its password is public, so never run it on a site that others can reach.
>
> Sign-up is open to everyone who can open the site, and there is no admin panel. Before you put SDKDue on a public address, restrict
> access at your reverse proxy, as [docs/self-hosting.md](docs/self-hosting.md) explains.

`make stop` stops it and keeps the data. `make help` lists every command.

## Example workflow

**1. Import a portfolio.** Open **Import CSV**, choose [docs/examples/portfolio.csv](docs/examples/portfolio.csv), select **Preview**, then
apply. One row is one form factor of one app, and an empty `target_sdk` means unknown:

```csv
package_name,title,client,owner,owner_email,form_factor,target_sdk,version_code
com.example.tidewatch,Tide Watch,Harbor Group,Sam Example,sam@example.com,phone_tablet,36,2100
com.example.tidewatch,Tide Watch,Harbor Group,Sam Example,sam@example.com,wear_os,34,2101
com.example.museumtv,Museum TV,City Services,Robin Example,robin@example.com,android_tv,,
```

**2. Read the statuses.** The portfolio opens with the most urgent apps on top. Filter by client, form factor or status.

**3. Export the exceptions.** **Export register** writes the current view as PDF or CSV.

**4. Keep it current from CI.** Create a **Full access** key under **API keys** and store it as a secret of your build system. Run this step
only after the production release succeeded, with the values of the bundle you released:

```yaml
- name: Record the release in SDKDue
  if: ${{ success() }}
  env:
    SDKDUE_URL: https://sdkdue.example.org
    SDKDUE_API_KEY: ${{ secrets.SDKDUE_API_KEY }}
    PACKAGE_NAME: com.example.tidewatch
    FORM_FACTOR: phone_tablet
    TARGET_SDK: ${{ steps.release.outputs.target_sdk }}      # set by your own release step
    VERSION_CODE: ${{ steps.release.outputs.version_code }}
  run: |
    curl --fail-with-body -X PUT "$SDKDUE_URL/api/v1/listings/$PACKAGE_NAME/targets/$FORM_FACTOR" \
      -H "Authorization: Bearer $SDKDUE_API_KEY" \
      -H "Content-Type: application/json" \
      -d "{\"targetSdk\": $TARGET_SDK, \"versionCode\": $VERSION_CODE}"
```

The request is idempotent, so a repeated job changes nothing. A Read-only key is enough for reading, for example the register as JSON. See the
[REST API](docs/api/README.md), its [OpenAPI contract](docs/api/openapi.yaml) and the [webhooks](docs/api/webhooks.md).

## Cloud or self-hosted

Self-hosting is not a trial: nothing in this repository is locked behind a plan. The hosted service at
[sdkdue.com](https://sdkdue.com) is for those who would rather not run a server.

| | Self-hosted | Cloud Free | Cloud Portfolio |
|---|---|---|---|
| Price | No license fee; you pay for your server | $0 | $99 per month or $990 per year |
| Listings | 500 per account, a technical limit | 3 | 50 |
| CSV import | Yes | Yes, within 3 listings | Yes |
| Exception register | CSV and PDF | CSV | CSV and PDF |
| REST API | Yes | No | Yes |
| Reminders | Email with your own [Resend](https://resend.com) key, Slack, Discord, Telegram, webhooks | Email to your account address | Email, Slack, Discord, Telegram, webhooks |
| Server, app updates, rule updates | You | Managed | Managed |
| Payment and analytics code | None | Part of the hosted service | Part of the hosted service |

The self-hosted edition has no teams and no admin panel, and its backups are up to you. Prices and plan limits can change; [sdkdue.com/pricing](https://sdkdue.com/pricing) is authoritative. The
[deadline checker](https://sdkdue.com/deadline-check) is free and needs no account.

## Configuration

`make setup` fills the three required values in `.env`:

| Variable | Purpose |
|---|---|
| `POSTGRES_PASSWORD` | Password of the database |
| `ENCRYPTION_KEY` | Encrypts the secrets of notification channels. Keep a copy of it |
| `BETTER_AUTH_SECRET` | Signs sessions |

[.env.example](.env.example) describes every other setting. To run a site that others can reach, follow
[docs/self-hosting.md](docs/self-hosting.md).

## Tech stack

React, Vite, TanStack Router and Query and Tailwind CSS on the web; Node.js, Express, tRPC and better-auth on the server; PostgreSQL with
Drizzle ORM; Docker Compose around it. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the parts work together.

## Development

Everything runs in Docker, so nothing else is installed on your machine.

```bash
make start                                # build and run your changes
make qa-web-test TESTS="portfolio"        # focused web tests
make qa-server-check TESTS="src/services" # focused server tests and types
make lint translations-check              # lint, types and the five languages
make test                                 # every unit and integration test
make docs-check                           # links, headings and commands in the documents
```

## Documentation

| | |
|---|---|
| [Self-hosting](docs/self-hosting.md) | A public site: proxy, mail, backup, updates |
| [REST API](docs/api/README.md) and [webhooks](docs/api/webhooks.md) | Push targets from CI, receive reminders |
| [Policy rules](docs/operations/policy-rules.md) | How the rules are checked and updated |
| [Architecture](ARCHITECTURE.md) | How the parts work together |
| [Domain rules](docs/domain.md) | How statuses, reminders and the register are decided |
| [Testing](docs/TESTING.md) | Every check and when to run it |

## Contributing, help and security

If SDKDue is useful to you, a star helps others find it. Contributions are welcome, and correcting a policy rule is a good first one:
see [CONTRIBUTING.md](CONTRIBUTING.md). For questions see [SUPPORT.md](SUPPORT.md). Report a vulnerability privately as
[SECURITY.md](SECURITY.md) describes.

## License

[AGPL-3.0-or-later](LICENSE). If you change SDKDue and let others use it over a network, you must offer them your source code.
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists the fonts and code of others.

SDKDue is an independent project. It is not affiliated with, endorsed by or sponsored by Google. Google Play and Android are trademarks of
Google LLC.
