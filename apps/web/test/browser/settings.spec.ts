import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import {
  GenericEntryListResponseSchema,
  ProfileSchema,
  SettingsSchema,
  TrackerListResponseSchema,
} from '@ownhealth/contracts';
import { formatLocalDateTime } from '@ownhealth/domain';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  testDb,
  uniqueBrowserClientIp,
} from './support/accounts';
import { newIsolatedContext, signIn, finiteAnimationsFinished } from './support/ui';
import {
  goSettings,
  metricSettings,
  missingPreferences,
  patchProfile,
  profileForm,
  unitsForm,
  walkSettingsViews,
} from './support/settings';
import { utcDaysAgo } from './support/seed';
import { trackerDirectoryReady } from './support/trackers';
import { expect, test } from './support/fixtures';

test.afterAll(closeBrowserTestDb);

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 320, height: 720 },
]) {
  test(`settings navigation and forms work by keyboard at ${viewport.width}px`, async ({
    browser,
  }) => {
    const account = await createBrowserAccount('settings-keyboard');
    await metricSettings(account);
    const context = await newIsolatedContext(browser, { viewport, timeZone: 'UTC' });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      const link = page
        .getByRole('link', { name: 'Settings', exact: true })
        .filter({ visible: true });
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(link).toHaveAttribute('aria-current', 'page');
      await link.focus();
      expect(
        await link.evaluate((element) => Number.parseFloat(getComputedStyle(element).outlineWidth)),
      ).toBeGreaterThanOrEqual(2);
      if (viewport.width === 320) {
        const bottom = page.getByRole('navigation', { name: 'Main' });
        await expect(bottom.getByRole('link')).toHaveCount(2);
        await expect(bottom.getByRole('button', { name: 'Add reading' })).toBeVisible();
      }
      const kg = unitsForm(page).getByRole('radio', { name: 'kg', exact: true });
      await kg.focus();
      await page.keyboard.press('ArrowRight');
      await expect(unitsForm(page).getByRole('radio', { name: 'lb', exact: true })).toBeChecked();
      await unitsForm(page).getByRole('button', { name: 'Save display and units' }).focus();
      await page.keyboard.press('Enter');
      await expect(unitsForm(page).getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
      const height = profileForm(page).getByLabel('Height (cm, optional)');
      await height.focus();
      await page.keyboard.type('170.25');
      await profileForm(page).getByRole('button', { name: 'Save profile' }).focus();
      await page.keyboard.press('Enter');
      await expect(profileForm(page).getByRole('status')).toHaveText('Saved');
      await height.fill('171.5');
      await unitsForm(page).getByRole('radio', { name: 'kg', exact: true }).check();
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Dashboard' })
        .click();
      await expect(page.getByTestId('tracker-overview')).toBeVisible();
      await goSettings(page);
      await expect(profileForm(page).getByLabel('Height (cm, optional)')).toHaveValue('170.25');
      await expect(unitsForm(page).getByRole('radio', { name: 'lb', exact: true })).toBeChecked();
    } finally {
      await context.close();
    }
  });
}

test('settings save updates provider immediately and profile preserves untouched exact height', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-save');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await patchProfile(page, { heightCm: '171.451', sex: 'female' });
    await goSettings(page);
    const units = unitsForm(page);
    const profile = profileForm(page);
    await units.getByRole('radio', { name: 'ft/in', exact: true }).check();
    await expect(profile.getByLabel('Height (cm, optional)')).toBeVisible();
    await units.getByRole('button', { name: 'Save display and units' }).click();
    await expect(profile.getByLabel('Inches (0–11.9)')).toHaveValue('7.5');
    await profile.getByRole('radio', { name: 'Diverse' }).check();
    await expect(profile.getByRole('status')).toHaveText('Unsaved changes');
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()).heightCm,
    ).toBe('171.451');
    await units.getByRole('radio', { name: 'cm', exact: true }).check();
    await units.getByRole('button', { name: 'Save display and units' }).click();
    await profile.getByLabel('Height (cm, optional)').fill('173.123');
    await units.getByRole('radio', { name: 'ft/in', exact: true }).check();
    await units.getByRole('button', { name: 'Save display and units' }).click();
    await profile.getByRole('radio', { name: 'Male', exact: true }).check();
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()).heightCm,
    ).toBe('173.123');
    await profile.getByLabel('Height (feet, optional)').fill('6');
    await profile.getByLabel('Inches (0–11.9)').fill('0.1');
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()).heightCm,
    ).toBe('183.134');
    await page.reload();
    await expect(profile.getByLabel('Inches (0–11.9)')).toHaveValue('0.1');
    await expect(page.getByText('Current units: chosen by you.')).toBeVisible();
    await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('UTC');
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/profile', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    });
    try {
      await profile.getByRole('radio', { name: 'Female', exact: true }).check();
      await profile.getByRole('button', { name: 'Save profile' }).click();
      await expect(profile.getByRole('button', { name: 'Saving…' })).toBeVisible();
      await units.getByRole('radio', { name: 'cm', exact: true }).check();
      await units.getByRole('button', { name: 'Save display and units' }).click();
      await expect(profile.getByLabel('Height (cm, optional)')).toBeVisible();
      release();
      await expect(profile.getByRole('status')).toHaveText('Saved');
      await expect(profile.getByLabel('Height (cm, optional)')).toHaveValue('183.134');
    } finally {
      release();
      await page.unroute('**/api/v1/profile');
    }
  } finally {
    await context.close();
  }
});

