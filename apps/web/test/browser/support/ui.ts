import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { uniqueBrowserClientIp, type BrowserAccount } from './accounts';

export interface ContextOptions {
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly colorScheme?: 'dark' | 'light';
  readonly timeZone?: string;
  readonly reducedMotion?: 'reduce' | 'no-preference';
  readonly forcedColors?: 'active' | 'none';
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
    ...(options.reducedMotion ? { reducedMotion: options.reducedMotion } : {}),
    ...(options.forcedColors ? { forcedColors: options.forcedColors } : {}),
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
 * Elements that reach past the left or right edge of the viewport, and containers that
 * scroll sideways. Fixed layers (sheet, dialogs, popovers) never make the document scroll,
 * so `hasHorizontalOverflow` alone would miss them. The data table's own horizontal
 * scroller is intentional and not counted; text clipped by `overflow: hidden` (ellipsis)
 * is not overflow either.
 */
export async function elementsBeyondViewport(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const describe = (element: Element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}.${[
        ...element.classList,
      ].join('.')}`;
    const intentional = (element: Element) => element.closest('.table-scroll') !== null;
    // The root's overflow (hidden while a modal sheet is open) applies to the viewport, so
    // it does not count: content cut off there is lost, not scrolled.
    const insideClippingAncestor = (element: Element) => {
      for (
        let parent = element.parentElement;
        parent && parent !== document.body && parent !== document.documentElement;
        parent = parent.parentElement
      ) {
        if (getComputedStyle(parent).overflowX !== 'visible') {
          return true;
        }
      }
      return false;
    };
    const offenders: string[] = [];
    for (const element of document.body.querySelectorAll('*')) {
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || intentional(element)) {
        continue;
      }
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden') {
        continue;
      }
      if (
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        element.scrollWidth > element.clientWidth + 1
      ) {
        offenders.push(`${describe(element)} scrolls sideways`);
      }
      if (box.right > width + 0.5 || box.left < -0.5) {
        if (!insideClippingAncestor(element)) {
          offenders.push(describe(element));
        }
      }
    }
    return offenders;
  });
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
