# OwnHealth design system

The visual system of the web app, written so the Android app can reproduce it. It covers
tokens, themes, contrast, the component vocabulary, layout and chart conventions. The
code is the reference implementation:

- `packages/design-tokens`: tokens
- `apps/web/src/components/ui`, `dashboard`, `diary` and `shell`: components
- `apps/web/src/app/styles`: global CSS

## Principles

1. **No clinical colour.** No colour means "normal", "elevated", "high" or anything else
   about a measurement.
   - There are no target bands, threshold lines, status colours, diagnoses or advice.
   - All surfaces and borders are neutral greys (R = G = B). The accent (Iris) marks
     interactive and selected things: links, the primary button, the focus ring, the
     current navigation item and checked controls. It never colours headings, the brand
     mark or static icons.
   - **One rule for chart data.** Every data mark on every chart (BP bars, pulse and
     numeric value ticks, count and duration bars, sparklines, and the legend swatches of
     those marks) uses `dataInk`, a muted Iris. The selected or focused mark is full
     accent plus a ring, and a hollow mark stays hollow. Mean lines, baselines, grid
     lines and gap markers stay neutral. Series that share a chart differ by shape, line
     style or label. No chart uses red, green or amber.
   - `danger` and `success` describe the outcome of an application action (a failed save,
     a destructive button), never a reading, and always come with words.
2. **Colour never carries meaning alone.** Every distinction made by colour is also made
   by text, shape, line style, an icon or position.
3. **A failure never looks like an empty diary.** Errors are separate designed states that
   say so in words. They never show zeros or an empty list.
4. **Individual measurements are shown exactly** as stored, with tabular numerals.
   Numeric aggregate means and chart ticks use configured display precision; exact
   sum/count inputs remain available in text. Rounding never changes a stored reading.
   Built-in weight displayed in lb is the explicit exception: exact kg conversion,
   one decimal, half to even. Stored kg remains unchanged and available in chart tables.
