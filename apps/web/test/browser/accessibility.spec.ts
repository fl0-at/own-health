import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  type BrowserAccount,
} from './support/accounts';
import { seed, utcDaysAgo } from './support/seed';
import { walkTrackerViews } from './support/trackers';
import { walkSettingsViews } from './support/settings';
import {
  choosePreset,
  elementsBeyondViewport,
  finiteAnimationsFinished,
  hasHorizontalOverflow,
  newIsolatedContext,
  signIn,
  openBloodPressure,
} from './support/ui';
import { expect, test } from './support/fixtures';

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const NARROW = { width: 320, height: 720 } as const;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.afterAll(async () => {
  await closeBrowserTestDb();
});

function mainNav(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Main' });
}

function entrySheet(page: Page, name = 'Add a blood-pressure reading'): Locator {
  return page.getByRole('dialog', { name });
}

function row(page: Page, values: string): Locator {
  return page.getByRole('listitem').filter({ hasText: values });
}

async function goTo(page: Page, destination: 'Dashboard' | 'History'): Promise<void> {
  await mainNav(page).getByRole('link', { name: destination }).click();
  if (destination === 'Dashboard') await openBloodPressure(page);
  await expect(mainNav(page).getByRole('link', { name: destination })).toHaveAttribute(
    'aria-current',
    'page',
  );
}

/**
 * Walks through every page and designed state of the web UI, calling `visit` at each:
 * public pages, tracker setup failure, empty and filled dashboard and history, the entry
 * sheet and its failure, every confirmation dialog, load failures and expired sessions.
 */
