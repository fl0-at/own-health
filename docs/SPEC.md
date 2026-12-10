# OwnHealth — Implementation Specification

## 1. Instructions to the coding agent

Build this project incrementally from this specification. This is a self-hosted personal health diary, not a diagnostic or medical-device application. Do not substitute a cloud/SaaS backend. Do not implement everything in one unreviewable change.

Start by producing an implementation plan, repository structure, initial schema, and a short list of assumptions. Then implement the milestones in order. Document security-relevant decisions in architecture decision records (ADRs). Where a requirement is ambiguous, prefer the simpler secure implementation and document the assumption. Never claim a feature or security property is implemented without tests or verification.

## 2. Product goals

- Self-hosted backend, database, and React web UI, deployable using Docker Compose.
- Companion Android app with offline data entry, local graphs, configurable retention, and eventual bidirectional synchronization.
- Home-network synchronization by default. No VPN connection or server availability required to log or view locally retained data.
- Optional private remote access via an operator-managed VPN such as Tailscale. Public HTTPS deployment is an optional documented configuration, not the default.
- Full historical archive on the backend, except records explicitly deleted by the user.
- GP-friendly PDF/print reports and raw-data exports.
- No subscriptions, advertising, analytics, third-party tracking, AI interpretation, automatic diagnosis, or Google Health/Health Connect integration in v1; see the post-v1 sleep/Health Connect module in §17.6.

## 3. Recommended implementation baseline

These are project choices, not mandatory external standards. Record changes in ADRs.

- Monorepo: apps/web (Next.js web UI and HTTP API), apps/mobile (React Native Android app), packages/contracts, packages/domain, packages/database, infra, docs.
- Web/backend: Next.js App Router + TypeScript, self-hosted in a Node.js container. Use responsive web components and an accessible charting library with an appropriate open-source license. No Vercel or other hosted service is required.
- API: explicit Next.js Route Handlers under /api/v1; schema-validated requests and responses with an OpenAPI specification. Route Handlers are thin transport adapters over framework-independent backend services; do not introduce a separate Fastify service. Server Actions are not the mobile API.
- Database: self-hosted PostgreSQL with Prisma ORM and generated Prisma Client in the server-only packages/database module; committed versioned migrations. No hosted Prisma service is required.
- Mobile: React Native + TypeScript with Expo tooling, Android as the v1 target. Use expo-sqlite for local persistence, expo-secure-store for device credentials, and expo-background-task for opportunistic background synchronization (WorkManager-backed on Android). Use a development/native build for validation; Expo Go is not the acceptance-test environment. Local builds must be documented; Expo cloud build/update services and subscriptions are not required. iOS is out of scope for v1.
- PDF: backend HTML/CSS templates rendered by a pinned, containerized Playwright/Chromium dependency. No external assets or network access during rendering.
- API contract: versioned /api/v1 endpoints. Generate or validate client models from OpenAPI rather than maintaining inconsistent hand-written contracts.
- Docker Compose: Next.js web/API application, reverse proxy, and PostgreSQL. A separate API container or PDF worker is unnecessary initially. Use the Node.js runtime for Prisma, authentication and PDF endpoints; do not depend on Edge-runtime compatibility.
- Use supported stable dependencies at implementation time; pin versions and commit lockfiles. Do not assume versions in model memory are current.

### 3.1 Application boundaries and shared code

- apps/web owns the Next.js UI, /api/v1 Route Handlers and server application services. Keep mutation processing, authorization, reports and synchronization independent of React rendering and HTTP adapter details. Web and mobile mutations must use the same backend mutation implementation.
- packages/contracts contains runtime request/response schemas and OpenAPI generation/validation inputs. packages/domain contains platform-neutral measurement validation, units, aggregation rules and fixed test fixtures. packages/database contains Prisma model/configuration sources, committed migrations and server-only client setup. Share code only where semantics match; separate web/native UI and persistence adapters are expected.
- Generate or validate TypeScript clients against OpenAPI. Prisma-generated models are internal database types, not public API contracts or runtime validation. Mobile never imports Prisma Client, server secrets or Node-only modules and never connects directly to PostgreSQL.
- Treat every Route Handler and Server Action as an authentication/authorization boundary. Server-rendered reads may call the same authorized services directly rather than making loopback HTTP requests. Never bypass owner checks because a call originated on the server.
- Health data, sessions, pairing responses, sync responses and exports must not enter shared Next.js, reverse-proxy or CDN caches. Set explicit private/no-store HTTP policies as appropriate and explicitly configure dynamic rendering/fetching for sensitive routes in the selected Next.js version. Verify behavior using two isolated sessions. Do not rely on remembered framework defaults.
- Bundle fonts and assets locally. Do not fetch fonts during build or runtime. Document reverse-proxy forwarding, secure-cookie handling, request limits, health checks and pinned Next.js standalone/container build output.

