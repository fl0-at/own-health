import { randomUUID } from 'node:crypto';

import { GenericEntrySchema, MutationResultSchema } from '@ownhealth/contracts';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  testDb as browserTestDb,
  uniqueBrowserClientIp,
} from './support/accounts';
import { choosePreset, hasHorizontalOverflow, setRange, signIn } from './support/ui';
import { expect, test } from './support/fixtures';

test.afterAll(async () => {
  await closeBrowserTestDb();
});

async function newIsolatedContext(browser: Browser, timeZone?: string): Promise<BrowserContext> {
  return browser.newContext({
    extraHTTPHeaders: { 'x-ownhealth-client-ip': uniqueBrowserClientIp() },
    ...(timeZone ? { timezoneId: timeZone, locale: 'en-US' } : {}),
  });
}

function entrySheet(page: Page, name = 'Add a blood-pressure reading'): Locator {
  return page.getByRole('dialog', { name });
}

/** Opens the entry sheet from the app shell and waits until the form is ready. */
async function openEntrySheet(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Add reading' }).click();
  const sheet = entrySheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^(Save reading|Retry save)$/ })).toBeVisible();
  return sheet;
}

async function openHistory(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
}

/** Centres of the BP bars as fractions of the plot width (one slot per local day). */
async function barFractions(chart: Locator): Promise<number[]> {
  const plot = await chart.getByTestId('pressure-baseline').evaluate((line) => {
    const bounds = line.getBoundingClientRect();
    return { left: bounds.left, width: bounds.width };
  });
  const centers = await chart.getByTestId('pressure-bar').evaluateAll((bars) =>
    bars.map((bar) => {
      const bounds = bar.getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    }),
  );
  return centers.map((center) => (center - plot.left) / plot.width);
}

async function chartPointFractions(chart: Locator): Promise<number[]> {
  const axis = await chart
    .locator('.recharts-xAxis .recharts-cartesian-axis-line')
    .evaluate((line) => {
      const bounds = line.getBoundingClientRect();
      return { left: bounds.left, width: bounds.width };
    });
  if (axis.width <= 0) {
    throw new Error('The chart has no measurable horizontal axis.');
  }
  const centers = await chart
    .locator('.recharts-scatter')
    .first()
    .locator('.recharts-scatter-symbol')
    .evaluateAll((points) =>
      points.map((point) => {
        const bounds = point.getBoundingClientRect();
        return bounds.left + bounds.width / 2;
      }),
    );
  return centers.map((center) => (center - axis.left) / axis.width);
}

test('validates, creates, edits and deletes a blood-pressure reading', async ({ browser }) => {
  const account = await createBrowserAccount('diary');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  const sheet = await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('1000');
  await page.getByLabel('Diastolic (mmHg)').fill('82');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet.getByRole('alert')).toContainText('Enter whole-number');
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('1000');

  await page.getByLabel('Systolic (mmHg)').fill('128');
  await page.getByLabel('Note (optional)').fill('After a walk');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  await expect(sheet).toBeHidden();
  await openHistory(page);
  const reading = page.getByRole('listitem').filter({ hasText: '128/82 mmHg' });
  await expect(reading).toContainText('After a walk');

  await reading.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { name: 'Edit reading' })).toBeVisible();
  await page.getByLabel('Systolic (mmHg)').fill('130');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Reading updated.', { exact: true })).toBeVisible();
  const updatedReading = page.getByRole('listitem').filter({ hasText: '130/82 mmHg' });
  await expect(updatedReading).toContainText('After a walk');

  await updatedReading.getByRole('button', { name: 'Delete' }).click();
  const confirmDelete = page.getByRole('alertdialog', { name: 'Delete this reading?' });
  await expect(confirmDelete).toContainText('130/82 mmHg');
  await expect(confirmDelete).toContainText('Deleting cannot be undone.');
  await confirmDelete.getByRole('button', { name: 'Delete reading' }).click();
  await expect(confirmDelete).toBeHidden();
  await expect(page.getByText('Reading deleted.', { exact: true })).toBeVisible();
  const empty = page.getByTestId('history-empty');
  await expect(empty).toContainText('No readings in this range');
  await expect(empty).toContainText(
    'Choose a longer date range, or use Add reading to record one.',
  );
  await context.close();
});

