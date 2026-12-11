import {
  font,
  iconSize,
  layout,
  motion,
  radius,
  space,
  themes,
  typeScale,
  COLOR_ROLES,
  type ColorTheme,
} from './tokens';

const ROOT_FONT_SIZE = 16;

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function rem(pixels: number): string {
  if (pixels === 0) {
    return '0';
  }
  return `${Number((pixels / ROOT_FONT_SIZE).toFixed(4))}rem`;
}

function declarations(entries: readonly (readonly [string, string])[], indent: string): string {
  return entries.map(([name, value]) => `${indent}--${name}: ${value};`).join('\n');
}

function colorDeclarations(theme: ColorTheme, indent: string): string {
  return declarations(
    COLOR_ROLES.map((role) => [`color-${kebab(role)}`, theme[role]] as const),
    indent,
  );
}

function fontFamily(): string {
  return font.sans.map((name) => (name.includes(' ') ? `'${name}'` : name)).join(', ');
}

function staticDeclarations(): string {
  const entries: (readonly [string, string])[] = [
    ['font-sans', fontFamily()],
    ['font-numeric', font.numericVariant.join(' ')],
    ...Object.entries(space).map(([key, value]) => [`space-${key}`, rem(value)] as const),
    ...Object.entries(radius).map(
      ([key, value]) => [`radius-${key}`, key === 'pill' ? `${value}px` : rem(value)] as const,
    ),
    ...Object.entries(iconSize).map(([key, value]) => [`icon-size-${key}`, rem(value)] as const),
    ...Object.entries(typeScale).flatMap(([key, style]) => [
      [`font-size-${kebab(key)}`, rem(style.size)] as const,
      [`line-height-${kebab(key)}`, rem(style.lineHeight)] as const,
      [`font-weight-${kebab(key)}`, String(style.weight)] as const,
    ]),
    ['duration-fast', `${motion.durationFast}ms`],
    ['duration-base', `${motion.durationBase}ms`],
    ['duration-slow', `${motion.durationSlow}ms`],
    ['easing-standard', `cubic-bezier(${motion.easingStandard.join(', ')})`],
    ['sidebar-width', rem(layout.sidebarWidth)],
    ['rail-width', rem(layout.railWidth)],
    ['top-bar-height', rem(layout.topBarHeight)],
    ['bottom-nav-height', rem(layout.bottomNavHeight)],
    ['sheet-width', rem(layout.sheetWidth)],
    ['content-max-width', rem(layout.contentMaxWidth)],
    ['kpi-min-width', rem(layout.kpiMinWidth)],
    ['min-target', rem(layout.minTarget)],
  ];
  return declarations(entries, '  ');
}

/**
 * Renders every token as a CSS custom property. Dark is the default theme;
 * the light theme applies when the operating system prefers it, unless the
 * user chose a theme explicitly (`<html data-theme="dark|light">`, set by the
 * server from the theme cookie, so the first paint is already correct).
 */
export function renderTokensCss(): string {
  const { tablet, desktop } = layout.breakpoints;
  return `/*
 * Generated from packages/design-tokens/src/tokens.ts by \`pnpm tokens\`.
 * Do not edit by hand; a unit test fails when this file is out of date.
 *
 * Breakpoints (media queries cannot use custom properties):
 *   phone   < ${rem(tablet)} (${tablet}px)
 *   tablet  >= ${rem(tablet)} (${tablet}px)
 *   desktop >= ${rem(desktop)} (${desktop}px)
 */

:root {
${staticDeclarations()}
}

:root,
[data-theme='dark'] {
  color-scheme: dark;
${colorDeclarations(themes.dark, '  ')}
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme='dark']) {
    color-scheme: light;
${colorDeclarations(themes.light, '    ')}
  }
}

[data-theme='light'] {
  color-scheme: light;
${colorDeclarations(themes.light, '  ')}
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --duration-fast: 0ms;
    --duration-base: 0ms;
    --duration-slow: 0ms;
  }
}
`;
}