### 3.2 Prisma persistence and migrations

- Pin a supported stable Prisma release and compatible client/runtime/driver dependencies. Record the chosen major version and its exact generation and migration commands in an ADR; verify current documentation rather than copying commands across majors.
- Commit the data model and reviewable migration artifacts. Generate Prisma Client in CI/container builds. Apply migrations through a controlled deployment step before starting the updated app. Never run development schema-push/reset commands against production. Separate migration privileges from the least-privilege runtime database role.
- Implement ownership enforcement explicitly in shared services/repositories. Prisma does not provide automatic tenant isolation or replace runtime payload validation.
- Use the same Prisma transaction client to commit the entity change, mutation receipt, version update and change-log event atomically. Enforce base_version in the write predicate and check affected rows; a read followed by an unconditional update is insufficient.
- Enforce database uniqueness for owner/device/mutation ID, verify retry payload digests, and test concurrent duplicate requests and lost responses. Document isolation and bounded retries for retryable database failures. Do not run external calls or PDF rendering inside mutation transactions.
- Allocate per-owner revisions with a transactionally locked counter or an equivalent tested commit-order-safe design. Sequence allocation alone is not proof of commit ordering: a pull cursor must not skip a transaction that commits later with a lower revision.
- Use explicit PostgreSQL types for UUIDs, exact decimals and timestamps. Specify safe wire serialization for decimals and revision counters; do not silently convert precision-sensitive values to JavaScript floating-point numbers. Preserve this representation through shared contracts, mobile SQLite storage and lossless JSON exports.
- JSON/JSONB payloads still require typed versioned validation. Add database constraints/indexes not expressible by the selected Prisma version through reviewed SQL migrations. Parameterized raw SQL is permitted for justified locking, aggregation or unsupported features; document and integration-test it. Never concatenate untrusted SQL input.
- Read report datasets and sync snapshots under a suitable consistent database snapshot. Materialize bounded report data before closing the transaction; render Chromium output afterward. Specify snapshot pagination/recovery semantics rather than keeping unbounded interactive transactions alive between HTTP requests.
- Run PostgreSQL integration tests for clean migrations, upgrade migrations, rollback on mutation failure, ownership, concurrency, revision visibility, idempotency and decimal/timezone fidelity. SQLite or Prisma mocks are not substitutes for these tests.

### 3.3 React Native local persistence and lifecycle

- Persist replicated entities, outbox, conflicts, cursor, coverage and cache metadata in expo-sqlite, with explicit versioned migrations. Persist exact decimal values using the documented canonical string/scaled-integer representation; test serialization across the native database bridge.
- Commit each local edit and its outbox item in an explicit transaction before reporting success. Use an exclusive transaction API or equivalent serialized database access whose behavior is verified for the selected Expo version. Retention, sync and foreground edits must share concurrency coordination; unrelated asynchronous work must not accidentally join a transaction.
- Implement local query invalidation/subscriptions so committed edits and pulled changes update charts and timelines. React state or an HTTP cache alone is not durable storage. Track downloaded coverage separately from query results and requested retention.
- Implement a durable single-flight sync lease/lock suitable for overlapping foreground/background execution and recoverable after process death. A React component flag or in-memory mutex alone is insufficient. Atomically apply remote records and cursor changes.
- Define background tasks at module scope with supported Expo task registration. Bound work and resume safely after interruption; keep foreground/manual sync available. Test offline logging, process termination, OS-scheduled execution and authentication expiry on Android hardware. Do not promise exact background schedules or immediate Wi-Fi-triggered sync.
- Store credentials in expo-secure-store, not SQLite, AsyncStorage or logs. Verify Android backup exclusions and re-enrollment after restore. Authentication changes never delete diary rows or queued mutations. SecureStore does not encrypt the SQLite database; document sandbox/device-encryption assumptions. If optional SQLCipher is adopted, specify native-build configuration, key storage, recovery and tests separately.
- Bundle native chart dependencies and choose accessible equivalents; do not assume browser chart components run unchanged in React Native. Share pure selection/aggregation rules and fixtures so web, mobile, tables and reports agree. Missing coverage remains unavailable rather than zero.
- Commit native configuration/build inputs and lockfiles as applicable; document reproducible local Android build/install steps and any generated-native-project workflow. Use native-capable CI or documented device tests for security, database and lifecycle properties that JavaScript unit tests cannot establish. Disable optional analytics and avoid mandatory hosted update/build dependencies.

