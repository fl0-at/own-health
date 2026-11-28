import { THEME_NAMES, type ThemeName } from '@ownhealth/design-tokens';

/**
 * Per-device colour-theme preference (docs/adr/0009). The cookie holds only
 * `dark` or `light`; when it is absent the system preference applies. It is
 * not tied to the account and survives sign-out on purpose. Shared by the
 * root layout (server) and the theme control (browser).
 */
export const THEME_COOKIE_NAME = 'ownhealth-theme';

export const THEME_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export type ThemePreference = ThemeName | 'system';

export function parseThemeCookie(value: string | undefined): ThemeName | null {
  return THEME_NAMES.find((name) => name === value) ?? null;
}
