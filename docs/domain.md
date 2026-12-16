# Domain rules

How listings, statuses, policy rules, reminders and the register work, and what a change must keep true.
[ARCHITECTURE.md](../ARCHITECTURE.md) describes the system around them.

## Data model

| Table | Holds |
|---|---|
| `play_listing` | One Google Play app. `packageName` is unique per account. Client, owner name and owner email are text, never users. `archivedAt` set means kept, but out of reminders and the register. |
| `listing_target` | One form factor of a listing: target SDK (`null` = unknown), version, bundle date, and where the value came from (`manual`, `csv`, `api`). |
| `listing_extension` | Extension requests and approvals per target. They match rules **by cycle**, so a new rule version never cancels one. |
| `listing_evidence` | Links (https only) and notes. Never files. |
| `listing_event` | The history. Every write of a listing, target, extension or evidence writes its event in the same transaction, with only the changed fields. No change, no event. |
| `policy_rule` | Google's requirements, versioned. The only table that all accounts share. |
| `reminder_plan`, `reminder_log`, `owner_email` | Stages, what was sent, and confirmed listing owners. |
| `register_export` | One row per export: format, row count, rule version. Filter text is not stored. |

Closed lists and limits are in `packages/db/src/schema/listing-constants.ts`, input contracts in
`validation-listing.ts`, `validation-policy.ts` and `validation-channel.ts`.

- A status is never stored. It depends on today's date and the rule set, so it is computed on every read.
- An exemption and an approved extension are the customer's **claims**. A claim counts only after a person confirmed
  it; changing the claim drops the confirmation. CSV files and the API can claim, never confirm.
- There is no Google credential and no Play Developer API call. Data comes from forms, CSV files and `/api/v1`.

### Writes

- Every portfolio write runs in `accountWrite` (`apps/server/src/services/listings/account.ts`): one transaction that
  first locks the account's row. Writes of one account follow each other, so limits are exact. No network call inside it.
- The only limits are the per-account caps in `apps/server/src/lib/account-caps.ts`. Archived listings count.
- CSV import has two steps. `import.preview` writes nothing. `import.applyPreview` plans again under the lock and writes
  only if the result equals the signed preview; otherwise it answers CONFLICT. An empty cell keeps the stored value, a
  row is applied completely or not at all, and rows over the cap are skipped and named.
- `PUT /api/v1/listings/:packageName/targets/:formFactor` is idempotent: the same body twice changes nothing.

## Deadline statuses

`computeTargetStatus` and `computeListingStatus` in `@sdkdue/db/deadline-status`
(`packages/db/src/schema/deadline-status.ts`) are the only code that decides a status. They read no database and no clock:
`today` is an argument, the calendar date in the account's time zone. Never derive a status again in SQL, in a component
or in a second helper.

Per target, the first match wins:

| Status | When |
|---|---|
| `exempt` | The listing is marked exempt and the exemption is confirmed. |
| `unverified` | The target SDK is unknown, a claim is not confirmed, an approval ends outside the rule's window, or there is no published rule. |
| `overdue` | Below `existingMinApi` of a rule in force, and no approved extension is running. |
| `extended` | As `overdue`, with a confirmed approval that runs past today. |
| `update_blocked` | Meets `existingMinApi` but not `newUpdateMinApi` of a rule in force: the app stays visible, the next upload is rejected. |
| `due` | A published rule with a date ahead is not met. |
| `compliant` | Every published rule is met. |

- A date is ahead while `today < date`. On the effective date the rule is in force; on an extension's end date the
  extension is over.
- When several rules are broken, the strictest governs; a tie goes to the earliest date.
- A requested or refused extension changes nothing. Only an unconfirmed approval makes a target `unverified`.
- An `unverified` target with a known level also carries its `underlying` status. Headlines, counts, filters, the register
  and reminders read it, so a claim never hides a real deadline.
- A listing's headline is its worst target, by `LISTING_STATUS_ORDER`.
- Every result names its rule (id, version, cycle) or the reason `no_rule`.

`DeadlineStatus` (`apps/web/src/components/portfolio/deadline-status.tsx`) is the only component that draws a status: icon,
word and colour together, so no two statuses differ by colour alone. One word per status everywhere:
`common:deadlineStatus.*` on the web, `status.*` on the server. Sentences come from `useDeadlineText`
(`apps/web/src/lib/portfolio/deadline-text.ts`).

