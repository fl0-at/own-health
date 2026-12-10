import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { closeBrowserTestDb, createBrowserAccount } from './support/accounts';
import { newIsolatedContext, signIn, finiteAnimationsFinished } from './support/ui';
import { SCALAR_FIXTURES, seedTrackers, trackerDirectoryReady } from './support/trackers';
import { seed, utcDaysAgo } from './support/seed';
import { expect, test } from './support/fixtures';

const label = process.env['OWNHEALTH_SCREENSHOTS'];
test.skip(!label, 'Set OWNHEALTH_SCREENSHOTS to capture production-build tracker views.');
test.afterAll(closeBrowserTestDb);

test('captures history, filter, chooser and each scalar form in both themes and sizes', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const output = path.join(process.cwd(), 'screenshots', label ?? 'unused', 'history-add');
  await mkdir(output, { recursive: true });
  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    for (const colorScheme of ['dark', 'light'] as const) {
      const context = await newIsolatedContext(browser, { viewport, colorScheme, timeZone: 'UTC' });
      const page = await context.newPage();
      const shot = async (name: string) => {
        await finiteAnimationsFinished(page);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: path.join(output, `${name}-${viewport.name}-${colorScheme}.png`),
          animations: 'disabled',
          fullPage: name.startsWith('history'),
        });
      };
      try {
        const account = await createBrowserAccount(
          `screens-trackers-${viewport.name}-${colorScheme}`,
        );
        await signIn(page, account);
        await seed(account, [
          { occurredAt: utcDaysAgo(1, 7), systolic: 120, diastolic: 80, pulse: 65 },
        ]);
        await seedTrackers(page);
        await page.reload();
        await page
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: 'History' })
          .click();
        await trackerDirectoryReady(page, [
          'Blood pressure',
          ...SCALAR_FIXTURES.map((fixture) => fixture.name),
        ]);
        await expect(page.getByText('12.345678 units', { exact: true })).toBeVisible();
        await shot('history-all-trackers');
        await page
          .getByLabel('Tracker', { exact: true })
          .selectOption({ label: 'Synthetic duration' });
        await expect(page.getByText('2 h 15 min', { exact: true })).toBeVisible();
        await shot('history-filter');
        for (const fixture of SCALAR_FIXTURES) {
          await page.getByRole('button', { name: 'Add reading', exact: true }).click();
          const chooser = page.getByRole('dialog', { name: 'Choose a tracker' });
          await expect(chooser).toBeVisible();
          if (fixture.kind === 'numeric') await shot('chooser');
          await chooser.getByRole('button', { name: fixture.name, exact: true }).click();
          const form = page.getByRole('dialog', { name: `Add ${fixture.name}` });
          await expect(form).toBeVisible();
          if (fixture.kind === 'duration') {
            await form.getByLabel('Hours', { exact: true }).fill('2');
            await form.getByLabel('Minutes (0–59)').fill('15');
          } else {
            await form
              .getByLabel(
                fixture.kind === 'numeric' ? `${fixture.name} (${fixture.unit})` : 'Count (items)',
              )
              .fill(fixture.kind === 'numeric' ? '12.345678' : '4');
          }
          await form.getByLabel('Note (optional)').fill('Synthetic review note');
          await shot(`form-${fixture.kind}`);
          await form.getByRole('button', { name: 'Close' }).click();
          // A reload starts a new draft without exercising discard in a capture-only test.
          await page.reload();
          await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
        }
      } finally {
        await context.close();
      }
    }
  }
});
