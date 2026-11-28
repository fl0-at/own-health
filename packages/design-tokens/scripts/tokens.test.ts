import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { renderTokensCss } from '../src/css';
import { contrastRatio } from '../src/contrast';
import { CONTRAST_REQUIREMENTS, THEME_NAMES, themes } from '../src/tokens';

describe('generated tokens.css', () => {
  it('matches the committed file (run `pnpm tokens` after changing tokens)', () => {
    const committed = readFileSync(
      fileURLToPath(new URL('../generated/tokens.css', import.meta.url)),
      'utf8',
    );
    expect(committed.replaceAll('\r\n', '\n')).toBe(renderTokensCss());
  });
});

describe.each(THEME_NAMES)('%s theme contrast', (themeName) => {
  const theme = themes[themeName];
  it.each(CONTRAST_REQUIREMENTS.map(([fg, bg, minimum]) => [`${fg} on ${bg}`, fg, bg, minimum]))(
    '%s meets the WCAG AA minimum',
    (_label, foreground, background, minimum) => {
      expect(
        contrastRatio(theme[foreground], theme[background]),
        `${foreground} ${theme[foreground]} on ${background} ${theme[background]}`,
      ).toBeGreaterThanOrEqual(minimum);
    },
  );
});
