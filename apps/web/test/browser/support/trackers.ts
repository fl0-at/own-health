import { randomUUID } from 'node:crypto';

import {
  GenericEntrySchema,
  GenericTrackerSchema,
  TrackerListResponseSchema,
  type GenericTracker,
} from '@ownhealth/contracts';
import { expect, type Page } from '@playwright/test';
import { formatLocalDateTime } from '@ownhealth/domain';

import { utcDaysAgo } from './seed';
import { walkAggregationViews } from './aggregation';

export const SCALAR_FIXTURES = [
  {
    kind: 'numeric',
    name: 'Synthetic measurement',
    unit: 'units',
    displayPrecision: 2,
    inputMin: '0',
    inputMax: '10',
    values: { value: '12.345678' },
    summary: '12.345678 units',
  },
  {
    kind: 'count',
    name: 'Synthetic count',
    unit: 'items',
    displayPrecision: 0,
    inputMin: '0',
    inputMax: '3',
    values: { count: 4 },
    summary: '4 items',
  },
  {
    kind: 'duration',
    name: 'Synthetic duration',
    unit: 's',
    displayPrecision: 0,
    inputMin: '0',
    inputMax: '3600',
    values: { seconds: 8100 },
    summary: '2 h 15 min',
  },
] as const;

export async function seedTrackers(page: Page, withEntries = true): Promise<GenericTracker[]> {
  const headers = { Origin: new URL(page.url()).origin };
  const trackers: GenericTracker[] = [];
  for (const fixture of SCALAR_FIXTURES) {
    const id = randomUUID();
    const response = await page.request.post('/api/v1/trackers', {
      headers,
      data: {
        mutationId: randomUUID(),
        entityId: id,
        operation: 'create',
        baseVersion: null,
        payload: {
          kind: fixture.kind,
          name: fixture.name,
          unit: fixture.unit,
          displayPrecision: fixture.displayPrecision,
          inputMin: fixture.inputMin,
          inputMax: fixture.inputMax,
          configSchemaVersion: 1,
        },
      },
    });
    expect(response.status()).toBe(201);
    if (withEntries) {
      const entry = await page.request.post(`/api/v1/trackers/${id}/entries`, {
        headers,
        data: {
          mutationId: randomUUID(),
          entityId: randomUUID(),
          operation: 'create',
          baseVersion: null,
          payload: {
            data: { kind: fixture.kind, schemaVersion: 1, values: fixture.values },
            measurementTime: {
              measuredAtLocal: formatLocalDateTime(utcDaysAgo(2, 8).toISOString(), 'UTC'),
              timeZone: 'UTC',
            },
            note: 'Synthetic backdated note',
            confirmUnusualValue: true,
          },
        },
      });
      expect(entry.status()).toBe(201);
    }
    const directory = await page.request.get('/api/v1/trackers');
    const tracker = TrackerListResponseSchema.parse(await directory.json()).trackers.find(
      (item) => item.id === id,
    );
    if (!tracker) throw new Error('Created synthetic tracker is missing.');
    trackers.push(tracker);
  }
  return trackers;
}

export async function archiveTracker(page: Page, tracker: GenericTracker): Promise<GenericTracker> {
  const response = await page.request.patch(`/api/v1/trackers/${tracker.id}`, {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      mutationId: randomUUID(),
      entityId: tracker.id,
      operation: 'update',
      baseVersion: tracker.version,
      payload: {
        name: tracker.name,
        unit: tracker.unit,
        displayPrecision: tracker.displayPrecision,
        inputMin: tracker.inputMin,
        inputMax: tracker.inputMax,
        archived: true,
      },
    },
  });
  expect(response.status()).toBe(200);
  const directory = await page.request.get('/api/v1/trackers');
  return GenericTrackerSchema.parse(
    TrackerListResponseSchema.parse(await directory.json()).trackers.find(
      (item) => item.id === tracker.id,
    ),
  );
}

export async function savedEntry(page: Page, trackerId: string, entryId: string) {
  const response = await page.request.get(`/api/v1/trackers/${trackerId}/entries/${entryId}`);
  expect(response.status()).toBe(200);
  return GenericEntrySchema.parse(await response.json());
}

