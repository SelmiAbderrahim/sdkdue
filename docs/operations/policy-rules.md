# Keeping the policy rules current

Every status, reminder and export is computed from the rule table. The file
[`apps/server/policy-rules.json`](../../apps/server/policy-rules.json) is its reviewed source. If a rule is wrong, every
status is wrong, so check it against Google's pages on a fixed rhythm.

## Sources

- [Target API level requirements](https://developer.android.com/google/play/requirements/target-sdk)
- [Play Console Help: target API levels](https://support.google.com/googleplay/android-developer/answer/11926878)
- [Developer Program Policy: target API level](https://support.google.com/googleplay/android-developer/answer/16561298)

Read them signed out and in English: once a month, whenever Google announces a change, and every two weeks while a new
cycle is being rolled out.

## The file

One entry per cycle (year) and form factor.

| Field | Meaning |
|---|---|
| `cycle`, `formFactor` | What the rule is about |
| `state` | `published`, or `provisional` when Google announced a cycle without its levels or date |
| `newUpdateMinApi` | Lowest target API for new apps and updates |
| `existingMinApi` | Lowest target API that keeps an existing app visible to new users |
| `effectiveDate` | The date both levels apply from |
| `extensionUntil` | Last day of Google's extension window, or `null` |
| `sourceUrl` | The page you read |
| `checkedAt` | The day you read it |
| `note` | What a reader should know, such as pages that disagree. Or `null` |

Four rules:

1. Never guess. A `provisional` entry has `null` for every level and date. It changes no status.
2. Where the pages disagree, use the stricter reading and write the disagreement in `note`.
3. Keep the previous cycle while it still applies. The strictest published rule governs.
4. Never write a level or a date anywhere else. Pages, mail and reports read the table.

## Changing a rule

Edit the file, then:

```bash
make policy-rules-check    # checks the file, shows every change and how many targets change status; writes nothing
make policy-rules-apply    # applies it in one transaction; run twice, it changes nothing the second time
make rules-snapshot        # the copy that the public pages are built with
```

Commit the file and the snapshot together, then build or deploy again.

A change becomes a new version of the rule. Earlier versions stay in the table, and each status and export names the
version it used. A rule that you take out of the file is retired, not deleted. Nothing is sent when you apply; reminders
follow with the next run.

If you only checked the pages and nothing changed, set `checkedAt` to today and apply. The pages then show the new date.

Two effects to know:

- A new published rule starts the reminder stages that count back from its date. Stages already in the past are not sent.
- A shorter extension window does not rewrite approvals that people recorded. Those targets become `unverified`, with the
  reason, until someone corrects them.

## Installations that follow this repository

The server adds missing cycles when it starts and never overwrites a stored rule. When the file that came with an update
differs from your table, the server logs one line. Run the two commands above to see and take the changes.

Found a wrong rule? Open an issue with the policy-rule form.
