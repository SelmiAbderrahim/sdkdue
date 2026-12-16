# Helping the people who use your installation

## The contact form

The signed-in app has a **Contact support** form. It is offered only when both are set in `.env`:

| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` and `EMAIL_FROM` | Sends mail |
| `SUPPORT_INBOX_ADDRESS` | Receives the requests |

Each request is stored in the `support_request` table and mailed to that address. Answer from your own mailbox, to the
address of the account. There is no ticket thread in the app.

Never ask for a password or an API key.

## Common questions

| Question | Answer |
|---|---|
| "This status is wrong." | Ask for the package name and form factor. Each status names the rule version it came from. `unverified` means that the target API is unknown, or that an exemption or extension is claimed but not confirmed. `update_blocked` means that the app stays visible but its next update needs a higher target. |
| "Google says something else." | Read the sources again and follow [policy-rules.md](policy-rules.md). |
| "I got no reminder." | Open the listing's **Reminders** tab: it shows what was sent, skipped and failed. Reminders go out from 09:00 in the account's time zone, and only for the latest stage reached. Extra recipients and listing owners get nothing until they confirm their link. |
| "My channel fails." | Use **Test** on the channel. Addresses must be public and use https; private and internal ones are always refused. To replace a webhook secret, remove the channel and create it again. |
| "My CSV file is refused." | The preview names each line and its problem. An empty cell keeps the stored value. A file can claim an exemption or approval, but a person has to confirm it in the app. |
| "The API refuses my request." | The answer holds a code and a message. Writing needs a key with full access. See [the API description](../api/README.md). |
| "I cannot add a listing." | An account has a fixed maximum, archived listings included. Remove listings that are no longer needed. |
| "Delete my account." | **Preferences → Delete account** removes everything the account owns. It asks for the password. |

## Suspending an account

There is no administration page. Suspend an account in the database: the server then refuses its sign-in and its API keys.

```bash
make shell-postgres
```

```sql
UPDATE "user" SET banned = true, "bannedReason" = 'Why' WHERE email = 'person@example.com';
DELETE FROM "session" WHERE "userId" = (SELECT id FROM "user" WHERE email = 'person@example.com');
```

Set `banned` to `false` to lift it.
