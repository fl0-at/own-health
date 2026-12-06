# Threat model

Scope: the implemented accounts, browser sessions, blood-pressure diary and dashboard, API,
and Compose deployment described in [status](STATUS.md). Other trackers, the mobile app,
synchronisation, reports and exports are not covered because they do not exist yet.

OwnHealth is self-hosted, not end-to-end encrypted: the server can read everything it
stores. That is inherent in server-side diary and dashboard queries (SPEC §11.1).

## Assets

| Asset                             | Where it lives                                          |
| --------------------------------- | ------------------------------------------------------- |
| Blood-pressure readings and notes | PostgreSQL volume, backups                              |
| Profile height and sex            | PostgreSQL volume, backups                              |
| Account password                  | Argon2id hash in `auth_accounts`                        |
| Session tokens                    | `browser_sessions`, browser cookie                      |
| `OWNHEALTH_AUTH_SECRET`           | deployment env file, web and admin containers           |
| Receipt HMAC key                  | protected deployment env file, web and admin containers |
| Database credentials (four roles) | deployment env file, the respective containers          |
| Private CA key of the proxy       | Caddy data volume                                       |
| Age backup identity               | operator-controlled file, separate from backups         |

## Trust boundaries

1. Browser to reverse proxy: HTTPS on a loopback-bound port.
2. Reverse proxy to web application: plain HTTP on an internal Docker network.
3. Web application to PostgreSQL: internal network, least-privilege role.
4. Operator to host: shell, Docker, env file, volumes. Fully trusted.

## Threats and controls

| Threat                                                       | Control                                                                                                                                                                              | Verified by                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Accidental exposure of the database                          | No published port; internal network; `PUBLIC` cannot connect                                                                                                                         | compose smoke test                                 |
| Accidental exposure of the application                       | Only the proxy publishes a port, bound to `127.0.0.1` by default                                                                                                                     | compose smoke test                                 |
| Default or guessable account                                 | No account until the CLI creates one; no registration endpoint; minimum password length 12                                                                                           | bootstrap tests, auth tests                        |
| Password guessing                                            | Argon2id; five sign-in attempts per minute; identical response for unknown e-mail and wrong password                                                                                 | auth tests, compose smoke test                     |
| Rate-limit bypass by forging client-address headers          | The proxy overwrites the header the application reads                                                                                                                                | compose smoke test                                 |
| Session theft through script injection                       | `HttpOnly` cookie; nonce-based CSP without `unsafe-inline`; token never in a body or document; no web storage (lint)                                                                 | auth and page tests                                |
| Session fixation or forgery                                  | Random server-side token; signed cookie; a new session on every sign-in                                                                                                              | auth tests (forged, unsigned, tampered cookie)     |
| Use of a session after logout or revocation                  | Database lookup on every request; no cookie cache                                                                                                                                    | auth tests                                         |
| CSRF, including login CSRF and forced logout                 | Exact `Origin` match required for mutations; JSON where bodies are accepted; `SameSite=Lax`; no state change on GET                                                                  | origin and diary tests                             |
| Cross-owner access                                           | Composite foreign key ties entries to their owner's tracker; diary services filter reads and writes by owner                                                                         | database and diary integration tests               |
| Lost or conflicting edits                                    | Updates and deletes include the expected version in the database write predicate; conflicts do not overwrite data                                                                    | diary integration and browser tests                |
| Leak through a shared cache                                  | `private, no-store` on every dynamic response; caching directives forbidden by lint; no cache in the proxy                                                                           | page, isolation and smoke tests                    |
| SQL injection                                                | Prisma parameterised queries; no string-built SQL                                                                                                                                    | review                                             |
| Oversized or malformed requests                              | 4 KiB login and 20,000-byte BP body limits, 1 MB at the proxy; strict schemas and bounded date ranges                                                                                | origin, diary and unit tests                       |
| Clickjacking, MIME sniffing                                  | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`                                                                                                                         | page tests                                         |
| Privilege escalation through the application's database role | Runtime role has no DDL and cannot see the migration history; migrations use a separate role and container                                                                           | database tests, compose smoke test                 |
| Backup disclosure or tampering                               | Read-only backup role; custom PostgreSQL archive encrypted with age; checksum verification; private identity kept separately; restore targets must be empty and explicitly confirmed | backup/restore drill (pending Docker verification) |
| Secrets or personal data in logs                             | Allow-listed log fields; library logging reduced to an event name                                                                                                                    | integration teardown, compose smoke test           |
| Secrets in client bundles or images                          | `server-only` modules; bundle scan; no `.env` in the build context; build without secrets                                                                                            | `pnpm check:bundle`; CI workflow defined           |
| Outbound data leak (telemetry, CDN, fonts)                   | Telemetry disabled; no third-party URL in pages; the web container has no route to the outside                                                                                       | page tests, compose smoke test                     |
| Compromised dependency                                       | Exact pins, lockfile, three-day minimum release age, install scripts allow-listed, image digests                                                                                     | configuration                                      |
| Container breakout aid                                       | Non-root, all capabilities dropped, `no-new-privileges`, read-only root filesystems                                                                                                  | compose smoke test (user ids)                      |
| TLS downgrade or interception on the local network           | HTTPS only; verification never disabled; private CA must be trusted explicitly                                                                                                       | compose smoke test                                 |

## Residual risks (accepted or open)

- **Compromised server or host administrator:** reads everything. Out of scope by design.
- **Database or backup leak:** session tokens are stored unhashed; together with
  `OWNHEALTH_AUTH_SECRET` they allow session forgery. Password hashes are Argon2id. Backup
  archives are encrypted, but a stolen age identity and its backups expose diary data.
  The encrypted archive contains session rows; the restore process deliberately omits them.
- **Legacy receipt hashes:** backups and PostgreSQL storage history created before the
  HMAC migration may still contain unkeyed hashes of low-entropy health payloads.
- **Health-data access:** PostgreSQL data is not application-level encrypted. Anyone with
  access to the server or an unprotected database backup can read the diary.
- **Uncertain browser saves:** the server stores minimal mutation receipts, but the browser
  has no durable outbox. Reconcile a conflict before intentionally starting a new reading;
  closing or reloading the page loses unsaved form state and retry identifiers.
- **Unlocked or compromised browser device:** an attacker using the owner's browser has the
  session for up to seven days.
- **Password-only authentication:** acceptable on loopback or a trusted LAN. MFA or passkeys
  are required before any public deployment (SPEC §11.3). Not implemented.
- **Rate limiting is in memory and may be global** behind Docker's port publishing: an
  attacker who can reach the login endpoint can delay the owner's sign-in.
- **Private CA:** whoever obtains the CA key from the Caddy volume can impersonate any site
  to clients that trust that CA. Trust it only on devices that need it.
- **Secrets in environment variables:** visible through `docker inspect` to host
  administrators.
- **Backup retention and availability:** scheduling, off-host replication and retention are
  operator responsibilities. The checksum detects accidental corruption, not malicious
  replacement; age authenticates the encrypted archive.
- **No audit trail:** sign-ins are logged as events without an identity.
- **Invalid-cookie page requests return status 200** with an in-response redirect (ADR 0004).
  No protected content is sent.
- **Accessibility and JSX linting gaps** (ADR 0001) are quality risks, not confidentiality
  risks.
