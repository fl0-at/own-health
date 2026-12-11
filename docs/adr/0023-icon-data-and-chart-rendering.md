# ADR 0023: Icon data and chart rendering

Status: accepted (2026-12-10); the chart part is implemented in milestone 2e steps 9–11.

## Context

Milestone 2e ([UI rework](../ui-rework.md)) replaces the hand-drawn icons with Phosphor
and the Recharts scatter charts with bar-only charts. Both must render in Server and
Client Components, make no remote requests, keep the bundle checks green and be
reusable by the Android app (SPEC §3.3: web code is never assumed to run there).

Measured on 2026-12-10 with esbuild (minified, tree-shaken, React external) for the 35
icons the spec maps, 13 of them also in Fill:

| Approach                                          | Minified |    gzip | One icon (gzip) |
| ------------------------------------------------- | -------: | ------: | --------------: |
| `@phosphor-icons/react` 2.1.10 (client or `/ssr`) |  97.4 KB | 21.9 KB |         0.83 KB |
| Copied path data, Regular plus the needed Fill    |  18.7 KB |  5.3 KB |         0.39 KB |

The React package carries all six weights in every icon component; the app uses two.

## Decision

### Icons

- **Copied path data, not the React package.** `@ownhealth/icons` is a data-only
  workspace package: one named export `{ regular, fill? }` per icon (so bundles carry only
  the icons they import), one SVG path per weight on a
  256 × 256 view box. No DOM, no React, no runtime dependency; it is platform-neutral
  like the tokens.
- The data is generated from the pinned `@phosphor-icons/core` (a development dependency
  of the generator only) for the names in `scripts/icon-list.ts`, and committed. A unit
  test regenerates it and fails when the committed file is stale.
- The web renders it with `components/ui/icon.tsx`, a context-free component that works
  the same in Server and Client Components. The `/ssr` import rule and
  `optimizePackageImports` are therefore not needed.
- Android renders the same path strings (VectorDrawable or `react-native-svg`).
- Icon names are a vocabulary of `@ownhealth/icons`; `@ownhealth/design-tokens` holds only
  the platform-neutral `iconSize` scale.
- Licence: MIT; the notice is in `THIRD_PARTY_NOTICES.md`, which the image copies.

### Charts

- Charts become plain SVG components with pure, unit-tested layout functions
  (`barLayout()`, day grouping, exact daily means). Day slots with a varying number of
  bars per day are awkward in Recharts, and the pure functions are a 1:1 template for
  the native renderer.
- Recharts leaves the web bundle once every chart is converted (done in step 11: the
  signed-in pages went from 386–389 to 271–275 KiB gzip).
- Value ticks (pulse, numeric) never need daily averaging on the client: when a day's
  ticks do not fit side by side they stand one above the other in the day's slot
  (`placeTicks()`), because ticks, unlike bars, do not hide each other.

## Consequences

- Adding an icon is a list entry plus a generator run; upgrading Phosphor is a catalogue
  change plus a run, reviewed as a diff of path data.
- `check:bundle` measures client JavaScript per page against budgets, so a regression
  such as switching to the React package (about +16.6 KB gzip) fails the check.
- Turbopack tree-shakes by module, not by chunk: the one generated module keeps every icon
  that any page imports, and each chunk that needs an icon carries that whole module.
  After the icon swap (step 8) the sign-in page therefore carries the shell and tracker
  icons it never draws (about 3 KiB gzip). Measured on 2026-12-11, one module per icon
  behind a barrel fixes that (sign-in 153.7 → 150.7 KiB) but costs the signed-in pages
  about 1.4 KiB (settings 389.0 → 390.4 KiB, over its 390 KiB budget): every module carries
  its own wrapper, and gzip compresses the path data per chunk. The single module stays
  until removing Recharts (step 11) frees room; then the split is worth measuring again.
- The chart components own their accessibility (one tab stop, readout, data table)
  instead of inheriting Recharts' defaults.