test('settings retries profile height conversion after fixing an invalid draft', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-height-conversion-retry');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await goSettings(page);
    const units = unitsForm(page);
    const profile = profileForm(page);
    await profile.getByLabel('Height (cm, optional)').fill('170.1234');
    await units.getByRole('radio', { name: 'ft/in', exact: true }).check();
    await units.getByRole('button', { name: 'Save display and units' }).click();
    await expect(profile.locator('#height-error')).toHaveText(
      'Review the height in its previous unit before changing its display.',
    );
    await expect(profile.getByLabel('Height (cm, optional)')).toBeVisible();
    await profile.getByLabel('Height (cm, optional)').fill('170.125');
    await expect(profile.getByLabel('Height (feet, optional)')).toBeVisible();
    await expect(profile.getByLabel('Inches (0–11.9)')).toBeVisible();
    await expect(
      page.getByText('Review the height in its previous unit before changing its display.'),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('settings conflict between two windows applies only changed fields and can use current profile values', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-conflict');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const first = await context.newPage();
  const second = await context.newPage();
  try {
    await signIn(first, account);
    await goSettings(first);
    await second.goto('/settings', { waitUntil: 'domcontentloaded' });
    await unitsForm(first).getByRole('radio', { name: 'ft/in', exact: true }).check();
    await unitsForm(second).getByRole('radio', { name: 'lb', exact: true }).check();
    await unitsForm(first).getByRole('button', { name: 'Save display and units' }).click();
    await expect(unitsForm(first).getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await unitsForm(second).getByRole('button', { name: 'Save display and units' }).click();
    await expect(second.getByTestId('settings-conflict')).toContainText(
      'Weight: kg; height: ft/in',
    );
    await expect(unitsForm(second).getByRole('radio', { name: 'lb', exact: true })).toBeChecked();
    await second.getByRole('button', { name: 'Apply my changes on top' }).click();
    await expect(unitsForm(second).getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    const settings = SettingsSchema.parse(
      await (await second.request.get('/api/v1/settings')).json(),
    );
    expect(settings).toMatchObject({ weightUnit: 'lb', heightUnit: 'ft_in' });
    await profileForm(first).getByRole('radio', { name: 'Female', exact: true }).check();
    await profileForm(second).getByRole('radio', { name: 'Male', exact: true }).check();
    await profileForm(first).getByRole('button', { name: 'Save profile' }).click();
    await expect(profileForm(first).getByRole('status')).toHaveText('Saved');
    await profileForm(second).getByRole('button', { name: 'Save profile' }).click();
    await expect(second.getByTestId('settings-conflict')).toContainText('Female');
    await second.getByRole('button', { name: 'Use current values' }).click();
    await expect(
      profileForm(second).getByRole('radio', { name: 'Female', exact: true }),
    ).toBeChecked();
  } finally {
    await context.close();
  }
});

test('settings conflict panel shows empty local height draft as Not specified in both units', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-conflict-empty-height');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const first = await context.newPage();
  const second = await context.newPage();
  try {
    await signIn(first, account);
    await patchProfile(first, { sex: 'male' });
    await goSettings(first);
    await second.goto('/settings', { waitUntil: 'domcontentloaded' });

    await profileForm(second).getByRole('radio', { name: 'Diverse' }).check();
    await patchProfile(first, { sex: 'female' });
    await profileForm(second).getByRole('button', { name: 'Save profile' }).click();
    const firstConflict = second.getByTestId('settings-conflict');
    await expect(firstConflict).toContainText('Height: Not specified; sex: Diverse');
    await expect(firstConflict).not.toContainText('Not specified cm');
    await second.getByRole('button', { name: 'Use current values' }).click();

    await unitsForm(first).getByRole('radio', { name: 'ft/in', exact: true }).check();
    await unitsForm(first).getByRole('button', { name: 'Save display and units' }).click();
    await second.reload({ waitUntil: 'domcontentloaded' });
    await expect(profileForm(second).getByLabel('Height (feet, optional)')).toBeVisible();
    await profileForm(second).getByRole('radio', { name: 'Diverse' }).check();
    await patchProfile(first, { sex: 'male' });
    await profileForm(second).getByRole('button', { name: 'Save profile' }).click();
    const secondConflict = second.getByTestId('settings-conflict');
    await expect(secondConflict).toContainText('Height: Not specified; sex: Diverse');
    await expect(secondConflict).not.toContainText('0 ft 0 in');
  } finally {
    await context.close();
  }
});

test('settings expired session and failed saves retain typed values and retry after sign-in', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-expired');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await goSettings(page);
    const profile = profileForm(page);
    await profile.getByLabel('Height (cm, optional)').fill('172.125');
    await expireBrowserSessions(account.id);
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByText('Session expired', { exact: true })).toBeVisible();
    await expect(profile.getByLabel('Height (cm, optional)')).toHaveValue('172.125');
    const other = await context.newPage();
    await signIn(other, account);
    await other.close();
    await page.route('**/api/v1/profile', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
        : route.continue(),
    );
    await profile.getByRole('button', { name: 'Retry' }).click();
    await expect(profile.getByText('Profile not saved', { exact: true })).toBeVisible();
    await expect(profile.getByLabel('Height (cm, optional)')).toHaveValue('172.125');
    await page.unroute('**/api/v1/profile');
    await profile.getByRole('button', { name: 'Retry' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
  } finally {
    await context.close();
  }
});

test('settings real server-load failures have retry rather than empty defaults', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-load');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  let restore: (() => Promise<void>) | undefined;
  try {
    await signIn(page, account);
    restore = await missingPreferences(account);
    await page.goto('/settings', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Settings unavailable', { exact: true })).toBeVisible();
    await expect(page.getByText('Profile unavailable', { exact: true })).toBeVisible();
    await restore();
    restore = undefined;
    await page
      .getByText('Settings unavailable', { exact: true })
      .locator('..')
      .getByRole('button', { name: 'Retry' })
      .click();
    await expect(unitsForm(page)).toBeVisible();
    await page
      .getByText('Profile unavailable', { exact: true })
      .locator('..')
      .getByRole('button', { name: 'Retry' })
      .click();
    await expect(profileForm(page)).toBeVisible();
  } finally {
    await restore?.();
    await context.close();
  }
});

test('settings validation links focused error summary to height, and clearing requires confirmation', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-validation');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await goSettings(page);
    const profile = profileForm(page);
    const height = profile.getByLabel('Height (cm, optional)');
    await height.fill('170.1234');
    await profile.getByRole('button', { name: 'Save profile' }).click();
    const errors = page.getByRole('alert', { name: 'Review profile errors' });
    await expect(errors).toBeFocused();
    await expect(height).toHaveAttribute('aria-invalid', 'true');
    await errors.getByRole('link').click();
    await expect(height).toBeFocused();
    await height.fill('170.125');
    await profile.getByRole('radio', { name: 'Prefer not to say' }).check();
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
    await profile.getByRole('radio', { name: 'Not specified' }).check();
    await profile.getByRole('button', { name: 'Save profile' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Clear profile values?' });
    await expect(dialog.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await page.keyboard.press('Escape');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()),
    ).toMatchObject({ heightCm: '170.125', sex: 'prefer_not_to_say' });
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await dialog.getByRole('button', { name: 'Clear values' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()),
    ).toMatchObject({ heightCm: '170.125', sex: null });
    await height.fill('');
    await profile.getByRole('button', { name: 'Save profile' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear values' }).click();
    await expect(profile.getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()),
    ).toMatchObject({ heightCm: null, sex: null });
  } finally {
    await context.close();
  }
});

test('settings unusual height confirmation never clamps the value', async ({ browser }) => {
  const account = await createBrowserAccount('settings-unusual');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await goSettings(page);
    await profileForm(page).getByLabel('Height (cm, optional)').fill('251.125');
    await profileForm(page).getByRole('button', { name: 'Save profile' }).click();
    const dialog = page.getByRole('alertdialog', {
      name: 'Save a height outside the input bounds?',
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Save height' }).click();
    await expect(profileForm(page).getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()).heightCm,
    ).toBe('251.125');
  } finally {
    await context.close();
  }
});

for (const languages of [
  ['en', 'en-US', 'de-AT'],
  ['en-GB', 'en-US'],
  ['en', 'de'],
] as const) {
  test(`settings browser detection previews first explicit region: ${languages.join(',')}`, async ({
    browser,
  }) => {
    const account = await createBrowserAccount('settings-detect');
    await metricSettings(account);
    const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
    await context.addInitScript(
      (languages) => Object.defineProperty(navigator, 'languages', { get: () => languages }),
      [...languages],
    );
    const page = await context.newPage();
    try {
      await signIn(page, account);
      await goSettings(page);
      await unitsForm(page).getByRole('button', { name: 'Detect from this browser' }).click();
      const unit = languages[0] === 'en' && languages[1] === 'en-US' ? 'lb' : 'kg';
      await expect(unitsForm(page).getByRole('radio', { name: unit, exact: true })).toBeChecked();
      expect(
        SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json()).weightUnit,
      ).toBe('kg');
      if (languages.length === 2 && languages[1] === 'de') {
        await expect(
          page.getByText('No explicit browser region was found. Units have not changed.'),
        ).toBeVisible();
        await expect(
          unitsForm(page).getByRole('button', { name: 'Save display and units' }),
        ).toBeDisabled();
      } else {
        await unitsForm(page).getByRole('button', { name: 'Save display and units' }).click();
        await expect(
          unitsForm(page).getByRole('status').filter({ hasText: 'Saved' }),
        ).toBeVisible();
        expect(
          SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json()),
        ).toMatchObject({ weightUnit: unit, unitsSource: 'user' });
      }
    } finally {
      await context.close();
    }
  });
}

