# ADR 0011: Settings and profile data

Status: accepted design; implementation is in progress. See [STATUS](../STATUS.md)
for implemented and verified behavior.

## Context

SPEC §17.3 requires typed, versioned, owner-scoped settings and optional profile
data. Profile values are health data. German localisation, Android sync, JSON
export and reports are later milestones and must not be presented as complete.

## Decisions

Store settings and profile separately from account and session records, each with
an owner key, schema version and optimistic version. Defaults are Europe/Vienna,
kg and cm. Profile height is a nullable exact decimal in centimetres; sex is
nullable, or female, male, diverse or prefer not to say. A null means not
specified and is distinct from prefer not to say. No date of birth or derived
metric is stored.

The units source is default, inferred or user. A pure domain function examines
explicit region subtags in the language list, without maximizing bare
languages: the first explicit region selects lb and ft/in for US, LR or MM,
and kg and cm for any other region. On successful sign-in, the server uses the
browser's Accept-Language header and atomically writes only while the source
remains default. If no tag has an explicit region (bare languages, `*`, invalid
tags or no header), no units are written and the units source stays default
(the language may still be inferred, see below). Inference
is best-effort: a failed write never fails or changes the sign-in response and
is logged as `settings.inference.failed` with only the error class name. A
concurrent user choice is never overwritten. A settings-page save that changes
weight or height units marks the source user; saving only the time zone keeps
the source. The page explains the source. Login avoids a UI change
in checkpoints 1–3 and keeps GET side-effect-free; Accept-Language can be
reduced or modified by the browser or a proxy. Existing signed-in sessions do
not infer until their next sign-in.

GET and PATCH settings and profile are separate owner-scoped resources. PATCH
uses an atomic optimistic version predicate rather than mutation receipts.
Conflict returns the current resource; a client with an uncertain response
reconciles by fetching current values. This protects low-entropy profile values
from durable request digests. Future sync must define its own reconciliation
and apply the same authorization and domain rules.

New entries use the device zone. Day boundaries, aggregates and display use the
settings zone; reports default to it but allow an explicit override. A time
correction for an existing entry uses its original zone, explicitly labelled.
Changing settings never rewrites entries.

Checkpoint 5 implements this split (option B), starting with domain DST tests:

- The shared layout loads the settings zone on the server, so there is no
  "Detecting…" state. Dashboards, charts, history, aggregates and the date-range
  presets use it. The top-bar chip shows it and links to Settings; when the
  device zone is a different zone, a short plain-text note says so. Without
  settings, the dashboards and history show "Settings unavailable" and no days.
- The entry form labels the zone it reads: "Time in X (this device)" for new
  entries, and the entry's original zone for a time correction. Rows show the
  original zone and time only when they differ from the settings zone.
- `/api/v1` keeps the explicit `timeZone` parameter on every day-based query;
  the server holds no hidden display zone. A changed setting reloads history
  from page 1.
- The Settings time-zone select lists the zones both PostgreSQL
  (`pg_timezone_names`, which draws the day boundaries) and Node know, grouped
  by region; the saved value is always listed. The PATCH validates against both
  again. Browsers report ICU names, often old aliases (`Asia/Calcutta`) that
  the PostgreSQL image does not ship, so the list comes from the server, and
  "Use this device's zone" picks the listed name of the device's zone. Zone
  names are compared by their ICU canonical form, so an alias is not reported
  as a different zone.
  Entry original zones may still contain such legacy aliases; they are display
  metadata only and are never passed to PostgreSQL for zone validation or
  day-boundary queries.

Weight remains stored in kg; height remains stored in cm. Display conversions
to pounds and inches use one decimal, rounding half to even. Entering pounds is
deferred to milestone 3; its ADR will decide the conversion and storage policy,
with rounding to six decimal places the current preference, not a decision.
Settings show no theme control: theme remains a per-device cookie (ADR 0009).

Checkpoint 4 implements server-loaded `/settings` and its separate units/profile
forms. The shared layout loads settings only; profile is loaded only by that page.
The settings provider updates immediately after a save. Browser detection previews
the same explicit-region inference and requires a user save. Conflicts compare
current and proposed values and apply only changed fields to the current version.
An uncertain response is reconciled with a GET and comparison of proposed fields.
Unchanged height is not written from its rounded feet/inches display. Leaving with
unsaved edits has no warning or persistent draft. Load/save failures retain edits
and offer retry/sign-in; clearing saved profile values requires confirmation.
Checkpoint 4 included no time-zone control; checkpoint 5 adds it (above).

Language was deferred to milestone 2d. Settings schema version 2 adds `locale`
and `localeSource` (`default`, `inferred`, `user`). The inference reuses the
sign-in step above in the same atomic update and also writes only while the source
is `default`; the first negotiated language is recorded, English included. Versioning, validation against the catalogue registry and the
`ownhealth-locale` cookie are defined in
[ADR 0012](0012-localisation.md).

`/api/v1` is not released yet, and v1 may change until the first release. Settings
schema version 2 therefore replaces version 1 in responses without a new API
version or a compatibility layer. PATCH still accepts `schemaVersion: 1` for unit
and time-zone changes and requires 2 for `locale` or `localeSource`; the OpenAPI
document expresses these alternatives. After the first release, an incompatible
change needs a new API version.

Profile values are never logged. Backups include them. Milestone 4c must include
them in versioned JSON export and include them in a report only with explicit
opt-in for that report. Earlier backups can retain cleared values. The scope of
profile synchronization requires a future Android ADR; settings needed by
Android are synchronized in milestone 4b.
