import { randomUUID } from 'node:crypto';

import { GenericEntryListResponseSchema, TrackerListResponseSchema } from '@ownhealth/contracts';
import { formatLocalDateTime } from '@ownhealth/domain';

import { closeBrowserTestDb, createBrowserAccount } from './support/accounts';
import { newIsolatedContext, signIn } from './support/ui';
import {
  archiveTracker,
  savedEntry,
  SCALAR_FIXTURES,
  seedTrackers,
  trackerDirectoryReady,
} from './support/trackers';
import { seed, utcDaysAgo } from './support/seed';
import { expect, test } from './support/fixtures';

test.afterAll(closeBrowserTestDb);

test('scalar kinds add, edit, notes, backdating, bounds and delete through the diary machine', async ({
  browser,
}) => {
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, await createBrowserAccount('scalar-crud'));
    const trackers = await seedTrackers(page, false);
    await page.reload();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'History' })
      .click();
    await trackerDirectoryReady(page, [
      'Blood pressure',
      ...SCALAR_FIXTURES.map((fixture) => fixture.name),
    ]);
    for (const fixture of SCALAR_FIXTURES) {
      const tracker = trackers.find((item) => item.kind === fixture.kind);
      if (!tracker) throw new Error('Missing synthetic tracker.');
      await page.getByRole('button', { name: 'Add reading', exact: true }).click();
      const chooser = page.getByRole('dialog', { name: 'Choose a tracker' });
      await expect(chooser).toBeVisible();
      await chooser.getByRole('button', { name: fixture.name, exact: true }).click();
      const form = page.getByRole('dialog', { name: `Add ${fixture.name}` });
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
      const backdated = formatLocalDateTime(utcDaysAgo(3, 9).toISOString(), 'UTC');
      await form.getByLabel('Measurement date and time').fill(backdated);
      await form.getByLabel('Note (optional)').fill('Synthetic browser note');
      await form.getByRole('button', { name: 'Save reading', exact: true }).click();
      const bounds = page.getByRole('alertdialog', {
        name: 'Save a value outside the input bounds?',
      });
      await expect(bounds).toBeVisible();
      await bounds.getByRole('button', { name: 'Review values' }).click();
      await expect(form).toBeVisible();
      await form.getByRole('button', { name: 'Save reading', exact: true }).click();
      await bounds.getByRole('button', { name: 'Save exactly as entered' }).click();
      await expect(form).toBeHidden();
      const row = page.getByRole('listitem').filter({ hasText: fixture.name });
      await expect(row).toContainText(fixture.summary);
      await expect(row).toContainText('Synthetic browser note');
      const list = await page.request.get(`/api/v1/entries?timeZone=UTC&trackerId=${tracker.id}`);
      const entry = GenericEntryListResponseSchema.parse(await list.json()).entries[0];
      if (!entry) throw new Error('Missing saved entry.');
      expect(entry.data.values).toEqual(fixture.values);
      expect(entry.occurredAt).toBe(`${backdated}.000Z`);
      await row.getByRole('button', { name: /^Edit reading/ }).click();
      const edit = page.getByRole('dialog', { name: 'Edit reading' });
      await edit.getByLabel('Note (optional)').fill('Synthetic edited note');
      if (fixture.kind === 'duration') await edit.getByLabel('Minutes (0–59)').fill('16');
      else
        await edit
          .getByLabel(
            fixture.kind === 'numeric' ? `${fixture.name} (${fixture.unit})` : 'Count (items)',
          )
          .fill(fixture.kind === 'numeric' ? '13.123456' : '5');
      await edit.getByRole('button', { name: 'Save changes' }).click();
      await bounds.getByRole('button', { name: 'Save exactly as entered' }).click();
      await expect(edit).toBeHidden();
      const updated = await savedEntry(page, tracker.id, entry.id);
      expect(updated.occurredAt).toBe(entry.occurredAt);
      expect(updated.originalTimezone).toBe('UTC');
      expect(updated.note).toBe('Synthetic edited note');
      expect(updated.data.values).toEqual(
        fixture.kind === 'numeric'
          ? { value: '13.123456' }
          : fixture.kind === 'count'
            ? { count: 5 }
            : { seconds: 8160 },
      );
      await row.getByRole('button', { name: /^Delete reading/ }).click();
      await page
        .getByRole('alertdialog', { name: 'Delete this reading?' })
        .getByRole('button', { name: 'Delete reading', exact: true })
        .click();
      await expect(row).toHaveCount(0);
      const deleted = await page.request.get(`/api/v1/trackers/${tracker.id}/entries/${entry.id}`);
      expect(deleted.status()).toBe(404);
    }
  } finally {
    await context.close();
  }
});

