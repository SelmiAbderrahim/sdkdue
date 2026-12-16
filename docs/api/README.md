# SDKDue Public REST API

The machine-readable contract is [`openapi.yaml`](./openapi.yaml) (OpenAPI 3.1).

- **Base URL:** `<deployment>/api/v1`, derived from `PUBLIC_WEB_URL`.
- **Format:** JSON. Successful responses are `{ "data": … }`; errors are
  `{ "error": { "code", "message" } }`, with `details` (`field`, `message`) when
  input was refused.

## Authentication

```
Authorization: Bearer sdk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Create keys in the dashboard under **API keys** (`/dashboard/api-keys`). The key
is shown once; SDKDue stores only its SHA-256 hash. Keys can be revoked at any
time, may carry an expiry date (strictly after today in UTC, ending at
23:59:59.999 UTC), and are **Read-only** or **Full access**.

## Endpoints

| Method | Path | Access | Response |
|---|---|---|---|
| `GET` | `/ping` | any key | `{ "data": { "ok": true } }` |
| `GET` | `/listings` | any key | Active listings with their statuses; `status`, `formFactor`, `client`, `developerAccountId`, `limit`, `offset` |
| `GET` | `/listings/{packageName}` | any key | One listing |
| `PUT` | `/listings/{packageName}/targets/{formFactor}` | Full access key | `{ created, changed, listing }` |
| `GET` | `/policy-rules` | any key | The current target-API rules |
| `GET` | `/register` | any key | The exception register; `status`, `formFactor`, `client`, `developerAccountId` |

```bash
curl "$SDKDUE_URL/api/v1/ping" -H "Authorization: Bearer $SDKDUE_API_KEY"
```

Record a release from a CI job. The request is idempotent: the same body twice
changes nothing. `title` is needed only the first time, to create the listing.

```bash
curl -X PUT "$SDKDUE_URL/api/v1/listings/com.example.app/targets/phone_tablet" \
  -H "Authorization: Bearer $SDKDUE_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"targetSdk\": $TARGET_SDK, \"versionCode\": $VERSION_CODE, \"title\": \"Example app\"}"
```

## Errors

| HTTP | `code` | When |
|---|---|---|
| 401 | `unauthorized` | Missing, malformed, invalid, expired or revoked key. Without a key the message says how to send one. |
| 403 | `forbidden` | A Read-only key was used to write. |
| 404 | `not_found` | No such listing in this account, or the address does not exist. |
| 409 | `limit_reached` | The account holds the most listings it may have, archived ones included. |
| 422 | `validation_error` | An unknown, missing or malformed value. Malformed JSON answers 400. |
| 429 | `rate_limited` | Per-key window exceeded, or too many refused keys from one client address. |
| 500 | `internal` | Unexpected failure; the message carries a support reference. |

Messages are localized from `Accept-Language` (en, ar, fr, de, es).

## Rate limiting

Per key, fixed window (`API_RATE_LIMIT_PER_MIN`, default 60 per minute).
Responses carry `X-RateLimit-Limit`, `X-RateLimit-Remaining` and
`X-RateLimit-Reset` (Unix seconds); a `429` adds `Retry-After`. The limiter is
in memory, so each server process counts separately.

## Webhook channels

The payload SDKDue posts to a webhook channel is described in
[`webhooks.md`](./webhooks.md).
