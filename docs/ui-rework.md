# UI rework (milestone 2e): decided design

This is the working spec for milestone 2e
([implementation plan](implementation-plan.md#2e-ui-rework)). It records what was decided
on 2026-12-10 after the design brainstorm, and the values each step implements.
`docs/design-system.md` stays the description of what is implemented; each step moves the
parts it ships from here into that document. When the milestone is finished, this file is
deleted.

## Decisions

| Topic                | Decision                                                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Direction            | **Hairline**: neutral surfaces, cards drawn by a 1 px hairline plus a surface step, no shadows.                                                                      |
| Accent               | **Iris**: `#4B4FC0` light, `#A9ACFF` dark. Used for interactive and selected things.                                                                                 |
| Chart data colour    | Changed later on 2026-12-10: every data mark on every chart uses `dataInk`, a muted Iris; the selected mark is full Iris plus a ring. The `series*` tokens are gone. |
| Dark background      | Off-black `#121212`, one dark theme (no extra true-black option).                                                                                                    |
| Theme control        | Stays in the header on every layout as a 44 px icon button that opens a three-option panel (System, Light, Dark). Settings gets the same choice under Appearance.    |
| Default range        | **14 days** everywhere (phone, tablet, desktop). Presets become 7, 14, 30, 90 and 365 days.                                                                          |
| BP chart             | Bars only: one bar per reading, diastolic at the bottom, systolic at the top. Individual bars side by side when they fit, daily averages otherwise.                  |
| Diastolic ≥ systolic | Drawn as an outlined bar, with a legend line shown only when such a bar is present.                                                                                  |
| Icons                | Phosphor, Regular as base, Fill only for selected states, no Duotone. Path data copied into a data-only workspace package, not the React package.                    |
| Weight icon          | Phosphor `Scales` (balance scale) for now.                                                                                                                           |
| Brand mark           | Our own heart mark stays.                                                                                                                                            |
| Success colour       | Stays green, always with the CheckCircle icon and text.                                                                                                              |
| Mean labels          | Legend only; no direct labels at the line ends.                                                                                                                      |
| Totals tables        | Unchanged (one row per day); revisit after the 14-day default ships.                                                                                                 |
| Caption size         | 13 px (weight 400, line height 16): no layout budget needed raising (step 7); the stress headroom at 320 px is smaller, see the type section.                        |
| Bundle budget        | `check:bundle` gains a client-JS size budget in step 1.                                                                                                              |

## Colour

All neutrals have R = G = B. No surface carries a tint.

| Role             | Light              | Dark               | Notes                                                        |
| ---------------- | ------------------ | ------------------ | ------------------------------------------------------------ |
| `bg`             | `#FFFFFF`          | `#121212`          | page, top bar, bottom bar                                    |
| `surface`        | `#FFFFFF`          | `#1A1A1A`          | cards (with hairline)                                        |
| `surfaceRaised`  | `#FFFFFF`          | `#232323`          | sheet, dialog, panels (with hairline and scrim)              |
| `surfaceSunken`  | `#F5F5F5`          | `#1C1C1C`          | tonal fills: table headers, chips, inputs on raised surfaces |
| `hover` (new)    | `#F0F0F0`          | `#262626`          | neutral hover fill                                           |
| `selected` (new) | `#EBEBEB`          | `#2E2E2E`          | neutral selected fill (replaces `accentSubtle`)              |
| `border`         | `#E5E5E5`          | `#2E2E2E`          | hairline, decorative                                         |
| `borderStrong`   | `#858585`          | `#7C7C7C`          | inputs, outlined controls, chart baseline                    |
| `overlay`        | `rgba(0,0,0,0.40)` | `rgba(0,0,0,0.60)` | scrim                                                        |
| `text`           | `#171717`          | `#EDEDED`          |                                                              |
| `textMuted`      | `#5E5E5E`          | `#A3A3A3`          |                                                              |
| `accent`         | `#4B4FC0`          | `#A9ACFF`          | Iris                                                         |
| `accentHover`    | `#3C3FA0`          | `#C0C2FF`          |                                                              |
| `textOnAccent`   | `#FFFFFF`          | `#0E0E0E`          |                                                              |
| `focusRing`      | `#4B4FC0`          | `#A9ACFF`          |                                                              |
| `danger`         | `#B3261E`          | `#FF8A80`          | action outcomes only                                         |
| `success`        | `#1D6B3B`          | `#7FCB98`          | action outcomes only                                         |
| `dataInk` (new)  | `#727BB6`          | `#898CC8`          | chart data marks, muted Iris, shared by every chart          |
| `meanLine` (new) | `#6B6B6B`          | `#8F8F8F`          | mean lines on every chart, sparklines included               |
| `chartGrid`      | `#EDEDED`          | `#262626`          | decorative                                                   |
| `chartAxis`      | `#5E5E5E`          | `#A3A3A3`          | tick labels (= `textMuted`)                                  |

Computed WCAG ratios (the token tests enforce them):

- Light: text 17.93 on white, 15.04 on `selected`; muted 6.48 / 5.44; Iris 6.61 / 5.54;
  borderStrong 3.69 / 3.10; dataInk 4.02 / 3.37; meanLine 5.33 / 4.47; danger 6.54; success
  6.52. Text on Iris 6.61, on hover 8.71.
- Dark: text 16.00 on bg, 11.60 on `selected`; muted 7.43 / 5.38; Iris 8.95 / 6.49;
  borderStrong 4.49 / 3.25; dataInk 5.93 / 4.30 (5.51 on cards); meanLine 5.79 / 4.20; danger 8.21; success
  9.72. Text on Iris 9.22, on hover 11.40.
- Iris against danger: OKLab ΔE 29.2 light, 20.8 dark. Against success: 25.1 / 20.1.
- `dataInk` is Iris at about half the chroma (OKLCH 0.600 0.091 277 light, 0.661 0.089 282
  dark). Against danger: ΔE 24.9 / 21.1. Against the full accent: ΔE 13.7 / 11.7, contrast
  1.64 / 1.51, so the selected bar is also marked by a ring, never by colour alone.

**Data-mark rule (one rule for every chart).** Every data mark uses `dataInk`: BP bars,
pulse and numeric (weight) points, count and duration bars, sparkline bars and markers,
and the legend swatches of those marks. The selected or focused mark is full accent plus a
non-colour cue: a 2 px ring at 3 px offset, and a hollow mark stays hollow with an accent
stroke. Mean lines, baselines, grid lines, axis labels and gap markers stay neutral, and so
does the brand mark. Where two series share a chart they differ by shape, line style or
label, never by colour alone. No red, green or amber in any chart.

**Accent rule.** Accent appears on links, the primary button, the focus ring, the selected
nav glyph and indicator, checked controls, the selected chart mark and its readout label,
and, as the muted `dataInk`, on every chart data mark. Never on headings, the brand mark,
static icons, chips or callouts.

**Callouts.** Neutral surface, a 3 px inline-start rule in `danger` (or `success`), the
icon and the title in that colour. No tinted fills; `dangerSubtle`, `successSubtle` and
`accentSubtle` are retired.

## Elevation and radius

| Level | Use                                         | Light                                         | Dark                 |
| ----- | ------------------------------------------- | --------------------------------------------- | -------------------- |
| 0     | page, bars                                  | `bg`                                          | `bg`                 |
| 1     | cards                                       | `surface` + hairline                          | `surface` + hairline |
| 2     | sheet, dialog, menus, date and theme panels | `surfaceRaised` + hairline + scrim when modal | same                 |

Shadows become `none`; the `elevation` export keeps its levels so Android maps a level
to a surface colour. Radius: `sm` 6, `md` 10, `lg` **12** (cards), `xl` **16** (sheet top
corners), `pill` 999.

## Header and theme control

- Phone row 1: brand, then Theme, Settings and Sign out as 44 px icon buttons. Row 2:
  the date range trigger and the zone chip, as today.
- Tablet and desktop: Add reading, Theme, Sign out. The signed-in identity moves from
  the row under the header to the sidebar footer (desktop) and Settings (tablet, phone).
- The theme button shows the icon of the current choice (`Monitor`, `Sun`, `Moon`), has
  the accessible name "Theme: Dark" (catalogue), `aria-expanded`, and opens a
  non-modal panel like the date panel: a radio group of three options with icon and
  text. Escape and a click outside close it; focus returns to the button.
- The login page gets the same button next to the language select.
- The phone banner budget (120 px at 390 and 320 px in en, de, en-XA) is re-measured
  and never raised.

## Default range

`DEFAULT_RANGE_PRESET_DAYS` becomes 14 and the presets become 7, 14, 30, 90, 365. The
range trigger in the header stays one tap away on every page, so more detail is two
taps. When the BP chart falls back to daily averages, its legend says so and points to
the table, which always lists every reading.

## Blood-pressure chart

- **Encoding.** One bar per reading: bottom edge diastolic, top edge systolic, `dataInk`
  (muted Iris).
  The x-axis is local-day slots over the whole range in the display zone; readings within
  a day are ordered by time. Missing days draw nothing.
- **Several readings a day.** With `slot = plotWidth / days` and `k` the most readings on
  any day: individual bars if `k = 1` or `slot ≥ 3k + 2(k − 1) + 4`, else one exact
  daily-average bar per day (computed on the client from raw data with the domain's
  exact-mean helper; the API is unchanged). Single bar width `clamp(round(slot × 0.4), 3,
12)`, grouped `clamp(floor((slot × 0.72 − 2(k − 1)) / k), 3, 8)`, gap 2 px. On long
  ranges a bar is never wider than its slot minus 1 px (at least 1 px), so neighbouring days
  stay apart (90 days at 390 px: 2 px bars; 365 days: 1 px). Implemented in
  `dashboard/bar-layout.ts` with unit tests.
- **Geometry.** Corner radius 2 (1 at ≤ 4 px width), minimum visual height 4 px centred on
  the pair, plot height 196 px phone / 240 px desktop, ticks every 20 mmHg over a rounded
  domain, 3 x labels at 320 px and 5 from 390 px.
- **Diastolic ≥ systolic.** Outlined bar (1.5 px `dataInk` stroke), legend line "Outlined
  bar: diastolic is equal to or above systolic in this reading."
- **Mean lines.** Systolic dashed 6/4, diastolic dotted 1.5/3.5 round caps, 1.5 px
  `meanLine`, behind the bars, only with at least two values.
- **Legend.** Text: the key bar and "Each bar is one reading: top systolic, bottom
  diastolic." (or "one day's average"), the two mean lines with value and n.
- **Readout.** A fixed row above the plot, defaulting to the latest bar; hover, tap or
  arrow keys change it. The selected bar gets the accent fill plus a 2 px accent ring at
  3 px offset; a selected outlined bar stays hollow with a 2 px accent stroke.
- **Keyboard and screen readers.** One tab stop (`role="group"`, named and described),
  ← → between bars, Home/End, Page Up/Down by 7 days, Escape back to latest; the readout
  is a polite live region updated on keyboard moves; the SVG is `aria-hidden`; the table
  is the text equivalent. Forced colours: `CanvasText` bars, `Highlight` for selection.
- **Other charts (step 11).** Pulse, numeric and weight: value ticks (2 px horizontal
  marks; as wide as grouped bars beside each other, otherwise 70 % of the slot within 4 to
  12 px) in the same slots; when a day's ticks do not fit side by
  side they stand one above the other in the day's centre, with a note, instead of being
  averaged. Count and duration: zero-based bars (both filled), observed zero as a 4 px
  outlined square, missing day as nothing. Tracker axes use 1, 2, 2.5 or 5 times a power
  of ten. All share the BP chart's frame, readout and keyboard (`DayChart`). Sparklines:
  `dataInk` marks, `meanLine` means, no dashed baseline.
- **Implementation.** Plain SVG components with pure, unit-tested `barLayout()` and
  `placeTicks()`; Recharts is gone (signed-in pages 271–275 KiB gzip, budget 285).

## Type, spacing, motion, controls

- `pageTitle` 28/32 600 (new); `kpi` 32/40 on phones (`kpiCompact`), 40/44 from tablet;
  weights 400 and 600 only, 700 for the brand; `caption` 13/16 400.
- Measured in step 7 (stressed phone banner, en / de / en-XA): unchanged at 107 px
  (390) and 101 px (320). The first stress leaving less than 10 px of headroom moved from
  0.28em to 0.22em (en-XA, 320 px; de 0.36em to 0.30em), and the en-XA "Add reading" nav
  label at 320 px wraps to three lines, so that bottom bar grows from 78 to 95 px
  (measured after step 8).
- Gutters 16 / 24 / 32, card padding 16 / 20 / 24, section gap 24 / 24 / 32.
- Motion: `durationFast` 120, `durationBase` 200, `durationSlow` 280 (new); only opacity
  and transform; all zero under `prefers-reduced-motion`; charts never animate.
- Buttons: primary accent fill; secondary transparent with `borderStrong`; tertiary text;
  destructive fill only in the confirm dialog. 44 px high, radius 10. Disabled uses
  `textMuted` on `hover`, never opacity.
- Fields: 44 px (48 for measurement inputs), `surface` fill, 1 px `borderStrong`,
  radius 10; error is a 2 px `danger` border plus icon and text.
- Empty states: 32 px Regular icon in `textMuted`, title, one sentence, at most one
  action; left-aligned in cards.
- Bottom nav: Fill icon in accent, 2 px accent indicator on the top edge, label in
  `text`; Add reading as a 32 px accent circle with Plus.

## Icons

- Regular base (stroke 1 / 1.25 / 1.5 px at 16 / 20 / 24), Fill only for selected
  states, no Duotone, one weight per control.
- `iconSize` token `{ sm: 16, md: 20, lg: 24, xl: 32 }` in `@ownhealth/design-tokens`.
- Data-only package `@ownhealth/icons`, one named export `{ regular, fill? }` per icon, generated from
  the pinned `@phosphor-icons/core` devDependency, checked by a freshness test. A
  context-free `<Icon>` component renders it in Server and Client Components alike.
  Measured for 35 icons: 5.3 KB gzip against 21.9 KB for `@phosphor-icons/react`.
- MIT notice for Phosphor in `THIRD_PARTY_NOTICES.md`. No remote requests.
- Icons are `aria-hidden`; icon-only controls take their name from the catalogue; a
  selected state never relies on Fill alone.

Mapping (Regular / selected): Dashboard `SquaresFour`, History `ListBullets`, Settings
`GearSix`, Add `Plus`, Sign out `SignOut`, Close `X`, date range `CalendarBlank` +
`CaretDown`/`CaretUp`, zone `Globe`, device zone `DeviceMobile`, links `ArrowRight`, Edit
`PencilSimple`, Delete `Trash`, error `WarningCircle`, empty `Tray`, expired session
`LockSimple`, saved `CheckCircle`, info `Info`, pending `CircleNotch`, table disclosure
`CaretRight`/`CaretDown`, theme `Monitor`/`Sun`/`Moon`, language `Translate`, change
tracker `ArrowsLeftRight`, archived `Archive`; trackers: blood pressure `Heartbeat`,
numeric `ChartLine`, weight `Scales`, count `Hash`, coffee `Coffee`, cigarettes
`Cigarette`, duration `Timer`, sleep `Bed`, mood `Smiley`.
