import { createPrismaClient } from '@ownhealth/database';
import { SettingsSchema, ProfileSchema } from '@ownhealth/contracts';
import { expect, type Page } from '@playwright/test';

import { testDb, type BrowserAccount } from './accounts';

export async function metricSettings(account: BrowserAccount) {
  await testDb().userSettings.updateMany({
    where: { ownerId: account.id },
    data: { weightUnit: 'kg', heightUnit: 'cm', unitsSource: 'user' },
  });
}

export function unitsForm(page: Page) {
  return page.getByRole('form', { name: 'Display and units' }).filter({ visible: true });
}
export function profileForm(page: Page) {
  return page.getByRole('form', { name: 'Profile', exact: true }).filter({ visible: true });
}

export async function goSettings(page: Page) {
  await page.getByRole('link', { name: 'Settings', exact: true }).filter({ visible: true }).click();
  await expect(unitsForm(page)).toHaveCount(1);
  await expect(unitsForm(page)).toBeVisible();
}

export async function patchSettings(
  page: Page,
  changes: { weightUnit?: 'kg' | 'lb'; heightUnit?: 'cm' | 'ft_in' },
) {
  const current = SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json());
  const response = await page.request.patch('/api/v1/settings', {
    headers: { Origin: new URL(page.url()).origin },
    data: { mode: 'user', schemaVersion: 1, baseVersion: current.version, changes },
  });
  expect(response.status()).toBe(200);
}

export async function patchProfile(
  page: Page,
  changes: { heightCm?: string | null; sex?: 'female' | 'male' | null },
) {
  const current = ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json());
  const response = await page.request.patch('/api/v1/profile', {
    headers: { Origin: new URL(page.url()).origin },
    data: { schemaVersion: 1, baseVersion: current.version, changes },
  });
  expect(response.status()).toBe(200);
}

/** Removes only synthetic owner rows to exercise real server-loaded failures. */
export async function missingPreferences(account: BrowserAccount, profileOnly = false) {
  const url = process.env['MIGRATION_DATABASE_URL'];
  if (!url) throw new Error('The disposable migration database is required.');
  const db = createPrismaClient(url, { poolSize: 1 });
  const settings = await db.userSettings.findUniqueOrThrow({ where: { ownerId: account.id } });
  const profile = await db.userProfile.findUniqueOrThrow({ where: { ownerId: account.id } });
  if (!profileOnly) await db.userSettings.delete({ where: { ownerId: account.id } });
  await db.userProfile.delete({ where: { ownerId: account.id } });
  let restored = false;
  return async () => {
    try {
      if (!restored) {
        if (!profileOnly) await db.userSettings.create({ data: settings });
        await db.userProfile.create({ data: profile });
        restored = true;
      }
    } finally {
      await db.$disconnect();
    }
  };
}

export async function walkSettingsViews(
  page: Page,
  account: BrowserAccount,
  visit: (state: string) => Promise<void>,
) {
  await metricSettings(account);
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await expect(profileForm(page)).toBeVisible();
  await visit('settings forms');
  const units = unitsForm(page);
  const zone = units.getByLabel('Time zone', { exact: true });
  const savedZone = await zone.inputValue();
  await zone.selectOption('America/New_York');
  await page.route('**/api/v1/settings', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'invalid_time_zone', message: 'Invalid time zone.' }),
        })
      : route.continue(),
  );
  await units.getByRole('button', { name: 'Save display and units' }).click();
  await expect(units.getByText('The server does not recognise this time zone.')).toBeVisible();
  await visit('settings time zone rejected');
  await page.unroute('**/api/v1/settings');
  await zone.selectOption(savedZone);
  const profile = profileForm(page);
  await profile.getByLabel('Height (cm, optional)').fill('invalid');
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('alert', { name: 'Review profile errors' })).toBeFocused();
  await visit('settings field errors');
  await profile.getByLabel('Height (cm, optional)').fill('171.45');
  await profile.getByRole('radio', { name: 'Female', exact: true }).check();
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(profile.getByRole('status')).toHaveText('Saved');
  await profile.getByLabel('Height (cm, optional)').fill('');
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Clear profile values?' })).toBeVisible();
  await visit('settings clear confirmation');
  await page.keyboard.press('Escape');
  await profile.getByLabel('Height (cm, optional)').fill('175');
  await patchProfile(page, { sex: 'male' });
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByTestId('settings-conflict')).toBeVisible();
  await visit('settings profile conflict');
  await page.getByRole('button', { name: 'Use current values' }).click();
  await units.getByRole('radio', { name: 'lb', exact: true }).check();
  await patchSettings(page, { heightUnit: 'ft_in' });
  await units.getByRole('button', { name: 'Save display and units' }).click();
  await expect(page.getByTestId('settings-conflict')).toBeVisible();
  await visit('settings units conflict');
  await page.getByRole('button', { name: 'Apply my changes on top' }).click();
  await expect(units.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await expect(profile.getByLabel('Height (feet, optional)')).toBeVisible();
  // Start at the top, as on arrival: the conflict flow leaves the page scrolled so that a
  // control can sit half under the fixed phone navigation.
  await page.evaluate(() => window.scrollTo(0, 0));
  await visit('settings imperial profile');
  await units.getByRole('button', { name: 'Detect from this browser' }).click();
  await expect(units.getByRole('status').filter({ hasText: 'Detected:' })).toBeVisible();
  await visit('settings detected preview');
  await units.getByRole('button', { name: 'Save display and units' }).click();
  await page.route('**/api/v1/profile', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
      : route.continue(),
  );
  await profile.getByRole('radio', { name: 'Diverse' }).check();
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(profile.getByText('Profile not saved', { exact: true })).toBeVisible();
  await visit('settings save failure');
  await page.unroute('**/api/v1/profile');
  await profile.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(profile.getByRole('status')).toHaveText('Saved');
  await page.route('**/api/v1/profile', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
  );
  await profile.getByRole('radio', { name: 'Female', exact: true }).check();
  await profile.getByRole('button', { name: 'Save profile' }).click();
  await expect(profile.getByText('Session expired', { exact: true })).toBeVisible();
  await visit('settings expired save');
  await page.unroute('**/api/v1/profile');
  const restore = await missingPreferences(account);
  try {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Profile unavailable', { exact: true })).toBeVisible();
    await expect(page.getByText('Settings unavailable', { exact: true })).toBeVisible();
    await visit('settings server load errors');
    await page.route('**/api/v1/settings', (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
    );
    await page
      .getByText('Settings unavailable', { exact: true })
      .locator('..')
      .getByRole('button', { name: 'Retry' })
      .click();
    await expect(page.getByText('Session expired', { exact: true })).toBeVisible();
    await visit('settings expired retry');
    await page.unroute('**/api/v1/settings');
    // Without settings there is no display zone: no days, times or ranges are guessed.
    await page.goto('/history', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Settings unavailable', { exact: true })).toBeVisible();
    await expect(page.locator('.time-zone-chip .time-zone-name')).toHaveText('Unavailable');
    await visit('history without settings');
    const tracker = await testDb().tracker.findUniqueOrThrow({
      where: { ownerId_builtinKey: { ownerId: account.id, builtinKey: 'blood_pressure' } },
    });
    await page.goto(`/trackers/${tracker.id}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Settings unavailable', { exact: true })).toBeVisible();
    await visit('blood-pressure dashboard without settings');
  } finally {
    await restore();
  }
  await page.goto('/', { waitUntil: 'domcontentloaded' });
}