test('settings lost save response reconciles without repeating a successful write', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-lost');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await goSettings(page);
    const before = ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json());
    await page.route('**/api/v1/profile', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      await route.fetch();
      await route.abort();
    });
    await profileForm(page).getByLabel('Height (cm, optional)').fill('172.5');
    await profileForm(page).getByRole('button', { name: 'Save profile' }).click();
    await expect(profileForm(page).getByRole('status')).toHaveText('Saved');
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()).version,
    ).toBe(before.version + 1);
  } finally {
    await context.close();
  }
});

test('settings API-created weight displays lb and back in kg everywhere, custom kg stays exact', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const account = await createBrowserAccount('settings-weight');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  const capture = async (name: string) => {
    const output = path.join(process.cwd(), 'screenshots', 'milestone-2c-4');
    await mkdir(output, { recursive: true });
    for (const viewport of [
      { name: 'desktop', width: 1440, height: 900 },
      { name: 'phone', width: 390, height: 844 },
    ]) {
      for (const colorScheme of ['dark', 'light'] as const) {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme });
        await finiteAnimationsFinished(page);
        await page.screenshot({
          path: path.join(output, `${name}-${viewport.name}-${colorScheme}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
  };
  try {
    await signIn(page, account);
    const headers = { Origin: new URL(page.url()).origin };
    const ids: string[] = [randomUUID(), randomUUID()];
    for (const [index, id] of ids.entries()) {
      const response = await page.request.post('/api/v1/trackers', {
        headers,
        data: {
          mutationId: randomUUID(),
          entityId: id,
          operation: 'create',
          baseVersion: null,
          payload: {
            kind: 'numeric',
            name: index ? 'Custom kg' : 'Weight',
            unit: 'kg',
            displayPrecision: 3,
            inputMin: null,
            inputMax: null,
            configSchemaVersion: 1,
            ...(index ? {} : { builtinKey: 'weight' }),
          },
        },
      });
      expect(response.status()).toBe(201);
      for (const value of index ? ['81.873423'] : ['80', '81.873423']) {
        expect(
          (
            await page.request.post(`/api/v1/trackers/${id}/entries`, {
              headers,
              data: {
                mutationId: randomUUID(),
                entityId: randomUUID(),
                operation: 'create',
                baseVersion: null,
                payload: {
                  data: { kind: 'numeric', schemaVersion: 1, values: { value } },
                  measurementTime: {
                    measuredAtLocal: formatLocalDateTime(
                      utcDaysAgo(value === '80' ? 3 : 2, 8).toISOString(),
                      'UTC',
                    ),
                    timeZone: 'UTC',
                  },
                  note: null,
                },
              },
            })
          ).status(),
        ).toBe(201);
      }
    }
    await page.reload();
    await goSettings(page);
    await unitsForm(page).getByRole('radio', { name: 'lb', exact: true }).check();
    await unitsForm(page).getByRole('button', { name: 'Save display and units' }).click();
    await expect(unitsForm(page).getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Dashboard' })
      .click();
    const weightCard = page
      .getByTestId('tracker-overview')
      .locator('section')
      .filter({ has: page.getByRole('link', { name: 'View Weight', exact: true }) });
    await expect(weightCard).toContainText('180.5');
    await expect(weightCard).toContainText('lb');
    await capture('weight-overview-lb');
    await page.getByRole('link', { name: 'View Weight', exact: true }).click();
    await expect(page.getByTestId('scalar-value')).toHaveText('180.5');
    await expect(page.getByTestId('scalar-mean')).toHaveText('178.4');
    await expect(page.getByRole('img', { name: /^Weight points in lb/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Chart legend' })).toContainText('178.4 lb');
    await expect(
      page.getByTestId('scalar-chart').locator('svg text').filter({ hasText: /^lb$/ }),
    ).toBeVisible();
    await page.getByText('View data table', { exact: true }).click();
    await expect(page.getByRole('columnheader', { name: 'Value (lb)' })).toBeVisible();
    await expect(page.getByRole('cell').filter({ hasText: '180.5' })).toBeVisible();
    await expect(page.getByRole('cell').filter({ hasText: 'Stored kg: 81.873423' })).toBeVisible();
    await capture('weight-chart-lb');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'History' })
      .click();
    await trackerDirectoryReady(page, ['Blood pressure', 'Weight', 'Custom kg']);
    await expect(
      page.getByText('180.5 lb', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByText('81.873423 kg', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await capture('weight-history-lb');
    await page.getByRole('button', { name: /^Delete reading Weight, 180.5 lb/ }).click();
    await expect(page.getByRole('alertdialog', { name: 'Delete this reading?' })).toContainText(
      '180.5 lb',
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Add reading', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Choose a tracker' })
      .getByRole('button', { name: 'Weight', exact: true })
      .click();
    const form = page.getByRole('dialog', { name: 'Add Weight' });
    await form.getByLabel('Weight (kg)').fill('81.873423');
    await expect(form.getByRole('status')).toContainText('Equivalent: 180.5 lb');
    await capture('weight-entry-kg-live-lb');
    await form.getByRole('button', { name: 'Close' }).click();
    await goSettings(page);
    await unitsForm(page).getByRole('radio', { name: 'kg', exact: true }).check();
    await unitsForm(page).getByRole('button', { name: 'Save display and units' }).click();
    await expect(unitsForm(page).getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Dashboard' })
      .click();
    await expect(weightCard).toContainText('81.873423');
    await expect(weightCard).toContainText('kg');
    await capture('weight-overview-kg');
    await page.getByRole('link', { name: 'View Weight', exact: true }).click();
    await expect(page.getByTestId('scalar-value')).toHaveText('81.873423');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'History' })
      .click();
    await expect(
      page.getByText('81.873423 kg', { exact: true }).filter({ visible: true }),
    ).toHaveCount(2);
    await capture('weight-history-kg');
    const directory = TrackerListResponseSchema.parse(
      await (await page.request.get('/api/v1/trackers')).json(),
    );
    for (const tracker of directory.trackers.filter((item) => ids.includes(item.id))) {
      const response = await page.request.get(
        `/api/v1/entries?trackerId=${tracker.id}&timeZone=UTC`,
      );
      expect(response.status()).toBe(200);
      const entries = GenericEntryListResponseSchema.parse(await response.json());
      expect(
        entries.entries
          .map((entry) => entry.data)
          .some((data) => data.kind === 'numeric' && data.values.value === '81.873423'),
      ).toBe(true);
    }
  } finally {
    await context.close();
  }
});

test('settings profile is not queried or serialized on other pages', async ({ browser }) => {
  const account = await createBrowserAccount('settings-private');
  await metricSettings(account);
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  let restore: (() => Promise<void>) | undefined;
  try {
    await signIn(page, account);
    await testDb().userProfile.updateMany({
      where: { ownerId: account.id },
      data: { heightCm: '171.451', sex: 'diverse' },
    });

    const response = await page.request.get('/');
    expect(await response.text()).not.toContain('171.451');
    // The missing profile is a sentinel: reading it on another page would surface a load error.
    restore = await missingPreferences(account, true);
    await page.goto('/history', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Profile unavailable', { exact: true })).toHaveCount(0);
    // Every page carries the catalogue (including the profile messages), so check that the
    // settings page's profile prop is not serialised here.
    const history = await (await page.request.get('/history')).text();
    expect(history).toContain('signed-in-email');
    expect(history).not.toContain('initialProfile');
    expect(await (await page.request.get('/settings')).text()).toContain('initialProfile');
  } finally {
    await restore?.();
    await context.close();
  }
});

for (const [language, source] of [
  ['en', 'default'],
  ['en-US', 'detected'],
] as const) {
  test(`settings source is ${source} after sign-in with ${language}`, async ({ browser }) => {
    const account = await createBrowserAccount('settings-source');
    const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
    await context.setExtraHTTPHeaders({
      'Accept-Language': language,
      'x-ownhealth-client-ip': uniqueBrowserClientIp(),
    });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      await goSettings(page);
      await expect(page.getByText(`Current units: ${source}.`, { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test('settings reconciliation checks user-chosen source, not only matching detected units', async ({
  browser,
}) => {
  const account = await createBrowserAccount('settings-source-recovery');
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await goSettings(page);
    const before = SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json());
    expect(before.unitsSource).toBe('inferred');
    await unitsForm(page).getByRole('button', { name: 'Detect from this browser' }).click();
    await page.route('**/api/v1/settings', (route) =>
      route.request().method() === 'PATCH' ? route.abort() : route.continue(),
    );
    await unitsForm(page).getByRole('button', { name: 'Save display and units' }).click();
    await expect(page.getByTestId('settings-conflict')).toBeVisible();
    await expect(page.getByText('Current units: detected.', { exact: true })).toBeVisible();
    await expect(
      unitsForm(page)
        .getByRole('status')
        .filter({ hasText: /^Saved$/ }),
    ).toHaveCount(0);
    await page.unroute('**/api/v1/settings');
    await page.getByRole('button', { name: 'Apply my changes on top' }).click();
    await expect(page.getByText('Current units: chosen by you.', { exact: true })).toBeVisible();
    expect(
      SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json()).version,
    ).toBe(before.version + 1);
  } finally {
    await context.close();
  }
});

test('captures checkpoint 4 settings states from the production build', async ({ browser }) => {
  test.setTimeout(180_000);
  const output = path.join(process.cwd(), 'screenshots', 'milestone-2c-4');
  await mkdir(output, { recursive: true });
  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    for (const colorScheme of ['dark', 'light'] as const) {
      const account = await createBrowserAccount('settings-screens');
      await metricSettings(account);
      const context = await newIsolatedContext(browser, { viewport, colorScheme, timeZone: 'UTC' });
      const page = await context.newPage();
      try {
        await signIn(page, account);
        await walkSettingsViews(page, account, async (state) => {
          await finiteAnimationsFinished(page);
          await page.screenshot({
            path: path.join(
              output,
              `${state.replaceAll(' ', '-')}-${viewport.name}-${colorScheme}.png`,
            ),
            fullPage: true,
            animations: 'disabled',
          });
          if (viewport.name === 'phone') {
            await page.screenshot({
              path: path.join(
                output,
                `${state.replaceAll(' ', '-')}-phone-${colorScheme}-viewport.png`,
              ),
              fullPage: false,
              animations: 'disabled',
            });
          }
        });
      } finally {
        await context.close();
      }
    }
  }
});