test('chooser count, archived entries, discard on tracker switch, and filtered pagination', async ({
  browser,
}) => {
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    const account = await createBrowserAccount('scalar-history');
    await signIn(page, account);
    await seed(account, [
      { occurredAt: utcDaysAgo(4, 8), systolic: 120, diastolic: 80, pulse: null },
    ]);
    await page.getByRole('button', { name: 'Add reading', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Choose a tracker' })).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Add a blood-pressure reading' })).toBeVisible();
    await page.keyboard.press('Escape');
    const trackers = await seedTrackers(page);
    const tracker = trackers[1];
    const archived = trackers[0];
    if (!tracker || !archived) throw new Error('Missing fixtures.');
    for (let index = 0; index < 22; index++) {
      const response = await page.request.post(`/api/v1/trackers/${tracker.id}/entries`, {
        headers: { Origin: new URL(page.url()).origin },
        data: {
          mutationId: randomUUID(),
          entityId: randomUUID(),
          operation: 'create',
          baseVersion: null,
          payload: {
            data: { kind: 'count', schemaVersion: 1, values: { count: 1 } },
            measurementTime: {
              measuredAtLocal: formatLocalDateTime(utcDaysAgo(1, 8).toISOString(), 'UTC'),
              timeZone: 'UTC',
            },
            note: `Synthetic page ${String(index)}`,
          },
        },
      });
      expect(response.status()).toBe(201);
    }
    await archiveTracker(page, archived);
    await page.reload();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'History' })
      .click();
    await page.getByLabel('Tracker', { exact: true }).selectOption(tracker.id);
    await expect(page.locator('ol').getByRole('listitem')).toHaveCount(20);
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(page.locator('ol').getByRole('listitem')).toHaveCount(23);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Dashboard' })
      .click();
    await page.getByRole('link', { name: 'View Blood pressure', exact: true }).click();
    await expect(
      page
        .getByRole('region', { name: 'Charts and recent readings' })
        .getByRole('region', { name: 'Recent readings' })
        .getByText('120/80', { exact: true }),
    ).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'History' })
      .click();
    await page.getByLabel('Tracker', { exact: true }).selectOption(archived.id);
    const archivedRow = page.getByRole('listitem').filter({ hasText: archived.name! });
    await expect(archivedRow).toContainText('Archived');
    await expect(archivedRow.getByRole('button')).toHaveCount(0);
    await expect(archivedRow).toContainText('cannot be edited or deleted');
    await page.getByRole('button', { name: 'Add reading', exact: true }).click();
    const chooser = page.getByRole('dialog', { name: 'Choose a tracker' });
    await expect(chooser.getByRole('button', { name: archived.name! })).toHaveCount(0);
    const choices = chooser.locator('ul button');
    await expect(choices).toHaveText(['Blood pressure', 'Synthetic count', 'Synthetic duration']);
    await chooser.getByRole('button', { name: 'Synthetic count', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Add Synthetic count' });
    await form.getByLabel('Count (items)').fill('2');
    await form.getByRole('button', { name: 'Change tracker' }).click();
    await chooser.getByRole('button', { name: 'Synthetic duration', exact: true }).click();
    const discard = page.getByRole('alertdialog', { name: 'Discard the unsaved reading?' });
    await discard.getByRole('button', { name: 'Keep values' }).click();
    await chooser.getByRole('button', { name: 'Synthetic count', exact: true }).click();
    await expect(form.getByLabel('Count (items)')).toHaveValue('2');
    await form.getByRole('button', { name: 'Change tracker' }).click();
    await chooser.getByRole('button', { name: 'Synthetic duration', exact: true }).click();
    await discard.getByRole('button', { name: 'Discard values' }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Add Synthetic duration' })
        .getByLabel('Hours', { exact: true }),
    ).toHaveValue('');
    await page.keyboard.press('Escape');
    for (const active of trackers.filter((item) => item.id !== archived.id)) {
      await archiveTracker(page, active);
    }
    await page.reload();
    await page.getByRole('button', { name: 'Add reading', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Choose a tracker' })).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Add a blood-pressure reading' })).toBeVisible();
    await page.keyboard.press('Escape');
    const directory = TrackerListResponseSchema.parse(
      await (await page.request.get('/api/v1/trackers')).json(),
    ).trackers;
    const bp = directory.find((item) => item.builtinKey === 'blood_pressure');
    if (!bp) throw new Error('Missing BP tracker.');
    await archiveTracker(page, bp);
    await page.reload();
    await page.getByLabel('Tracker', { exact: true }).selectOption('');
    await expect(page.getByTestId('no-active-trackers')).toBeVisible();
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Blood pressure' })).toContainText(
      '120/80',
    );
  } finally {
    await context.close();
  }
});
