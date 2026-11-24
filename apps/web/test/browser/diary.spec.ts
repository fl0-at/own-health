import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  uniqueBrowserClientIp,
  type BrowserAccount,
} from './support/accounts';

test.afterAll(async () => {
  await closeBrowserTestDb();
});

async function newIsolatedContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    extraHTTPHeaders: { 'x-ownhealth-client-ip': uniqueBrowserClientIp() },
  });
}

async function signIn(page: Page, account: BrowserAccount): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
  await expect(page.getByRole('button', { name: 'Save reading' })).toBeVisible();
}

test('validates, creates, edits and deletes a blood-pressure reading', async ({ browser }) => {
  const account = await createBrowserAccount('diary');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  await page.getByLabel('Systolic (mmHg)').fill('1000');
  await page.getByLabel('Diastolic (mmHg)').fill('82');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(
    page.getByRole('region', { name: 'Add a blood-pressure reading' }).getByRole('alert'),
  ).toContainText('Enter whole-number');
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('1000');

  await page.getByLabel('Systolic (mmHg)').fill('128');
  await page.getByLabel('Note (optional)').fill('After a walk');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  const reading = page.getByRole('listitem').filter({ hasText: '128/82 mmHg' });
  await expect(reading).toContainText('After a walk');

  await reading.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { name: 'Edit reading' })).toBeVisible();
  await page.getByLabel('Systolic (mmHg)').fill('130');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Reading updated.', { exact: true })).toBeVisible();
  const updatedReading = page.getByRole('listitem').filter({ hasText: '130/82 mmHg' });
  await expect(updatedReading).toContainText('After a walk');

  page.once('dialog', (dialog) => dialog.accept());
  await updatedReading.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No readings yet. Add your first reading above.')).toBeVisible();
  await context.close();
});

test('preserves entered values when the session expires during save', async ({ browser }) => {
  const account = await createBrowserAccount('diary-expired');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  await page.getByLabel('Systolic (mmHg)').fill('121');
  await page.getByLabel('Diastolic (mmHg)').fill('79');
  await expireBrowserSessions(account.id);
  await page.getByRole('button', { name: 'Save reading' }).click();

  await expect(
    page.getByRole('region', { name: 'Add a blood-pressure reading' }).getByRole('alert'),
  ).toContainText('Your session expired');
  await expect(page.getByLabel('Systolic (mmHg)')).toHaveValue('121');
  await expect(page.getByLabel('Diastolic (mmHg)')).toHaveValue('79');
  await expect(page.getByRole('link', { name: 'Open sign in in a new tab' })).toBeVisible();
  await context.close();
});

test('refreshes summaries after entry changes and applies a local date filter', async ({
  browser,
}) => {
  const account = await createBrowserAccount('diary-dashboard');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');
  await page.getByLabel('Systolic (mmHg)').fill('126');
  await page.getByLabel('Diastolic (mmHg)').fill('81');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');

  await page.locator('#dashboard-from-date').fill('2000-01-01');
  await page.locator('#dashboard-through-date').fill('2000-01-01');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');

  await page.getByRole('button', { name: 'Last 30 days' }).click();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await expect(page.getByText('Individual readings. Points are not connected.')).toBeVisible();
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

  const presetGroup = page.getByRole('group', { name: 'Quick date ranges' });
  const lastSevenDays = presetGroup.getByRole('button', { name: 'Last 7 days' });
  await expect(lastSevenDays).toBeEnabled();
  await lastSevenDays.focus();
  await page.keyboard.press('Tab');
  await expect(presetGroup.getByRole('button', { name: 'Last 30 days' })).toBeFocused();
  expect(
    await page.evaluate(() => document.activeElement?.matches(':focus-visible') ?? false),
  ).toBe(true);
  await expect(page.getByLabel('From')).toBeVisible();

  await page.getByLabel('Systolic (mmHg)').fill('124');
  await page.getByLabel('Diastolic (mmHg)').fill('78');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await page.getByText('Accessible data table (1 points)').click();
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