## 4. Scope and user model

V1 serves one person, but every health resource has an owner identifier and all queries enforce ownership. No public registration. Bootstrap the initial account through an explicit administrative CLI command; never ship default credentials. Multi-user household sharing, clinician accounts, and integrations are out of scope.

## 5. Functional requirements

### 5.1 Trackers and entries

Built-in trackers:

1. Blood pressure: one paired entry containing systolic and diastolic values in mmHg, optional pulse in bpm, timestamp, note, optional arm and posture. Preserve each individual reading. Optionally group paired/session readings using a session identifier without overwriting originals.
2. Cigarettes: one-tap event recording, undo, editable timestamp; optionally enter an explicit count for a past period. Represent count consistently so totals do not double-count events and manual counts.
3. Weight: numeric entry with configured display unit and a documented canonical storage unit.
4. Coffee count: a built-in example of a generic tracker. Until the built-in sleep tracker is delivered in §17.1 step 6, sleep can be created as a custom duration tracker.
Custom trackers support numeric measurements, count events, and durations with a name, unit, display precision, and optional non-clinical input bounds.

All entry types support create, edit, delete, notes, and backdated entries. Store measurement time independently from creation/update time. Store instants in UTC and capture the original IANA timezone and offset for faithful display. Report timezone is explicitly selectable; default to Europe/Vienna, editable in settings.

Use strict type and finite-number validation, configurable sanity bounds, and confirmation for unusual values; do not present sanity checks as medical diagnoses. Never silently clamp or change readings. Avoid arbitrary JSON as a substitute for validation: use typed payload schemas and an explicit payload schema version.

### 5.2 Web UI

- Dashboard with recent entries, tracker-specific graphs, date-range filters, and entry forms.
- Timeline and paginated historical log; edit and delete actions.
- Tracker management, account/device management, export/report screen.
- Responsive phone/tablet/desktop layout.
- Backend is authoritative for archived data. Web offline functionality is not required in v1; show a useful disconnected state and never imply an unsaved form was saved.

### 5.3 Android UI

- Quick entry screen with BP form and one-tap cigarette action.
- Local timeline and graphs that work without server connectivity.
- UI reads from the local SQLite database, including newly created unsynced entries, through an explicit reactive query/invalidation layer; network query caches are not the source of truth.
- Entry and pending mutation are committed atomically before showing success.
- Clearly distinguish saved locally, queued, synced, conflict, and failed validation.
- Display pending mutation count, last successful sync, actual cached history coverage, and a manual Sync now action.
- Do not block logging because authentication expired, server is unavailable, or the phone is outside the home network. Keep data queued and offer reconnection separately.

## 6. Storage model

Suggested backend entities:

- users: account identity, password hash, settings.
- devices: owner, name, enrollment/revocation times, last seen, credential metadata.
- trackers: UUID, owner, type, name, unit configuration, schema version, active/archive state, server revision.
- entries: UUID, owner, tracker UUID, occurred_at, original_timezone, original_utc_offset, type-specific validated payload, note, optional session UUID, server version, creation/update metadata, deletion marker.
- mutation_receipts: owner/device/mutation UUID, payload digest, committed result and revision.
- change_log: ordered per-owner revision, entity type/id, operation, version and necessary change metadata.
- browser_sessions, pairing_tokens, device_tokens, and rate-limit state as needed.

Use UUIDs generated on the client for offline-created resources. Decimal-safe storage for measurements where precision matters. Foreign keys, indexes for owner/tracker/time, and database constraints are required.

Android stores replicated tracker/entry data plus a durable outbox, sync cursor, downloaded-range coverage metadata, device authentication metadata, and optional historical cache metadata. Credentials must not be stored in the ordinary health database.

## 7. Synchronization protocol

### 7.1 Core rules

