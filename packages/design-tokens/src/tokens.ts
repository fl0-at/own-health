/**
 * OwnHealth design tokens: the single source of truth for colour, spacing,
 * radii, type, elevation, motion and layout on every platform.
 *
 * All lengths are unitless numbers in CSS pixels, which equal density-
 * independent pixels (dp) in React Native. The web generator converts them to
 * rem; React Native uses them as they are.
 *
 * Colours never carry clinical meaning. There are no "normal", "elevated" or
 * "high" colours. Every surface and border is a neutral grey (R = G = B). The accent
 * marks interactive and selected things. Every chart data mark uses `dataInk`, a muted
 * tint of the accent; the selected mark is full accent plus a ring, so selection never
 * rests on colour alone. Mean lines, baselines and grid lines are neutral. `danger` and
 * `success` describe the outcome of an application action (for example a failed
 * save), never a measurement, and are always paired with text and an icon.
 */

export const THEME_NAMES = ['dark', 'light'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

/** The theme a client without any colour-scheme signal falls back to. */
export const DEFAULT_THEME: ThemeName = 'dark';

export const COLOR_ROLES = [
  'bg',
  'surface',
  'surfaceRaised',
  'surfaceSunken',
  'hover',
  'selected',
  'border',
  'borderStrong',
  'overlay',
  'text',
  'textMuted',
  'textOnAccent',
  'accent',
  'accentHover',
  'focusRing',
  'danger',
  'success',
  'dataInk',
  'meanLine',
  'chartBaseline',
  'chartGrid',
  'chartAxis',
] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

export type ColorTheme = Readonly<Record<ColorRole, string>>;

/**
 * Neutral themes with the Iris accent (docs/design-system.md). Surfaces step up in grey:
 * page, card (`surface` plus a hairline), raised panel; `hover` and `selected` are
 * neutral state fills. `dataInk` is the one data colour of every chart: a muted Iris,
 * lighter in dark. Series that share a chart differ by shape, line style or label.
 * Mean lines, the baseline and the grid stay neutral.
 */
export const themes: Readonly<Record<ThemeName, ColorTheme>> = {
  dark: {
    bg: '#121212',
    surface: '#1a1a1a',
    surfaceRaised: '#232323',
    surfaceSunken: '#1c1c1c',
    hover: '#262626',
    selected: '#2e2e2e',
    border: '#2e2e2e',
    borderStrong: '#7c7c7c',
    overlay: 'rgba(0, 0, 0, 0.6)',
    text: '#ededed',
    textMuted: '#a3a3a3',
    textOnAccent: '#0e0e0e',
    accent: '#a9acff',
    accentHover: '#c0c2ff',
    focusRing: '#a9acff',
    danger: '#ff8a80',
    success: '#7fcb98',
    dataInk: '#898cc8',
    meanLine: '#8f8f8f',
    chartBaseline: '#7c7c7c',
    chartGrid: '#262626',
    chartAxis: '#a3a3a3',
  },
  light: {
    bg: '#ffffff',
    surface: '#ffffff',
    surfaceRaised: '#ffffff',
    surfaceSunken: '#f5f5f5',
    hover: '#f0f0f0',
    selected: '#ebebeb',
    border: '#e5e5e5',
    borderStrong: '#858585',
    overlay: 'rgba(0, 0, 0, 0.4)',
    text: '#171717',
    textMuted: '#5e5e5e',
    textOnAccent: '#ffffff',
    accent: '#4b4fc0',
    accentHover: '#3c3fa0',
    focusRing: '#4b4fc0',
    danger: '#b3261e',
    success: '#1d6b3b',
    dataInk: '#727bb6',
    meanLine: '#6b6b6b',
    chartBaseline: '#858585',
    chartGrid: '#ededed',
    chartAxis: '#5e5e5e',
  },
};

/** Spacing scale on a 4-pixel grid. */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  pill: 999,
} as const;

/**
 * Icon sizes. 16 sits with caption and small text, 20 with body text (centred in its
 * 24 px line), 24 stands alone (navigation, icon-only buttons in a 44 px target), 32 only
 * in empty and error states. Icon names live in @ownhealth/icons, not here.
 */
export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

export interface TypeStyle {
  readonly size: number;
  readonly lineHeight: number;
  readonly weight: 400 | 500 | 600 | 700;
}

/**
 * Calibrated for Source Sans 3 (x-height 0.478 em, about 11 % narrower than Segoe UI or
 * Arial). Body text is one pixel larger than a 16/14 px system-font scale so its x-height
 * (8.1 px and 7.2 px) matches what Segoe UI gave at 16 and 14 px; see docs/design-system.md.
 * Weights are 400 and 600 only; 700 is reserved for the brand (`display`). `kpiCompact`
 * is the key figure on phones, `kpi` from the tablet breakpoint.
 */
