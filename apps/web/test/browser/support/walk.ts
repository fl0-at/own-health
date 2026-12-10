import type { Locator, Page } from '@playwright/test';

import { expireBrowserSessions, type BrowserAccount } from './accounts';
import { expect } from './fixtures';
import { english, type UiLanguage } from './i18n';
import { seed, utcDaysAgo } from './seed';
import { walkSettingsViews } from './settings';
import { walkTrackerViews } from './trackers';
import { choosePreset, openBloodPressure, rangeTrigger, signIn } from './ui';

export function mainNav(page: Page, language: UiLanguage = english): Locator {
  return page.getByRole('navigation', { name: language.text('nav.main') });
}

export function entrySheet(
  page: Page,
  name = english.text('entry.sheet.addBloodPressure'),
): Locator {
  return page.getByRole('dialog', { name });
}

function row(page: Page, values: string): Locator {
  return page.getByRole('listitem').filter({ hasText: values });
}

export async function goTo(
  page: Page,
  destination: 'dashboard' | 'history',
  language: UiLanguage = english,
): Promise<void> {
  const link = mainNav(page, language).getByRole('link', {
    name: language.text(`nav.${destination}`),
  });
  await link.click();
  if (destination === 'dashboard') await openBloodPressure(page, language);
  await expect(link).toHaveAttribute('aria-current', 'page');
}

/**
 * Walks through every page and designed state of the web UI in `language`, calling `visit`
 * at each: public pages, tracker setup failure, empty and filled dashboard and history, the
 * entry sheet and its failure, every confirmation dialog, load failures and expired sessions.
 */