- At-least-once delivery with idempotent server processing, not a claim of exactly-once networking.
- Each mutation has a globally unique mutation_id, device_id, entity_id, operation, base_version, and validated payload.
- Save the local change and outbox item in one SQLite transaction.
- Server atomically commits mutation, mutation receipt, entity change, and change-log event.
- Retrying the same mutation returns the original result. Reusing its ID with a different payload is rejected.
- Ordering is based on server revisions, not device wall clocks.
- Pending mutations remain protected from retention cleanup.
- Sync uploads pending operations, handles conflicts, then pulls remote changes into SQLite.
- Apply remote changes and advance the local cursor in one transaction.
- Serialize sync per device; bound batch sizes; use pagination, retry with exponential backoff and jitter, and clear validation/authentication error handling.
- Support offline-created trackers before their dependent entries.

### 7.2 Conflicts

Use optimistic concurrency. Updates and deletions include base_version. If stale, return the server version and retain the local proposal as an explicit conflict. Never silently overwrite concurrent health edits. Provide keep server / apply local as a new version / inspect values. If both sides deleted, resolve idempotently. A remote deletion conflicting with a pending local edit must not silently discard the edit or resurrect the entry.

### 7.3 Pull, retention and recovery

- Pull by opaque cursor with a stable snapshot/high-water mark and pagination semantics that avoid missing concurrent changes.
- Initial download and expired-cursor recovery fetch a consistent snapshot bounded by the configured local history window, then catch up via the change log.
- Changes moving an entry into or out of the retained date range must be handled correctly.
- Edits to old entries need not populate full out-of-window records, unless pinned by pending work or explicitly cached.
- Document bounded change-log/tombstone/receipt retention and maximum retry assumptions. A device with an expired cursor must rebase from a fresh snapshot without dropping its outbox. Prevent expired retries from recreating deleted records; fail safely and require reconciliation when guarantees cannot be maintained.
- Historical fetches must not advance or corrupt the incremental sync cursor.
- Home Wi-Fi/network availability is a trigger to attempt connection, not proof of server reachability. Provide opportunistic sync on app launch, relevant foreground events and expo-background-task. Android scheduling is WorkManager-backed and controlled by the OS; force-stop, power restrictions and process lifecycle can defer execution. A background task must initialize its own database/authentication services without relying on mounted React components. Do not promise immediate background sync when joining Wi-Fi.

## 8. Local retention and cache

- Configurable global detailed-history window: 30, 90, 180, 365 days or unlimited. Proposed default: 90 days.
- Server archive is not shortened by the phone's retention setting.
- Evict only records outside the window whose latest local state has been acknowledged and which have no pending operation, conflict, or active historical-cache pin.
- Cache eviction is strictly local and never emits a remote delete mutation.
- Unsynced entries, edits, deletion operations and unresolved conflicts survive cleanup regardless of age.
- Lowering retention triggers safe cleanup. Increasing it schedules backfill when connected.
- Track actual coverage explicitly: requested retention does not prove history has been downloaded. Do not display missing data as zero.
- Explicitly requested older ranges use a temporary cache with a configurable TTL (proposed default seven days). This expiry never evicts protected mutations.
- Full-history and all-time graph requests must not silently download the entire archive to the phone.
- Optional later enhancement: server-derived daily summaries retained beyond raw-data retention. Off by default and independently configurable. Summaries include count and aggregation method; corrections/deletions invalidate and recompute summaries. Never imply an aggregate is an individual reading.

## 9. Charts

- Date-range selectors, clear units, timezone-aware daily boundaries and daylight-saving handling.
- BP: distinct systolic and diastolic series; pulse separately to avoid mixed-unit axes.
- Cigarettes/coffee: daily totals; duration and weight get suitable explicitly labelled aggregates.
- Raw points versus daily aggregates must be distinguished. Measurement-weighted and day-weighted averages must not be conflated.
- Missing data is not zero; avoid misleading interpolation across gaps.
- Show a clear unavailable-offline state for uncached historical ranges, with a fetch action when connected.
- Charts and accessible tables use the same data selection/aggregation service and match exports.
- No causal claims or automatic medical interpretation.

## 10. Reports and data export

### 10.1 GP PDF report (v1 required)

Generate server-side from the archived data using a selected date range, report timezone, language (English/German), trackers, aggregation, optional name, notes inclusion and optional raw-log appendix. All dates and inclusion boundaries are explicit and tested.

