# ADR 0022: Tracker registry and presentation

Status: accepted.

Implementation status (milestone 2b checkpoints 1, 2 and 3 verified):

- Shared kind metadata, validation and aggregation exist.
- The exhaustive web registry exists.
- The diary flows run in a framework-independent machine with a kind-adapter seam.
  The adapter contract and shared flow messages are separate small modules. BP,
  numeric, count and duration adapters and form renderers are exposed.
- Pending envelopes and locks are keyed by tracker and entry. Tracker switching and
  cross-tracker editing go through discard confirmation. Fake-adapter unit tests verify
  this.
- Cross-tracker history, its tracker filter, generic rows and the add chooser are
  implemented. The batched overview, generic aggregation API and detail pages are
  implemented and verified in checkpoint 3. Scalar charts are implemented in checkpoint 4.
  Verification results and production screenshots are recorded in [STATUS](../STATUS.md).

## Context

SPEC §§3.1, 5.1, 9 and 17.2 require typed tracker values, exact measurements,
shared aggregation rules and consistent charts and accessible tables. Web
renderers cannot be reused directly by the Android app.

## Decision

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
BP presentation remains compatible through the generic detail endpoint.

`GET /api/v1/dashboard/overview` returns active tracker configuration and summaries,
never chart points. `GET /api/v1/trackers/{trackerId}/dashboard` returns a scalar
summary and chart/table points; BP returns its existing dashboard shape under
`dashboard`. Each request materializes its result in one PostgreSQL repeatable-read
transaction. Overview statistics and latest values are batched across the active
directory, rather than queried separately for each tracker. Every tracker and entry query includes the owner; deleted entries
are excluded. The overview orders built-ins first, then creation time and identifier.
Detail reads also permit archived trackers. Both routes validate their inputs and
outputs and use the standard private/no-store response and method-not-allowed helpers.

Exact numeric summaries contain latest, count, decimal sum/sample-count mean,
minimum and maximum. Count and duration summaries contain exact string totals and
entry counts (duration totals are seconds). PostgreSQL computes exact sums and
extrema without loading an unbounded raw history; the shared domain statistics
adapter applies the same summary rules as the in-memory aggregation functions.
Numeric detail returns raw points up to 1,000 observations, otherwise daily points.
Count and duration always return daily points. Daily points enumerate the local
range and carry `observed`, `sampleCount` and a nullable summary: an observed zero
has a nonzero sample count, while no observation has no summary. No missing-day
drawing policy is implicit: totals components accept `missingDays: 'gap' | 'zero'`,
defaulting to a gap labelled "No entries". An explicit zero placeholder retains its
unobserved status and zero samples; it never changes summaries or table values.
BP retains its existing raw/daily threshold and shape.

The root page is a summary-card overview; `/trackers/[trackerId]` is the detail
destination. BP reuses its existing dashboard components and receives the compatible
dashboard from the generic detail response. The unused old BP HTTP endpoint is removed in checkpoint 4 after capturing its raw and
daily parity outputs as synthetic fixtures. The generic detail response is tested against
those outputs; the restore drill now reads that endpoint too.
Scalar detail renders KPIs, charts, tooltips and an accessible table from one response.
Individual values remain exact; numeric means alone use explicitly labelled display
rounding (configured precision, or one decimal place when it is unset).
The Dashboard navigation item remains active on detail pages. Range-driven overview,
detail and recent-reading effects are gated by the visible route; the shared history
list only loads for History or the single-BP detail that consumes it.
HTTP tests prove raw/daily parity between the generic BP detail and captured legacy fixtures.
Browser tests prove that changing the range after visiting several details refetches
only the visible page; the overview issues one batched summary request.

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

Totals contain observed values only. The cigarettes/coffee ADR may change their
explicit drawing policy later; observed zero remains distinct from no entries.

Numeric charts use unconnected diamonds for raw values or daily means, with a dashed
measurement-weighted period mean only at two or more samples. Count uses solid bars
and hollow circles for observed zero; duration uses outlined bars and square zero
markers. Units never share an axis; duration coordinates are seconds, while text also
shows exact hours/minutes/seconds. Coordinate projections support negative values and
large or tiny magnitudes; exact decimal strings and rational mean inputs remain in text.
Charts use existing contrast-tested series tokens, never clinical colours.

Keep the overview summary-only at this checkpoint. A trailing 31-day series could be
mistaken for the entire selected range (which can span 365 days); sampling it would
no longer be a daily series. Generic overview sparklines are therefore not recommended
or implemented here. A future bounded series must label its own dates and semantics,
remain in the overview's snapshot and avoid one request per tracker. Any sparkline
is decorative (`aria-hidden`) with a text summary, following the existing BP component.

Built-in tracker names are display text and come from the message catalogues
(`trackers.<registry key>.name`, [ADR 0012](0012-localisation.md)). Since milestone
2d.5 the stored name is nullable for built-in trackers (`NULL` = the built-in name in
the reader's language), so a stored name is shown only for custom trackers or a
user's rename. A database check keeps the name required for custom trackers.

`/api/v1` is not released yet, and v1 may change until the first release. The
nullable `name` in tracker responses therefore stays in v1 without a new API
version or a compatibility layer. A tracker create request is either a custom
tracker with a required name or a built-in tracker whose name may be null; the
OpenAPI document expresses both alternatives. After the first release, an
incompatible change needs a new API version.

## Consequences

Adding a kind requires a typed contract and domain rules before a web renderer.
Rating and period counts remain deferred to their own ADRs. Android may mirror
the visual vocabulary but uses its own native components.
