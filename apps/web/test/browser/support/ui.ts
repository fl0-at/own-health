import { SettingsSchema } from '@ownhealth/contracts';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { uniqueBrowserClientIp, type BrowserAccount } from './accounts';

export interface ContextOptions {
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly colorScheme?: 'dark' | 'light';
  readonly timeZone?: string;
  readonly reducedMotion?: 'reduce' | 'no-preference';
  readonly forcedColors?: 'active' | 'none';
  /** Browser language (Accept-Language and navigator.language); defaults to en-US. */
  readonly locale?: string;
}

export async function newIsolatedContext(
  browser: Browser,
  options: ContextOptions = {},
): Promise<BrowserContext> {
  return browser.newContext({
    extraHTTPHeaders: { 'x-ownhealth-client-ip': uniqueBrowserClientIp() },
    ...(options.viewport ? { viewport: options.viewport } : {}),
    ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}),
    locale: options.locale ?? 'en-US',
    ...(options.timeZone ? { timezoneId: options.timeZone } : {}),
    ...(options.reducedMotion ? { reducedMotion: options.reducedMotion } : {}),
    ...(options.forcedColors ? { forcedColors: options.forcedColors } : {}),
  });
}

export interface SignInOptions {
  /**
   * The settings (display) time zone to save after sign-in. Defaults to the browser
   * context's zone, so display and device zone agree unless a test separates them.
   * Browsers report ICU aliases (America/Buenos_Aires) that the database may not know;
   * such tests pass the current name explicitly.
   */
  readonly settingsTimeZone?: string;
}

export async function deviceTimeZone(page: Page): Promise<string> {
  return page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** Saves the settings time zone through the API; returns whether it changed. */
export async function saveSettingsTimeZone(page: Page, timeZone: string): Promise<boolean> {
  const current = SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json());
  if (current.timeZone === timeZone) return false;
  const response = await page.request.patch('/api/v1/settings', {
    headers: { Origin: new URL(page.url()).origin },
    data: { mode: 'user', schemaVersion: 1, baseVersion: current.version, changes: { timeZone } },
  });
  expect(response.status(), `saving the settings time zone ${timeZone}`).toBe(200);
  return true;
}

/**
 * Applies `settingsTimeZone` (or the device zone) right after the sign-in form. The page
 * is reloaded when the zone changed, because the layout loads settings on the server.
 */
export async function applySettingsTimeZone(page: Page, options: SignInOptions = {}) {
  const zone = options.settingsTimeZone ?? (await deviceTimeZone(page));
  if (await saveSettingsTimeZone(page, zone)) {
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  await expect(page.locator('.time-zone-chip .time-zone-name').first()).toHaveText(zone);
}

export async function signIn(
  page: Page,
  account: BrowserAccount,
  options: SignInOptions = {},
): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
  await applySettingsTimeZone(page, options);
  await expect(page.getByRole('button', { name: 'Add reading' })).toBeVisible();
  await openBloodPressure(page);
  // The tracker is provisioned after sign-in; the dashboard figures appear once it is ready
  // and the first range has loaded.
  await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
}

export async function openBloodPressure(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'View Blood pressure', exact: true }).click();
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
 * so `hasHorizontalOverflow` alone would miss them. Content cut off by an `overflow`
 * ancestor counts too: it is lost to the reader, not reflowed. Only the selectors in
 * `INTENTIONAL_OVERFLOW`, each with its reason, are exempt.
 */
export async function elementsBeyondViewport(page: Page): Promise<string[]> {
  return page.evaluate(
    (allowed) => {
      const width = document.documentElement.clientWidth;
      const name = (element: Element) =>
        `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${[
          ...element.classList,
        ]
          .map((className) => `.${className}`)
          .join('')}`;
      // Ancestor chain and box, so that an offender without a class can still be found.
      const describe = (element: Element) => {
        const path: string[] = [];
        for (let node: Element | null = element; node && node !== document.body;) {
          path.unshift(name(node));
          node = node.parentElement;
        }
        const box = element.getBoundingClientRect();
        return `${path.slice(-4).join(' > ')} [${Math.round(box.left)}..${Math.round(box.right)}]`;
      };
      const intentional = (element: Element) =>
        allowed.some((selector) => element.closest(selector) !== null);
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
          offenders.push(describe(element));
        }
      }
      return offenders;
    },
    INTENTIONAL_OVERFLOW.map(({ selector }) => selector),
  );
}

/** The only places where content may extend past the viewport at 320 px. */
const INTENTIONAL_OVERFLOW: readonly { readonly selector: string; readonly reason: string }[] = [
  {
    selector: '.table-scroll',
    reason:
      'The accessible data table keeps its columns and scrolls inside its own labelled, focusable region (WCAG 1.4.10 exception for data tables).',
  },
  {
    selector: '.account-identity > *',
    reason:
      'Below 64rem the signed-in e-mail is visually hidden: its 1 px, clipped .account-identity box is still checked, only the text clipped inside that box may lie beyond it.',
  },
];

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