Layout: A4, readable in monochrome, page numbers, repeating table headers, no clipped charts/tables, bundled fonts/assets, no external resource loading.
Include:

- Optional patient name, selected period/timezone and generation time.
- Per-tracker measurement counts and number of days with observations.
- Clearly defined descriptive summaries and trends; preserve individual BP readings in the optional log.
- Selected contextual notes, not every note by default.
- Coverage/completeness statement limited to what the server can know. Do not claim physiological completeness merely because all database rows were exported.
- Mark user-entered data and clarify that the report is a diary, not a diagnosis.
- Lifestyle trackers, especially cigarettes, are opt-in for each report. Offer a BP-only preset.

Before Android requests a full-history report, attempt synchronization. If pending operations remain, allow cancel or explicit generation from server data with a warning. The server cannot infer unsynced data on other disconnected devices; never label a report universally complete.

Render from a consistent database snapshot. Use escaped templates; no user-supplied HTML or renderer-controlled arbitrary URLs. Enforce report size/range/concurrency limits and resource timeouts. No persistent publicly accessible PDF links. Deliver through authenticated endpoints with no-store cache headers; delete temporary files promptly. Downloaded/shared PDFs are outside server control and the UI should state this concisely.

### 10.2 Raw export (v1 required)

CSV and versioned JSON for selected trackers/ranges, including units, timestamps, timezone, identifiers and notes according to explicit user choices. Protect CSV text cells from spreadsheet formula injection without altering the underlying numeric measurements. JSON is the lossless interchange representation.

### 10.3 Deferred

Offline Android PDF generation and report re-import are not required for v1. When added, offline reports use only available local data and explicitly identify missing ranges. Machine-readable export is not a substitute for a tested full database backup/restore process.

## 11. Security and deployment

### 11.1 Threat model

Protect against accidental public exposure, unauthorized LAN/internet clients, stolen bearer tokens, injection/XSS/CSRF, cross-owner access, replayed mutations, malicious export content, and backup leakage. Document residual risks: compromised/unlocked phone, compromised server, administrator access, and downloaded reports. Self-hosted does not mean end-to-end encrypted: the server can read health data for queries and reports.

### 11.2 Default topology

- Serve web and /api from the same HTTPS origin.
- Keep PostgreSQL exclusively on an internal Docker network; never publish its port.
- Bind the frontend entry point to loopback by default to avoid accidental exposure. Document explicit LAN HTTPS deployment and optional private VPN/reverse proxy configurations.
- Phone must have a reachable LAN hostname/address for home sync; a loopback-only binding is NOT reachable from the phone without a proxy.
- Use a domain with a trusted certificate and appropriate local DNS, or an explicitly installed private CA. Never disable TLS certificate verification in production or fall back to HTTP because the LAN is trusted.
- Optional public deployment: HTTPS reverse proxy, strict app authentication, request/rate limits, restricted administration and operator-maintained updates. Document the larger attack surface. A tunnel or VPN is not a replacement for app authentication.

### 11.3 Browser authentication

Use a maintained authentication/session library. Passwords hashed using a reviewed Argon2id implementation with parameters documented for the host. Browser sessions use opaque random server-side session identifiers in Secure, HttpOnly, appropriately scoped SameSite cookies. Protect state-changing requests with CSRF defenses and Origin validation. No bearer or refresh tokens in browser localStorage/sessionStorage. Support logout, session expiry and revocation. No public account creation. Before public deployment, require a documented MFA/passkey solution rather than claiming a password alone is maximum security.

### 11.4 Android enrollment and credentials

- Enter the server HTTPS URL, then pair using a high-entropy, short-lived, single-use enrollment secret generated from an authenticated web session. Optional QR code; do not put secrets into request URLs or logs.
- Pairing exchanges the enrollment secret for a device-specific, scoped, revocable credential. Display the proposed device name and permissions; rate-limit pairing attempts.
- Use cryptographically random opaque device tokens; hash stored token verifiers server-side; track expiration and explicit revocation. Do not ship a permanent shared backend secret in the application.
- Protect the on-device token using expo-secure-store and its Android Keystore-backed encryption. Verify the selected package implementation and backup configuration in the native build. Do not assume Keystore directly stores arbitrary bearer-token strings. Exclude device credentials from system backup/restore; require re-enrollment after restore.
- Reauthentication must not delete local measurements or the outbox.
- Revocation is checked on API calls; per-owner access enforced regardless of client IDs.