test('preserves original time across device zones and corrects in the original zone', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-timezones');
  const viennaContext = await newIsolatedContext(browser, 'Europe/Vienna');
  const utcContext = await newIsolatedContext(browser, 'UTC');
  const vienna = await viennaContext.newPage();
  const utc = await utcContext.newPage();
  // One account, one settings zone; only the devices differ.
  await signIn(vienna, account, { settingsTimeZone: 'Europe/Vienna' });

  await openEntrySheet(vienna);
  await expect(vienna.getByTestId('entry-time-zone')).toHaveText(
    'Time in Europe/Vienna (this device).',
  );
  await vienna.getByLabel('Systolic (mmHg)').fill('128');
  await vienna.getByLabel('Diastolic (mmHg)').fill('82');
  await vienna.getByLabel('Measurement date and time', { exact: true }).fill('2026-04-15T12:34:56');
  const createResponse = vienna.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/v1\/trackers\/[^/]+\/entries$/.test(response.url()),
  );
  await vienna.getByRole('button', { name: 'Save reading' }).click();
  const createResult = await createResponse;
  const createdId = MutationResultSchema.parse(await createResult.json()).entryId;
  const created = GenericEntrySchema.parse(
    await (await vienna.request.get(`${createResult.url()}/${createdId}`)).json(),
  );
  expect(created).toMatchObject({
    occurredAt: '2026-04-15T10:34:56.000Z',
    originalTimezone: 'Europe/Vienna',
    originalUtcOffsetMinutes: 120,
  });

  await signIn(utc, account, { settingsTimeZone: 'Europe/Vienna' });
  await expect(utc.getByTestId('device-time-zone-note')).toHaveText(
    'This device is in UTC. Dates and days are shown in Europe/Vienna, the zone in Settings; new entries record the device zone.',
  );
  // History shows the shared range; widen it to cover both test readings.
  await setRange(utc, '2026-04-01', '2026-10-31');
  await openHistory(utc);
  const reading = utc.getByRole('listitem').filter({ hasText: '128/82 mmHg' });
  // The row is in the settings zone, which is also the entry's original zone.
  await expect(reading).toContainText(/Apr 15, 2026, 12:34\sPM/);
  await expect(reading.getByTestId('original-time-zone')).toHaveCount(0);
  await reading.getByRole('button', { name: 'Edit' }).click();
  // A correction is read in the entry's original zone, not this UTC device's zone.
  await expect(utc.getByLabel('Measurement date and time', { exact: true })).toHaveValue(
    '2026-04-15T12:34:56',
  );
  await expect(utc.getByTestId('entry-time-zone')).toHaveText(
    'Time in Europe/Vienna (original zone of this entry). The original time and zone are preserved.',
  );
  await expect(utc.getByLabel('Measurement date and time', { exact: true })).toBeDisabled();
  await expect(utc.getByLabel('Correct measurement date and time')).not.toBeChecked();
  await utc.getByLabel('Systolic (mmHg)').fill('130');
  await utc.getByLabel('Pulse (bpm, optional)').fill('70');
  await utc.getByLabel('Note (optional)').fill('Edited in UTC');
  await utc.getByLabel('Arm (optional)').selectOption('left');
  await utc.getByLabel('Posture (optional)').selectOption('sitting');
  const updateResponse = utc.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith(`/entries/${created.id}`),
  );
  await utc.getByRole('button', { name: 'Save changes' }).click();
  const update = await updateResponse;
  expect(update.request().postDataJSON().payload).not.toHaveProperty('measurementTime');
  const updated = GenericEntrySchema.parse(await (await utc.request.get(update.url())).json());
  expect(updated).toMatchObject({
    occurredAt: created.occurredAt,
    originalTimezone: created.originalTimezone,
    originalUtcOffsetMinutes: created.originalUtcOffsetMinutes,
    data: {
      kind: 'blood_pressure',
      schemaVersion: 1,
      values: { systolicMmhg: 130, pulseBpm: 70, arm: 'left', posture: 'sitting' },
    },
    note: 'Edited in UTC',
  });

  const updatedReading = utc.getByRole('listitem').filter({ hasText: '130/82 mmHg' });
  await updatedReading.getByRole('button', { name: 'Edit' }).click();
  await utc.getByLabel('Correct measurement date and time').check();
  await expect(utc.getByTestId('entry-time-zone')).toHaveText(
    'Time in Europe/Vienna (original zone of this entry). The correction is saved in this zone.',
  );
  await utc.getByLabel('Measurement date and time', { exact: true }).fill('2026-04-15T13:00:00');
  const correctionResponse = utc.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith(`/entries/${created.id}`),
  );
  await utc.getByRole('button', { name: 'Save changes' }).click();
  const correction = await correctionResponse;
  expect(correction.request().postDataJSON()).toMatchObject({
    payload: {
      measurementTime: { measuredAtLocal: '2026-04-15T13:00', timeZone: 'Europe/Vienna' },
    },
  });
  expect(
    GenericEntrySchema.parse(await (await utc.request.get(correction.url())).json()),
  ).toMatchObject({
    occurredAt: '2026-04-15T11:00:00.000Z',
    originalTimezone: 'Europe/Vienna',
    originalUtcOffsetMinutes: 120,
  });

  const tracker = await browserTestDb().tracker.findUniqueOrThrow({
    where: { ownerId_builtinKey: { ownerId: account.id, builtinKey: 'blood_pressure' } },
  });
  const repeatedId = randomUUID();
  await browserTestDb().entry.create({
    data: {
      id: repeatedId,
      ownerId: account.id,
      trackerId: tracker.id,
      kind: 'blood_pressure',
      occurredAt: new Date('2026-10-25T00:30:00.000Z'),
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 120,
      systolicMmhg: 145,
      diastolicMmhg: 90,
    },
  });
  await setRange(vienna, '2026-04-01', '2026-10-31');
  await openHistory(vienna);
  await vienna.getByRole('button', { name: 'Refresh', exact: true }).click();
  const repeated = vienna.getByRole('listitem').filter({ hasText: '145/90 mmHg' });
  await repeated.getByRole('button', { name: 'Edit' }).click();
  await expect(vienna.getByLabel('Measurement date and time', { exact: true })).toHaveValue(
    '2026-10-25T02:30',
  );
  await expect(vienna.getByLabel('Measurement date and time', { exact: true })).toBeDisabled();
  await vienna.getByLabel('Systolic (mmHg)').fill('146');
  const repeatedResponse = vienna.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith(`/entries/${repeatedId}`),
  );
  await vienna.getByRole('button', { name: 'Save changes' }).click();
  const repeatedUpdate = await repeatedResponse;
  expect(repeatedUpdate.status()).toBe(200);
  expect(
    GenericEntrySchema.parse(await (await vienna.request.get(repeatedUpdate.url())).json()),
  ).toMatchObject({
    occurredAt: '2026-10-25T00:30:00.000Z',
    originalTimezone: 'Europe/Vienna',
    originalUtcOffsetMinutes: 120,
    data: { kind: 'blood_pressure', values: { systolicMmhg: 146 } },
  });

  await viennaContext.close();
  await utcContext.close();
});

