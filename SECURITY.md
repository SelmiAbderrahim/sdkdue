# Security

## Reporting a vulnerability

Please do not open a public issue.

1. Use [private vulnerability reporting](https://github.com/SelmiAbderrahim/sdkdue/security/advisories/new) on GitHub.
2. If you cannot, write to **security@sdkdue.com**.

Tell us what the problem is, how to reproduce it, which version or commit you used, and what an attacker gains. We confirm a report,
keep you informed, agree with you on when to publish, and name you in the advisory unless you prefer otherwise.

## Supported versions

SDKDue is before 1.0. No release is tagged yet, so fixes go into `master`. Once there are releases, the latest one gets them too; older versions get none.

## Scope

In scope: the code in this repository, its container images as built by `make build`, and the default settings.

- Access to another account's data, by any route
- Sign-in, session, API key and confirmation-link flaws
- Requests from the server to private or internal addresses
- Script injection in the app, mail, CSV or PDF exports
- Secrets in logs, responses or images

Out of scope:

- A site that somebody else runs. Tell its operator. If the cause is in our code, tell us too.
- Attacks that need access to the host, the database or `.env`
- Flooding a site with requests
- Flaws in a dependency that do not affect SDKDue

Please test on your own installation, never on accounts or sites of others.

## If you run SDKDue yourself

- Anyone who can reach the sign-up page can create an account. Restrict access at your proxy if the site is private.
- Serve it over HTTPS only. Do not publish the database port.
- Keep `.env` readable by you alone, out of Git and out of images. Keep a safe copy of `ENCRYPTION_KEY`.
- Set `TRUST_PROXY_HOPS` to the real number of proxies. Rate limits depend on it.
- Update soon after a release. [docs/self-hosting.md](docs/self-hosting.md) has the steps.
