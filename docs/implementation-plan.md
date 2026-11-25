# Implementation plan

Milestones follow `docs/SPEC.md` §15. Each milestone is delivered as small, reviewable
slices; every slice ends with verification recorded in `docs/STATUS.md`. This file is the
plan, not a status report.

## Milestone 1 — Foundation

**Slice 1 (done):** workspace and tooling, Prisma schema and initial migration, database
roles, administrative account creation, login/logout/session, authenticated landing page,
Compose deployment with local HTTPS, OpenAPI for the implemented endpoints, CI definition,
ADRs and threat model.

Remaining in milestone 1, in suggested order:

1. **Run CI for real** — push to a remote, confirm both jobs pass on Node 24, fix what
   differs from the local runs.
2. **Update and rollback guide** (SPEC §12).
3. **Accessibility linting** once `eslint-plugin-jsx-a11y` supports ESLint 10 (ADR 0001).

## Milestone 2 — Web diary

Trackers and entries end to end, on the web only.

1. Contracts and domain rules: tracker and entry schemas, per-kind value validation,
   unusual-value confirmation, decimal and time-zone handling, fixtures.
2. One mutation service per operation in `apps/web/src/server`, with explicit owner checks
   and optimistic concurrency (`version` in the write predicate, affected rows checked).
   It must be the same service the synchronisation endpoint will call later (SPEC §13).
3. `/api/v1/trackers` and `/api/v1/entries` with bounded filters and pagination; cross-owner
   tests with two accounts.
4. `user_settings` (report time zone, display units); the period representation for
   manually entered counts (ADR 0005).
5. UI: entry forms, timeline, tracker management. Then charts with shared aggregation
   rules and accessible tables (SPEC §9).

## Active delivery — Blood-pressure web diary

The approved current delivery narrows milestone 2 to BP entries, dashboard, charts and
date filters. It does not remove other tracker, export or Android requirements from the
long-term specification.

- **Checkpoint 0 — done:** corrected the ADR-0004 layout comment and added Playwright auth
  coverage against the direct Next.js app and a disposable PostgreSQL database.
- **Checkpoint 1 — done:** BP tracker initialization, entry API/form/history and
  PostgreSQL behavior.
- **Checkpoint 2 — done:** timezone-aware date selection, exact dashboard summaries,
  bounded raw/daily-aggregate charts, accessible data table and browser refresh/filter
  coverage.
- **Checkpoint 3 — done:** responsive and keyboard-accessibility checks, user-facing BP
  diary guidance, corrected project status and final verification.

## Recovery delivery — Backup, restore and account recovery

- **Checkpoint 1 — implemented:** read-only PostgreSQL backup role, custom-format `pg_dump`
  encrypted with age, protected artifacts and checksum, plus a separate backup Compose
  profile.
- **Checkpoint 2 — implemented:** guarded restore to a fresh Compose project, session-data
  exclusion, post-restore migration checks, and an isolated restore drill covering exact
  decimals, DST repeated hours, CRUD and invalid restore inputs.
- **Checkpoint 3 — implemented:** `admin reset-password` and `admin revoke-sessions` use
  shared server-side services; password reset also revokes all browser sessions.

The drill is included in CI. A successful CI run is not recorded here until one is observed.

The database stores measurement instants in UTC. The UI uses the browser's IANA timezone
detected at page load for entry input, display and date filtering. Ordinary edits preserve
the stored instant, original zone and offset; an explicitly selected time correction uses
the identified browser zone. Chart axes span the selected local calendar dates. The Caddy
HTTPS smoke suite remains distinct from the direct-app browser suite.

## Milestone 3 — Android offline diary

Starts with ADR 0007: a development build on a real device, SQLite migrations, one entry
with its outbox row committed atomically, process termination and restart. Only then quick
entry, local charts, retention and secure credentials.

## Milestone 4 — Synchronisation and enrolment

Devices, pairing and device tokens; idempotent mutations with receipts; change log with a
commit-order-safe per-owner revision; pull, snapshot and conflict handling; LAN HTTPS
deployment for the phone. This is where the deferred tables of ADR 0005 arrive.

## Milestone 5 — Reports and exports

GP PDF report with containerised Chromium, CSV and versioned JSON export, injection and
layout tests.

## Milestone 6 — Hardening and release

End-to-end tests, dependency review, optional remote-access guide with MFA or passkeys.

## Standing obligations for every slice

- Read the relevant part of `docs/SPEC.md` first; surface conflicts instead of resolving
  them silently.
- Check current documentation before adding or upgrading a dependency.
- New behaviour gets tests; PostgreSQL behaviour is tested on PostgreSQL.
- Update `docs/STATUS.md`, the threat model and the affected ADRs.

### Documentation review checklist

- Check capability and deferral statements in the README, status, first-run and feature guides.
- Check the threat model against the implemented data flows, controls and residual risks.
- Record only verification actually run, and keep operational limitations explicit.
