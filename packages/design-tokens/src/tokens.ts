/**
 * OwnHealth design tokens: the single source of truth for colour, spacing,
 * radii, type, elevation, motion and layout on every platform.
 *
 * All lengths are unitless numbers in CSS pixels, which equal density-
 * independent pixels (dp) in React Native. The web generator converts them to
 * rem; React Native uses them as they are.
 *
 * Colours never carry clinical meaning. There are no "normal", "elevated" or
 * "high" colours, and the data-series colours are deliberately not red, amber
 * or green. `danger` and `success` describe the outcome of an application
 * action (for example a failed save), never a measurement, and are always
 * paired with text and an icon.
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
  'border',
  'borderStrong',
  'overlay',
  'text',
  'textMuted',
  'textOnAccent',
  'accent',
  'accentHover',
  'accentSubtle',
  'focusRing',
  'danger',
  'dangerSubtle',
  'success',
  'successSubtle',
  'seriesSystolic',
  'seriesDiastolic',
  'seriesPulse',
  'chartGrid',
  'chartAxis',
] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

export type ColorTheme = Readonly<Record<ColorRole, string>>;

export const themes: Readonly<Record<ThemeName, ColorTheme>> = {
  dark: {
    bg: '#0d1117',
    surface: '#151b23',
    surfaceRaised: '#1c232d',
    surfaceSunken: '#0a0e13',
    border: '#2b3441',
    borderStrong: '#6b7787',
    overlay: 'rgba(3, 6, 10, 0.72)',
    text: '#e8edf3',
    textMuted: '#a5b0be',
    textOnAccent: '#0a1222',
    accent: '#8ab4ff',
    accentHover: '#a8c7ff',
    accentSubtle: '#1b2a44',
    focusRing: '#b4ceff',
    danger: '#ffa3a3',
    dangerSubtle: '#3b1d22',
    success: '#8fd8ae',
    successSubtle: '#16301f',
    seriesSystolic: '#7fb2ff',
    seriesDiastolic: '#cfa8ff',
    seriesPulse: '#5ed3e2',
    chartGrid: '#262e39',
    chartAxis: '#a5b0be',
  },
  light: {
    bg: '#f3f5f8',
    surface: '#ffffff',
    surfaceRaised: '#ffffff',
    surfaceSunken: '#eaeef3',
    border: '#d6dce4',
    borderStrong: '#7a8594',
    overlay: 'rgba(15, 20, 28, 0.45)',
    text: '#131920',
    textMuted: '#4c5868',
    textOnAccent: '#ffffff',
    accent: '#1f4fc4',
    accentHover: '#163d9c',
    accentSubtle: '#e5ecfb',
    focusRing: '#1f4fc4',
    danger: '#b3261e',
    dangerSubtle: '#fbe9e8',
    success: '#1b6b3c',
    successSubtle: '#e4f3ea',
    seriesSystolic: '#1f5fd1',
    seriesDiastolic: '#7b3cc4',
    seriesPulse: '#087a8a',
    chartGrid: '#e3e8ee',
    chartAxis: '#4c5868',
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
  lg: 16,
  xl: 24,
  pill: 999,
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
 */
export const typeScale = {
  caption: { size: 12, lineHeight: 16, weight: 500 },
  bodySm: { size: 15, lineHeight: 20, weight: 400 },
  body: { size: 17, lineHeight: 24, weight: 400 },
  titleSm: { size: 18, lineHeight: 24, weight: 600 },
  title: { size: 22, lineHeight: 28, weight: 600 },
  display: { size: 32, lineHeight: 40, weight: 700 },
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

export interface ElevationLevel {
  /** CSS `box-shadow` value. */
  readonly web: string;
  /** React Native shadow and Android `elevation` properties. */
  readonly native: {
    readonly elevation: number;
    readonly shadowOpacity: number;
    readonly shadowRadius: number;
    readonly shadowOffsetY: number;
  };
}

export const elevation = {
  0: { web: 'none', native: { elevation: 0, shadowOpacity: 0, shadowRadius: 0, shadowOffsetY: 0 } },
  1: {
    web: '0 1px 2px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.10)',
    native: { elevation: 1, shadowOpacity: 0.16, shadowRadius: 3, shadowOffsetY: 1 },
  },
  2: {
    web: '0 4px 12px rgba(0, 0, 0, 0.18), 0 2px 4px rgba(0, 0, 0, 0.10)',
    native: { elevation: 4, shadowOpacity: 0.18, shadowRadius: 12, shadowOffsetY: 4 },
  },
  3: {
    web: '0 16px 40px rgba(0, 0, 0, 0.32), 0 4px 12px rgba(0, 0, 0, 0.16)',
    native: { elevation: 12, shadowOpacity: 0.32, shadowRadius: 40, shadowOffsetY: 16 },
  },
} as const satisfies Record<number, ElevationLevel>;

export const motion = {
  durationFast: 120,
  durationBase: 200,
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
  ...(['bg', 'surface', 'surfaceRaised', 'surfaceSunken'] as const).flatMap(
    (background): ContrastRequirement[] => [
      ['text', background, CONTRAST.text],
      ['textMuted', background, CONTRAST.text],
      ['accent', background, CONTRAST.text],
      ['danger', background, CONTRAST.text],
      ['success', background, CONTRAST.text],
      ['borderStrong', background, CONTRAST.nonText],
      ['focusRing', background, CONTRAST.nonText],
      ['seriesSystolic', background, CONTRAST.nonText],
      ['seriesDiastolic', background, CONTRAST.nonText],
      ['seriesPulse', background, CONTRAST.nonText],
      ['chartAxis', background, CONTRAST.text],
    ],
  ),
  ['textOnAccent', 'accent', CONTRAST.text],
  ['textOnAccent', 'accentHover', CONTRAST.text],
  // Destructive confirmation buttons ("Delete reading").
  ['textOnAccent', 'danger', CONTRAST.text],
  ['text', 'accentSubtle', CONTRAST.text],
  ['accent', 'accentSubtle', CONTRAST.text],
  ['danger', 'dangerSubtle', CONTRAST.text],
  ['text', 'dangerSubtle', CONTRAST.text],
  ['success', 'successSubtle', CONTRAST.text],
  ['text', 'successSubtle', CONTRAST.text],
];