/** New checkpoint views, reused by axe, reflow and platform accessibility checks. */
export async function walkTrackerViews(
  page: Page,
  visit: (state: string) => Promise<void>,
): Promise<void> {
  const trackers = await seedTrackers(page);
  await page.reload();
  await walkAggregationViews(page, trackers, visit);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'History' })
    .click();
  await expect(
    page.getByText('12.345678 units', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await visit('all-trackers history');
  for (const fixture of SCALAR_FIXTURES) {
    await page.getByLabel('Tracker', { exact: true }).selectOption({ label: fixture.name });
    await expect(
      page.getByText(fixture.summary, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await visit(`${fixture.kind} history filter`);
    await page.getByRole('button', { name: /^Delete reading/ }).click();
    await expect(page.getByRole('alertdialog', { name: 'Delete this reading?' })).toBeVisible();
    await visit(`${fixture.kind} delete confirmation`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Edit reading/ }).click();
    await expect(page.getByRole('dialog', { name: 'Edit reading' })).toBeVisible();
    await visit(`${fixture.kind} edit form`);
    await page.getByRole('button', { name: 'Cancel edit' }).click();
    await page.getByRole('button', { name: 'Add reading', exact: true }).click();
    const chooser = page.getByRole('dialog', { name: 'Choose a tracker' });
    await expect(chooser).toBeVisible();
    await visit('tracker chooser');
    await chooser.getByRole('button', { name: fixture.name, exact: true }).click();
    const form = page.getByRole('dialog', { name: `Add ${fixture.name}` });
    await expect(form).toBeVisible();
    await visit(`${fixture.kind} add form`);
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
    await form.getByRole('button', { name: 'Save reading', exact: true }).click();
    const bounds = page.getByRole('alertdialog', {
      name: 'Save a value outside the input bounds?',
    });
    await expect(bounds).toBeVisible();
    await visit(`${fixture.kind} bounds confirmation`);
    await bounds.getByRole('button', { name: 'Review values' }).click();
    await form.getByRole('button', { name: 'Change tracker' }).click();
    await chooser.getByRole('button', { name: 'Blood pressure', exact: true }).click();
    const discard = page.getByRole('alertdialog', { name: 'Discard the unsaved reading?' });
    await expect(discard).toBeVisible();
    await visit('tracker-switch discard');
    await discard.getByRole('button', { name: 'Discard values' }).click();
    await page
      .getByRole('dialog', { name: 'Add a blood-pressure reading' })
      .getByRole('button', { name: 'Close' })
      .click();
  }
  const archived = trackers[0];
  if (!archived) throw new Error('Missing synthetic tracker.');
  await archiveTracker(page, archived);
  await page.reload();
  await page.getByLabel('Tracker', { exact: true }).selectOption(archived.id);
  await expect(page.getByText(/Archived tracker: entries remain visible/)).toBeVisible();
  await visit('archived history');
  await page.getByLabel('Tracker', { exact: true }).selectOption('');
  await visit('history with archived entries');
  await page.getByRole('button', { name: 'Add reading', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Choose a tracker' })).toBeVisible();
  await visit('chooser excluding archived trackers');
  await page.keyboard.press('Escape');
  const directory = TrackerListResponseSchema.parse(
    await (await page.request.get('/api/v1/trackers')).json(),
  ).trackers;
  for (const tracker of directory.filter((item) => item.archivedAt === null)) {
    await archiveTracker(page, tracker);
  }
  await page.reload();
  await expect(
    page.getByText('12.345678 units', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByTestId('no-active-trackers')).toBeVisible();
  await visit('history with every tracker archived');
  await page.getByRole('button', { name: 'Add reading', exact: true }).click();
  await expect(page.getByRole('dialog').getByTestId('no-active-trackers')).toBeVisible();
  await visit('add without active trackers');
  await page.keyboard.press('Escape');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await expect(page.getByTestId('overview-empty')).toBeVisible();
  await visit('overview without active trackers');
}
