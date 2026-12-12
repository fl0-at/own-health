import type { BrowserContext, Page } from '@playwright/test';

import { closeBrowserTestDb, createBrowserAccount, type BrowserAccount } from './support/accounts';
import {
  finiteAnimationsFinished,
  fontsReady,
  hasHorizontalOverflow,
  newIsolatedContext,
  signIn,
} from './support/ui';
import { expect, test } from './support/fixtures';

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

test.afterAll(async () => {
  await closeBrowserTestDb();
});

function visibleMainNav(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

async function backgroundColor(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

type ThemeName = 'System theme' | 'Light theme' | 'Dark theme';

function themeButton(page: Page) {
  return page.getByRole('button', { name: /^Theme: / });
}

/** Chooses a theme through the top-bar button and its panel, then closes the panel. */
async function chooseTheme(page: Page, name: ThemeName): Promise<void> {
  const button = themeButton(page);
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    await button.click();
  }
  // The panel follows the button inside the same control (Settings has a second group).
  await button
    .locator('..')
    .getByRole('group', { name: 'Theme' })
    .getByRole('radio', { name })
    .check();
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
}

async function themeCookie(context: BrowserContext): Promise<string | undefined> {
  const cookies = await context.cookies();
  return cookies.find((cookie) => cookie.name === 'ownhealth-theme')?.value;
}

test.describe('app shell', () => {
  let account: BrowserAccount;

  test.beforeAll(async () => {
    account = await createBrowserAccount('shell');
  });

  test('desktop uses the sidebar and marks the current page', async ({ browser }) => {
    const context = await newIsolatedContext(browser, { viewport: DESKTOP });
    const page = await context.newPage();
    try {
      await signIn(page, account);

      const nav = visibleMainNav(page);
      await expect(nav).toHaveCount(1);
      await expect(nav).toHaveClass(/side-nav/);
      await expect(page.locator('.bottom-nav')).toBeHidden();
      await expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.getByTestId('signed-in-email')).toBeVisible();

      await nav.getByRole('link', { name: 'History' }).click();
      await expect(page).toHaveURL(/\/history$/);
      await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'History' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(nav.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute(
        'aria-current',
      );
      await expect(page).toHaveTitle('History · OwnHealth');
      expect(await hasHorizontalOverflow(page)).toBe(false);
    } finally {
      await context.close();
    }
  });

  test('phone uses the bottom bar with an Add reading action', async ({ browser }) => {
    const context = await newIsolatedContext(browser, {
      viewport: PHONE,
      // A long zone name must fit beside the date range without overflowing.
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    const page = await context.newPage();
    try {
      // Chromium reports this zone as the alias America/Buenos_Aires, which the database
      // image does not ship; Settings stores the current name, and the two are one zone.
      await signIn(page, account, { settingsTimeZone: 'America/Argentina/Buenos_Aires' });

      const nav = visibleMainNav(page);
      await expect(nav).toHaveCount(1);
      await expect(nav).toHaveClass(/bottom-nav/);
      await expect(page.locator('.side-nav')).toBeHidden();
      expect(await hasHorizontalOverflow(page)).toBe(false);
      await expect(page.getByText('Display time zone:')).toBeAttached();
      // The chip shows the settings zone and links to Settings; the device's alias names the
      // same zone, so there is no device note.
      const chip = page.getByRole('link', { name: /^Display time zone:/ });
      await expect(chip).toHaveAccessibleName(
        'Display time zone: America/Argentina/Buenos_Aires (change in Settings)',
      );
      await expect(chip).toHaveAttribute('href', '/settings');
      await expect(page.getByTestId('device-time-zone-note')).toHaveCount(0);
      // Two compact rows on phones: brand and account actions, then the shared date range
      // and display time zone side by side.
      const banner = page.getByRole('banner');
      await fontsReady(page);
      const bannerBox = await banner.boundingBox();
      const brandBox = await banner.locator('.top-bar-brand').boundingBox();
      const rangeBox = await page.getByRole('button', { name: /^Date range:/ }).boundingBox();
      const zoneBox = await page.locator('.time-zone-chip').boundingBox();
      expect(bannerBox!.height).toBeLessThan(120);
      expect(rangeBox!.y).toBeGreaterThanOrEqual(brandBox!.y + brandBox!.height);
      expect(
        Math.abs(rangeBox!.y + rangeBox!.height / 2 - (zoneBox!.y + zoneBox!.height / 2)),
      ).toBeLessThan(4);
      expect(zoneBox!.x + zoneBox!.width).toBeLessThanOrEqual(PHONE.width);

      await nav.getByRole('link', { name: 'History' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'History' })).toHaveAttribute(
        'aria-current',
        'page',
      );

      await nav.getByRole('button', { name: 'Add reading' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a blood-pressure reading' });
      await expect(sheet).toBeVisible();
      // Measure where the sheet comes to rest, not a frame of its entrance.
      await finiteAnimationsFinished(page);
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      // A bottom sheet: full width and anchored to the bottom edge of the viewport.
      expect(Math.round(box!.width)).toBe(PHONE.width);
      expect(Math.round(box!.y + box!.height)).toBe(PHONE.height);
      expect(await hasHorizontalOverflow(page)).toBe(false);

      await sheet.getByRole('button', { name: 'Close' }).click();
      await expect(sheet).toBeHidden();
      await nav.getByRole('link', { name: 'Dashboard' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('desktop opens the entry form as a slide-over from the right', async ({ browser }) => {
    const context = await newIsolatedContext(browser, { viewport: DESKTOP });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      await page.getByRole('button', { name: 'Add reading' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a blood-pressure reading' });
      await expect(sheet).toBeVisible();
      // Measure where the sheet comes to rest, not a frame of its entrance.
      await finiteAnimationsFinished(page);
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      expect(Math.round(box!.x + box!.width)).toBe(DESKTOP.width);
      expect(box!.width).toBeLessThan(DESKTOP.width / 2);
      expect(Math.round(box!.height)).toBe(DESKTOP.height);
    } finally {
      await context.close();
    }
  });

  test('keyboard: skip link, sheet open and close, focus return, draft kept', async ({
    browser,
  }) => {
    const context = await newIsolatedContext(browser, { viewport: DESKTOP });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      // The sign-in helper now clicks through the overview; start a fresh document for Tab order.
      await page.reload();
      await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();

      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Skip to content' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#main$/);

      const add = page.getByRole('button', { name: 'Add reading' });
      await add.focus();
      await page.keyboard.press('Enter');
      const sheet = page.getByRole('dialog', { name: 'Add a blood-pressure reading' });
      await expect(sheet).toBeVisible();
      const systolic = sheet.getByLabel('Systolic (mmHg)');
      await expect(systolic).toBeFocused();
      await page.keyboard.type('121');

      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(add).toBeFocused();

      await page.keyboard.press('Enter');
      await expect(sheet).toBeVisible();
      await expect(systolic).toHaveValue('121');
      await page.keyboard.press('Escape');

      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'History' })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
      await page.getByRole('button', { name: 'Add reading' }).click();
      await expect(systolic).toHaveValue('121');
    } finally {
      await context.close();
    }
  });
});

test.describe('theme', () => {
  let account: BrowserAccount;

  test.beforeAll(async () => {
    account = await createBrowserAccount('theme');
  });

  test('follows the system preference without a stored choice', async ({ browser }) => {
    const dark = await newIsolatedContext(browser, { viewport: DESKTOP, colorScheme: 'dark' });
    const light = await newIsolatedContext(browser, { viewport: DESKTOP, colorScheme: 'light' });
    try {
      const darkPage = await dark.newPage();
      const lightPage = await light.newPage();
      await darkPage.goto('/login');
      await lightPage.goto('/login');
      await expect(darkPage.locator('html')).not.toHaveAttribute('data-theme');
      await expect(lightPage.locator('html')).not.toHaveAttribute('data-theme');
      expect(await backgroundColor(darkPage)).not.toBe(await backgroundColor(lightPage));
    } finally {
      await dark.close();
      await light.close();
    }
  });

  test('stores only the explicit choice and server-renders it', async ({ browser }) => {
    const context = await newIsolatedContext(browser, { viewport: DESKTOP, colorScheme: 'dark' });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      const systemDark = await backgroundColor(page);
      await expect(themeButton(page)).toHaveAccessibleName('Theme: System theme');

      await chooseTheme(page, 'Light theme');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      expect(await themeCookie(context)).toBe('light');
      expect(await backgroundColor(page)).not.toBe(systemDark);

      // The server renders the stored choice, so there is no flash of the wrong theme.
      const response = await page.reload();
      expect(await response?.text()).toMatch(/<html[^>]*data-theme="light"/);
      await expect(themeButton(page)).toHaveAccessibleName('Theme: Light theme');

      // The cookie is the bare choice: no identifiers, flags or other preferences. It is
      // host-only, Path=/, SameSite=Lax, Secure under HTTPS (the browser tests run behind
      // TLS like the deployment), readable by the theme control, and kept for one year.
      const cookie = (await context.cookies()).find((c) => c.name === 'ownhealth-theme');
      expect(cookie).toMatchObject({
        value: 'light',
        domain: new URL(page.url()).hostname,
        path: '/',
        sameSite: 'Lax',
        secure: true,
        httpOnly: false,
      });
      const oneYearFromNow = Date.now() / 1000 + 365 * 24 * 60 * 60;
      expect(cookie?.expires).toBeGreaterThan(oneYearFromNow - 120);
      expect(cookie?.expires).toBeLessThan(oneYearFromNow + 120);

      await chooseTheme(page, 'System theme');
      await expect(page.locator('html')).not.toHaveAttribute('data-theme');
      expect(await themeCookie(context)).toBeUndefined();
      expect(await backgroundColor(page)).toBe(systemDark);
    } finally {
      await context.close();
    }
  });

  test('the stored choice survives sign-out on this device', async ({ browser }) => {
    const context = await newIsolatedContext(browser, { viewport: DESKTOP, colorScheme: 'dark' });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      await chooseTheme(page, 'Light theme');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page).toHaveURL(/\/login/);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      // The sign-in page offers the same choice, already showing the stored one.
      await expect(
        page.getByRole('group', { name: 'Theme' }).getByRole('radio', { name: 'Light theme' }),
      ).toBeChecked();
    } finally {
      await context.close();
    }
  });

  test('the top-bar theme panel works by keyboard on a phone', async ({ browser }) => {
    const context = await newIsolatedContext(browser, { viewport: PHONE, colorScheme: 'light' });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      const button = themeButton(page);
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);

      await button.focus();
      await page.keyboard.press('Enter');
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      const group = page.getByRole('group', { name: 'Theme' });
      await expect(group.getByRole('radio', { name: 'System theme' })).toBeChecked();
      expect(await hasHorizontalOverflow(page)).toBe(false);

      // Tab enters the panel on the checked option; arrow keys choose and apply at once.
      await page.keyboard.press('Tab');
      await expect(group.getByRole('radio', { name: 'System theme' })).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(group.getByRole('radio', { name: 'Light theme' })).toBeChecked();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      expect(await themeCookie(context)).toBe('light');

      await page.keyboard.press('Escape');
      await expect(group).toBeHidden();
      await expect(button).toBeFocused();
      await expect(button).toHaveAccessibleName('Theme: Light theme');

      // A pointer press outside closes the panel too.
      await button.click();
      await expect(group).toBeVisible();
      await page.locator('#main').click({ position: { x: 8, y: 8 } });
      await expect(group).toBeHidden();

      // Settings shows the same choice and keeps the top bar in step.
      await page.goto('/settings');
      const appearance = page.getByRole('region', { name: 'Appearance' });
      await appearance.getByRole('radio', { name: 'Dark theme' }).check();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(themeButton(page)).toHaveAccessibleName('Theme: Dark theme');
      await chooseTheme(page, 'System theme');
      await expect(appearance.getByRole('radio', { name: 'System theme' })).toBeChecked();
    } finally {
      await context.close();
    }
  });
});
