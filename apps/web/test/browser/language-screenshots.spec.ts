import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { PSEUDO_LOCALE } from '@ownhealth/i18n';

import { closeBrowserTestDb, createBrowserAccount } from './support/accounts';
import { expect, test } from './support/fixtures';
import { uiLanguage } from './support/i18n';
import { finiteAnimationsFinished, newIsolatedContext } from './support/ui';
import { walkEveryState } from './support/walk';

/**
 * Review screenshots of every page and state in German and in the pseudo-locale, for a
 * manual check of wording, truncation and reflow. Artifacts, not pixel baselines. Skipped
 * unless OWNHEALTH_SCREENSHOTS names the output folder; output goes to
 * apps/web/screenshots/<name>/languages/, which is git-ignored. All data is synthetic.
 */
const label = process.env['OWNHEALTH_SCREENSHOTS'];
test.skip(!label, 'Set OWNHEALTH_SCREENSHOTS=<folder> to capture language screenshots.');
test.afterAll(closeBrowserTestDb);

const output = path.join(process.cwd(), 'screenshots', label ?? 'unused', 'languages');
const DESKTOP = { name: 'desktop', size: { width: 1440, height: 900 } } as const;
const PHONE = { name: 'phone', size: { width: 390, height: 844 } } as const;
const NARROW = { name: '320', size: { width: 320, height: 720 } } as const;
// German in both themes at desktop and phone; the pseudo-locale where reflow is tested.
const RUNS = [
  { tag: 'de', viewport: DESKTOP, colorScheme: 'light' },
  { tag: 'de', viewport: DESKTOP, colorScheme: 'dark' },
  { tag: 'de', viewport: PHONE, colorScheme: 'light' },
  { tag: 'de', viewport: PHONE, colorScheme: 'dark' },
  { tag: PSEUDO_LOCALE, viewport: PHONE, colorScheme: 'light' },
  { tag: PSEUDO_LOCALE, viewport: NARROW, colorScheme: 'light' },
] as const;

for (const { tag, viewport, colorScheme } of RUNS) {
  test(`captures every page and state (${tag}, ${viewport.name}, ${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const folder = path.join(output, `${tag}-${viewport.name}-${colorScheme}`);
    await mkdir(folder, { recursive: true });
    const language = uiLanguage(tag);
    const account = await createBrowserAccount(
      `screens-${tag}-${viewport.name}-${colorScheme}`.toLowerCase(),
    );
    const context = await newIsolatedContext(browser, {
      viewport: viewport.size,
      colorScheme,
      timeZone: 'UTC',
      language,
    });
    const page = await context.newPage();
    let index = 0;
    try {
      await walkEveryState(
        page,
        account,
        async (state) => {
          await finiteAnimationsFinished(page);
          await page.evaluate(() => document.fonts.ready);
          index += 1;
          const name = `${String(index).padStart(2, '0')}-${state.replace(/[^a-z0-9]+/gi, '-')}`;
          await page.screenshot({
            path: path.join(folder, `${name.toLowerCase()}.png`),
            fullPage: true,
            animations: 'disabled',
          });
        },
        language,
      );
      expect(index).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  });
}
