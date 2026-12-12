# Security policy

OwnHealth stores health data, so security reports are welcome and taken seriously. It is
a one-person project with no releases yet: please read the limits below before you
report.

## Reporting a vulnerability

Report privately through GitHub's private vulnerability reporting: open the
repository's **Security** tab and choose **Report a vulnerability**
([direct link](https://github.com/fl0-at/own-health/security/advisories/new)). The report
is visible only to you and the maintainer.

Please do not open a public issue, pull request or discussion for a vulnerability, and do
not include real health data in a report.

A useful report says:

- what an attacker can do, and from where (same machine, local network, a signed-in
  browser, the host);
- the commit or `milestone-*` tag you tested, and your deployment (the provided Compose
  setup or something else);
- steps to reproduce, ideally against a throwaway database.

## Scope

In scope:

- the self-hosted web application: the UI, the `/api/v1` API, authentication and
  sessions, and the admin CLI (`apps/web`);
- the shared packages it uses (`packages/*`), including the database schema, migrations
  and role privileges;
- the Docker Compose deployment in `infra/` with its documented configuration: the Caddy
  proxy, the PostgreSQL setup, the backup and restore tooling, and the operator guides in
  `docs/operations/`;
- the repository's CI workflow, where it could leak secrets or let untrusted code run with
  write access.

Out of scope:

- deployments that diverge from the documented setup, for example a port published beyond
  `127.0.0.1` without the measures the threat model requires;
- the Android app, synchronisation, reports and exports, which are not implemented;
- vulnerabilities in dependencies that do not affect OwnHealth as configured here (report
  those upstream);
- denial of service that needs access the operator already trusts.

## What the project does not promise

OwnHealth is a diary, not a hardened public service. The
[threat model](docs/threat-model.md) lists the residual risks it accepts; reports that
restate them are not vulnerabilities, although new ways to exploit them are welcome. In
short:

- It is **not end-to-end encrypted**. Whoever administers the server or host, or obtains
  an unencrypted database copy, can read everything.
- Authentication is **password-only**. There is no MFA or passkey support, which is why
  the default deployment listens only on `127.0.0.1`. It is not meant for exposure to the
  internet or to networks you do not control.
- Session tokens are stored unhashed in the database; a database or backup leak combined
  with the auth secret allows session forgery.
- Login rate limiting is in memory and may apply to all clients together behind Docker, so
  anyone who can reach the login page can slow down the owner's sign-in.
- Secrets are passed as environment variables, visible to host administrators.
- There is no audit trail of who signed in.
- Backup scheduling, off-host copies and retention are the operator's responsibility.

## What to expect

This project is maintained by one person in their spare time. Realistically:

- **Acknowledgement:** within 14 days, usually sooner.
- **Assessment:** an initial verdict (accepted, needs more information, or not a
  vulnerability) within 30 days of the acknowledgement.
- **Fix:** as soon as practical, depending on severity and effort. There is no guaranteed
  deadline, and there is no bug bounty.

Only the latest commit on `main` is supported; fixes are not backported to earlier
`milestone-*` tags. Once a fix is merged, a GitHub security advisory describes the issue
and credits the reporter, unless they prefer otherwise. Please give the maintainer a
reasonable chance to fix the issue before you disclose it publicly; if a report gets no
response within 30 days, a reminder through the same advisory is welcome.
