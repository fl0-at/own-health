import { randomUUID } from 'node:crypto';

import { GenericEntrySchema, MutationResultSchema, SettingsSchema } from '@ownhealth/contracts';
import type { Locator, Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  testDb,
  type BrowserAccount,
} from './support/accounts';
import { seed, utcDaysAgo } from './support/seed';
import { choosePreset, newIsolatedContext, setRange, signIn } from './support/ui';
import { expect, test } from './support/fixtures';

/**
 * Option B time-zone semantics (ADR 0011): the settings zone is the display and day
 * boundary zone, new entries record the device zone, and corrections are read in the
 * entry's original zone. All data is synthetic.
 */

const DESKTOP = { width: 1440, height: 900 } as const;

test.afterAll(async () => {
  await closeBrowserTestDb();
});

interface ZonedReading {
  readonly occurredAt: string;
  readonly timeZone: string;
  readonly offsetMinutes: number;
  readonly systolic: number;
}

async function seedZoned(account: BrowserAccount, readings: readonly ZonedReading[]) {
  const tracker = await testDb().tracker.findUniqueOrThrow({
    where: { ownerId_builtinKey: { ownerId: account.id, builtinKey: 'blood_pressure' } },
  });
  await testDb().entry.createMany({
    data: readings.map((reading) => ({
      id: randomUUID(),
      ownerId: account.id,
      trackerId: tracker.id,
      kind: 'blood_pressure' as const,
      occurredAt: new Date(reading.occurredAt),
      originalTimezone: reading.timeZone,
      originalUtcOffsetMinutes: reading.offsetMinutes,
      systolicMmhg: reading.systolic,
      diastolicMmhg: 80,
    })),
  });
}

function history(page: Page): Locator {
  return page.getByRole('region', { name: 'Reading history' });
}

async function openHistory(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'History' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
}

function entriesRequest(page: Page) {
  return page.waitForRequest(
    (request) => request.method() === 'GET' && request.url().includes('/api/v1/entries?'),
  );
}

