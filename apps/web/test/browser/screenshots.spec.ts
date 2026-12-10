import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  testDb,
  type BrowserAccount,
} from './support/accounts';
import { newIsolatedContext, signIn } from './support/ui';
import { expect, test } from './support/fixtures';

/**
 * Review screenshots, not assertions. Skipped unless OWNHEALTH_SCREENSHOTS names
 * the output folder, for example `OWNHEALTH_SCREENSHOTS=checkpoint-1`. Output goes
 * to apps/web/screenshots/<name>/, which is git-ignored. All data is synthetic.
 */
const label = process.env['OWNHEALTH_SCREENSHOTS'];
test.skip(!label, 'Set OWNHEALTH_SCREENSHOTS=<folder> to capture review screenshots.');

const outputDir = path.join(process.cwd(), 'screenshots', label ?? 'unused');
const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-820', width: 820, height: 1180 },
  { name: 'phone-390', width: 390, height: 844 },
] as const;
const SCHEMES = ['dark', 'light'] as const;

test.afterAll(async () => {
  await closeBrowserTestDb();
});

async function seedReadings(account: BrowserAccount, timeZone = 'UTC'): Promise<void> {
  const tracker = await testDb().tracker.findUniqueOrThrow({
    where: { ownerId_builtinKey: { ownerId: account.id, builtinKey: 'blood_pressure' } },
  });
  // Deterministic pseudo-random values so successive checkpoints are comparable.
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const data = [];
  for (let daysAgo = 27; daysAgo >= 0; daysAgo -= 1) {
    // Leave a few gaps so the chart shows days without readings.
    if ([20, 19, 11, 4].includes(daysAgo)) continue;
    for (const hour of daysAgo % 3 === 0 ? [7] : [7, 19]) {
      const occurredAt = new Date(today.getTime() - daysAgo * 86_400_000 + hour * 3_600_000);
      if (occurredAt.getTime() > Date.now()) continue;
      const withoutPulse = daysAgo % 9 === 0 && hour === 19;
      data.push({
        id: randomUUID(),
        ownerId: account.id,
        trackerId: tracker.id,
        kind: 'blood_pressure' as const,
        occurredAt,
        originalTimezone: timeZone,
        originalUtcOffsetMinutes: utcOffsetMinutes(occurredAt, timeZone),
        systolicMmhg: 112 + Math.round(next() * 22),
        diastolicMmhg: 70 + Math.round(next() * 14),
        pulseBpm: withoutPulse ? null : 58 + Math.round(next() * 20),
        note: daysAgo === 2 && hour === 7 ? 'After a short walk.' : null,
      });
    }
  }
  await testDb().entry.createMany({ data });
}

/** The zone's UTC offset at an instant, as recorded with an entry. */
function utcOffsetMinutes(instant: Date, timeZone: string): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(instant)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