A change of a status, reason or order is a product change: engine tests, reminder planner tests, all five languages and
this document change together.

## Policy rules

- Every API level and date comes from `policy_rule`. Never type one into code, a translation, a document or a test of
  product copy. Copy interpolates the rule's fields.
- `apps/server/policy-rules.json` is the reviewed source: every rule with its source URL, the date it was checked and a
  note. `make policy-rules-check` and `make policy-rules-apply` bring the table level with it. See
  [operations/policy-rules.md](operations/policy-rules.md).
- The server adds missing cycles when it starts, never overwrites a stored rule, and logs one line when file and table
  differ. No user-facing procedure writes the table.
- A row is one immutable version of (cycle, form factor). An edit inserts the next version and retires the previous one;
  a rule that leaves the file gets a closing `retired` version. Rows are never deleted.
- Because an edit creates a new id, anything tied to a rule matches by cycle (and date), never by id alone.
- **No invented dates.** A cycle that Google has not published is `provisional`, with empty levels and dates. A
  provisional rule never makes a target `overdue`, `extended` or `update_blocked`; it only feeds the "next cycle" line.
- Where Google's pages disagree, the rule takes the stricter reading and its `note` says so.
- An approved extension must end inside the window of its cycle (`extensionWindow`). A stored one outside it is shown as
  a problem and never rewritten.
- Every place that states a rule shows its source and check date, or names the rule version.
- `policy.public.rules` returns published and provisional rules without id, version or author. The public pages embed a
  snapshot (`make rules-snapshot`) and refresh it from the server after load.

## Reminders

Code: `apps/server/src/services/reminders/`. The planner (`planner.ts`) is pure; the job (`run.ts`) passes it the time.

- A target has a governing date when a published rule ahead is not met, or when a confirmed extension still runs. Exempt
  targets, unknown levels and provisional rules have none.
- The account's stages are days before that date, plus the date itself. A stage is reached at 09:00 in the account's
  time zone. Only the latest reached stage is sent; a missed one is recorded as skipped, never sent late.
- While a listing stays overdue, one reminder follows per interval, for at most a year.
- One run sends **one message per destination**, with every target that reached a stage, grouped by client. Destinations
  are the account address, each enabled channel and each confirmed listing owner. An owner sees only their own listings.
- Nothing is sent twice. The job claims rows in `reminder_log` before it sends; unique keys on (target, cycle, date,
  stage, channel) settle a race, and a claim has a lease, so a crashed run is retried. Failed sends are retried three
  times with growing pauses.
- Nobody but the account address receives anything before they confirmed. Confirmation links hold 32 random bytes, are
  stored as a SHA-256 hash, expire after seven days and work once. Opening the link changes nothing; pressing the button
  does. Every owner message carries a stop link.
- Links come from `PUBLIC_WEB_URL` only. Messages are in the account's language.
- The webhook body and signature are in [api/webhooks.md](api/webhooks.md).

## Exception register

- `buildRegister` (`apps/server/src/services/listings/register.ts`) is the only code that decides which rows the register
  has. CSV, PDF and `GET /api/v1/register` read it, so they never disagree.
- Rows are the targets that are not compliant, and listings without a target. Compliant targets are only counted.
- `registerDocument` (`apps/server/src/services/register/table.ts`) turns the rows into one translated document: title,
  header with the rule set and its check date, 13 columns, summary, and a footer that names the fields that rely on the
  customer's confirmation. The CSV and PDF renderers print that document and decide nothing.
- CSV is UTF-8 with BOM, CRLF and RFC 4180 quoting. A cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage
  return gets a leading apostrophe, because titles, notes and links are customer text. Every cell goes through `csvCell`.
- The PDF is drawn with pdfkit and embeds its own fonts from `apps/server/assets/fonts/`. Arabic is shaped and laid out
  right to left (`pdf-text.ts`). A missing font is an error, never a fallback.

## Checks

`make qa-db-test TESTS=deadline-status`, `make qa-server-check TESTS="src/services/listings src/services/reminders
src/services/policy src/services/register"`, `make qa-reminders` and `make register-pdf-check`.
[TESTING.md](TESTING.md) lists every gate.