5. **No third-party requests.** One bundled font (Source Sans 3, see [Font](#font)),
   inline SVG icons, no CDNs.

## Tokens

`packages/design-tokens/src/tokens.ts` is the single source of truth. All lengths are
unitless numbers in CSS pixels, which equal density-independent pixels (dp) on Android.

| Group      | Tokens                                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Colour     | 22 roles per theme: neutral surfaces with hover and selected fills, borders, text, accent, focus ring, action outcomes, one data ink, mean line, baseline, chart grid, axis                                                    |
| Spacing    | 4 px grid: `0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64`                                                                                                                                                                           |
| Radius     | `sm 6` (chips), `md 10` (buttons, inputs), `lg 12` (cards, panels), `xl 16` (sheet), `pill`                                                                                                                                    |
| Type scale | `caption 13/16`, `bodySm 15/20`, `body 17/24`, `titleSm 18/24`, `title 22/28`, `pageTitle 28/32`, `display 32/40`, `kpiCompact 32/40`, `kpi 40/44` (size/line height); weights 400 and 600, 700 only for the brand (`display`) |
| Font       | Source Sans 3, then the system stack; measurements use lining, tabular figures ([Font](#font))                                                                                                                                 |
| Elevation  | No shadows. Level 0 page (`bg`), 1 card (`surface` + hairline), 2 sheet, dialog, panel (`surfaceRaised` + hairline, scrim when modal)                                                                                          |
| Motion     | `durationFast 120 ms` (caret), `durationBase 200 ms` (dialog), `durationSlow 280 ms` (sheet), standard easing; all become 0 under reduced motion                                                                               |
| Layout     | Breakpoints `tablet 640`, `desktop 1024`; sidebar 248, rail 88, top bar 64, bottom bar 64, sheet 448, content max 1280; KPI minimum 224; touch target 44                                                                       |

### Web

- `pnpm --filter @ownhealth/design-tokens tokens` generates
  `packages/design-tokens/generated/tokens.css`. A unit test fails when that file is
  stale.
- The generated file declares custom properties: `--color-*`, `--space-*`, `--radius-*`,
  `--font-size-*` and `--duration-*`. Elevation has no variables of its own: a level is a
  surface colour plus a hairline.
- The root layout imports it before `app/globals.css`.
- Styles use only these variables. Do not write literal colours, lengths that belong to
  the scale, or shadows.
- Media queries cannot read custom properties. They use the breakpoints as literals:
  `40rem` and `64rem`.

### Android (not implemented)

React Native imports the same module: `import { themes, space, radius, typeScale,
elevation, layout } from '@ownhealth/design-tokens'`.

- Numbers are used as dp without conversion.
- `themes[scheme]` is chosen from `useColorScheme()`, or from the stored per-device choice.
- `elevation[n].native` maps to `elevation` on Android.
- `typeScale` maps to `fontSize`/`lineHeight`/`fontWeight`.
- `font.sans[0]` is the family to bundle: ship the Source Sans 3 files as native font
  assets, with the same licence notice. Do not download fonts at run time.
- `font.numericVariant` maps to `fontVariant: ['lining-nums', 'tabular-nums']`.
- The CSS file and the web-only `elevation[n].web` strings are ignored.

The package has no runtime dependencies and no DOM code, so it bundles unchanged.

## Font

The interface uses **Source Sans 3** (Adobe, SIL Open Font License 1.1). It is a humanist
sans serif with open letter shapes, clear distinction between `I`, `l` and `1`, and
lining, tabular figures by default, so readings line up in tables. It renders the same on
every platform, unlike the earlier system stack. That makes layout tests independent of
the fonts a machine has installed. The licence is recorded in
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md), which also ships in the container
image.

**How it is delivered.** The web app self-hosts the variable font from
`@fontsource-variable/source-sans-3` (exact version in the `pnpm-workspace.yaml`
catalog). `apps/web/src/app/styles/base.css` declares one `@font-face` per subset. Each
rule has a `unicode-range`, upright style, weights 200–900 from one file, and
`font-display: swap`. The bundler copies the files to `/_next/static/media/`, so they are
same-origin and the CSP `font-src 'self'` covers them. No page requests a font from
another origin. Plain `@font-face` is used instead of `next/font` because the family name
must stay `Source Sans 3` for the shared token and for Android. There is no italic file;
the interface uses no italics.

**Subsets.** A browser downloads a subset only when the page contains one of its
characters. English and German pages load the Latin file only (28 KB); the others are
10–60 KB each.

| Subset         | Covers                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `latin`        | English, German, Spanish, Italian, Portuguese, French, Dutch, Danish, Norwegian, Swedish, Icelandic and Faroese (Þ ð Æ Ø Å) |
| `latin-ext`    | Polish, Czech, Slovak, Hungarian (ő ű), Romanian (ș ț), Croatian, Slovenian, Baltic, Maltese, Turkish, Welsh; also ẞ, Ÿ, ĳ  |
| `cyrillic`     | Russian, Ukrainian (ґ є і ї), Serbian (ђ ј љ њ ћ џ), Bulgarian, Belarusian, Macedonian                                      |
| `cyrillic-ext` | Rarer Cyrillic letters and accents, loaded only when used                                                                   |
| `greek`        | Modern Greek, loaded only when used                                                                                         |

Glyph coverage for these languages was checked against the font files; see `docs/STATUS.md`.
The font has no `⟦ ⟧`, `≤ ≥` or `← →`. These characters fall back to a system font: the
pseudo-locale's brackets do, and the catalogues do not use the symbols. The package's
`vietnamese` and `greek-ext` subsets are not bundled.

**Adding a subset** (for a new language or script):

1. Copy the subset's `@font-face` rule from the package's `wght.css` into `base.css`.
   Keep its `unicode-range` verbatim, and point `src` at
   `../../../node_modules/@fontsource-variable/source-sans-3/files/` like the others.
2. Check that the language's letters are in the file. Render the main screens in the
   language and confirm that `document.fonts.check('1em "Source Sans 3"', text)` passes,
   or inspect the font's character map.
3. Run `pnpm build && pnpm check:bundle`, then the browser specs for the language.
4. Add the file to the list in `THIRD_PARTY_NOTICES.md` and record the change in
   `docs/STATUS.md`.

A script the package does not cover needs a different OFL font family. That is a
design decision of its own; record it here before adding one.

**Size and readability.** Source Sans 3 has an x-height of 0.478 em, smaller than Segoe
UI (0.500), Roboto (about 0.53) or Arial (0.519). At 16 and 14 px its lowercase letters
were 7.6 and 6.7 px tall, noticeably smaller on a phone than the system text before. The
body sizes were therefore raised by one pixel: `body` 17 px and `bodySm` 15 px give
x-heights of 8.1 and 7.2 px, about what Segoe UI gave at 16 and 14 px. Line heights (24
and 20 px) are unchanged, so the vertical rhythm stays on the 4 px grid. Milestone 2e
raised `caption` to 13 px at weight 400 (line height still 16 px), added `pageTitle`
28/32 for the page heading, and made the key figure `kpiCompact` 32/40 on phones and
`kpi` 40/44 from the tablet breakpoint. Because the font is about 11–13 %
narrower than Segoe UI or Arial, the larger body text still takes less width than before.
The root font size stays at the browser default (16 px), so user zoom and `rem`-based
spacing behave as before.

**Layout budgets and tests.** Layout tests are calibrated on Source Sans 3. Before
measuring, they wait for the font with `fontsReady()` (`test/browser/support/ui.ts`),
which fails if the font did not load. Letter spacing on the phone shell text
(`SHELL_TEXT_STRESS`) stands in for wider fonts, such as a fallback or an Android system
font:

- `base`: 0.2em. On Source Sans 3 this matches the old 0.15em stress on Arial-class
  widths.
- `wide`: 0.25em, for the long custom range at 390 px.

The phone banner budget is 120 px. With the stress applied it stays at or below 107 px at
390 px and 101 px at 320 px in en, de and en-XA, so the headroom is at least 10 px. The
first stress that leaves less than 10 px is 0.22em (en-XA, 320 px; 0.30em in German),
because the range trigger at 320 px uses the 13 px caption; with the 12 px caption it was
0.28em. Re-calibrate when the
font, type scale or shell layout changes. Never raise a budget to fit.

**Reports (future).** Source Serif 4 (same family, OFL-1.1) is a candidate for printed and
PDF reports. It is not bundled; a report would embed its font files and add them to
the notices.

## Themes

- Dark first, plus a light theme. With no explicit choice, the theme follows
  `prefers-color-scheme`.
- Both themes are neutral. Light: white page and cards, `#F5F5F5` tonal fills, text
  `#171717`, accent `#4B4FC0`. Dark: off-black `#121212` page, cards `#1A1A1A`, raised
  panels `#232323`, text `#EDEDED`, accent `#A9ACFF`. No dark surface carries a tint.
- Off-black rather than `#000000`: light text on pure black blooms for many readers,
  OLED pixels switching on from black smear while scrolling, and surfaces need room to
  step up below them. `#121212` is also Android's dark baseline.
- An explicit choice ("System theme", "Dark theme" or "Light theme" in the top bar) is stored in the
  per-device `ownhealth-theme` cookie, which holds nothing else. Its attributes are `Path=/`,
  `SameSite=Lax`, `Secure` under HTTPS, and a one-year `Max-Age`.
- The cookie is server-rendered as `data-theme` on `<html>`, so there is no flash of the
  wrong theme and no inline script under the nonce-based CSP.
- See [ADR 0009](adr/0009-theme-preference-cookie.md). Android stores its own per-device
  choice in platform preferences.

Colour roles (`themes` in `tokens.ts`; all neutrals have R = G = B):

| Role            | Light              | Dark               | Notes                                                        |
| --------------- | ------------------ | ------------------ | ------------------------------------------------------------ |
| `bg`            | `#FFFFFF`          | `#121212`          | page, top bar, bottom bar                                    |
| `surface`       | `#FFFFFF`          | `#1A1A1A`          | cards (with hairline)                                        |
| `surfaceRaised` | `#FFFFFF`          | `#232323`          | sheet, dialog, panels (with hairline and scrim)              |
| `surfaceSunken` | `#F5F5F5`          | `#1C1C1C`          | tonal fills: table headers, chips, inputs on raised surfaces |
| `hover`         | `#F0F0F0`          | `#262626`          | neutral hover fill                                           |
| `selected`      | `#EBEBEB`          | `#2E2E2E`          | neutral selected fill                                        |
| `border`        | `#E5E5E5`          | `#2E2E2E`          | hairline, decorative                                         |
| `borderStrong`  | `#858585`          | `#7C7C7C`          | inputs, outlined controls, chart baseline                    |
| `overlay`       | `rgba(0,0,0,0.40)` | `rgba(0,0,0,0.60)` | scrim                                                        |
| `text`          | `#171717`          | `#EDEDED`          |                                                              |
| `textMuted`     | `#5E5E5E`          | `#A3A3A3`          |                                                              |
| `accent`        | `#4B4FC0`          | `#A9ACFF`          | Iris                                                         |
| `accentHover`   | `#3C3FA0`          | `#C0C2FF`          |                                                              |
| `textOnAccent`  | `#FFFFFF`          | `#0E0E0E`          |                                                              |
| `focusRing`     | `#4B4FC0`          | `#A9ACFF`          |                                                              |
| `danger`        | `#B3261E`          | `#FF8A80`          | action outcomes only                                         |
| `success`       | `#1D6B3B`          | `#7FCB98`          | action outcomes only                                         |
| `dataInk`       | `#727BB6`          | `#898CC8`          | chart data marks, muted Iris, shared by every chart          |
| `meanLine`      | `#6B6B6B`          | `#8F8F8F`          | mean lines on every chart, sparklines included               |
| `chartBaseline` | `#858585`          | `#7C7C7C`          | baseline of every chart (= `borderStrong`)                   |
| `chartGrid`     | `#EDEDED`          | `#262626`          | decorative                                                   |
| `chartAxis`     | `#5E5E5E`          | `#A3A3A3`          | tick labels (= `textMuted`)                                  |

## Contrast rules

`CONTRAST_REQUIREMENTS` in `tokens.ts` lists every colour pair that is rendered together.
Unit tests check each pair in both themes against WCAG 2.2 AA:

- **Text: 4.5:1.** Body text, muted text, accent links, outcome text and axis labels on
  every surface and on the hover and selected fills, and text on the accent and danger
  buttons.
- **Non-text: 3:1.** Strong borders (input outlines) and the focus ring against every
  surface and state fill.
- **Chart marks: 3:1.** `dataInk` (every unselected data mark), the accent (the selected
  mark and its ring), `meanLine` and `chartBaseline`, each against every surface and
  state fill. `dataInk` is 4.02:1 (light) and 5.51:1 (dark) on cards, at least 3.37:1 on
  any fill.
- **Accent against danger.** Iris and the error red stay clearly apart: OKLab ΔE 29.2
  (light) and 20.8 (dark). Errors also always carry an icon and words.
- **Callouts** have no tinted fill. An error or success callout is the neutral tonal
  surface with a 3 px rule at the inline start and a coloured title.

The axe browser tests check the rendered result on every page and state, in both themes,
on desktop and phone. A new colour pair is added to the list before it is used.

Focus is always visible: a 2 px `--color-focus-ring` outline with an offset, never removed.

## Accessibility rules

- **Keyboard:** everything works without a mouse.
  - The sheet and dialogs are native modal `<dialog>` elements, which trap focus, close
    on Escape and return focus to their opener.
  - A skip link leads to the main content.
- **Touch targets:** at least 44 × 44 px on phones (`layout.minTarget`).
- **Reduced motion:** under `prefers-reduced-motion: reduce`, duration tokens become 0 and
  nothing animates. This covers the sheet, the dialog entrance and the loading
  placeholders. Charts never animate.
- **Forced colours (Windows contrast themes):**
  - The focus ring uses `Highlight`.
  - The current navigation item keeps a `Highlight` border and an underline.
  - Chart markers, bars and lines use `CanvasText`, and hollow markers and bars stay
    hollow. The selected mark on every chart uses `Highlight` with its ring.
  - Shapes and dash patterns, not colours, keep the series apart.
  - Shadows, state fills and the data colour are dropped by design.
- **Reflow:** every page and state works at 320 px wide without horizontal scrolling.
  Only data tables scroll sideways, inside their own container. The browser check counts
  any element past the viewport edge, even when an ancestor clips it. Exceptions are
  listed with their reason in `INTENTIONAL_OVERFLOW` (`test/browser/support/ui.ts`): the
  data table and the text inside the visually hidden account e-mail.
  On desktop, account identity text wraps instead of being clipped; scalar detail grids
  use a zero-minimum track so exact values cannot force the page wider.
- **Text alternatives:**
  - Charts have an accessible name and a full data table.
  - Sparklines are `aria-hidden`, with a visually hidden sentence.
  - Icons are decorative (`aria-hidden`) unless they are the only content of a control,
    which then has an accessible name.

## Layout and navigation

| Width                | Navigation                                  | Top bar                                                                  | Sheet                 |
| -------------------- | ------------------------------------------- | ------------------------------------------------------------------------ | --------------------- |
| < 640 px (phone)     | Bottom bar: Dashboard, Add reading, History | Brand mark, date range, time zone, theme, Settings gear, sign out (icon) | Bottom sheet          |
| 640–1023 px (tablet) | Narrow navigation rail                      | Date range, time zone, Add reading, theme, sign out                      | Right-hand slide-over |
| ≥ 1024 px (desktop)  | Sidebar with brand and links                | As tablet                                                                | Right-hand slide-over |

- The account identity is in normal flow below the sticky bar on desktop, where it
  wraps without clipping; it remains available to assistive technology on smaller
  screens. At the narrowest phone widths the brand is visually hidden to leave room
  for the full control labels. The date-range panel scrolls within the space between
  the trigger and the visible bottom navigation (or the viewport bottom), measured
  while it is open. On short phone screens (landscape) it uses the width instead:
  presets in one row and Apply beside the dates. Scroll padding leaves room for the
  sticky bar and bottom bar. The bottom bar's rendered height (it grows with long
  labels, text spacing and the safe area) is measured by `BottomNav` with a
  `ResizeObserver` and written through the CSSOM to `--bottom-nav-space`, which sets
  the content's bottom padding and `scroll-padding-block-end`; `--bottom-nav-height`
  is only its minimum and the fallback before the first measurement.
  The phone date-range trigger uses compact padding and gaps, without reducing its
  font size or touch target. Its prefix is visually hidden in every language; the
  full date text remains visible and part of the accessible name.

- Navigation lists only features that exist: Dashboard, History and Settings. Settings
  is the final sidebar/rail entry and a phone top-bar gear link with accessible name
  "Settings" and a current-page marker. The phone bottom bar is unchanged.
  Add reading is an
  action that opens the entry sheet, not a page.
- Dashboard opens a summary-only overview with one card per active tracker and links to
  `/trackers/[trackerId]`. Dashboard remains the current navigation item on detail pages.
  BP detail retains its charts, KPIs, recent readings and table. Scalar detail uses KPIs,
  a kind-specific chart and an expandable accessible table from one snapshot response.
  Numeric raw points are used through 1,000 observations, otherwise daily means with
  sample counts. Count and duration tables are always daily totals with entry counts.
  No-entry days default to gaps labelled "No entries", distinct from an observed zero.
  Totals charts accept an explicit `missingDays` policy (`gap` or `zero`); zero placeholders
  remain unobserved and do not alter tables, readouts or KPIs. Duration totals show exact hours,
  minutes and nonzero seconds. Numeric aggregate means use labelled display rounding.
- No placeholder items. A new destination is added only together with the feature.
- With multiple active trackers, Add reading first opens a tracker chooser (bottom
  sheet on phones, centred dialog on desktop). One active tracker opens its form
  directly. Archived trackers never appear in the chooser; switching a dirty draft
  uses the discard confirmation.
- History has an All trackers / tracker filter, including archived trackers. Generic
  rows show the tracker name and local icon, exact kind-specific summary and time.
  Archived rows have a text label and read-only explanation instead of actions.
- Numeric and count forms show the configured unit without changing stored values.
  Duration uses whole Hours and Minutes (0–59), mapped to integer seconds; edits of
  a duration with a remainder also expose Seconds (0–59), preserving exact values.
  Optional input bounds trigger confirmation, never clamping.
- Settings is server-loaded: the authenticated layout loads settings only, and the
  `/settings` page independently checks the session and loads the profile. A client
  settings provider updates immediately after a successful save.
- Time zones (ADR 0011, option B). The settings zone is the display and day-boundary
  zone for dashboards, charts, history, aggregates and date-range presets. It comes
  from the server-loaded settings, so there is no "Detecting…" state. The top-bar
  chip shows it and links to Settings ("Display time zone: X (change in Settings)").
  When the device is in a different zone, a plain-text note under the top bar says so;
  zones are compared by ICU canonical name, so an alias is not "different". New entries
  read and record the device zone, labelled "Time in X (this device)."; a time
  correction is read and saved in the entry's original zone, labelled as such. Rows add
  "Recorded in Z: time (UTC offset ±N min)" only when the original zone differs from
  the settings zone. Without settings, dashboards and history show the shared
  `SettingsUnavailable` panel (`settings/settings-unavailable.tsx`) and no days.
- The Settings time-zone control is a native select grouped by region (`optgroup`).
  Its choices come from the server: zones both PostgreSQL and Node know; the saved and
  draft values are always listed. "Use this device's zone (X)" selects the listed name
  of the device's zone and is disabled when already selected. Saving only the zone keeps
  the units source; changing it never rewrites stored entries.
- Display and units and Profile are separate forms with separate optimistic versions.
  Weight (kg/lb), height (cm/ft/in) and sex use native radio groups with help text.
  Native radio targets are 24 px within labels at least 44 px high.
  "Detect from this browser" uses the first explicit region in `navigator.languages`,
  previews the result, and requires Save. Source text says default, detected or chosen
  by you; a page save that changes units records a user choice. No explicit region leaves units unchanged.
  Height accepts exact cm (up to three decimals), or whole feet and one-decimal inches
  (0–11.9). Untouched height is never rewritten from a rounded display. Sex includes
  Not specified, Female, Male, Diverse and Prefer not to say. Clearing either saved
  value uses the existing confirm dialog; unusual height uses non-clinical bounds.
- Field errors have `aria-invalid`, linked descriptions and a focused, linked error
  summary. Saved and Unsaved changes are live status announcements. Load and save
  failures and expired sessions use StatePanel with retry/sign-in; typed values survive
  failures. Version conflicts show your and current values side by side with
  "Use current values" and "Apply my changes on top"; the latter submits only changed
  fields against the current version. Lost responses reconcile by reading and comparing
  proposed fields, without a receipt or silent overwrite.
  Settings reconciliation also requires the saved units source to be user-chosen.
- Leaving Settings with unsaved edits discards them without a warning. There is no
  browser before-unload dialog and no persistent draft.
  Form instances reset after leaving even when Next retains the page in memory.
- Only the built-in `weight` tracker follows the weight preference: overview/detail
  cards, chart points, axis, mean legend, table, history and entry summaries show lb
  with one decimal and exact half-to-even arithmetic. Means convert the exact rational
  kg sum/count before rounding. Tables and readouts label underlying values as stored
  kg. A custom numeric tracker labelled kg is unaffected. Weight entry remains kg,
  with a live lb equivalent when lb is selected; pounds input waits for milestone 3.
- The current destination has `aria-current="page"` and is marked by more than colour:
  - in the bottom bar, the Fill icon in accent, a 2 px accent line on the top edge and the
    label in text colour;
  - a neutral selected fill with an inset accent bar in the rail and sidebar;
  - in forced colours, a `Highlight` border and an underline.
- One active date range and display time zone (`DisplayProvider`) are shared by the
  dashboard, both charts, recent readings and history. The range resets on a full reload
  and is never persisted.
- Content is limited to `contentMaxWidth`.
- KPI cards fill an auto-fit grid of columns at least 14 rem wide, so there are one to four
  per row.
- On desktop the BP chart sits beside the recent-readings card (2 : 1). Everything else
  stacks in a single column.

## Controls and surfaces

- **Spacing:** page gutters 16 / 24 / 32 px (phone / tablet / desktop), card padding
  16 / 20 / 24 (`--card-padding`), gap between page sections 24 / 24 / 32
  (`--section-gap`). Both variables live in `app/styles/base.css`.
- **Buttons:** 44 px high, radius 10. Primary: accent fill. Secondary: transparent with a
  `borderStrong` outline and the neutral hover fill. Destructive (danger fill) only in
  the confirm dialog, always with a label that names the action. Disabled: muted text on
  the `hover` fill, never opacity. There is no tertiary button yet; links serve minor
  actions.
- **Fields:** 44 px (48 for measurement inputs), 1 px `borderStrong`, radius 10, filled
  with the card colour; on raised surfaces (sheet, date panel, dialog) `--field-fill`
  switches to `surfaceSunken`. Disabled: muted text on the `hover` fill, never opacity.
  An invalid field (`aria-invalid`) has a 2 px `danger` border and error text after a
  WarningCircle icon (`.error`).
- **Outcomes:** an error always shows WarningCircle and words; a success always shows
  CheckCircle and words, in `success` green. Callouts are the neutral tonal surface with a
  3 px rule at the inline start; no tinted fills.
- **Empty states** (`StatePanel`): left-aligned and stacked, a 32 px Regular icon in
  `textMuted`, the title, one sentence, at most one action, in a plain card. Error states
  use the same layout as a callout: a 3 px `danger` rule, icon and title in `danger`.
  Inside a chart card the empty text is one muted, left-aligned sentence.
- **Motion:** only opacity and transform animate: the sheet (`durationSlow`, rising from
  the bottom on phones, sliding in from the side otherwise), the confirm dialog
  (`durationBase`), the date-range caret and the loading placeholders. Hover changes
  colour instantly. Nothing moves under `prefers-reduced-motion: reduce`; charts never
  animate.
- **Bottom bar:** Dashboard, Add reading, History. Add reading is a 32 px accent circle
  with Plus above its label.
- **Theme control:** a 44 px icon button in the top bar on every layout (and on the
  sign-in page) shows the current choice (Monitor, Sun, Moon), has an accessible name
  such as "Theme: Dark" and `aria-expanded`, and opens a non-modal panel with a radio
  group of three options. Escape and a click outside close it and return focus. Settings
  → Appearance offers the same choice.

## Chart conventions

| Chart    | Unit                     | Data mark                                                     | Mean line                         |
| -------- | ------------------------ | ------------------------------------------------------------- | --------------------------------- |
| BP       | mmHg                     | one bar per reading, diastolic to systolic, or per day's mean | systolic dashed, diastolic dotted |
| Pulse    | bpm                      | 2 px value tick                                               | dashed                            |
| Numeric  | configured unit          | 2 px value tick                                               | dashed, measurement-weighted      |
| Count    | configured unit or count | zero-based daily total bar; outlined 4 px square at zero      | none                              |
| Duration | seconds                  | zero-based daily total bar; outlined 4 px square at zero      | none                              |

Every chart is a plain SVG `DayChart` (`components/dashboard/day-chart.tsx`): one slot per
local day of the range, with the layout functions in `dashboard/bar-layout.ts`, which the
Android app mirrors. Every data mark is `dataInk` (`#727BB6` light, `#898CC8` dark);
mean lines use the neutral `meanLine`. The selected mark (hover, tap or keyboard) is full
accent with a 2 px ring at 3 px offset; a hollow mark stays hollow.

- Blood pressure and pulse are separate charts, because they have different units.
- **Bar geometry** (`barLayout()`): with `slot = plotWidth / days` and `k` the most
  readings on any day, readings stand side by side if `k = 1` or
  `slot ≥ 3k + 2(k − 1) + 4`. Single bar width `clamp(round(slot × 0.4), 3, 12)`,
  grouped `clamp(floor((slot × 0.72 − 2(k − 1)) / k), 3, 8)`, gap 2 px, and never wider
  than the slot minus 1 px. Corner radius 2 (1 at ≤ 4 px), minimum visual height 4 px
  centred on the pair, plot height 196 px below 480 px width and 240 px above, 3 date
  labels on narrow plots and 5 otherwise.
- **Diastolic ≥ systolic:** an outlined bar (1.5 px `dataInk` stroke) with a legend line
  shown only when such a bar is present.
- **Mean lines:** systolic dashed 6/4, diastolic dotted 1.5/3.5 with round caps, 1.5 px
  `meanLine`, behind the marks, only with at least two values; named in the legend, never
  labelled at the line ends.
- **Day slots:** a day's marks stand side by side, oldest first, when they fit
  (`barLayout()`). When they do not, BP bars become one bar per day's exact average,
  because bars would hide each other; value ticks stand one above the other in the
  day's centre (`placeTicks()`), because ticks do not hide each other. A note says so in
  both cases. A day without data draws nothing; nothing connects marks or days.
- **Readout and keyboard:** each chart is one tab stop (`role="group"`, named, with a
  hint). A readout row above the plot names the latest mark exactly, or the selected one;
  ← → move between marks, Home/End, Page Up/Down by 7 days, Escape back to latest; keyboard
  moves are announced in a polite live region. The SVG is `aria-hidden`.
- **Value axes:** BP and pulse use steps of 5, 10, 20, 25, 50 or 100 (`valueAxis()`);
  tracker charts use 1, 2, 2.5 or 5 times a power of ten (`scalarAxis()`). The unit stands
  above the value labels.
- **The x-axis spans the full selected date range**, so gaps stay visible.
- **Raw versus daily:**
  - Short ranges plot individual readings; long ranges plot daily averages, as the API
    decides.
  - A `StatusChip` names which one ("Individual readings" or "Daily averages"), and the
    table and readout say the same.
- **Means:**
  - A mean is drawn as a horizontal reference line only when there are at least two values.
  - The legend states the exact mean, unit and sample count in text.
  - A single reading shows its mark and no mean line.
- **The legend is HTML text** that names the mark and line style in words. The swatches
  only repeat it.
- **No pulse:** the pulse card says "No pulse readings in this range." and draws no chart.
- **Scalar axes:** numeric scales support negative, tiny, large and identical values;
  nothing is clamped to zero. Totals include the zero baseline. Duration has a seconds
  axis, not a mixed-unit axis; text shows hours/minutes/seconds and exact integer seconds.
  Compact chart ticks and numeric mean display rounding never replace exact values.
  Every tick label is exact and so distinct: from 10,000 on, compact labels keep as many
  significant digits as the axis step needs (`10.5K`, `12.5K`), in any locale.
- **Scalar readouts and tables:** both consume the same projected rows. Each row retains
  its exact decimal or total, rational mean inputs, sample count and observed status.
  The KPIs consume the same response summary. Daily mean tables retain exact sum/count
  alongside the rounded display. Missing days say "No entries", never an observed zero.
- **Accessible table:** every chart has an expandable table with the same values. The SVG
  itself has an accessible name that points to the table.
- **Sparklines:**
  - Generic overview remains summary-only: a trailing 31-day series is not recommended
    until its own dates and semantics can be distinguished from a longer selected range
    (ADR 0022). No per-tracker requests or generic overview sparklines are added.
  - Count and day sparklines are bars per day; a missing day is a baseline tick, not
    nothing.
  - Value sparklines use round and square `dataInk` markers with dashed and dotted
    neutral means; bar sparklines use `dataInk` bars.
  - All are `aria-hidden` and paired with a text summary.
- **Forbidden:** threshold or target lines, shaded bands, and colour changes by value.

## Component inventory

Web components are in `apps/web/src/components`. New components use a co-located CSS
Module and tokens only.

| Component                                                             | Purpose                                                                  | Props (key)                                                                                              | States                                                                | Accessibility                                                                                                                               | Android mirror                                                                                                         |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `KpiCard` (`dashboard/kpi-card.tsx`)                                  | One key figure with detail and optional trend                            | `label`, `value`, `unit?`, `children?` (detail lines), `trend?` (Sparkline), `emphasis?`, `testId?`      | value; "No readings in this range" text when there is nothing to show | Label precedes value in reading order; tabular numerals; trend is `aria-hidden` with a text equivalent                                      | Card `View` with `Text` label, large value, detail lines; same order; `accessibilityLabel` combines label, value, unit |
| `Sparkline` (`dashboard/sparkline.tsx`)                               | Small trend context inside a KPI card                                    | `kind: 'bars' \| 'presence' \| 'points'`, `values` or `series`, `summary`                                | gaps for missing days                                                 | `aria-hidden` SVG + visually hidden `summary`; shape, not colour, distinguishes series                                                      | `react-native-svg` drawing marked `importantForAccessibility="no-hide-descendants"`; summary in the card's label       |
| `ChartCard` (`dashboard/chart-card.tsx`)                              | Frame for one chart: title, status chip, guide, legend                   | `title`, `status?`, `description?`, `legend?`, `children`, `className?`                                  | chart; designed empty text                                            | Section with heading; description only when a chart is drawn                                                                                | Card with header row (title + chip), body, legend below                                                                |
| `DayChart` (`dashboard/day-chart.tsx`)                                | Shared chart frame: day slots, value grid, mean lines, readout, keyboard | `testId`, `label`, `hint`, `range`, `layout`, `scale`, `unit`, `means`, `marks`, `readout`, `renderMark` | latest or selected; single mark; no data                              | One tab stop, `role="group"` with name and hint; polite live region; SVG `aria-hidden`; the data table is the text equivalent; no animation | Native SVG chart from the same layout functions; never assume web chart code runs on Android (SPEC §3.3)               |
| `PressureChartCard` / `PulseChartCard`                                | BP bars and pulse ticks in their cards, with text legends                | `dashboard`, `className?`                                                                                | raw, daily, fallback to daily (BP) or stacked (pulse); no pulse       | Legend list labelled "Chart legend" with `aria-hidden` swatches                                                                             | Native cards with the same legend text                                                                                 |
| `DataTable` (`dashboard/data-table.tsx`)                              | Accessible table of the plotted values                                   | `dashboard`                                                                                              | raw or daily columns                                                  | `<details>` disclosure, real `<table>` with caption and headers; scrolls inside `.table-scroll`                                             | Expandable list of rows with the same columns, readable by TalkBack                                                    |
| `RecentReadingsCard` (`dashboard/recent-readings-card.tsx`)           | Latest few readings, link to history                                     | `className?`                                                                                             | loading, empty in range, error (StatePanel), expired                  | Read-only rows, no actions; link "View all readings" to `/history`                                                                          | Card with `ReadingRow`s and a link button to History                                                                   |
| `ReadingRow` (`diary/reading-row.tsx`)                                | One reading: values, pulse, date and time, details                       | `entry`, `timeZone`, `details?`, `actions?`                                                              | compact (dashboard) or with actions (history)                         | Values first; actions' accessible names include values, date and time                                                                       | List item; actions as 44 dp buttons (or swipe actions that also exist as buttons)                                      |
| `EditReadingButton` / `DeleteReadingButton` (`diary/reading-row.tsx`) | Row actions                                                              | `entry`, `timeZone`, `disabled`, `onClick`                                                               | enabled, disabled                                                     | ≥ 44 px; icon + short verb; name such as "Delete 128/82 mmHg from …"                                                                        | Buttons with the same `accessibilityLabel`                                                                             |
| `StatusChip` (`ui/status-chip.tsx`)                                   | Neutral label for what the data is ("Daily averages")                    | `children`, `icon?`                                                                                      | one neutral style only                                                | Text carries the meaning; no colour variants by design                                                                                      | Small pill `Text`, one style                                                                                           |
| `StatePanel` (`ui/state-panel.tsx`)                                   | Designed empty, error, expired-session and setup states                  | `tone?: 'neutral' \| 'error'`, `title`, `children?`, `actions?`, `icon?`, `testId?`                      | neutral, error                                                        | `error` tone has `role="alert"`; title says what happened; error body says it is not an empty diary; Retry and sign-in actions              | Centered panel component with the same tones, wording and actions                                                      |
| `ConfirmDialog` + `useConfirm()` (`ui/confirm-dialog.tsx`)            | Every confirmation (discard, delete, storage-limit value)                | `useConfirm()({ title, body, confirmLabel, cancelLabel, destructive? })` → `Promise<boolean>`            | open, settled                                                         | Native modal `<dialog role="alertdialog">`; safe button has initial focus; Escape cancels; focus returns; confirm button names the action   | Modal dialog (`Modal` or Material dialog) with the safe choice focused, back button cancels                            |
| `Sheet` (`ui/sheet.tsx`)                                              | Modal panel for the entry form                                           | `open`, `onClose`, `titleId`, `title`, `description?`, `children`                                        | closed, open                                                          | Native modal `<dialog>`; Escape and Close button; fields scroll while the action bar stays visible                                          | Bottom sheet on phones; full-screen modal on small heights                                                             |
| `SideNav` / `BottomNav` (`shell/navigation.tsx`)                      | Primary navigation                                                       | none                                                                                                     | current item                                                          | `nav` landmarks named "Main"; `aria-current="page"`; current item marked by fill or a top line and, in forced colours, border and underline | Bottom navigation bar with Dashboard, Add reading, History                                                             |
| `DateRangeSelector` (`shell/date-range-selector.tsx`)                 | Active date range (presets and custom)                                   | none (uses `DisplayProvider`)                                                                            | preset, custom, invalid custom                                        | Disclosure panel; Escape closes; invalid dates set `aria-invalid` and show an error in text                                                 | Top-app-bar action opening a picker sheet                                                                              |
| `TimeZoneChip` / `AddReadingButton` (`shell/top-bar-actions.tsx`)     | Settings (display) time zone; primary add action                         | none                                                                                                     | zone; Unavailable; device-zone note when the device differs           | Chip is a link to Settings named "Display time zone: X (change in Settings)"; Add reading is a labelled button                              | Top-bar text and a floating or bar action button                                                                       |
| `ThemeMenu` / `ThemeChoice` (`theme-control.tsx`)                     | System, dark or light                                                    | `initial`                                                                                                | closed, open; current choice                                          | 44 px icon button named "Theme: X" with `aria-expanded`, opening a radio group; Escape and an outside press close it                        | The same three choices, stored only in platform preferences (ADR 0009)                                                 |

### Icons

Icons are Phosphor, from `@ownhealth/icons` (ADR 0023), drawn by `<Icon>` in
`ui/icon.tsx`: inline, `aria-hidden`, filled with `currentColor`, 20 px by default
(`iconSize`: 16 with small text, 20 with body text, 24 alone, 32 in empty and error
states). Regular is the base weight; Fill marks only the current navigation item, the
current Settings link and the chosen theme, always together with the line, bar or check
that marks the same state. No Duotone, one weight per control. The brand mark (`ui/brand-mark.tsx`) is our own heart and
the only hand-authored icon. Tracker icons: blood pressure `Heartbeat`, weight `Scales`,
coffee `Coffee`, cigarettes `Cigarette`, other numeric trackers `ChartLine`, count
`Hash`, duration `Timer`.

### Multi-tracker component additions

| Component                      | Purpose / key props                                            | States and accessibility                                                                                  | Android mirror                                                                                           |
| ------------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `TrackerOverview`              | Batched active tracker summary cards                           | Loading, error, expired and no-active states; local decorative tracker icon and named detail link         | Native summary cards from the same batched contract                                                      |
| `TrackerDetail`                | Scalar KPIs, chart and table from one response                 | Real empty state, not a failed-load fallback; exact values and sample counts                              | Native per-kind detail screen                                                                            |
| `NumericChart`                 | `detail`, optional shared `data`; raw values or daily means    | Value ticks, dashed mean at ≥2 samples; no connections; named chart group, readout and text legend        | Native SVG value ticks and dashed reference line, same fixtures                                          |
| `CountChart` / `DurationChart` | `detail`, `data?`, `missingDays?` (default `gap`)              | Daily total bars; missing label; observed zero marker; no animation; forced-colour shapes                 | Native bars with an outlined square zero marker and explicit missing policy                              |
| Scalar table                   | Response-derived rows, exact values and mean inputs            | Real expandable table, caption, headers and scoped scrolling                                              | Expandable TalkBack rows with identical values                                                           |
| `TrackerIcon`                  | Tracker kind and built-in override                             | Local inline SVG, decorative, text supplies the name                                                      | Native local icon with the same kind vocabulary                                                          |
| Settings forms / provider      | Separate units and profile versions; server-loaded preferences | Native radio groups, labelled cm or ft/in inputs, focused errors, live save status; failure retains edits | Native Settings screen with the same labels, choices and synced settings; profile sync remains undecided |
| Settings conflict panel        | Current resource and local changed fields                      | Side-by-side labelled values, explicit use-current/apply-on-top buttons; no silent overwrite              | TalkBack-labelled comparison and the same two actions                                                    |
| Weight display                 | Built-in key, saved unit, exact kg or rational mean            | lb conversion one decimal half to even; entry remains kg with live equivalent                             | Same domain conversion and rounding; native charts/table project the same kg data                        |

## Copy and localisation

User-visible text lives in the message catalogues of `packages/i18n`
([ADR 0012](adr/0012-localisation.md)). Write copy with these rules:

- Write short, plain sentences. Describe what happened and what the user can do. No
  exclamation marks, humour, advice or medical judgement.
- Address the user as "you" in English and "du" in German. Prefer neutral wording that
  needs no address at all ("Sign-in required", "Anmeldung erforderlich").
- One message is one whole sentence or label. Never build text by concatenating
  messages, and never splice values into translated fragments. Word order differs
  between languages.
- Values are ICU arguments: `{name}`, `{count, plural, …}`, `{kind, select, …}`. Use a
  plural for every count, even if English looks fine without one; other languages
  have up to six categories. Use `=0` only for a sentence that differs, not to replace
  the `zero` category.
- User-supplied text (tracker names, notes, file names) is always an argument, shown
  as written and never translated. Messages must read correctly with any name, so do
  not inflect it (no German case endings or articles attached to `{name}`).
- Markup inside a message uses ICU tags (`<b>{name}</b>`), rendered by components.
  Never put HTML in catalogues.
- Keys are lowercase dotted paths by area and purpose: `settings.units.title`, not
  `settings.text3` or the English wording. Call `t()` with the full literal key.
- Numbers, dates and units are formatted from canonical values with the locale
  helpers; never format a decimal through a JavaScript number. Keep units as their
  own labels (`units.*`).
- Leave room for about 40 % longer text. Layouts must not depend on English widths:
  wrap rather than truncate. The pseudo-locale `en-XA` checks this at phone width and
  320 px, with the shell text stress described in [Font](#font). The only designed truncation is the time-zone name in the phone header:
  the date range keeps its width when possible and wraps if needed; the zone name is
  shortened with an ellipsis. On phones the range and zone chip share a row.
- Use logical CSS properties (`margin-inline-start`, `padding-block`, `inset-inline`)
  in new styles, so right-to-left languages remain possible.
- Set `lang` on text in another language than the page, such as the language names in
  the language picker.
- Each language has a glossary (`packages/i18n/glossary/<tag>.md`). Use its terms.

Literal text in JSX fails linting (`ownhealth/no-literal-ui-string`) in every linted file,
tests included; there is no baseline. Keep messages as descriptors (key and values) in state and
translate them when rendering; API errors are shown from `errors.<code>`, never from the
server's English `message`. To add a language, follow
[adding a language](i18n/adding-a-language.md).

## Rules for contributors

- Confirm with `useConfirm()` (`ConfirmDialog`). Never use `window.confirm`, `alert` or
  `prompt`; ESLint forbids them.
- Render empty, error, expired-session and setup states with `StatePanel`. An error must
  never look like an empty diary.
- New components get a co-located CSS Module. `app/styles/*.css` holds only the base,
  shell, forms and tables layers.
- Use tokens only. Add a token, and its contrast pair if it is a colour, before using a new
  value.
- No clinical colours, thresholds or bands, and no meaning carried by colour alone.
- Test new states with the axe, reflow, reduced-motion and forced-colours checks in
  `apps/web/test/browser/accessibility.spec.ts`.
- Take user-visible text from the catalogues ([Copy and localisation](#copy-and-localisation)).
