import { SettingsSchema } from '@ownhealth/contracts';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { uniqueBrowserClientIp, type BrowserAccount } from './accounts';
import { english, setUiLanguageCookie, type UiLanguage } from './i18n';

export interface ContextOptions {
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly colorScheme?: 'dark' | 'light';
  readonly timeZone?: string;
  readonly reducedMotion?: 'reduce' | 'no-preference';
  readonly forcedColors?: 'active' | 'none';
  /** Browser language (Accept-Language and navigator.language); defaults to en-US. */
  readonly locale?: string;
  /** UI language through the locale cookie; also sets the browser language unless given. */
  readonly language?: UiLanguage;
}

export async function newIsolatedContext(
  browser: Browser,
  options: ContextOptions = {},
): Promise<BrowserContext> {
  const context = await browser.newContext({
    extraHTTPHeaders: { 'x-ownhealth-client-ip': uniqueBrowserClientIp() },
    ...(options.viewport ? { viewport: options.viewport } : {}),
    ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}),
    locale: options.locale ?? options.language?.browserLocale ?? 'en-US',
    ...(options.timeZone ? { timezoneId: options.timeZone } : {}),
    ...(options.reducedMotion ? { reducedMotion: options.reducedMotion } : {}),
    ...(options.forcedColors ? { forcedColors: options.forcedColors } : {}),
  });
  if (options.language) await setUiLanguageCookie(context, options.language);
  return context;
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
  language: UiLanguage = english,
): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel(language.text('auth.email')).fill(account.email);
  await page.getByLabel(language.text('auth.password')).fill(account.password);
  await page.getByRole('button', { name: language.text('auth.submit') }).click();
  await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
  await applySettingsTimeZone(page, options);
  await expect(page.getByRole('button', { name: language.text('shell.addReading') })).toBeVisible();
  await openBloodPressure(page, language);
  // The tracker is provisioned after sign-in; the dashboard figures appear once it is ready
  // and the first range has loaded.
  await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
}

export async function openBloodPressure(page: Page, language: UiLanguage = english): Promise<void> {
  const name = language.text('trackers.blood_pressure.name');
  await page
    .getByRole('link', { name: language.text('trackerViews.overview.view', { name }), exact: true })
    .click();
  await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
}

export function rangeTrigger(page: Page, language: UiLanguage = english) {
  return page.getByRole('button', { name: language.startsWith('range.trigger', 'span') });
}

/** Applies a custom inclusive range through the top-bar date-range selector. */
export async function setRange(
  page: Page,
  fromDate: string,
  throughDate: string,
  language: UiLanguage = english,
): Promise<void> {
  await rangeTrigger(page, language).click();
  await page.getByLabel(language.text('range.from'), { exact: true }).fill(fromDate);
  await page.getByLabel(language.text('range.through'), { exact: true }).fill(throughDate);
  const apply = page.getByRole('button', { name: language.text('range.apply') });
  await apply.click();
  await expect(apply).toBeHidden();
}

/** Chooses a quick range ("Last N days") through the top-bar date-range selector. */
export async function choosePreset(
  page: Page,
  days: 7 | 14 | 30 | 90 | 365,
  language: UiLanguage = english,
): Promise<void> {
  await rangeTrigger(page, language).click();
  const presets = page.getByRole('group', { name: language.text('range.presets') });
  await presets.getByRole('button', { name: language.text('range.preset', { days }) }).click();
  await expect(presets).toBeHidden();
}

/** The bundled UI font (`font.sans[0]` in @ownhealth/design-tokens). */
export const UI_FONT_FAMILY = 'Source Sans 3';

/**
 * Waits until every Source Sans 3 subset the page's text needs has loaded, then for any
 * other pending font loads (`document.fonts.ready`). Layout budgets are calibrated on
 * Source Sans 3; with `font-display: swap`, measuring earlier could see fallback metrics.
 * Fails if the font never loads, so a budget is never silently measured on system fonts.
 */
export async function fontsReady(page: Page): Promise<void> {
  const loaded = await page.evaluate(async (family) => {
    const text = document.body.innerText;
    await document.fonts.load(`1em "${family}"`, text);
    await document.fonts.ready;
    const faces = [...document.fonts].filter(
      (face) => face.family.replace(/^["']|["']$/g, '') === family,
    );
    return (
      faces.some((face) => face.status === 'loaded') &&
      document.fonts.check(`1em "${family}"`, text)
    );
  }, UI_FONT_FAMILY);
  expect(loaded, `${UI_FONT_FAMILY} loaded for the page text`).toBe(true);
}

/**
 * Letter spacing that widens the phone shell text (date range, zone chip, bottom navigation)
 * so the layout budgets hold for fonts wider than the bundled one. Calibrated once on
 * Source Sans 3 (docs/design-system.md, "Font"): `base` matches the old 0.15em stress on
 * Arial-class widths; `wide` is the strongest round value that keeps the phone banner at
 * least 10 px under its 120 px budget at 390 and 320 px in en, de and en-XA.
 */
export const SHELL_TEXT_STRESS = { base: '0.2em', wide: '0.25em' } as const;

export async function stressShellText(
  page: Page,
  letterSpacing: string = SHELL_TEXT_STRESS.base,
  selector = '.top-bar-context, .top-bar-context *, .bottom-nav-link > span, .bottom-nav-add > span:not(.bottom-nav-add-icon)',
): Promise<void> {
  await page.evaluate(
    ([spacing, query]) => {
      for (const element of document.querySelectorAll(query)) {
        if (element instanceof HTMLElement) element.style.letterSpacing = spacing;
      }
    },
    [letterSpacing, selector] as const,
  );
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
 * Visible text that is clipped by its own box (`overflow: hidden` or `clip`, for example with
 * `text-overflow: ellipsis` or a fixed height), so part of it cannot be read. Visually hidden
 * text (1 px boxes for screen readers) is not reading text and is skipped.
 */
export async function truncatedText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const clipped: string[] = [];
    for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
      if (!(element instanceof HTMLElement) || !element.innerText.trim()) continue;
      const box = element.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden') continue;
      const hides = (value: string) => value === 'hidden' || value === 'clip';
      const wide = hides(style.overflowX) && element.scrollWidth > element.clientWidth + 1;
      const tall = hides(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
      if (wide || tall) {
        const name = `${element.tagName.toLowerCase()}${[...element.classList]
          .map((className) => `.${className}`)
          .join('')}`;
        clipped.push(`${name} "${element.innerText.trim().slice(0, 60)}"`);
      }
    }
    return clipped;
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