test('preserves entered values when the session expires during save', async ({ browser }) => {
  const account = await createBrowserAccount('diary-expired');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  const sheet = await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('121');
  await page.getByLabel('Diastolic (mmHg)').fill('79');
  await expireBrowserSessions(account.id);
  await page.getByRole('button', { name: 'Save reading' }).click();

  await expect(sheet.getByRole('alert')).toContainText('Your session expired');
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('121');
  await expect(page.getByLabel('Diastolic (mmHg)')).toHaveValue('79');
  await expect(page.getByRole('link', { name: 'Open sign in in a new tab' })).toBeVisible();
  await context.close();
});

test('retries a lost create response with the same identifier and payload', async ({ browser }) => {
  const account = await createBrowserAccount('diary-create-replay');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  const requests: unknown[] = [];
  await page.route('**/api/v1/trackers/*/entries', async (route) => {
    if (route.request().method() === 'POST') {
      requests.push(route.request().postDataJSON() as unknown);
      if (requests.length === 1) {
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        await route.abort();
        return;
      }
      if (requests.length === 2) {
        await route.fulfill({
          status: 403,
          json: { code: 'forbidden_origin', message: 'Server text that is never shown.' },
        });
        return;
      }
    }
    await route.continue();
  });

  await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('123');
  await page.getByLabel('Diastolic (mmHg)').fill('79');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry save' }).click();
  // The problem code is shown from the catalogue, never the server's message.
  await expect(page.getByText('The request origin is not allowed.')).toBeVisible();
  await expect(page.getByText('Server text that is never shown.')).toHaveCount(0);
  await expect(page.getByLabel('Systolic (mmHg)')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();

  const retryResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/v1\/trackers\/[^/]+\/entries$/.test(response.url()),
  );
  await page.getByRole('button', { name: 'Retry save' }).click();
  expect((await retryResponse).status()).toBe(201);
  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  expect(requests).toHaveLength(3);
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[2]).toEqual(requests[0]);
  await openHistory(page);
  await expect(page.getByRole('listitem').filter({ hasText: '123/79 mmHg' })).toHaveCount(1);
  await context.close();
});