export async function walkEveryState(
  page: Page,
  account: BrowserAccount,
  visit: (state: string) => Promise<void>,
  language: UiLanguage = english,
): Promise<void> {
  const text = language.text;
  const signInButton = page.getByRole('button', { name: text('auth.submit') });
  const addReading = page.getByRole('button', { name: text('shell.addReading') });
  const sheet = entrySheet(page, text('entry.sheet.addBloodPressure'));
  const systolic = sheet.getByLabel(text('entry.form.systolic'));
  const diastolic = sheet.getByLabel(text('entry.form.diastolic'));
  const saveReading = sheet.getByRole('button', { name: text('entry.form.save') });
  const closeSheet = sheet.getByRole('button', { name: text('common.close') });
  const presets = page.getByRole('group', { name: text('range.presets') });
  const sessionExpired = text('common.sessionExpired');

  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('lang', language.tag);
  await expect(signInButton).toBeVisible();
  await visit('sign in');

  await page.getByLabel(text('auth.email')).fill(account.email);
  await page.getByLabel(text('auth.password')).fill(`${account.password}-wrong`);
  await signInButton.click();
  await expect(page.locator('main').getByRole('alert')).toBeVisible();
  await visit('sign in failed');

  // Tracker setup fails until it is retried.
  await page.route('**/api/v1/trackers', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
      : route.continue(),
  );
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel(text('auth.email')).fill(account.email);
  await page.getByLabel(text('auth.password')).fill(account.password);
  await signInButton.click();
  const setupFailure = page.getByTestId('tracker-setup-error');
  await expect(setupFailure).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', language.tag);
  await visit('tracker setup failure');
  await addReading.click();
  await expect(sheet.getByTestId('tracker-setup-error')).toBeVisible();
  await visit('entry sheet during setup failure');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.unroute('**/api/v1/trackers');
  await setupFailure.getByRole('button', { name: text('setup.retry') }).click();
  await openBloodPressure(page, language);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');
  // The settings zone (Europe/Vienna by default) differs from this UTC device.
  await expect(page.getByTestId('device-time-zone-note')).toBeVisible();
  await visit('empty dashboard');

  // Unknown paths are only reachable signed in; the proxy sends everyone else to sign in.
  await page.goto('/no-such-page', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: text('notFound.heading') })).toBeVisible();
  await visit('not found');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openBloodPressure(page, language);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');

  // The entry sheet, the storage-limit confirmation and a save that may not have arrived.
  await addReading.click();
  await expect(sheet).toBeVisible();
  await visit('entry sheet');
  await systolic.fill('999');
  await diastolic.fill('80');
  await saveReading.click();
  const boundary = page.getByRole('alertdialog', { name: text('confirm.boundary.titleStorage') });
  await expect(boundary).toBeVisible();
  await visit('storage-limit confirmation');
  await boundary.getByRole('button', { name: text('confirm.boundary.cancel') }).click();
  await systolic.fill('140');
  await closeSheet.click();
  await expect(sheet).toBeHidden();

  await goTo(page, 'history', language);
  await expect(page.getByTestId('history-empty')).toBeVisible();
  await visit('empty history');

  // A reading without pulse: the pulse card shows its own empty state.
  await seed(account, [
    { occurredAt: utcDaysAgo(3, 7), systolic: 118, diastolic: 76, pulse: null },
  ]);
  await goTo(page, 'dashboard', language);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await expect(
    page.getByText(text('dashboard.chart.noPulseOptional'), { exact: true }),
  ).toBeVisible();
  await visit('dashboard without pulse');

  await seed(account, [
    { occurredAt: utcDaysAgo(2, 8), systolic: 121, diastolic: 79, pulse: 64, note: 'Synthetic' },
    { occurredAt: utcDaysAgo(1, 19), systolic: 126, diastolic: 81, pulse: 70 },
  ]);
  await goTo(page, 'history', language);
  await page.getByRole('button', { name: text('history.refresh'), exact: true }).click();
  // The pressure pair identifies the row in every language.
  await expect(row(page, '126/81')).toHaveCount(1);
  await visit('history with readings');

  await row(page, '126/81')
    .getByRole('button', { name: language.startsWith('entry.row.delete', 'name') })
    .click();
  const deleteDialog = page.getByRole('alertdialog', { name: text('confirm.delete.title') });
  await expect(deleteDialog).toBeVisible();
  await visit('delete confirmation');
  await page.keyboard.press('Escape');
  await expect(deleteDialog).toBeHidden();

  // The unsaved draft from above makes editing ask first.
  await row(page, '121/79')
    .getByRole('button', { name: language.startsWith('entry.row.edit', 'name') })
    .click();
  const discard = page.getByRole('alertdialog', { name: text('confirm.discard.titleNew') });
  await expect(discard).toBeVisible();
  await visit('discard confirmation');
  await discard.getByRole('button', { name: text('confirm.discard.confirm') }).click();
  const editSheet = entrySheet(page, text('entry.sheet.edit'));
  await expect(editSheet.getByLabel(text('entry.form.systolic'))).toHaveValue('121');
  await visit('edit sheet');
  await editSheet.getByRole('button', { name: text('entry.form.cancelEdit') }).click();
  await expect(editSheet).toBeHidden();

  await goTo(page, 'dashboard', language);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('3');
  await expect(page.locator('.recharts-scatter-symbol').first()).toBeVisible();
  await page.getByText(text('dashboard.table.summary', { count: 3 })).click();
  await visit('dashboard with readings');
  await rangeTrigger(page, language).click();
  await expect(presets).toBeVisible();
  await visit('date-range panel');
  await page.keyboard.press('Escape');
  await expect(presets).toBeHidden();

  // A save whose outcome is unknown keeps the values and offers recovery. The request never
  // reaches the server, so the counts below are unchanged.
  await addReading.click();
  await systolic.fill('130');
  await diastolic.fill('85');
  await page.route('**/api/v1/trackers/*/entries', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  );
  await saveReading.click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await visit('entry sheet after an uncertain save');
  await page.unroute('**/api/v1/trackers/*/entries');
  await closeSheet.click();
  await expect(sheet).toBeHidden();

  // Load failures are errors with Retry, never empty states.
  const failing = (route: Parameters<Parameters<Page['route']>[1]>[0]) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  await page.route('**/api/v1/trackers/*/dashboard?**', failing);
  await page.route('**/api/v1/entries?**', failing);
  await choosePreset(page, 7, language);
  await expect(page.getByTestId('dashboard-error')).toBeVisible();
  await expect(page.getByTestId('recent-readings-error')).toBeVisible();
  // The earlier states leave the page scrolled; the shorter failed page would otherwise
  // keep the first error under the sticky header, where no reader would leave it.
  await page.evaluate(() => window.scrollTo(0, 0));
  await visit('dashboard and recent readings failed');
  await goTo(page, 'history', language);
  await expect(page.getByTestId('history-error')).toContainText(text('history.unavailable'));
  await visit('history failed');
  await page.unroute('**/api/v1/trackers/*/dashboard?**');
  await page.unroute('**/api/v1/entries?**');
  await page.getByRole('button', { name: text('history.retry') }).click();
  await expect(page.getByTestId('history-error')).toHaveCount(0);

  // Expired session: every panel offers sign in; the entered values are kept.
  await goTo(page, 'dashboard', language);
  await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
  await expireBrowserSessions(account.id);
  await choosePreset(page, 30, language);
  await expect(page.getByTestId('dashboard-error')).toContainText(sessionExpired);
  await expect(page.getByTestId('recent-readings-error')).toContainText(sessionExpired);
  await visit('dashboard with an expired session');
  // Signing in again in another tab lets this page navigate; the history error remains.
  const other = await page.context().newPage();
  await signIn(other, account, { settingsTimeZone: 'Europe/Vienna' }, language);
  await other.close();
  await goTo(page, 'history', language);
  await expect(page.getByTestId('history-error')).toContainText(sessionExpired);
  await visit('history with an expired session');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await walkTrackerViews(page, visit, language);
  await walkSettingsViews(page, account, visit, language);
}
