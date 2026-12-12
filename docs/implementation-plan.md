# Implementation plan

This plan follows `docs/SPEC.md` §17.1, which supersedes the earlier delivery order in
§15. The existing foundation and blood-pressure web diary remain the implemented baseline;
their verified state is recorded in `docs/STATUS.md`. The ADR numbers below are reserved
planning references, not created ADRs. Write an ADR when its milestone begins and its
decisions are settled; do not create empty ADR stubs.

Every milestone updates `docs/STATUS.md`, adds tests for new behavior, records security-
relevant decisions in ADRs, and ends with `pnpm verify`, `pnpm test:compose` and
`pnpm test:restore`. A gate is complete only when its result is recorded in STATUS.

## 1. Review fixes

Close the findings of the UI redesign review: lint rule, test runner, overflow check and
documentation.

- **Dependencies:** Existing UI redesign checkpoint and review findings.
- **ADRs:** None planned; record any security-relevant decision in the affected existing
  ADR.
- **Exit criteria:** Each review finding is fixed and covered by an appropriate test or
  check; documentation matches behavior; all three final-gate commands pass and are
  recorded. Carry-forward foundation work remains tracked here: observe a real CI run,
  add the update/rollback guide (SPEC §12), and add `jsx-a11y` linting when compatible
  with the pinned ESLint version.

## 2. Multi-tracker preparation

### 2a. Generic entry model and shared mutation core

- **Dependencies:** Milestone 1.
- **ADRs:** Planned ADR 0010, _Generic entry model and shared mutation core_.
- **Exit criteria:** Typed, versioned payloads and strict validation are shared by the
  web and future sync entry points; create is idempotent and updates use optimistic
  versions; BP uses the shared model without behavior change; PostgreSQL and contract
  tests cover ownership, validation, replay and version conflicts; final gate passes.

### 2b. UI generalisation

- **Dependencies:** Milestone 2a.
- **ADRs:** Accepted ADR 0022 defines the shared rules and web renderer boundary.
  ADR 0010 remains accepted, reconciled with milestone 2a verification and route retirement.
- **Architecture:** Kind metadata, validation, KPI definitions and aggregation rules
  live in a platform-neutral shared package; web renderers remain in the web app. BP
  retains its existing dashboard behavior through the generic detail response. Individual values display exactly
  as stored; configured display precision applies to aggregates and chart ticks. Icons
  are local inline SVGs, with a default per kind and built-in overrides.
- **Overview:** One owner-scoped batched endpoint returns summaries of all active trackers,
  not one request per tracker. Sort built-ins first, then by creation time with an
  identifier tie-break. Archived trackers are excluded from the overview and chooser,
  but remain available in the history filter.
- **Client state:** Keep one form draft, with uncertain mutation envelopes locked by
  tracker and entry. A future one-tap event for another tracker must be able to proceed
  while a save is uncertain. Preserve retry, reconciliation, conflict and discard flows.
- **Checkpoints:**
  1. Generalise the registry and provider without a visible BP change.
  2. Add cross-tracker history and the add flow.
  3. Add the batched overview API, generic aggregation and tracker detail pages.
  4. Add generic charts and finish accessibility coverage and documentation.
- **Checkpoint 1 status:** Done. Shared kind rules, the exhaustive web registry, a
  framework-independent diary machine parameterised by kind adapters (BP only), the
  tracker directory and selection state, per-envelope locks and cross-tracker discard
  confirmation are implemented and unit-tested. `pnpm verify` passed with no visible BP
  change.
- **Checkpoint 2 status:** Done and verified. Numeric, count and duration forms share
  the machine's save, retry, conflict
  and discard flows. History lists every tracker with an independent filter and
  filter/range/time-zone-bound pagination; archived rows are labelled and read-only.
  The add chooser is present only for multiple active trackers, with built-ins first.
  Tracker creation remains API-only. Targeted unit and PostgreSQL HTTP tests pass;
  browser/accessibility coverage and opt-in production screenshot capture are added.
  `pnpm verify` passed with 317 unit, 18 bootstrap, 62 database, 102 HTTP and 58 browser
  tests (three opt-in screenshot specs skipped); with screenshot capture enabled all 61
  browser tests passed. The 24 requested production screenshot variants are in
  `apps/web/screenshots/milestone-2b-b/history-add`. Results are recorded in STATUS.
  Overview and detail pages are implemented in checkpoint 3; generic charts remain
  for checkpoint 4.