export const typeScale = {
  caption: { size: 13, lineHeight: 16, weight: 400 },
  bodySm: { size: 15, lineHeight: 20, weight: 400 },
  body: { size: 17, lineHeight: 24, weight: 400 },
  titleSm: { size: 18, lineHeight: 24, weight: 600 },
  title: { size: 22, lineHeight: 28, weight: 600 },
  pageTitle: { size: 28, lineHeight: 32, weight: 600 },
  display: { size: 32, lineHeight: 40, weight: 700 },
  kpiCompact: { size: 32, lineHeight: 40, weight: 600 },
  kpi: { size: 40, lineHeight: 44, weight: 600 },
} as const satisfies Record<string, TypeStyle>;

export const font = {
  /**
   * Source Sans 3 (OFL-1.1), bundled by each app; never fetched from another origin.
   * The web self-hosts @fontsource-variable/source-sans-3 (apps/web base.css). The
   * system fonts after it only draw characters outside the bundled subsets.
   */
  sans: [
    'Source Sans 3',
    'system-ui',
    '-apple-system',
    'Segoe UI',
    'Roboto',
    'Helvetica Neue',
    'Arial',
    'sans-serif',
  ],
  /**
   * Measurements always use lining, tabular figures so columns of numbers align.
   * Source Sans 3 already defaults to them; this also pins them for fallback fonts.
   * React Native: `fontVariant`. Web: `font-variant-numeric`.
   */
  numericVariant: ['lining-nums', 'tabular-nums'],
} as const;

/**
 * Elevation without shadows or tints: a level is a surface colour plus an optional
 * hairline. Modal surfaces (sheet, dialog) also dim the page behind them with
 * `overlay`. Android maps a level to the same surface colour instead of a shadow.
 */
export interface ElevationLevel {
  readonly surface: ColorRole;
  /** Hairline around the surface, or null for none. */
  readonly border: ColorRole | null;
}

export const elevation = {
  /** Page, top bar, bottom bar, sidebar. */
  0: { surface: 'bg', border: null },
  /** Cards. */
  1: { surface: 'surface', border: 'border' },
  /** Sheet, dialogs, menus and panels. */
  2: { surface: 'surfaceRaised', border: 'border' },
} as const satisfies Record<number, ElevationLevel>;

export const motion = {
  durationFast: 120,
  durationBase: 200,
  /** Larger surfaces (the entry sheet). Only opacity and transform ever animate. */
  durationSlow: 280,
  /** cubic-bezier control points. */
  easingStandard: [0.2, 0, 0, 1],
} as const;

export const layout = {
  /** Minimum viewport widths. Below `tablet` is the phone layout. */
  breakpoints: { tablet: 640, desktop: 1024 },
  sidebarWidth: 248,
  railWidth: 88,
  topBarHeight: 64,
  bottomNavHeight: 64,
  sheetWidth: 448,
  contentMaxWidth: 1280,
  kpiMinWidth: 224,
  /** Minimum touch target edge. */
  minTarget: 44,
} as const;

/** Minimum WCAG 2.2 contrast ratios. */
export const CONTRAST = { text: 4.5, largeText: 3, nonText: 3 } as const;

export type ContrastRequirement = readonly [
  foreground: ColorRole,
  background: ColorRole,
  minimum: number,
];

/**
 * Colour pairs that are actually rendered together, with the contrast each
 * must meet in every theme. Unit tests enforce this list.
 */
export const CONTRAST_REQUIREMENTS: readonly ContrastRequirement[] = [
  ...(['bg', 'surface', 'surfaceRaised', 'surfaceSunken', 'hover', 'selected'] as const).flatMap(
    (background): ContrastRequirement[] => [
      ['text', background, CONTRAST.text],
      ['textMuted', background, CONTRAST.text],
      ['accent', background, CONTRAST.text],
      ['danger', background, CONTRAST.text],
      ['success', background, CONTRAST.text],
      ['borderStrong', background, CONTRAST.nonText],
      ['focusRing', background, CONTRAST.nonText],
      ['chartAxis', background, CONTRAST.text],
    ],
  ),
  // Chart marks on every chart (BP bars, pulse and numeric points, count and duration
  // bars, sparklines, legend swatches): unselected marks in `dataInk`; the selected mark
  // and its ring in `accent`; hollow marks draw either as a stroke on `surface`. Mean
  // lines and the baseline are neutral. Charts sit on cards and the hover band, but the
  // marks must hold on every surface.
  ...(['bg', 'surface', 'surfaceRaised', 'surfaceSunken', 'hover', 'selected'] as const).flatMap(
    (background): ContrastRequirement[] => [
      ['dataInk', background, CONTRAST.nonText],
      ['accent', background, CONTRAST.nonText],
      ['meanLine', background, CONTRAST.nonText],
      ['chartBaseline', background, CONTRAST.nonText],
    ],
  ),
  ['textOnAccent', 'accent', CONTRAST.text],
  ['textOnAccent', 'accentHover', CONTRAST.text],
  // Destructive confirmation buttons ("Delete reading").
  ['textOnAccent', 'danger', CONTRAST.text],
];
