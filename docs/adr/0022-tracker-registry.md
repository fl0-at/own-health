# ADR 0022: Tracker registry and presentation

Status: draft; milestone 2b is in progress.

Implementation status (milestone 2b checkpoints 1 and 2 done and verified):

- Shared kind metadata, validation and aggregation exist.
- The exhaustive web registry exists.
- The diary flows run in a framework-independent machine with a kind-adapter seam.
  The adapter contract and shared flow messages are separate small modules. BP,
  numeric, count and duration adapters and form renderers are exposed.
- Pending envelopes and locks are keyed by tracker and entry. Tracker switching and
  cross-tracker editing go through discard confirmation. Fake-adapter unit tests verify
  this.
- Cross-tracker history, its tracker filter, generic rows and the add chooser are
  implemented. Overview, detail pages and generic charts remain deferred to checkpoints
  3 and 4. Checkpoint 2's final verification is recorded in STATUS.

## Context

SPEC §§3.1, 5.1, 9 and 17.2 require typed tracker values, exact measurements,
shared aggregation rules and consistent charts and accessible tables. Web
renderers cannot be reused directly by the Android app.

## Proposed decision

Keep tracker kind metadata, validation, KPI definitions and aggregation rules
in the platform-neutral domain package. Web components register renderers for
forms, rows, KPIs, charts and table columns separately. Tracker records supply
their name, unit, display precision and optional non-clinical bounds. The
existing wire kinds `numeric` and `count` correspond to scalar measurements
and count events respectively.

Display individual values exactly as stored. Apply configured display precision
to aggregates and chart ticks, with explicit rounding only for display. Retain
exact aggregate inputs for text and cross-platform consistency. Marker shapes,
dash patterns and text distinguish series independently of colour. Use local
inline SVG icons, with one default per kind and built-in overrides.

The overview receives all active tracker summaries in one owner-scoped request.
Built-in trackers precede custom trackers; each group is ordered by creation
time and then identifier. Archived trackers are excluded from the overview and
add chooser but remain available in the history filter.

Keep one form draft. An uncertain mutation retains its original envelope and
locks the relevant tracker and entry, not unrelated entries or trackers. This
allows a future one-tap event to proceed while another save is uncertain.
The existing BP endpoint remains compatible.

History uses `GET /api/v1/entries` with an optional tracker filter, independent of
the single form draft. Its existing cursor is bound to the filter, inclusive local-date
range and display time zone; changing any of these starts at the first page. Archived
entries retain their tracker name, icon and values, with an archive label and read-only
explanation. Both row actions and the machine prevent archived-entry mutations.
History also stays readable when all trackers are archived; Add then explains that
there is no active tracker, using StatePanel.
The existing BP dashboard's recent list remains BP-only, independent of history filtering
and mixed-history pagination; with multiple trackers it makes one bounded BP list request.

Add opens the existing form directly with one active tracker. With multiple active
trackers it opens a native modal chooser, styled as a bottom sheet on phones and a
centred dialog on desktop. Archived trackers are excluded. The directory orders built-ins
first, then creation time and identifier within each group. Choosing a different tracker
uses the existing discard confirmation. In-flight and uncertain drafts reopen directly,
so their retained envelopes are not replaced.

Numeric forms parse plain decimal strings without floating-point conversion, rounding
or clamping. Count accepts whole numbers including zero. Duration uses whole **Hours**
and **Minutes (0–59)**, stored as `hours × 3600 + minutes × 60` integer seconds. When an
existing duration has leftover seconds, **Seconds (0–59)** is also editable and preserved
in the total; a note-only edit never drops these seconds. The storage maximum remains
2147483647 seconds. Duration summaries show hours, minutes and nonzero seconds.
All forms share notes, measurement-time correction, save/retry, reconciliation and
version-conflict controls.

Configured non-clinical bounds use exact shared comparisons (duration bounds are in
seconds). Out-of-bounds values use `ConfirmDialog` and the existing
`confirmUnusualValue` flag, never clamp. Confirmation belongs to the draft values and
is cleared on a value change, tracker change or completed save; uncertain retries retain
the identical confirmed envelope. Display precision is identified in the numeric form
but never rounds individual readings.

Totals contain observed values only. Whether an unobserved day is represented
as a gap or zero remains an explicit decision for the cigarettes/coffee ADR;
an observed zero is distinct from a missing observation.

## Consequences

Adding a kind requires a typed contract and domain rules before a web renderer.
Rating and period counts remain deferred to their own ADRs. Android may mirror
the visual vocabulary but uses its own native components.
