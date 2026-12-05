# ADR 0022: Tracker registry and presentation

Status: draft; milestone 2b is in progress.

Implementation status (milestone 2b checkpoint 1 done):

- Shared kind metadata, validation and aggregation exist.
- The exhaustive web registry exists.
- The diary flows run in a framework-independent machine with a kind-adapter seam. BP is
  the only exposed adapter.
- Pending envelopes and locks are keyed by tracker and entry. Tracker switching and
  cross-tracker editing go through discard confirmation. Fake-adapter unit tests verify
  this.
- No non-BP UI exists yet. Overview, detail pages, history filter, chooser and generic
  charts are still the intended end state.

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

Totals contain observed values only. Whether an unobserved day is represented
as a gap or zero remains an explicit decision for the cigarettes/coffee ADR;
an observed zero is distinct from a missing observation.

## Consequences

Adding a kind requires a typed contract and domain rules before a web renderer.
Rating and period counts remain deferred to their own ADRs. Android may mirror
the visual vocabulary but uses its own native components.
