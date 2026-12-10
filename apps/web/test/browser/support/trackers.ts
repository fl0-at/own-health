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
import { english, type UiLanguage } from './i18n';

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

/**
 * Waits until the client has loaded the tracker directory: the History "Tracker" filter (which
 * renders the diary machine's tracker list, the same list "Add reading" uses to decide between
 * the chooser and a direct form) offers exactly "All trackers" plus every named, non-archived
 * tracker. Call it on the History view before the first "Add reading" that expects the chooser.
 */
export async function trackerDirectoryReady(
  page: Page,
  names: readonly string[],
  language: UiLanguage = english,
): Promise<void> {
  const text = language.text;
  const filter = page.getByLabel(text('history.tracker'), { exact: true });
  await expect(filter).toBeEnabled();
  for (const name of names) {
    await expect(
      filter.getByRole('option', {
        name: text('entry.row.tracker', { tracker: name, archived: 'no' }),
        exact: true,
      }),
    ).toBeAttached();
  }
  await expect(filter.getByRole('option')).toHaveCount(names.length + 1);
}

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

/** The history summary of a fixture's entry in `language`. */
export function fixtureSummary(
  fixture: (typeof SCALAR_FIXTURES)[number],
  language: UiLanguage = english,
): string {
  switch (fixture.kind) {
    case 'numeric':
      return language.text('entry.summary.value', {
        value: language.format.decimal(fixture.values.value),
        hasUnit: 'yes',
        unit: fixture.unit,
      });
    case 'count':
      return language.text('entry.summary.count', {
        count: language.format.count(fixture.values.count),
        hasUnit: 'yes',
        unit: fixture.unit,
      });
    case 'duration':
      return language.format.duration(fixture.values.seconds);
  }
}

/** New checkpoint views, reused by axe, reflow and platform accessibility checks. */
export async function walkTrackerViews(
  page: Page,
  visit: (state: string) => Promise<void>,
  language: UiLanguage = english,
): Promise<void> {
  const text = language.text;
  const trackerFilter = page.getByLabel(text('history.tracker'), { exact: true });
  const addReading = page.getByRole('button', { name: text('shell.addReading'), exact: true });
  const chooser = page.getByRole('dialog', { name: text('entry.chooser.title') });
  const numericSummary = fixtureSummary(SCALAR_FIXTURES[0], language);
  const trackers = await seedTrackers(page);
  await page.reload();
  await walkAggregationViews(page, trackers, visit, language);
  await page
    .getByRole('navigation', { name: text('nav.main') })
    .getByRole('link', { name: text('nav.history') })
    .click();
  await trackerDirectoryReady(
    page,
    [text('trackers.blood_pressure.name'), ...SCALAR_FIXTURES.map((fixture) => fixture.name)],
    language,
  );
  await expect(
    page.getByText(numericSummary, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await visit('all-trackers history');
  for (const fixture of SCALAR_FIXTURES) {
    await trackerFilter.selectOption({
      label: text('entry.row.tracker', { tracker: fixture.name, archived: 'no' }),
    });
    await expect(
      page.getByText(fixtureSummary(fixture, language), { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await visit(`${fixture.kind} history filter`);
    await page
      .getByRole('button', { name: language.startsWith('entry.row.delete', 'name') })
      .click();
    await expect(
      page.getByRole('alertdialog', { name: text('confirm.delete.title') }),
    ).toBeVisible();
    await visit(`${fixture.kind} delete confirmation`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: language.startsWith('entry.row.edit', 'name') }).click();
    await expect(page.getByRole('dialog', { name: text('entry.sheet.edit') })).toBeVisible();
    await visit(`${fixture.kind} edit form`);
    await page.getByRole('button', { name: text('entry.form.cancelEdit') }).click();
    await addReading.click();
    await expect(chooser).toBeVisible();
    await visit('tracker chooser');
    await chooser.getByRole('button', { name: fixture.name, exact: true }).click();
    const form = page.getByRole('dialog', {
      name: text('entry.sheet.add', { tracker: fixture.name }),
    });
    await expect(form).toBeVisible();
    await visit(`${fixture.kind} add form`);
    if (fixture.kind === 'duration') {
      await form.getByLabel(text('entry.scalar.hours'), { exact: true }).fill('2');
      await form.getByLabel(text('entry.scalar.minutes')).fill('15');
    } else {
      await form
        .getByLabel(
          text('entry.scalar.value', {
            kind: fixture.kind,
            tracker: fixture.name,
            hasUnit: 'yes',
            unit: fixture.unit,
          }),
        )
        .fill(fixture.kind === 'numeric' ? language.format.decimal('12.345678') : '4');
    }
    await form.getByRole('button', { name: text('entry.form.save'), exact: true }).click();
    const bounds = page.getByRole('alertdialog', { name: text('confirm.boundary.titleTracker') });
    await expect(bounds).toBeVisible();
    await visit(`${fixture.kind} bounds confirmation`);
    await bounds.getByRole('button', { name: text('confirm.boundary.cancel') }).click();
    await form.getByRole('button', { name: text('entry.sheet.changeTracker') }).click();
    await chooser
      .getByRole('button', { name: text('trackers.blood_pressure.name'), exact: true })
      .click();
    const discard = page.getByRole('alertdialog', { name: text('confirm.discard.titleNew') });
    await expect(discard).toBeVisible();
    await visit('tracker-switch discard');
    await discard.getByRole('button', { name: text('confirm.discard.confirm') }).click();
    await page
      .getByRole('dialog', { name: text('entry.sheet.addBloodPressure') })
      .getByRole('button', { name: text('common.close') })
      .click();
  }
  const archived = trackers[0];
  if (!archived) throw new Error('Missing synthetic tracker.');
  await archiveTracker(page, archived);
  await page.reload();
  await trackerFilter.selectOption(archived.id);
  await expect(page.getByText(text('entry.row.archived'))).toBeVisible();
  await visit('archived history');
  await trackerFilter.selectOption('');
  await visit('history with archived entries');
  await addReading.click();
  await expect(chooser).toBeVisible();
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
    page.getByText(numericSummary, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByTestId('no-active-trackers')).toBeVisible();
  await visit('history with every tracker archived');
  await addReading.click();
  await expect(page.getByRole('dialog').getByTestId('no-active-trackers')).toBeVisible();
  await visit('add without active trackers');
  await page.keyboard.press('Escape');
  await page
    .getByRole('navigation', { name: text('nav.main') })
    .getByRole('link', { name: text('nav.dashboard') })
    .click();
  await expect(page.getByTestId('overview-empty')).toBeVisible();
  await visit('overview without active trackers');
}