async function walkEveryState(
  page: Page,
  account: BrowserAccount,
  visit: (state: string) => Promise<void>,
): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await visit('sign in');

  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Password').fill(`${account.password}-wrong`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('main').getByRole('alert')).toBeVisible();
  await visit('sign in failed');

  // Tracker setup fails until it is retried.
  await page.route('**/api/v1/trackers', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
      : route.continue(),
  );
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const setupFailure = page.getByTestId('tracker-setup-error');
  await expect(setupFailure).toBeVisible();
  await visit('tracker setup failure');
  await page.getByRole('button', { name: 'Add reading' }).click();
  await expect(entrySheet(page).getByTestId('tracker-setup-error')).toBeVisible();
  await visit('entry sheet during setup failure');
  await page.keyboard.press('Escape');
  await expect(entrySheet(page)).toBeHidden();
  await page.unroute('**/api/v1/trackers');
  await setupFailure.getByRole('button', { name: 'Retry setup' }).click();
  await openBloodPressure(page);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');
  // The settings zone (Europe/Vienna by default) differs from this UTC device.
  await expect(page.getByTestId('device-time-zone-note')).toBeVisible();
  await visit('empty dashboard');

  // Unknown paths are only reachable signed in; the proxy sends everyone else to sign in.
  await page.goto('/no-such-page', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await visit('not found');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openBloodPressure(page);
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');

  // The entry sheet, the storage-limit confirmation and a save that may not have arrived.
  await page.getByRole('button', { name: 'Add reading' }).click();
  const sheet = entrySheet(page);
  await expect(sheet).toBeVisible();
  await visit('entry sheet');
  await sheet.getByLabel('Systolic (mmHg)').fill('999');
  await sheet.getByLabel('Diastolic (mmHg)').fill('80');
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  const boundary = page.getByRole('alertdialog', { name: 'Save a value at the storage limit?' });
  await expect(boundary).toBeVisible();
  await visit('storage-limit confirmation');
  await boundary.getByRole('button', { name: 'Review values' }).click();
  await sheet.getByLabel('Systolic (mmHg)').fill('140');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  await goTo(page, 'History');
  await expect(page.getByTestId('history-empty')).toBeVisible();
  await visit('empty history');

  // A reading without pulse: the pulse card shows its own empty state.
  await seed(account, [
    { occurredAt: utcDaysAgo(3, 7), systolic: 118, diastolic: 76, pulse: null },
  ]);
  await goTo(page, 'Dashboard');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
  await expect(page.getByText(/^No pulse readings in this range\./)).toBeVisible();
  await visit('dashboard without pulse');

  await seed(account, [
    { occurredAt: utcDaysAgo(2, 8), systolic: 121, diastolic: 79, pulse: 64, note: 'Synthetic' },
    { occurredAt: utcDaysAgo(1, 19), systolic: 126, diastolic: 81, pulse: 70 },
  ]);
  await goTo(page, 'History');
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(row(page, '126/81 mmHg')).toHaveCount(1);
  await visit('history with readings');

  await row(page, '126/81 mmHg')
    .getByRole('button', { name: /^Delete reading/ })
    .click();
  const deleteDialog = page.getByRole('alertdialog', { name: 'Delete this reading?' });
  await expect(deleteDialog).toBeVisible();
  await visit('delete confirmation');
  await page.keyboard.press('Escape');
  await expect(deleteDialog).toBeHidden();

  // The unsaved draft from above makes editing ask first.
  await row(page, '121/79 mmHg')
    .getByRole('button', { name: /^Edit reading/ })
    .click();
  const discard = page.getByRole('alertdialog', { name: 'Discard the unsaved reading?' });
  await expect(discard).toBeVisible();
  await visit('discard confirmation');
  await discard.getByRole('button', { name: 'Discard values' }).click();
  const editSheet = entrySheet(page, 'Edit reading');
  await expect(editSheet.getByLabel('Systolic (mmHg)')).toHaveValue('121');
  await visit('edit sheet');
  await editSheet.getByRole('button', { name: 'Cancel edit' }).click();
  await expect(editSheet).toBeHidden();

  await goTo(page, 'Dashboard');
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText('3');
  await expect(page.locator('.recharts-scatter-symbol').first()).toBeVisible();
  await page.getByText(/^Accessible data table/).click();
  await visit('dashboard with readings');
  await page.getByRole('button', { name: /^Date range:/ }).click();
  await expect(page.getByRole('group', { name: 'Quick date ranges' })).toBeVisible();
  await visit('date-range panel');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'Quick date ranges' })).toBeHidden();

  // A save whose outcome is unknown keeps the values and offers recovery. The request never
  // reaches the server, so the counts below are unchanged.
  await page.getByRole('button', { name: 'Add reading' }).click();
  await sheet.getByLabel('Systolic (mmHg)').fill('130');
  await sheet.getByLabel('Diastolic (mmHg)').fill('85');
  await page.route('**/api/v1/trackers/*/entries', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  );
  await sheet.getByRole('button', { name: 'Save reading' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await visit('entry sheet after an uncertain save');
  await page.unroute('**/api/v1/trackers/*/entries');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();

  // Load failures are errors with Retry, never empty states.
  const failing = (route: Parameters<Parameters<Page['route']>[1]>[0]) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  await page.route('**/api/v1/trackers/*/dashboard?**', failing);
  await page.route('**/api/v1/entries?**', failing);
  await choosePreset(page, 7);
  await expect(page.getByTestId('dashboard-error')).toBeVisible();
  await expect(page.getByTestId('recent-readings-error')).toBeVisible();
  await visit('dashboard and recent readings failed');
  await goTo(page, 'History');
  await expect(page.getByTestId('history-error')).toContainText('History unavailable');
  await visit('history failed');
  await page.unroute('**/api/v1/trackers/*/dashboard?**');
  await page.unroute('**/api/v1/entries?**');
  await page.getByRole('button', { name: 'Retry history' }).click();
  await expect(page.getByTestId('history-error')).toHaveCount(0);

  // Expired session: every panel offers sign in; the entered values are kept.
  await goTo(page, 'Dashboard');
  await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
  await expireBrowserSessions(account.id);
  await choosePreset(page, 30);
  await expect(page.getByTestId('dashboard-error')).toContainText('Session expired');
  await expect(page.getByTestId('recent-readings-error')).toContainText('Session expired');
  await visit('dashboard with an expired session');
  // Signing in again in another tab lets this page navigate; the history error remains.
  const other = await page.context().newPage();
  await signIn(other, account, { settingsTimeZone: 'Europe/Vienna' });
  await other.close();
  await goTo(page, 'History');
  await expect(page.getByTestId('history-error')).toContainText('Session expired');
  await visit('history with an expired session');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await walkTrackerViews(page, visit);
  await walkSettingsViews(page, account, visit);
}

test.describe('every page and state', () => {
  test.setTimeout(120_000);
  test('reflows at 320 px without horizontal scrolling', async ({ browser }) => {
    const account = await createBrowserAccount('a11y-reflow');
    const context = await newIsolatedContext(browser, { viewport: NARROW, timeZone: 'UTC' });
    const page = await context.newPage();
    const failures: string[] = [];
    try {
      await walkEveryState(page, account, async (state) => {
        await finiteAnimationsFinished(page);
        const offenders = await elementsBeyondViewport(page);
        if ((await hasHorizontalOverflow(page)) || offenders.length > 0) {
          failures.push(`${state}: ${offenders.join(', ') || 'document scrolls sideways'}`);
        }
      });
      expect(failures).toEqual([]);
    } finally {
      await context.close();
    }
  });

  for (const viewport of [
    { name: 'desktop', size: DESKTOP },
    { name: 'phone', size: PHONE },
  ]) {
    for (const colorScheme of ['dark', 'light'] as const) {
      test(`passes axe (${viewport.name}, ${colorScheme})`, async ({ browser }) => {
        const account = await createBrowserAccount(`a11y-axe-${viewport.name}-${colorScheme}`);
        const context = await newIsolatedContext(browser, {
          viewport: viewport.size,
          colorScheme,
          timeZone: 'UTC',
        });
        const page = await context.newPage();
        const failures: string[] = [];
        try {
          await walkEveryState(page, account, async (state) => {
            await finiteAnimationsFinished(page);
            const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
            for (const violation of violations) {
              failures.push(
                `${state}: ${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join('; ')})`,
              );
            }
          });
          expect(failures).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
  }
});

test('with reduced motion nothing animates: sheet, dialogs, panels, placeholders', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const account = await createBrowserAccount('a11y-motion');
  const context = await newIsolatedContext(browser, {
    viewport: PHONE,
    timeZone: 'UTC',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const animations = () =>
    page.evaluate(() =>
      document
        .getAnimations()
        .map((animation) =>
          animation instanceof CSSAnimation
            ? animation.animationName
            : animation instanceof CSSTransition
              ? animation.transitionProperty
              : 'script animation',
        ),
    );
  try {
    await signIn(page, account);
    expect(await animations()).toEqual([]);
    const transitions = await page.evaluate(() =>
      [...document.querySelectorAll('.button, .nav-link, .bottom-nav-link, button')].flatMap(
        (element) =>
          getComputedStyle(element)
            .transitionDuration.split(',')
            .map((duration) => Number.parseFloat(duration)),
      ),
    );
    expect(transitions.every((duration) => duration === 0)).toBe(true);

    await page.getByRole('button', { name: 'Add reading' }).click();
    const sheet = entrySheet(page);
    await expect(sheet).toBeVisible();
    expect(await animations()).toEqual([]);

    await sheet.getByLabel('Systolic (mmHg)').fill('999');
    await sheet.getByLabel('Diastolic (mmHg)').fill('80');
    await sheet.getByRole('button', { name: 'Save reading' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Save a value at the storage limit?' });
    await expect(dialog).toBeVisible();
    expect(await animations()).toEqual([]);
    expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).toBe(
      'none',
    );
    // The same dialog does animate when motion is welcome, so the check above is meaningful.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await dialog.evaluate((element) => getComputedStyle(element).animationName)).not.toBe(
      'none',
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await dialog.getByRole('button', { name: 'Review values' }).click();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();

    await page.getByRole('button', { name: /^Date range:/ }).click();
    await expect(page.getByRole('group', { name: 'Quick date ranges' })).toBeVisible();
    expect(await animations()).toEqual([]);
    await page.keyboard.press('Escape');

    // Loading placeholders hold still while a load is pending.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/trackers/*/dashboard?**', async (route) => {
      await held;
      await route.continue();
    });
    await page.route('**/api/v1/entries?**', async (route) => {
      await held;
      await route.continue();
    });
    await choosePreset(page, 7);
    await expect(page.getByTestId('dashboard-reading-count')).toHaveCount(0);
    await expect(
      page.getByRole('status').filter({ hasText: 'Loading recent readings' }),
    ).toBeVisible();
    expect(await animations()).toEqual([]);
    await goTo(page, 'History');
    await expect(page.getByRole('status').filter({ hasText: 'Loading readings' })).toBeVisible();
    expect(await animations()).toEqual([]);
    release();
    await expect(page.getByTestId('history-empty')).toBeVisible();
    await walkTrackerViews(page, async () => {
      expect(await animations()).toEqual([]);
    });
    await walkSettingsViews(page, account, async () => {
      expect(await animations()).toEqual([]);
    });
  } finally {
    await context.close();
  }
});

for (const viewport of [
  { name: 'desktop', size: DESKTOP },
  { name: 'phone', size: PHONE },
]) {
  test(`in forced colours, focus, the current page and chart series stay distinguishable (${viewport.name})`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const account = await createBrowserAccount(`a11y-forced-${viewport.name}`);
    const context = await newIsolatedContext(browser, {
      viewport: viewport.size,
      timeZone: 'UTC',
      forcedColors: 'active',
    });
    const page = await context.newPage();
    try {
      await signIn(page, account);
      await seed(account, [
        { occurredAt: utcDaysAgo(3, 7), systolic: 118, diastolic: 76, pulse: 62 },
        { occurredAt: utcDaysAgo(1, 19), systolic: 129, diastolic: 83, pulse: 70 },
      ]);
      await page.reload();
      await expect(page.getByTestId('dashboard-reading-count')).toHaveText('2');
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
      const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

      // Focus: a solid, thick outline that differs from the page background.
      const historyLink = mainNav(page).getByRole('link', { name: 'History' });
      await historyLink.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(historyLink).toBeFocused();
      const focus = await historyLink.evaluate((element) => {
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor };
      });
      expect(focus.style).toBe('solid');
      expect(Number.parseFloat(focus.width)).toBeGreaterThanOrEqual(2);
      expect(focus.color).not.toBe(canvas);

      // Current page: a visible border and an underline that the other item lacks.
      const marker = (link: Locator) =>
        link.evaluate((element) => {
          const box = element.matches('.bottom-nav-link') ? element.querySelector('svg')! : element;
          return {
            border: getComputedStyle(box).borderTopColor,
            underline: getComputedStyle(element).textDecorationLine,
          };
        });
      const current = await marker(mainNav(page).getByRole('link', { name: 'Dashboard' }));
      const other = await marker(historyLink);
      expect(current.border).not.toBe(canvas);
      expect(other.border).toBe(canvas);
      expect(current.underline).toContain('underline');
      expect(other.underline).not.toContain('underline');

      // Chart series: distinct marker shapes, a hollow circle that stays hollow, distinct
      // mean-line dashes, all drawn in a colour that differs from the background.
      const pressure = page.getByRole('img', { name: /^Systolic and diastolic/ });
      const series = await pressure.evaluate((chart) =>
        [...chart.querySelectorAll('.recharts-scatter')].map((group) => {
          const shape = group.querySelector(
            '.recharts-scatter-symbol path, .recharts-scatter-symbol circle',
          )!;
          const style = getComputedStyle(shape);
          return {
            shape:
              shape.tagName === 'circle'
                ? 'circle'
                : shape.getAttribute('d')?.replace(/[\d.\-\s,]+/g, ''),
            fill: style.fill,
            stroke: style.stroke,
          };
        }),
      );
      expect(series).toHaveLength(2);
      const [systolic, diastolic] = series;
      expect(systolic!.shape).not.toBe(diastolic!.shape);
      expect(diastolic!.shape).toBe('circle');
      expect(systolic!.fill).not.toBe(canvas);
      expect(diastolic!.stroke).not.toBe(canvas);
      expect(diastolic!.fill).not.toBe(diastolic!.stroke);
      const barStroke = await pressure
        .getByTestId('pressure-range')
        .first()
        .evaluate((bar) => getComputedStyle(bar).stroke);
      expect(barStroke).not.toBe(canvas);
      const dashes = await pressure.evaluate((chart) =>
        [...chart.querySelectorAll('.recharts-reference-line line')].map(
          (line) => getComputedStyle(line).strokeDasharray,
        ),
      );
      expect(new Set(dashes).size).toBe(2);
      await walkTrackerViews(page, async () => {
        const modal = page.locator('dialog[open]').last();
        const filter = page.getByLabel('Tracker', { exact: true }).filter({ visible: true });
        const target = (await modal.count())
          ? modal.getByRole('button').first()
          : (await filter.count())
            ? filter
            : mainNav(page).getByRole('link', { name: 'Dashboard' });
        await target.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(target).toBeFocused();
        const outline = await target.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            style: style.outlineStyle,
            width: style.outlineWidth,
            color: style.outlineColor,
            background: style.backgroundColor,
          };
        });
        expect(outline.style).toBe('solid');
        expect(Number.parseFloat(outline.width)).toBeGreaterThanOrEqual(2);
        expect(outline.color).not.toBe(outline.background);
      });
      await walkSettingsViews(page, account, async () => {
        const modal = page.locator('dialog[open]').last();
        const focusTarget = (await modal.count())
          ? modal.getByRole('button').first()
          : page.locator('main button:enabled').filter({ visible: true }).first();
        await focusTarget.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(focusTarget).toBeFocused();
        const outline = await focusTarget.evaluate(
          (element) => getComputedStyle(element).outlineStyle,
        );
        expect(outline).toBe('solid');
      });
    } finally {
      await context.close();
    }
  });
}
