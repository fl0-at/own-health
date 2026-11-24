# Status

Last updated: 2026-11-25, after the BP web-diary review corrections.

This document separates what is **implemented**, what was **verified** and how, and what is
**deferred**. Nothing outside the "Implemented" section exists, whatever a directory name,
a database table or the specification may suggest.

## Implemented

### Workspace

- pnpm workspace with `apps/web`, `packages/contracts`, `packages/domain`,
  `packages/database`; exact dependency versions in one catalog; committed lockfile.
- Strict TypeScript, ESLint (type-aware, plus project rules), Prettier, Vitest.
- Boundary enforcement: `server-only` modules, lint restrictions, a dependency-graph check
  and a client-bundle scan.

### Database

- Prisma 7 schema and one migration (`20261124170000_init`): authentication tables
  (`users`, `auth_accounts`, `browser_sessions`, `auth_verifications`) and the diary tables
  `trackers` and `entries` with typed value columns, ownership foreign keys and CHECK
  constraints.
- Three database roles: superuser, migration role, least-privilege runtime role.
- BP tracker and entry services use the existing typed diary tables; no migration was needed.

### Application

- Administrative CLI `admin create-user`: the only way to create the (single) account.
- `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/session`.
- `GET /api/v1/health/live`, `GET /api/v1/health/ready`.
- Login page and authenticated blood-pressure entry/history UI with explicit tracker
  initialization, edit/delete, validation and retry handling. The dashboard provides
  timezone-aware date filters, exact summaries, charts and an accessible data table.
- BP value-only edits preserve the stored instant and original timezone/offset; an explicit
  measurement-time correction resolves the entered time in the identified browser timezone.
  Create-identifier conflicts can be reconciled in the form without automatically creating
  another reading. BP and pulse chart axes span the full selected local-date range.
- Opaque server-side sessions, Argon2id passwords, Origin checks, sign-in rate limiting,
  nonce-based Content Security Policy, security headers, allow-listed logging.
- OpenAPI 3.1 document generated from the contracts for implemented auth, health and BP
  tracker, entry and dashboard endpoints.
- Playwright browser-test foundation for login/logout, expired and revoked sessions,
  protected-route access, post-logout browser history and isolation between contexts.
- Narrow-screen layout, keyboard focus visibility, semantic quick-range controls and the
  accessible chart data table are covered in Chromium.
- The root-layout comment documents the streamed-redirect behavior from ADR 0004; auth
  behavior is unchanged.

### Deployment

- Docker Compose: PostgreSQL 18, one-shot migration job, Next.js standalone server, Caddy
  with a private CA. Loopback-only entry point, internal backend network, non-root
  containers.

### Documentation and CI

- README, BP diary guide, seven ADRs, threat model, implementation plan, operator guides
  (first run, local HTTPS, database roles and migrations), `.env.example`, agent instructions.
- GitHub Actions workflow definition (`.github/workflows/ci.yml`).

## Verified

On 2026-11-25, after the BP review corrections, `pnpm verify` passed from generation
through build, bundle checks and integration: 127 unit, 13 bootstrap, 52 database,
77 HTTP and 15 Chromium tests passed. The keyboard regression also passed three repeated
runs. `pnpm test:compose` is separate from `verify` and passed 44 checks. A temporary
Compose override used unique image tags for the smoke test; the temporary stack and tags
were removed, and the existing deployment and image tags were left unchanged.

All of the following were run on 2026-11-24 on Windows with Node.js 26.12.0, pnpm 12.23.0
and Docker 29.9 (Compose 5.7). Container images use Node.js 24.22.3, so everything in the
"Deployment" rows ran on Node 24.