- **Checkpoint 3 status:** Done and verified. Exact shared summaries and explicit observed/missing
  daily points; one owner-scoped snapshot per overview/detail request; contracts and
  OpenAPI; root summary cards and tracker detail pages. BP keeps its dashboard UI and
  compatible endpoint. Generic detail has KPIs and an accessible table, not charts.
  Focused domain, contract and PostgreSQL HTTP tests pass, including the numeric
  1,000/1,001 boundary, exact sums, observed zero, BP parity and concurrent snapshot
  reads. Browser tests prove overview batching and visible-only refetching after visiting
  several details; axe in both themes, 320 px, reduced motion and forced colours pass.
  The production screenshot matrix contains 60 full-page and 30 phone viewport images.
  Full `pnpm verify` passed with screenshots enabled and nothing skipped; actual counts
  are in [STATUS](STATUS.md). No tracker-management UI or new navigation destination was added.
- **Exit criteria:** Each checkpoint has focused verification and production-build
  screenshots. Tests cover multiple detail pages and verify that changing the range
  refetches only the visible page. After checkpoint 4, `pnpm verify`, `pnpm test:compose`
  and `pnpm test:restore` pass. Totals default to explicit gaps; the cigarettes/coffee
  ADR may choose a different explicit policy later. Missing observations are never
  silently treated as zero.
- **Checkpoint 4 status:** Scalar numeric scatter/daily means, count and duration
  daily bars, shared response-derived table/tooltip rows and KPIs are implemented.
  Totals use explicit gap/zero drawing policy, default gap with "No entries"; observed
  zero has a distinct marker. Generic overview stays summary-only (ADR 0022 explains
  why a bounded trailing sparkline is not recommended yet). The unused legacy BP route
  is removed with captured raw/daily parity fixtures and a migrated restore check.
  Chart accessibility walks include numeric daily fixtures. All targeted chart cases
  pass. Final `pnpm verify` passed with screenshots enabled: 331 unit tests including
  runner guards, 18 bootstrap, 62 database, 107 HTTP and 69 Chromium tests, no skips.
  `pnpm test:compose` passed 48/48; `pnpm test:restore` passed. All 96 aggregation
  screenshots are present and fresh in `apps/web/screenshots/milestone-2b-d-r3`,
  alongside BP and history/add captures (198 PNGs total). Actual results, initial
  failures and limitations are recorded in STATUS. No commit or deployment was made.

### 2c. Settings and profile

- **Dependencies:** Milestones 2a and 2b.
- **ADRs:** ADR 0011, _Settings and profile data_.
- **Checkpoints 1–3:** The approved documentation, owner-scoped database records,
  optimistic-versioned settings and profile APIs, exact unit conversions and
  region inference are implemented. Mutation receipt digests use a server-side HMAC
  key. Inference occurs at sign-in from `Accept-Language`, only for an explicit
  region tag, and is best-effort; existing sessions wait until their next
  sign-in. See STATUS for verification and operational limitations.
- **Checkpoint 4:** Settings and profile UI, sidebar and phone gear navigation,
  version conflict/retry/validation/clear states, browser detection preview and exact
  built-in weight lb display are implemented. The layout loads settings only and the
  profile stays on `/settings`; untouched height preserves exact stored cm. Leaving
  with unsaved edits has no warning. Verified with the unfiltered ordered gates:
  `pnpm verify` (349 unit, 18 bootstrap, 64 database, 117 HTTP and 87 browser tests,
  none skipped), `pnpm test:compose` (48/48 checks) and `pnpm test:restore` (passed;
  the runner reports no numerical test count). The 90 checkpoint-specific production
  screenshots and accessibility results are recorded in STATUS. No commit was made.
  Time-zone control and semantics were isolated in checkpoint 5.
- **Checkpoint 5:** DST unit tests came first, then the display/capture time-zone split
  (ADR 0011 option B): the Settings zone governs display, day boundaries and filters; new
  entries use the device zone; corrections use the entry's original zone. Settings adds
  a region-grouped zone select validated in Node and PostgreSQL. Verified with the
  unfiltered ordered gates: `pnpm verify` (368 unit, 18 bootstrap, 64 database, 118 HTTP
  and 92 browser tests, none skipped), `pnpm test:compose` (48/48 checks) and
  `pnpm test:restore` (passed). The 20 checkpoint-specific production screenshots are
  recorded in STATUS. No commit was made.
- **Exit criteria:** Typed, versioned, owner-scoped settings and optional profile values
  meet SPEC §17.3; profile data is excluded from logs and included in backups.
  JSON export and per-report profile consent are obligations for 4c; synchronized
  settings are an obligation for 4b. Tests verify the boundaries implemented in 2c;
  final gate passes.

### 2d. German localisation foundation

- **Dependencies:** Milestones 2b and 2c.
- **ADRs:** [ADR 0012](adr/0012-localisation.md), _Locale preference and message
  catalogues_ (use-intl, the locale cookie, the shared catalogue package; Android
  conversion is left to the Android ADR).
