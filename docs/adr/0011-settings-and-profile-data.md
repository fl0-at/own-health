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
tags or no header), nothing is written and the source stays default. Inference
is best-effort: a failed write never fails or changes the sign-in response and
is logged as `settings.inference.failed` with only the error class name. A
concurrent user choice is never overwritten. A settings-page save
marks the source user. The page explains the source. Login avoids a UI change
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
Changing settings never rewrites entries. The display/capture split is checkpoint
5 and must start with DST unit tests. Until then the existing browser-zone
behavior remains in effect.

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
No time-zone control or changed time semantics is included in checkpoint 4.

Language is deferred to milestone 2d. A later schema version may add a locale
field; ADR 0012 must define its versioning and preference cookie. No locale
setting or placeholder control is implemented in 2c.

Profile values are never logged. Backups include them. Milestone 4c must include
them in versioned JSON export and include them in a report only with explicit
opt-in for that report. Earlier backups can retain cleared values. The scope of
profile synchronization requires a future Android ADR; settings needed by
Android are synchronized in milestone 4b.