test('a New York device with Vienna settings: labels, device capture and a Vienna DST day', async ({
  browser,
}) => {
  const account = await createBrowserAccount('tz-ny-vienna');
  const context = await newIsolatedContext(browser, {
    viewport: DESKTOP,
    timeZone: 'America/New_York',
  });
  const page = await context.newPage();
  try {
    await signIn(page, account, { settingsTimeZone: 'Europe/Vienna' });

    const chip = page.getByRole('link', { name: /^Display time zone:/ });
    await expect(chip).toHaveAccessibleName(
      'Display time zone: Europe/Vienna (change in Settings)',
    );
    await expect(chip).toHaveAttribute('href', '/settings');
    await expect(page.getByTestId('device-time-zone-note')).toHaveText(
      'This device is in America/New_York. Dates and days are shown in Europe/Vienna, the zone in Settings; new entries record the device zone.',
    );
    await page.getByRole('button', { name: /^Date range:/ }).click();
    await expect(
      page.getByText('Calendar days in Europe/Vienna (from Settings), inclusive.'),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    // 29 March 2026 is a 23-hour day in Vienna. Around it: the hour before it starts, the
    // last minutes inside it (after the change to CEST) and the first minutes after it.
    await seedZoned(account, [
      {
        occurredAt: '2026-03-28T22:30:00Z',
        timeZone: 'Europe/Vienna',
        offsetMinutes: 60,
        systolic: 133,
      },
      {
        occurredAt: '2026-03-29T21:30:00Z',
        timeZone: 'Europe/Vienna',
        offsetMinutes: 120,
        systolic: 131,
      },
      {
        occurredAt: '2026-03-29T22:30:00Z',
        timeZone: 'Europe/Vienna',
        offsetMinutes: 120,
        systolic: 132,
      },
    ]);

    // A New York evening reading: entered and recorded in the device zone.
    await page.getByRole('button', { name: 'Add reading' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add a blood-pressure reading' });
    await expect(sheet.getByTestId('entry-time-zone')).toHaveText(
      'Time in America/New_York (this device).',
    );
    await sheet.getByLabel('Systolic (mmHg)').fill('128');
    await sheet.getByLabel('Diastolic (mmHg)').fill('82');
    await sheet.getByLabel('Measurement date and time', { exact: true }).fill('2026-03-28T20:30');
    const createResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/v1\/trackers\/[^/]+\/entries$/.test(response.url()),
    );
    await sheet.getByRole('button', { name: 'Save reading' }).click();
    const created = await createResponse;
    expect(created.request().postDataJSON()).toMatchObject({
      payload: {
        measurementTime: { measuredAtLocal: '2026-03-28T20:30', timeZone: 'America/New_York' },
      },
    });
    const createdId = MutationResultSchema.parse(await created.json()).entryId;
    expect(
      GenericEntrySchema.parse(
        await (await page.request.get(`${created.url()}/${createdId}`)).json(),
      ),
    ).toMatchObject({
      occurredAt: '2026-03-29T00:30:00.000Z',
      originalTimezone: 'America/New_York',
      originalUtcOffsetMinutes: -240,
    });

    // The New York evening of 28 March is the early morning of 29 March in Vienna, and the
    // Vienna day boundaries decide which readings are in the range.
    // History may load as soon as the range changes, so record every list request.
    const listQueries: URLSearchParams[] = [];
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().includes('/api/v1/entries?')) {
        listQueries.push(new URL(request.url()).searchParams);
      }
    });
    await setRange(page, '2026-03-29', '2026-03-29');
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('2');
    await openHistory(page);
    const rows = history(page).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    const query = listQueries.at(-1);
    expect(query?.get('timeZone')).toBe('Europe/Vienna');
    expect(query?.get('fromDate')).toBe('2026-03-29');
    const nyRow = rows.filter({ hasText: '128/82 mmHg' });
    await expect(nyRow).toContainText(/Mar 29, 2026, 1:30\sAM/);
    await expect(nyRow.getByTestId('original-time-zone')).toHaveText(
      /^Recorded in America\/New_York: Mar 28, 2026, 8:30\sPM \(UTC offset -240 min\)$/,
    );
    const viennaRow = rows.filter({ hasText: '131/80 mmHg' });
    await expect(viennaRow).toContainText(/Mar 29, 2026, 11:30\sPM/);
    await expect(viennaRow.getByTestId('original-time-zone')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('changing the settings zone restarts history at page 1 and never rewrites entries', async ({
  browser,
}) => {
  const account = await createBrowserAccount('tz-history-restart');
  const context = await newIsolatedContext(browser, {
    viewport: DESKTOP,
    timeZone: 'America/New_York',
  });
  const page = await context.newPage();
  try {
    await signIn(page, account, { settingsTimeZone: 'Europe/Vienna' });
    await seed(
      account,
      Array.from({ length: 25 }, (_, index) => ({
        occurredAt: utcDaysAgo(2 + index, 12),
        systolic: 100 + index,
        diastolic: 70,
        pulse: null,
      })),
    );
    const stored = () =>
      testDb().entry.findMany({
        where: { ownerId: account.id },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          occurredAt: true,
          originalTimezone: true,
          originalUtcOffsetMinutes: true,
          version: true,
          updatedAt: true,
        },
      });
    const before = await stored();

    await page.goto('/history');
    await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
    // The entries span 25 days; the default range is 14.
    await choosePreset(page, 30);
    await expect(history(page).getByRole('listitem')).toHaveCount(20);
    await history(page).getByRole('button', { name: 'Load more' }).click();
    await expect(history(page).getByRole('listitem')).toHaveCount(25);

    await page.getByRole('link', { name: /^Display time zone:/ }).click();
    const units = page.getByRole('form', { name: 'Display and units' });
    const zone = units.getByLabel('Time zone', { exact: true });
    await expect(zone).toHaveValue('Europe/Vienna');
    await expect(
      zone.locator('optgroup[label="America"] option[value="America/New_York"]'),
    ).toHaveCount(1);
    // The choices are the zones both the database and Node know: current names, no
    // posix/ or right/ copies.
    await expect(zone.locator('option[value="Asia/Kolkata"]')).toHaveCount(1);
    await expect(zone.locator('option[value^="posix/"], option[value^="right/"]')).toHaveCount(0);
    await units.getByRole('button', { name: "Use this device's zone (America/New_York)" }).click();
    await expect(zone).toHaveValue('America/New_York');
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith('/api/v1/settings'),
    );
    await units.getByRole('button', { name: 'Save display and units' }).click();
    expect((await saved).request().postDataJSON()).toMatchObject({
      changes: { timeZone: 'America/New_York' },
    });
    await expect(units.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
    // Saving only the zone is not a units choice.
    expect(
      SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json()).unitsSource,
    ).not.toBe('user');
    await expect(page.locator('.time-zone-chip .time-zone-name')).toHaveText('America/New_York');
    await expect(page.getByTestId('device-time-zone-note')).toHaveCount(0);

    const request = entriesRequest(page);
    await openHistory(page);
    const query = new URL((await request).url()).searchParams;
    expect(query.get('timeZone')).toBe('America/New_York');
    expect(query.has('cursor')).toBe(false);
    await expect(history(page).getByRole('listitem')).toHaveCount(20);
    await expect(history(page).getByRole('button', { name: 'Load more' })).toBeVisible();
    // The UTC-recorded rows now differ from the settings zone and name their own zone.
    await expect(history(page).getByTestId('original-time-zone').first()).toContainText(
      'Recorded in UTC',
    );

    expect(await stored()).toEqual(before);
  } finally {
    await context.close();
  }
});

test('a time correction is read and saved in the entry’s original zone across its DST change', async ({
  browser,
}) => {
  const account = await createBrowserAccount('tz-correction');
  const context = await newIsolatedContext(browser, {
    viewport: DESKTOP,
    timeZone: 'America/New_York',
  });
  const page = await context.newPage();
  try {
    // Neither the device nor the settings zone is the entry's zone.
    await signIn(page, account, { settingsTimeZone: 'Europe/Vienna' });
    await seedZoned(account, [
      // 11:00 CST in Chicago, the day before the change to CDT.
      {
        occurredAt: '2026-03-07T17:00:00Z',
        timeZone: 'America/Chicago',
        offsetMinutes: -360,
        systolic: 141,
      },
    ]);
    await setRange(page, '2026-03-01', '2026-03-31');
    await openHistory(page);
    const row = history(page).getByRole('listitem').filter({ hasText: '141/80 mmHg' });
    await expect(row.getByTestId('original-time-zone')).toHaveText(
      /^Recorded in America\/Chicago: Mar 7, 2026, 11:00\sAM \(UTC offset -360 min\)$/,
    );
    await row.getByRole('button', { name: /^Edit reading/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit reading' });
    const time = sheet.getByLabel('Measurement date and time', { exact: true });
    await expect(time).toHaveValue('2026-03-07T11:00');
    await expect(time).toBeDisabled();
    await expect(sheet.getByTestId('entry-time-zone')).toHaveText(
      'Time in America/Chicago (original zone of this entry). The original time and zone are preserved.',
    );
    await sheet.getByLabel('Correct measurement date and time').check();
    await expect(sheet.getByTestId('entry-time-zone')).toHaveText(
      'Time in America/Chicago (original zone of this entry). The correction is saved in this zone.',
    );
    // 8 March is the change to CDT in Chicago: the same wall time is one hour earlier in UTC.
    await time.fill('2026-03-08T11:00');
    const update = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && /\/entries\/[^/]+$/.test(response.url()),
    );
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    const response = await update;
    expect(response.request().postDataJSON()).toMatchObject({
      payload: {
        measurementTime: { measuredAtLocal: '2026-03-08T11:00', timeZone: 'America/Chicago' },
      },
    });
    expect(
      GenericEntrySchema.parse(await (await page.request.get(response.url())).json()),
    ).toMatchObject({
      occurredAt: '2026-03-08T16:00:00.000Z',
      originalTimezone: 'America/Chicago',
      originalUtcOffsetMinutes: -300,
    });
  } finally {
    await context.close();
  }
});

test('a device reporting an old zone alias can still use its zone in Settings', async ({
  browser,
}) => {
  const account = await createBrowserAccount('tz-alias');
  // Chromium reports Asia/Kolkata as Asia/Calcutta, a name the database does not ship.
  const context = await newIsolatedContext(browser, {
    viewport: DESKTOP,
    timeZone: 'Asia/Kolkata',
  });
  const page = await context.newPage();
  try {
    await signIn(page, account, { settingsTimeZone: 'Europe/Vienna' });
    await expect(page.getByTestId('device-time-zone-note')).toContainText(
      'This device is in Asia/Calcutta.',
    );
    await page.goto('/settings');
    const units = page.getByRole('form', { name: 'Display and units' });
    await units.getByRole('button', { name: "Use this device's zone (Asia/Kolkata)" }).click();
    await expect(units.getByLabel('Time zone', { exact: true })).toHaveValue('Asia/Kolkata');
    await units.getByRole('button', { name: 'Save display and units' }).click();
    await expect(units.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
    await expect(page.locator('.time-zone-chip .time-zone-name')).toHaveText('Asia/Kolkata');
    // The alias and the current name are one zone: no note, and the button is done.
    await expect(page.getByTestId('device-time-zone-note')).toHaveCount(0);
    await expect(
      units.getByRole('button', { name: "Use this device's zone (Asia/Kolkata)" }),
    ).toBeDisabled();
  } finally {
    await context.close();
  }
});