- **Checkpoints:**
  - 2d.1 package and checks, 2d.2 locale setting and cookie, 2d.3 shell, login and
    navigation. These are implemented without string extraction:
    - the catalogue package and its checks;
    - locale-aware decimal helpers;
    - settings schema version 2 with locale inference;
    - the locale cookie, `html lang`, and the login and Settings language controls;
    - the literal-text lint rule, with a temporary per-file baseline;
    - refusal of the test locales in the image;
    - the German Compose smoke check.
  - 2d.4 shell, navigation, login, `StatePanel`, `ConfirmDialog`, setup and
    expired-session states; 2d.5 dashboard, charts, legends, KPI cards and accessible
    tables, with built-in tracker names from catalogue keys and a nullable stored
    name; 2d.6 diary and forms (strict localised decimal input and display); 2d.7
    settings and errors (problem-code mapping, removal of raw-message fallbacks). Each
    area shrank the literal-text baseline; it reached zero at 2d.7 and was deleted.
    The non-blocking, case-insensitive duplicate-name warning moves to milestone 3,
    which adds the first UI that names trackers.
  - 2d.8: German catalogue review, the state walk in en and de (both themes, desktop,
    phone, 320 px), `en-XA` at phone width and 320 px, a smoke loop over every
    catalogue on disk, review screenshots and the final gates. Milestone 2d is
    finished ([STATUS](STATUS.md)).
- **Exit criteria:** English and German message catalogs have matching keys/placeholders;
  locale selection, strict localized decimal parsing, error-code mapping and German
  browser smoke/accessibility coverage meet SPEC §17.4 for existing screens; final gate
  passes. Future milestone 3 tracker screens must also meet these requirements.

### 2e. UI rework

- **Dependencies:** Milestone 2d.
- **Spec:** the working spec `docs/ui-rework.md` recorded the decisions of 2026-12-10
  (neutral Hairline direction, Iris accent, off-black dark theme, bar-only charts,
  Phosphor icons as copied path data, 14-day default range); at step 12 it was merged
  into [design-system.md](design-system.md) and deleted.
- **ADRs:** [ADR 0023](adr/0023-icon-data-and-chart-rendering.md), _Icon data and chart
  rendering_ (copied Phosphor path data in a data-only package; plain SVG charts
  replacing Recharts).
- **Steps:** each is small and keeps `pnpm check` green; the browser specs named per
  step run as well.
  1. Baseline: review screenshots `rework-0`, client-JS size per route in STATUS, and a
     size budget in `check:bundle`.
  2. Colour: neutral bases, Iris accent, `hover` and `selected` roles, neutral
     callouts; `*Subtle` roles and tinted fills retired. Interim chart series colours
     become neutral inks (shapes still separate them). Accessibility and forced-colour
     specs.
  3. Elevation and radius: shadows to `none`, hairline cards, scrims; `lg` 12, `xl` 16.
  4. Default range 14 days, presets 7/14/30/90/365.
  5. Icons foundation (moved ahead of the header, which needs the theme icons):
     `@ownhealth/icons` generator, data and freshness test, `<Icon>`, `iconSize` token,
     Phosphor notice, ADR 0023.
  6. Header: theme icon button with its panel (app shell and login), theme under
     Settings → Appearance, identity to the sidebar footer. Re-measure the banner
     budgets without raising them.
  7. Type: `pageTitle`, phone `kpi`, caption 13 px if the budgets allow (done: 13 px).
  8. Icon swap, one area at a time, deleting the hand-drawn icons (done).
  9. Chart foundation: pure `barLayout()` and day grouping with unit tests; `dataInk`,
     `meanLine`, `chartBaseline` tokens.
  10. BP bar chart in SVG with legend, readout, keyboard and forced colours.
  11. Pulse, numeric and weight value ticks; count and duration bars; sparklines;
      remove Recharts (the `series*` tokens went with the one data-mark rule) (done).
  12. Polish (buttons, fields, empty states, motion), full screenshots in en, de and
      en-XA, final `design-system.md`, STATUS and the final gates; delete
      `ui-rework.md` (done).
- **Exit criteria:** WCAG 2.2 AA in both themes with the ratios enforced by token tests;
  colour is never the only signal; no clinical styling; missing days never drawn as
  zero; exact values available as text; layout budgets unchanged and green in en, de and
  en-XA at 390 and 320 px and at 200 % zoom; tokens platform-neutral; no remote requests;
  bundle checks green; final gate passes.

## 3. Trackers and tracker management

