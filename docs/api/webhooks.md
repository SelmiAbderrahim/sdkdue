# Webhook channel contract v1

A webhook channel receives a JSON `POST`. The signing secret is shown once, when
the channel is created. To replace it, remove the channel and create it again.

```json
{
  "version": 1,
  "id": "7a05d739-2ab9-41f7-9aa5-123456789abc",
  "event": "message",
  "timestamp": "2026-12-12T10:00:00.000Z",
  "subject": "SDKDue test message",
  "title": "Test message",
  "lines": ["This channel is set up."],
  "link": "https://sdkdue.example.com/dashboard/channels",
  "locale": "en"
}
```

`link` may be `null`. `lines` are plain text in the language named by `locale`.

Headers: `Content-Type: application/json`, `User-Agent: SDKDue`,
`X-SDKDue-Event`, `X-SDKDue-Delivery`, `Idempotency-Key`, `X-SDKDue-Timestamp`
and `X-SDKDue-Signature: sha256=<hex>`.

Verify the HMAC-SHA256 over the exact raw request bytes, using the secret string
as the key (do not hex-decode it), and compare in constant time. Then check that
the delivery id and timestamp headers match the signed body, reject old
timestamps, and remember accepted ids to reject replays.

Network failures, timeouts, HTTP 429 and 5xx are retried after 30 seconds,
2 minutes and 10 minutes with the same delivery id; other HTTP failures are
final. A test send makes one attempt. Retries live in memory and are lost on a
restart, so delivery is neither guaranteed nor exactly-once. Redirects are
refused.

## Reminder deliveries (`reminder.stages`, `reminder.sample`)

A reminder delivery carries the same envelope with `event` set to `reminder.stages`
(a sample: `reminder.sample`) and a `data` object: `link`, `ruleSet`
(`[{ cycle, version }]`) and `groups`, one per client, each with `listings`:

| Field | Meaning |
|---|---|
| `listingId`, `title`, `packageName`, `formFactor` | The listing and the form factor this line is about. |
| `targetSdk`, `requiredSdk`, `existingMinSdk` | Its target API, what the next upload needs, what keeps it visible (`null` when unknown). |
| `governingDate` | The date the line is about (`YYYY-MM-DD`). |
| `daysLeft` | Days from today to `governingDate`: positive before it, `0` on it, **negative after it**. |
| `stageDays` | The stage that triggered this line: days before the date, `0` on the date, **negative after it** (`-7` = the reminder 7 days after the date). `null` in a sample. |
| `kind` | `rule` (a published rule's date), `extension` (the end of a running approved extension) or `overdue` (a date that has passed while the listing stays overdue). |
| `owner`, `rule` | The listing's owner name and the rule (`cycle`, `version`) the line was computed from. |

After-date lines (`kind: "overdue"`, negative `stageDays` and `daysLeft`) are sent at the account's
interval while a listing stays overdue, for up to 365 days after its date. A receiver must accept negative
values.