### 11.5 Additional controls

- No custom cryptographic algorithms, trust-all TLS, hardcoded credentials or production debug endpoints.
- Validate request bodies, sizes, date ranges and pagination. Parameterize database queries. Apply security headers and restrictive CSP; restrictive CORS if cross-origin use is ever enabled.
- Secrets outside source control and container images; provide .env.example with placeholders only.
- Redact credentials, health payloads and PDF contents from logs; minimize operational metadata.
- Non-root containers where feasible, least-privilege DB role, persistent volumes, health checks and pinned dependencies.
- Encryption at rest for host/backups as an operator requirement. Ordinary SQLite/PostgreSQL storage does not automatically provide application-level database encryption. Document Android sandbox/device encryption assumptions and optional local DB encryption/key recovery trade-offs.
- No third-party fonts, CDNs, analytics or remote PDF assets.

## 12. Backup and operations

Provide documented, tested PostgreSQL backup/restore commands and a scheduled encrypted backup example. Keep encryption keys separate from backups. Back up required configuration separately without exposing plaintext secrets. Test restoring to a fresh deployment, including schema migration compatibility. Explain device token/session invalidation options after recovery. Mobile retention is not a backup strategy, and unsynced phone data is not protected by server backups.

Provide a first-run guide, local HTTPS guide, update/migration/rollback guidance, storage locations, backup verification procedure and troubleshooting for an unreachable backend. Avoid claiming a destructive database migration can be rolled back without a restore.

## 13. API surface (initial proposal)

- POST /auth/login, POST /auth/logout, GET /auth/session
- POST /devices/pairing-tokens, POST /devices/enroll
- GET /devices, POST /devices/{id}/revoke
- GET/POST /trackers; PATCH /trackers/{id}
- GET /entries with bounded filters/pagination
- POST /sync/push, GET /sync/pull, GET /sync/snapshot
- GET /history/coverage and GET /history for explicitly requested ranges
- POST /reports/pdf and POST /exports (authenticated streamed response initially)
- GET/PATCH /settings
- GET/PATCH /profile

All contracts need explicit error schemas, ownership rules, limits, idempotency semantics where relevant and tests. Choose one mutation implementation shared by web actions and mobile synchronization; do not create inconsistent CRUD and sync logic. Do not put access tokens or sensitive report filters in shareable URLs.

## 14. Tests and acceptance criteria

1. With phone networking disabled, create/edit BP entries, log cigarettes, restart the app, and view correct local charts. Data and pending mutations persist.
2. Restore home connectivity and sync. All pending changes reach the server exactly once in effect; retries and app termination mid-request create no duplicates.
3. Web changes arrive on Android; conflicting edits/deletes are preserved for explicit resolution.
4. Apply a 90-day policy: old acknowledged data is evicted locally only; old pending changes/conflicts remain. Server records remain intact. Subsequent sync does not repopulate evicted history.
5. Increasing retention backfills missing history; changing an old measurement date across the cutoff produces correct local state.
6. Fetch an old range: graphs become available, incremental cursor remains valid, and temporary cache expiry works.
7. Expired sync cursor, lost response, duplicate mutation, deletion retry, device clock skew and timezone/DST boundary tests pass.
8. Revoked/expired credentials cannot access data; local logging still works. One-time pairing reuse fails. Browser CSRF and cross-owner access tests fail closed.
9. Generate English and German A4 reports with long notes, multiple pages and historical data outside phone retention. Verify counts, units, dates, summary calculations and raw logs against fixed fixtures.
10. Pending uploads trigger an export warning; offline/unavailable historical data never appears as zero measurements.
11. CSV formula-injection cases and PDF HTML/URL injection attempts are covered. Sensitive endpoints use no-store; no secrets or health payloads appear in logs.
12. Fresh Next.js/PostgreSQL Docker deployment, persistent restart, Prisma migration deployment, encrypted backup and restore to a clean environment are exercised in documented integration tests.
13. Sync cursor advancement and local row updates remain atomic under simulated crashes. Retention cannot race with enqueueing a local edit and discard it.
14. JSON export round-trips through a schema validator without losing measurement precision, timestamps or timezone metadata. Import UI is not required.
15. React Native Android native builds pass local SQLite migration, entry/outbox atomicity, foreground/background sync exclusion, process-death recovery, credential-backup exclusion and re-enrollment tests.
16. Sensitive Next.js pages and API responses do not leak between authenticated sessions through rendering, fetch or proxy caches. Prisma/server-only dependencies and secrets are absent from browser/mobile bundles. Local Android builds work without a hosted Expo account/build service.

