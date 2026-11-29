import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { uniqueBrowserClientIp, type BrowserAccount } from './accounts';

export interface ContextOptions {
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly colorScheme?: 'dark' | 'light';
  readonly timeZone?: string;
}

export async function newIsolatedContext(
  browser: Browser,
  options: ContextOptions = {},
): Promise<BrowserContext> {
  return browser.newContext({
    extraHTTPHeaders: { 'x-ownhealth-client-ip': uniqueBrowserClientIp() },
    ...(options.viewport ? { viewport: options.viewport } : {}),
    ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}),
    ...(options.timeZone ? { timezoneId: options.timeZone, locale: 'en-US' } : {}),
  });
}

export async function signIn(page: Page, account: BrowserAccount): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
  await expect(page.getByRole('button', { name: 'Add reading' })).toBeVisible();
  // The tracker is provisioned after sign-in; the dashboard figures appear once it is ready
  // and the first range has loaded.
  await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
}

function rangeTrigger(page: Page) {
  return page.getByRole('button', { name: /^Date range:/ });
}

/** Applies a custom inclusive range through the top-bar date-range selector. */
export async function setRange(page: Page, fromDate: string, throughDate: string): Promise<void> {
  await rangeTrigger(page).click();
  await page.getByLabel('From', { exact: true }).fill(fromDate);
  await page.getByLabel('Through', { exact: true }).fill(throughDate);
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByRole('button', { name: 'Apply range' })).toBeHidden();
}

/** Chooses a quick range ("Last N days") through the top-bar date-range selector. */
export async function choosePreset(page: Page, days: 7 | 30 | 90 | 365): Promise<void> {
  await rangeTrigger(page).click();
  await page
    .getByRole('group', { name: 'Quick date ranges' })
    .getByRole('button', { name: `Last ${String(days)} days` })
    .click();
  await expect(page.getByRole('group', { name: 'Quick date ranges' })).toBeHidden();
}

export async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
}

/**
 * Waits for finite animations (sheet and dialog entrances) to end, so that checks such as
 * colour contrast see final colours rather than a frame of a fade. Looping animations
 * (loading placeholders) are ignored.
 */
export async function finiteAnimationsFinished(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}