| What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | How                                                                                  | Result                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------- |
| Clean install from the lockfile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `pnpm install --frozen-lockfile`                                                     | passed                     |
| Lint, formatting, types, package boundaries                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `pnpm lint`, `format:check`, `typecheck`, `check:boundaries`                         | passed                     |
| Unit tests: domain (63), contracts (26), web (37)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm test:unit`                                                                     | 126 passed                 |
| Unit tests and type check on the target runtime (Node.js 24.22.3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | the same commands inside the tools image                                             | 101 passed, types clean    |
| Production build without any secret in the environment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pnpm build`                                                                         | passed, all routes dynamic |
| No server code or secret values in client bundles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `pnpm check:bundle` after a build with sentinel secrets                              | passed                     |
| A client component importing server code breaks the build; lint rejects `use cache`, web storage and server imports                                                                                                                                                                                                                                                                                                                                                                                                                                    | temporary negative tests, reverted                                                   | failed as intended         |
| Migration on an empty PostgreSQL 18.7 with the migration role; second run is a no-op; no drift against `schema.prisma`                                                                                                                                                                                                                                                                                                                                                                                                                                 | `pnpm test:integration` (runner steps)                                               | passed                     |
| No account after migration; default-looking credentials rejected; CLI rejects weak, empty and argument passwords; creates an Argon2id hash; refuses a second account                                                                                                                                                                                                                                                                                                                                                                                   | bootstrap suite                                                                      | 13 passed                  |
| Runtime role cannot run DDL or touch the migration history; ownership foreign keys; value-shape and range constraints; decimal and timestamp fidelity; enum parity with `packages/domain`                                                                                                                                                                                                                                                                                                                                                              | database suite                                                                       | 52 passed                  |
| Login success and failure, cookie attributes, no token in bodies, session lookup, forged/tampered/expired/revoked sessions, logout, rate limiting, no registration route                                                                                                                                                                                                                                                                                                                                                                               | HTTP suite: `auth.test.ts`                                                           | passed                     |
| Origin and Fetch-Metadata checks on login and logout; body type, size and shape checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | HTTP suite: `origin.test.ts`                                                         | passed                     |
| Unauthenticated redirects, no protected content for invalid cookies, CSP nonce per request, security headers, no third-party URLs, cache headers                                                                                                                                                                                                                                                                                                                                                                                                       | HTTP suite: `pages.test.ts`                                                          | passed                     |
| Two owners, interleaved concurrent requests (JSON, HTML, client-navigation payloads): no cross-session content, nothing cacheable                                                                                                                                                                                                                                                                                                                                                                                                                      | HTTP suite: `isolation.test.ts`                                                      | passed                     |
| Health endpoints disclose only a status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | HTTP suite: `health.test.ts`                                                         | passed                     |
| BP tracker/entry/dashboard API: concurrent initialization, UTC/original-zone fidelity, create replay/conflict, validation, ownership, edits/deletes, local-date filters, pagination, DST boundaries, exact summaries and the 1,000/1,001-point chart threshold                                                                                                                                                                                                                                                                                         | HTTP suite: `diary.test.ts`                                                          | 9 passed                   |
| HTTP suite total                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `pnpm test:integration`                                                              | 74 passed                  |
| Real Chromium login/logout, protected-route navigation, expired/revoked sessions, browser back, context isolation, BP validation/CRUD, preserved input after session expiry, dashboard refresh and local date filter, keyboard focus and a 320px-wide dashboard/data table                                                                                                                                                                                                                                                                             | Playwright against direct `next dev` over loopback HTTP and the throwaway PostgreSQL | 9 passed                   |
| Server log of the test run contains no password, secret, cookie, database URL or e-mail                                                                                                                                                                                                                                                                                                                                                                                                                                                                | integration teardown                                                                 | passed                     |
| Image builds; startup order; only the proxy publishes a port, on loopback; internal network; HTTPS verified against the exported private CA and refused without it; interactive account creation with a hidden prompt; sign-in, isolation and Origin check through Caddy; non-root containers; no outbound route from the web container; no migration credential or tooling in the web image; readiness follows the database; restart keeps the account and sessions; client-address headers cannot bypass rate limiting; no secrets in container logs | `pnpm test:compose`                                                                  | 44 of 44 checks passed     |
| Development mode (`next dev`, plain HTTP on loopback): sign-in, redirects, Origin check                                                                                                                                                                                                                                                                                                                                                                                                                                                                | manual probe                                                                         | passed                     |

## Not verified

| What                                              | Why                                                                                                                                                               |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The CI workflow                                   | No GitHub Actions run was observed for these local changes; nothing was pushed.                                                                                   |
| Lint and the integration suites on Node 24        | Run locally on Node 26.12 only. On Node 24, unit tests and the type check ran in the tools image, and the build and the deployment ran in the container images.   |
| Browser tests through deployed Caddy              | Playwright currently targets the Next.js development server directly over loopback HTTP. Caddy is tested separately by the Compose smoke suite, not by a browser. |
| Trusting the private CA in an OS or browser store | Described in the guide; tests pass the CA explicitly instead.                                                                                                     |
| Linux and macOS hosts                             | Only Docker Desktop on Windows was used.                                                                                                                          |
| Argon2id cost on the deployment host              | Parameters are fixed; no benchmark was run.                                                                                                                       |
| Concurrent runs of `admin create-user`            | The single-account check is not atomic.                                                                                                                           |

## Deferred

| Item                                                             | Planned            |
| ---------------------------------------------------------------- | ------------------ |
| Password reset and session revocation commands in the CLI        | milestone 1, next  |
| Backup, restore, update and rollback procedures (SPEC §12)       | milestone 1        |
| MFA or passkeys (required before any public deployment)          | before milestone 6 |
| Accessibility linting (`jsx-a11y`), blocked on ESLint 10 support | milestone 2        |
| Non-BP tracker services, endpoints and UI                        | milestone 2        |
| `user_settings`; period representation for manual counts         | milestone 2        |
| Android app (`apps/mobile` is a README)                          | milestone 3        |
| Devices, pairing, synchronisation tables and protocol; LAN HTTPS | milestone 4        |
| PDF reports, CSV and JSON export                                 | milestone 5        |

## Known limitations of what is implemented

- A page request with an invalid session cookie is answered with status `200` and an
  in-response redirect, not an HTTP redirect (ADR 0004). No protected content is sent.
- Session tokens are stored unhashed in the database (ADR 0003).
- Rate limiting is in memory and may apply to all clients together behind Docker (ADR 0003).
- There is no way to recover from a lost password yet.
- The deployment is reachable only from the machine it runs on (ADR 0006).
- Prisma 7 prints an unsupported-version warning on Node 26; the target runtime is Node 24
  (ADR 0001).
- The BP update contract accepts an optional nested `measurementTime` correction; old
  top-level update time fields are rejected. The create/retry contract is unchanged.
- Pending browser form state is in memory only. Reloading or closing the page loses it; there
  is no offline outbox or durable mutation receipt.