## 15. Delivery milestones

The delivery order in §17.1 supersedes the milestone order previously listed here.

## 16. Definition of done

A fresh checkout can be configured and deployed using the documented Compose procedure. The React Native Android app can be built locally using documented commands without a mandatory hosted build service. Core workflows have automated tests, CI passes, no secrets are committed, and the deployment does not expose a database or unauthenticated health API. All deferred features and known risks are recorded honestly. Deliver the implementation, migrations, tests, API documentation, operator guide and user-facing explanations of local retention versus server archive versus backups.

## 17. Amendment A: roadmap and additional requirements (2026-11-29)

Status: accepted direction. Details are settled in ADRs at the start of each
milestone. This amendment supersedes the milestone order in section 15 and
extends sections 2, 5 and 11 where stated. All other requirements stay in
force: self-hosted, no AI interpretation, no diagnosis, no third-party services.

### 17.1 Delivery order

1. Review fixes: close the findings of the UI redesign review (lint rule, test
   runner, overflow check, documentation).
2. Multi-tracker preparation:
   a. Generic entry model and shared mutation core: typed payloads, payload
      schema versions, idempotent create, optimistic versions. Blood pressure
      moves onto it without behaviour change.
   b. UI generalisation: tracker registry, generic entry rows, add chooser,
      tracker-aware dashboard and history, per-type chart and KPI components.
   c. Settings and profile (17.3).
   d. German localisation foundation (17.4).
3. Trackers: cigarettes, weight, mood, coffee, custom trackers (17.2) and
   tracker management.
4. Android offline app and synchronisation (original milestones 3 and 4), then
   reports and exports (milestone 5), then hardening and release (milestone 6).
5. Lab reports: upload, local OCR, confirmed storage (17.5).
6. Built-in sleep tracker and Health Connect import (17.6).
Every milestone ends with an updated STATUS, ADRs for security-relevant
decisions, tests, and a final gate (pnpm verify, test:compose, test:restore).
Until step 6, sleep can be created as a custom duration tracker.

### 17.2 Additional tracker requirements

All tracker types: typed payload with a payload schema version, strict
validation, optional non-clinical bounds, notes, backdating, edit and delete,
and measurement time independent of creation time (section 5.1). A tracker's
type cannot change after creation. Trackers with entries are archived, not
hard-deleted. No arbitrary JSON payloads.

- Cigarettes: one-tap event (count 1) with undo of the last event, editable
  time, and an explicit period count (start, end, count) for past periods. An
  ADR defines how period counts are allocated to days and how overlap with
  recorded events is detected and shown, with fixtures. Totals never
  double-count. No goals, warnings or judgemental text.
- Weight: decimal-safe value stored in kilograms, display unit (kg or lb) from
  settings, documented rounding. No BMI, target or ideal-weight display in v1.
- Mood ("how are you today"): integer rating on a labelled five-point scale,
  optional note, several entries per day allowed. The scale is a personal diary
  scale, not a clinical instrument, and is not scored. Daily aggregates of
  ordinal data show count, minimum, maximum and median. A mean is shown only if
  an ADR justifies and labels it.
- Coffee: count events, default quantity 1, daily totals.
- Custom trackers: types numeric (unit, display precision), count event and
  duration; name, optional bounds; unique active names per owner. Changing a
  unit label never converts stored values, and the UI says so.
- Tracker management: create, rename, archive and restore, reorder, choose
  dashboard visibility.
- Aggregation rules live in one shared domain module with fixtures. Charts,
  accessible tables, reports and exports use the same aggregation (section 9).

### 17.3 Settings and profile

- A settings page with typed, versioned settings per owner: display and report
  time zone (default Europe/Vienna), weight display unit, height display unit,
  language (settings schema version 2, ADR 0012).
- Unit defaults are metric. At sign-in, the first explicit region in the
  browser's Accept-Language header selects pounds and feet/inches for US, LR or
  MM and metric otherwise, and marks the units inferred. Without an explicit
  region nothing is written and the source stays default. Inference is
  best-effort and never affects the sign-in response. Existing sessions infer at
  their next sign-in.
  Infer only once while the units source is default; never override a user choice.
  Record whether the units are default, inferred or chosen by the user.
