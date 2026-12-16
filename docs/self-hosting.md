# Running your own SDKDue

The [quick start](../README.md#quick-start) gives you a site on your own machine. This guide makes it one that others can reach.

## Before you start

- **Anyone who can open the sign-up page can create an account.** There is no setting to close it and no admin panel to remove an
  account. If the site is for you or your company only, restrict access at your reverse proxy, for example to a VPN, an
  address range or a login of the proxy.
- The ports of the app listen on `127.0.0.1` only. A reverse proxy with TLS has to stand in front.
- Do not run `make seed` on a public site. It refuses, because the demo password is in this repository.

## 1. Settings

```bash
make setup
```

This creates `.env` with new secrets. Then set at least:

| Variable | Value |
|---|---|
| `PUBLIC_WEB_URL` | The address of the site, such as `https://sdkdue.example.org` |
| `TRUST_PROXY_HOPS` | `2` with one reverse proxy in front: your proxy and the web container. Add one for each further proxy, such as a CDN |
| `VITE_OPERATOR_NAME`, `VITE_OPERATOR_ADDRESS`, `VITE_OPERATOR_COUNTRY` | Who runs the site, for the Terms and the Privacy Policy |
| `VITE_SUPPORT_EMAIL` | Where people can reach you |
| `VITE_HOSTING_PROVIDER`, `VITE_HOSTING_COUNTRY` | The company that hosts the server |

Until your details are set, the legal pages say that they are missing. The texts are a starting point: read them and decide whether they suit
your site and your law.

If you change the code and others use your site, the AGPL asks you to offer them your source. Set `VITE_SOURCE_REPOSITORY_URL` and the footer
and the Help page link to it.

`VITE_*` values and `PUBLIC_WEB_URL` are built into the web image, so run `make start` again after a change.

## 2. Start

```bash
make start
```

The command returns when the server answers. `make logs` shows what happens meanwhile.

## 3. Reverse proxy

Send the whole site to `127.0.0.1:3620`. The web container passes `/api` on to the server. Your proxy must set `X-Forwarded-For` and
`X-Forwarded-Proto`, and keep the `Host` header. Caddy does this without further settings:

```text
sdkdue.example.org {
	reverse_proxy 127.0.0.1:3620
}
```

[ops/nginx](../ops/nginx/README.md) holds an nginx example with certificate, redirects and updates without downtime.

`TRUST_PROXY_HOPS` decides which address the rate limits see. Too low, and all visitors count as one. Too high, and a visitor can
invent an address.

## 4. Email

SDKDue sends mail through [Resend](https://resend.com). Verify your domain there, then set:

| Variable | Value |
|---|---|
| `RESEND_API_KEY` | A key that may send |
| `EMAIL_FROM` | A sender on that domain, such as `SDKDue <noreply@example.org>` |
| `SUPPORT_INBOX_ADDRESS` | Optional. Turns on the contact form inside the app |

Without both of the first two, nothing is sent, and the server says so in its log when it starts. People can still sign up. A forgotten
password cannot be reset, and reminders go only to Slack, Discord, Telegram and webhooks.

Restart after a change: `make start`.

## Backup

Two things are worth a backup: the database and `.env`.

```bash
docker compose -f docker/docker-compose.yml --env-file .env exec -T postgres \
  sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > sdkdue.dump
```

**Keep `ENCRYPTION_KEY` with the backup, in a safe place.** It encrypts the webhook addresses, bot tokens and signing secrets of
notification channels. If it is lost, these cannot be read again and everyone has to set up their channels anew. The rest of the
data is not affected.

### Restore

This replaces the whole database.

```bash
compose="docker compose -f docker/docker-compose.yml --env-file .env"
$compose up -d --wait postgres
$compose stop server
$compose exec -T postgres sh -c 'dropdb --force --if-exists -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
$compose exec -T postgres sh -c 'pg_restore --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sdkdue.dump
make start
```

On a new machine, put the old `.env` in place first.

## Updates

1. **Make a backup.** At every start the server changes the database to match the schema of its version, with
   `drizzle-kit push --force`. It does not ask: when a version removes or narrows a column or table, the data in it is gone. Releases do
   not remove tables on purpose, but your own changes to the schema can.
2. Read the [changelog](../CHANGELOG.md) and compare `.env.example` with your `.env`.
3. Get the new version, for example with `git pull`.
4. Run `make start`. The site is away for a short time while containers are replaced. `make deploy` avoids that behind nginx; see
   [ops/nginx](../ops/nginx/README.md).

To go back, check out the old version, restore the backup and start. An old version must not run on a newer database.

## New policy rules

When Google announces a new cycle or changes a date, the rules come with an update of this repository:

```bash
git pull
make start
make policy-rules-check     # shows what would change, writes nothing
make policy-rules-apply
```

A new cycle is added when the server starts. A change to an existing rule needs `make policy-rules-apply`, and the log says
so when the file and the table differ. [operations/policy-rules.md](operations/policy-rules.md) explains how to check and change a
rule yourself.

## Helping people, suspending accounts

[operations/support.md](operations/support.md) covers common questions and how to suspend an account in the database.

## A second installation on the same machine

The defaults are made for one. Give a second checkout its own names and ports in `.env`:

```bash
COMPOSE_PROJECT_NAME=sdkdue-two
SDKDUE_CONTAINER_PREFIX=sdkdue-two
SDKDUE_SERVER_IMAGE=sdkdue-two-server
SDKDUE_WEB_IMAGE=sdkdue-two-web
WEB_PORT=3720
SERVER_PORT=4720
```

Set `PUBLIC_WEB_URL` to the new port as well. `make deploy` supports only the default names.

## Removing it

`make stop` keeps the data. To delete the database as well, for good:

```bash
docker compose -f docker/docker-compose.yml --env-file .env down --volumes
```