test('reconciles an uncertain create after the saved reading changes elsewhere', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-create-conflict');
  const context = await newIsolatedContext(browser);
  const otherContext = await newIsolatedContext(browser);
  const page = await context.newPage();
  const otherPage = await otherContext.newPage();
  await signIn(page, account);
  await signIn(otherPage, account);

  let lostResponse = false;
  await page.route('**/api/v1/trackers/*/entries', async (route) => {
    if (route.request().method() === 'POST' && !lostResponse) {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      lostResponse = true;
      await route.abort();
      return;
    }
    await route.continue();
  });

  const form = await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('128');
  await page.getByLabel('Diastolic (mmHg)').fill('82');
  await page.getByLabel('Note (optional)').fill('Keep this proposed note');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(form.getByRole('alert')).toContainText('save outcome is uncertain');
  await expect(page.getByLabel('Systolic (mmHg)')).toBeDisabled();

  await openHistory(otherPage);
  await otherPage.getByRole('button', { name: 'Refresh', exact: true }).click();
  const otherReading = otherPage.getByRole('listitem').filter({ hasText: '128/82 mmHg' });
  await otherReading.getByRole('button', { name: 'Edit' }).click();
  await otherPage.getByLabel('Systolic (mmHg)').fill('132');
  await otherPage.getByRole('button', { name: 'Save changes' }).click();
  await expect(otherPage.getByText('Reading updated.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(form.getByRole('alert')).toContainText('needs review');
  // Closing the sheet, navigating and refreshing history keeps the locked values.
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(form).toBeHidden();
  await openHistory(page);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.getByRole('button', { name: 'Add reading' }).click();
  await expect(form).toBeVisible();
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('128');
  await expect(page.getByLabel('Note (optional)')).toHaveValue('Keep this proposed note');
  await expect(page.getByLabel('Systolic (mmHg)')).toBeDisabled();

  await page.getByRole('button', { name: 'Check saved reading' }).click();
  await expect(form).toContainText('Saved reading: 132/82 mmHg');
  await page.getByRole('button', { name: 'Edit saved reading' }).click();
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('128');
  await expect(page.getByLabel('Note (optional)')).toHaveValue('Keep this proposed note');
  await expect(page.getByLabel('Systolic (mmHg)')).toBeEnabled();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Reading updated.', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '128/82 mmHg' })).toHaveCount(1);
  await expect(page.getByRole('listitem').filter({ hasText: '132/82 mmHg' })).toHaveCount(0);

  await context.close();
  await otherContext.close();
});

test('requires reconciliation and explicit action before starting another reading', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-create-deleted');
  const context = await newIsolatedContext(browser);
  const otherContext = await newIsolatedContext(browser);
  const page = await context.newPage();
  const otherPage = await otherContext.newPage();
  await signIn(page, account);
  await signIn(otherPage, account);

  const postedIds: string[] = [];
  await page.route('**/api/v1/trackers/*/entries', async (route) => {
    if (route.request().method() === 'POST') {
      const body: unknown = route.request().postDataJSON();
      if (typeof body !== 'object' || body === null || !('entityId' in body)) {
        throw new Error('The create request did not contain an identifier.');
      }
      postedIds.push(String(body.entityId));
      if (postedIds.length === 1) {
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        await route.abort();
        return;
      }
    }
    await route.continue();
  });

  await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('122');
  await page.getByLabel('Diastolic (mmHg)').fill('78');
  await page.getByLabel('Note (optional)').fill('Retain these values');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();

  await openHistory(otherPage);
  await otherPage.getByRole('button', { name: 'Refresh', exact: true }).click();
  const saved = otherPage.getByRole('listitem').filter({ hasText: '122/78 mmHg' });
  await saved.getByRole('button', { name: 'Delete' }).click();
  await otherPage
    .getByRole('alertdialog', { name: 'Delete this reading?' })
    .getByRole('button', { name: 'Delete reading' })
    .click();
  await expect(otherPage.getByText('Reading deleted.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(page.getByRole('button', { name: 'Check saved reading' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start a new reading with these values' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Check saved reading' }).click();
  await expect(page.getByText(/a previous save cannot be ruled out/)).toBeVisible();
  await page.getByRole('button', { name: 'Start a new reading with these values' }).click();
  await expect(page.getByText('No new reading has been saved.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('122');
  await expect(page.getByLabel('Note (optional)')).toHaveValue('Retain these values');
  expect(postedIds).toHaveLength(2);
  expect(postedIds[0]).toBe(postedIds[1]);

  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  expect(postedIds).toHaveLength(3);
  expect(postedIds[2]).not.toBe(postedIds[0]);
  await context.close();
  await otherContext.close();
});

test('refreshes summaries after entry changes and applies a local date filter', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-dashboard');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');
  await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('126');
  await page.getByLabel('Diastolic (mmHg)').fill('81');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');

  await setRange(page, '2000-01-01', '2000-01-01');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');

  await choosePreset(page, 30);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await expect(
    page.getByText(
      "A day's readings stand side by side, oldest first. Days without readings stay empty.",
    ),
  ).toBeVisible();
  await context.close();
});

test('charts span the selected 30 local days for single and boundary readings', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-chart-range');
  const context = await newIsolatedContext(browser, 'Europe/Vienna');
  const page = await context.newPage();
  await signIn(page, account);
  await expect(page.getByText('No blood-pressure readings in this range.')).toBeVisible();

  async function addReading(measuredAtLocal: string): Promise<void> {
    await openEntrySheet(page);
    await page.getByLabel('Systolic (mmHg)').fill('120');
    await page.getByLabel('Diastolic (mmHg)').fill('80');
    await page.getByLabel('Pulse (bpm, optional)').fill('60');
    await page.getByLabel('Measurement date and time', { exact: true }).fill(measuredAtLocal);
    const response = page.waitForResponse(
      (result) =>
        result.request().method() === 'POST' &&
        /\/api\/v1\/trackers\/[^/]+\/entries$/.test(result.url()),
    );
    await page.getByRole('button', { name: 'Save reading' }).click();
    expect((await response).status()).toBe(201);
  }

  await addReading('2026-03-03T12:00:00');
  await setRange(page, '2026-03-01', '2026-03-30');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');

  const pressure = page.getByRole('group', {
    name: /Systolic and diastolic blood-pressure readings/,
  });
  const pulse = page.getByRole('img', { name: /Pulse readings/ });
  await expect(pressure.getByTestId('pressure-bar').first()).toBeVisible();
  await expect(pulse.locator('.recharts-scatter-symbol').first()).toBeVisible();
  const start = Date.parse('2026-02-28T23:00:00.000Z');
  const end = Date.parse('2026-03-30T22:00:00.000Z');
  const singlePosition = (Date.parse('2026-03-03T11:00:00.000Z') - start) / (end - start);
  // The bar stands in the middle of its local day's slot (3 March is day 3 of 30).
  await expect.poll(async () => (await barFractions(pressure))[0]).toBeCloseTo(2.5 / 30, 2);
  await expect
    .poll(async () => (await chartPointFractions(pulse))[0])
    .toBeCloseTo(singlePosition, 2);
  await expect(pressure.getByText('Mar 1', { exact: true })).toBeVisible();
  await expect(pressure.getByText('Mar 30', { exact: true })).toBeVisible();
  await pressure.getByTestId('pressure-bar').first().hover();
  await expect(pressure.getByTestId('pressure-readout')).toContainText('Selected');

  await addReading('2026-03-01T00:00:00');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('2');
  await addReading('2026-03-30T23:59:59');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('3');

  await expect(pressure.getByTestId('pressure-bar')).toHaveCount(3);
  await expect.poll(async () => (await barFractions(pressure))[0]).toBeCloseTo(0.5 / 30, 2);
  await expect.poll(async () => (await barFractions(pressure))[1]).toBeCloseTo(2.5 / 30, 2);
  await expect.poll(async () => (await barFractions(pressure))[2]).toBeCloseTo(29.5 / 30, 2);
  for (const chart of [pulse]) {
    await expect(
      chart.locator('.recharts-scatter').first().locator('.recharts-scatter-symbol'),
    ).toHaveCount(3);
    await expect.poll(async () => (await chartPointFractions(chart))[0]).toBeCloseTo(0, 2);
    await expect
      .poll(async () => (await chartPointFractions(chart))[1])
      .toBeCloseTo(singlePosition, 2);
    await expect.poll(async () => (await chartPointFractions(chart))[2]).toBeCloseTo(1, 2);
    await expect(chart.locator('.recharts-scatter-line')).toHaveCount(0);
  }

  await setRange(page, '2026-03-03', '2026-03-03');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await expect(pressure.getByText('Mar 3', { exact: true })).toBeVisible();

  await setRange(page, '2026-01-01', '2026-12-31');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('3');
  await expect(pressure.getByText('Jan 1', { exact: true })).toBeVisible();
  await expect(pressure.getByText('Dec 31', { exact: true })).toBeVisible();
  await context.close();
});

test('labels aggregate chart points with their local calendar date', async ({ browser }) => {
  const account = await createBrowserAccount('diary-daily-chart');
  const context = await newIsolatedContext(browser, 'Europe/Vienna');
  const page = await context.newPage();
  await signIn(page, account);
  const tracker = await browserTestDb().tracker.findUniqueOrThrow({
    where: { ownerId_builtinKey: { ownerId: account.id, builtinKey: 'blood_pressure' } },
  });
  await browserTestDb().entry.createMany({
    data: Array.from({ length: 1001 }, () => ({
      id: randomUUID(),
      ownerId: account.id,
      trackerId: tracker.id,
      kind: 'blood_pressure' as const,
      occurredAt: new Date('2026-10-25T00:30:00.000Z'),
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 120,
      systolicMmhg: 120,
      diastolicMmhg: 80,
      pulseBpm: 60,
    })),
  });
  await setRange(page, '2026-10-01', '2026-10-30');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1,001');

  // Over 1,000 readings the server sends daily averages; each day is one bar.
  const chart = page.getByRole('group', {
    name: /Systolic and diastolic blood-pressure daily averages/,
  });
  await expect(chart.getByTestId('pressure-bar')).toHaveCount(1);
  await expect(page.getByText(/Each day's average is measurement-weighted/)).toBeVisible();
  const bar = chart.getByTestId('pressure-bar');
  await expect(bar).toHaveAttribute('data-systolic', '120.0');
  await expect(bar).toHaveAttribute('data-diastolic', '80.0');
  // 25 October is day 25 of the 30-day range.
  await expect.poll(async () => (await barFractions(chart))[0]).toBeCloseTo(24.5 / 30, 2);
  const readout = chart.getByTestId('pressure-readout');
  await expect(readout).toContainText('Oct 25, 2026');
  await expect(readout).toContainText('1,001 readings');
  await page.getByText('Accessible data table (1 point)').click();
  await expect(page.getByRole('table')).toContainText('Oct 25, 2026');
  await context.close();
});

test('keeps the dashboard keyboard-accessible and usable at a narrow viewport', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-mobile');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 800 });
  await signIn(page, account);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');

  const trigger = page.getByRole('button', { name: /^Date range:/ });
  const presetGroup = page.getByRole('group', { name: 'Quick date ranges' });
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(presetGroup.getByRole('button', { name: 'Last 14 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Tab');
  await expect(presetGroup.getByRole('button', { name: 'Last 7 days' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(presetGroup.getByRole('button', { name: 'Last 14 days' })).toBeFocused();
  expect(
    await page.evaluate(() => document.activeElement?.matches(':focus-visible') ?? false),
  ).toBe(true);
  await expect(page.getByLabel('From', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Through', { exact: true })).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);

  // Choosing a preset closes the panel and returns focus to the trigger.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(presetGroup).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(presetGroup.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(presetGroup).toBeHidden();
  await expect(trigger).toBeFocused();

  await openEntrySheet(page);
  await page.getByLabel('Systolic (mmHg)').fill('124');
  await page.getByLabel('Diastolic (mmHg)').fill('78');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await page.getByText('Accessible data table (1 point)').click();
  await expect(
    page.getByRole('table', { name: 'Individual blood-pressure readings in the selected range' }),
  ).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  await context.close();
});