- **Dependencies:** Milestones 2a–2d.
- **ADRs:** Planned ADR 0013, _Cigarette period-count allocation and overlap_; ADR 0014,
  _Mood scale and ordinal aggregation_; ADR 0015, _Custom tracker value and unit
  semantics_.
- **Exit criteria:** Cigarettes, weight, mood, coffee and custom trackers meet SPEC §17.2;
  tracker management supports create, rename, archive/restore, reorder and dashboard
  visibility; naming or renaming a tracker warns, without blocking, when the name matches
  another tracker or a built-in name in the current language (case-insensitive, decided in
  milestone 2d); shared domain aggregation fixtures agree across charts, accessible tables,
  reports and exports; localized tracker screens meet SPEC §17.4; tests cover period-count
  overlap, decimal-safe weight, ordinal mood aggregation and immutable tracker type;
  final gate passes.

## 4. Android, synchronisation, reports/exports, hardening and release

This step contains sequential gates; each gate is a milestone and has its own STATUS
entry and final gate.

### 4a. Android offline app

- **Dependencies:** Milestone 3 and the settings/localisation contracts from milestones
  2c and 2d.
- **ADRs:** Planned ADR 0016, _Android local persistence and lifecycle_, supplementing
  existing ADR 0007 where needed.
- **Exit criteria:** Android local storage, migrations, quick entry, charts, retention,
  credentials and durable outbox meet SPEC §§3.3, 5.3 and 8; an early vertical slice
  proves atomic entry/outbox persistence and recovery after process termination on a
  real device; final gate passes.

### 4b. Synchronisation and enrolment

- **Dependencies:** Milestones 2a and 4a.
- **ADRs:** Planned ADR 0017, _Synchronisation, enrolment and conflict recovery_.
- **Exit criteria:** Pairing, device management, idempotent mutations, bounded pull and
  snapshots, conflict handling, retention integration and home HTTPS setup meet
  SPEC §§7–8 and 14; PostgreSQL and Android tests cover replay, ownership, cursor safety,
  process death and recovery without dropping the outbox; final gate passes.

### 4c. Reports and exports

- **Dependencies:** Milestones 3, 2c, 2d and 4b.
- **ADRs:** Planned ADR 0018, _Report and export data handling_.
- **Exit criteria:** Historical PDF, CSV and versioned JSON exports meet SPEC §10;
  JSON export includes profile data, and each report includes profile values only on
  explicit per-report opt-in. Pending-upload warnings, report consent, locale, precision,
  injection resistance and layout/security tests pass; final gate passes.

### 4d. Hardening and release

- **Dependencies:** Milestones 4a–4c.
- **ADRs:** Planned ADR 0019, _Release security and remote-access gate_, including any
  security-relevant release decisions; public deployment remains blocked until its
  required MFA/passkey decision and implementation are verified.
- **Exit criteria:** End-to-end and dependency reviews, operational documentation,
  update/rollback guidance, real CI verification, and the optional remote-access guide
  are complete; the threat model and STATUS reflect residual risks; all release gates
  pass. Do not claim release readiness or public-deployment security without recorded
  verification.

## 5. Lab reports (post-v1 module)

- **Dependencies:** Milestones 4b–4d, including backup/restore and JSON export support.
- **ADRs:** Planned ADR 0020, _Lab-file storage, local OCR isolation and sync scope_;
  it names the OCR engine and resolves whether lab data syncs to Android.
- **Exit criteria:** Upload validation, isolated local OCR, human confirmation, confirmed
  storage, deletion, encrypted backup/restore and JSON export meet SPEC §17.5; malicious
  file, resource-limit, log-leakage and synthetic English/German fixture tests pass; no
  unconfirmed OCR value reaches charts, reports or exports; final gate passes.

## 6. Built-in sleep tracker and Health Connect import (post-v1 module, Android)

- **Dependencies:** Milestones 3, 4a and 4b, plus the settings and localization work in
  milestones 2c and 2d.
- **ADRs:** Planned ADR 0021, _Sleep sessions and Health Connect import/data lifecycle_;
  it resolves the scope and retention of imported heart-rate data, including whether
  raw series are stored.
- **Exit criteria:** Manual sleep sessions and opt-in, read-only, revocable Health
  Connect imports meet SPEC §17.6; record deduplication/source metadata, import
  disabling and keep/delete choices are tested; data is sent only to the user's own
  server and nothing is written back; final gate passes.

## Standing obligations

- Read the relevant part of `docs/SPEC.md` first and surface conflicts rather than
  silently resolving them.
- Check current documentation before adding or upgrading a dependency.
- PostgreSQL behavior is tested against PostgreSQL, never SQLite or mocks.
- Update `docs/STATUS.md` and the affected threat-model/ADR documentation; record only
  verification actually run.
- Keep operational limitations and deferred features explicit.