async function settle(page: Page): Promise<void> {
  // Wait for explicit readiness rather than `networkidle`: data loaded, fonts ready, chart
  // animation done.
  await expect(page.getByRole('status').filter({ hasText: /Loading|Preparing/ })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

for (const state of ['empty', 'data'] as const) {
  test(`captures ${state} screenshots`, async ({ browser }) => {
    test.setTimeout(240_000);
    await mkdir(outputDir, { recursive: true });
    const account = await createBrowserAccount(`screens-${state}`);
    let seeded = state === 'empty';

    for (const viewport of VIEWPORTS) {
      for (const scheme of SCHEMES) {
        const context = await newIsolatedContext(browser, {
          viewport: { width: viewport.width, height: viewport.height },
          colorScheme: scheme,
          timeZone: 'UTC',
        });
        const page = await context.newPage();
        const shot = async (name: string, fullPage = true) => {
          await settle(page);
          const file = (suffix = '') =>
            path.join(outputDir, `${name}-${state}-${viewport.name}-${scheme}${suffix}.png`);
          await page.screenshot({ path: file(), fullPage, animations: 'disabled' });
          // Fixed bars land mid-page in a full-page capture; add what the phone screen shows.
          if (fullPage && viewport.name.startsWith('phone')) {
            await page.screenshot({ path: file('-viewport'), animations: 'disabled' });
          }
        };
        try {
          await signIn(page, account);
          if (!seeded) {
            // signIn waits until the tracker exists, so readings can be attached to it.
            await seedReadings(account);
            seeded = true;
            await page.reload();
            await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
          }
          await shot('dashboard');

          await page.getByRole('button', { name: /^Date range:/ }).click();
          await expect(page.getByRole('group', { name: 'Quick date ranges' })).toBeVisible();
          await shot('range-panel', false);
          await page.keyboard.press('Escape');

          await page
            .getByRole('navigation', { name: 'Main' })
            .getByRole('link', { name: 'History' })
            .click();
          await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
          await shot('history');

          if (state === 'data') {
            await page
              .getByRole('button', { name: /^Delete reading/ })
              .first()
              .click();
            await expect(
              page.getByRole('alertdialog', { name: 'Delete this reading?' }),
            ).toBeVisible();
            await shot('confirm-delete', false);
            await page.keyboard.press('Escape');
          }

          await page.route('**/api/v1/entries?**', (route) =>
            route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
          );
          await page.getByRole('button', { name: 'Refresh', exact: true }).click();
          await expect(page.getByTestId('history-error')).toBeVisible();
          await shot('history-error');
          await page.unroute('**/api/v1/entries?**');
          await page.getByRole('button', { name: 'Retry history' }).click();
          await expect(page.getByTestId('history-error')).toHaveCount(0);

          await page.getByRole('button', { name: 'Add reading' }).click();
          await expect(
            page.getByRole('dialog', { name: 'Add a blood-pressure reading' }),
          ).toBeVisible();
          await shot('entry-sheet', false);
        } finally {
          await context.close();
        }
      }
    }
  });
}

test('captures time-zone screenshots: a New York device with Vienna settings', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await mkdir(outputDir, { recursive: true });
  const account = await createBrowserAccount('screens-time-zones');
  let seeded = false;
  for (const viewport of [VIEWPORTS[0], VIEWPORTS[2]]) {
    for (const scheme of SCHEMES) {
      const context = await newIsolatedContext(browser, {
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: scheme,
        timeZone: 'America/New_York',
      });
      const page = await context.newPage();
      const shot = async (name: string, fullPage = true) => {
        await settle(page);
        await page.screenshot({
          path: path.join(outputDir, `time-zone-${name}-${viewport.name}-${scheme}.png`),
          fullPage,
          animations: 'disabled',
        });
      };
      try {
        await signIn(page, account, { settingsTimeZone: 'Europe/Vienna' });
        if (!seeded) {
          await seedReadings(account, 'America/New_York');
          seeded = true;
          await page.reload();
          await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
        }
        await expect(page.getByTestId('device-time-zone-note')).toBeVisible();
        await shot('dashboard');

        await page
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: 'History' })
          .click();
        await expect(page.getByTestId('original-time-zone').first()).toBeVisible();
        await shot('history');

        await page.getByRole('button', { name: 'Add reading' }).click();
        await expect(page.getByTestId('entry-time-zone')).toContainText('(this device)');
        await shot('entry-sheet', false);
        await page.keyboard.press('Escape');
        await expect(
          page.getByRole('dialog', { name: 'Add a blood-pressure reading' }),
        ).toBeHidden();

        await page
          .getByRole('button', { name: /^Edit reading/ })
          .first()
          .click();
        await page.getByLabel('Correct measurement date and time').check();
        await expect(page.getByTestId('entry-time-zone')).toContainText(
          '(original zone of this entry)',
        );
        await shot('edit-correction', false);
        await page.getByRole('button', { name: 'Cancel edit' }).click();
        await expect(page.getByRole('dialog', { name: 'Edit reading' })).toBeHidden();

        await page
          .getByRole('link', { name: 'Settings', exact: true })
          .filter({ visible: true })
          .click();
        await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('Europe/Vienna');
        await shot('settings');
      } finally {
        await context.close();
      }
    }
  }
});