- Optional profile data: height (stored in centimetres) and sex (an ADR defines
  the allowed values). No date of birth, BMI or other derived metric in v1.
- Profile values are health data: owner-scoped, excluded from logs, included in
  backups and the JSON export, and used in a report only when the user opts in
  for that report.
- Settings the Android app needs (time zone, language, units) are synchronised.

### 17.4 Localisation

- The UI is available in English and German. The locale comes from the user's
  setting (a preference-only cookie validated against an allow-list, documented
  in an ADR like the theme cookie), then Accept-Language, then English. No
  locale prefix in URLs. ADR 0012 refines the order: a language chosen in the
  account, then the cookie, then a language inferred once at sign-in, then
  Accept-Language, then English. The allow-list is the set of valid catalogues.
- Adding a further language is a catalogue-only change (a file and its
  glossary); no code, migration or configuration lists languages. Plurals use
  the CLDR categories of each language (zero, one, two, few, many, other), and
  tests enforce them per catalogue.
- All user-visible text comes from message catalogs. Tests fail when catalogs
  differ in keys or placeholders. Server errors are mapped from error codes and
  never shown as raw English server messages.
- Numbers and dates are formatted per locale without changing stored decimals.
  Numeric inputs accept the locale's decimal separator, parsed strictly. The
  API, CSV and JSON export headers and stored values stay canonical.
- A glossary fixes German terminology and the form of address. PDF reports use
  the same catalogs and German fixtures (section 10.1).
- A browser smoke suite runs the main flows in German. Accessible names and
  the axe checks run in both languages.
- Android uses the same terminology; an ADR decides whether catalogs are shared
  or generated.

### 17.5 Lab report storage and OCR (post-v1 module)

Outside v1. "No AI interpretation" stays in force: OCR extracts printed text and
never interprets results.

- Upload PDF or image: allow-listed types verified by content, size and page
  limits. Random file names, stored outside any web root, never fetched from
  URLs, never served publicly.
- Processing runs locally in an isolated worker (non-root, no network, CPU,
  memory and time limits). No cloud OCR or other third-party service. The
  engine must work on a CPU-only host with German and English; the ADR names it
  and states its limits.
- OCR produces draft lines only. The user reviews each value beside the source
  image and confirms or corrects it. Unconfirmed values never appear in charts,
  reports or exports. No accuracy claim is made.
- A confirmed line stores what is printed: analyte label, value (decimal-safe or
  non-numeric text), unit, reference range text, printed flag if any, collection
  date, optional laboratory and note. The system never computes normal or
  abnormal flags.
- Trending an analyte requires the user to confirm that lines share the same
  analyte and unit.
- Stored files and values are included in encrypted backups, the restore drill
  and the JSON export. Deleting a report deletes its file and values.
- The threat model covers malicious files, decompression bombs and log leakage.
  OCR text is never logged. Tests use synthetic English and German fixtures only.

### 17.6 Sleep tracker and Health Connect (post-v1 module, Android)

This replaces the Health Connect non-goal in section 2 for this module only.

- Built-in sleep tracker: sessions with start, end and total duration, manual on
  web and Android. Sleep stages are out of scope unless an ADR adds them.
- Import is read-only, opt-in per data type (steps, heart rate, sleep) and
  revocable. Nothing is written back. Data goes only to the user's own server.
- Steps are stored as daily totals, heart rate as daily summaries (minimum,
  average, maximum, sample count) rather than raw series unless an ADR decides
  otherwise, sleep as sessions.
- Imported entries carry source metadata (origin app or device, record
  identifier), are deduplicated by record identifier, are marked as imported,
  and can be excluded or deleted but not silently edited.
- Import runs on app open and on a manual Import now action. Background import
  and history beyond the platform's default window are optional and need their
  own permissions.
- Live heart-rate streaming from a watch is out of scope and needs its own ADR.
- Disabling an import type stops it. The user chooses whether to keep or delete
  data already imported.

### 17.7 Open decisions (resolve in the relevant milestone's ADR)

- German form of address: decided in milestone 2d (ADR 0012): "du", with
  neutral wording wherever possible.
- Mood scale labels and aggregation.
- Allocation of cigarette period counts to days.
- Lab files in the database or on a volume, the OCR engine, and whether lab data
  syncs to Android or stays server-side with upload only.
- Whether Health Connect raw heart-rate series is ever stored.
