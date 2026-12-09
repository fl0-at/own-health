import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { PSEUDO_LOCALE } from '@ownhealth/i18n';
import type { Locator, Page } from '@playwright/test';

import { closeBrowserTestDb, createBrowserAccount } from './support/accounts';
import { seed, utcDaysAgo } from './support/seed';
import { walkTrackerViews } from './support/trackers';
import { walkSettingsViews } from './support/settings';
import { uiLanguage } from './support/i18n';
import {
  choosePreset,
  elementsBeyondViewport,
  finiteAnimationsFinished,
  hasHorizontalOverflow,
  newIsolatedContext,
  signIn,
  truncatedText,
} from './support/ui';
import { entrySheet, goTo, mainNav, walkEveryState } from './support/walk';
import { expect, test } from './support/fixtures';

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const NARROW = { width: 320, height: 720 } as const;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.afterAll(async () => {
  await closeBrowserTestDb();
});

const VIEWPORTS = [
  { name: 'desktop', size: DESKTOP },
  { name: 'phone', size: PHONE },
  { name: '320 px', size: NARROW },
] as const;

/** Layout faults: sideways scrolling, content past the viewport edge and clipped text. */
async function layoutFaults(page: Page, state: string): Promise<string[]> {
  await finiteAnimationsFinished(page);
  const offenders = await elementsBeyondViewport(page);
  const faults = offenders.map((offender) => `${state}: ${offender}`);
  if (await hasHorizontalOverflow(page)) faults.push(`${state}: document scrolls sideways`);
  return faults;
}

test.describe('every page and state', () => {
  test.setTimeout(180_000);
  // The full walk with axe and reflow in every shipped release language, both themes.
  for (const tag of ['en', 'de']) {
    const language = uiLanguage(tag);
    for (const viewport of VIEWPORTS) {
      for (const colorScheme of ['dark', 'light'] as const) {
        test(`passes axe and reflows (${tag}, ${viewport.name}, ${colorScheme})`, async ({
          browser,
        }) => {
          const account = await createBrowserAccount(
            `a11y-${tag}-${viewport.size.width}-${colorScheme}`,
          );
          const context = await newIsolatedContext(browser, {
            viewport: viewport.size,
            colorScheme,
            timeZone: 'UTC',
            language,
          });
          const page = await context.newPage();
          const failures: string[] = [];
          try {
            await walkEveryState(
              page,
              account,
              async (state) => {
                failures.push(...(await layoutFaults(page, state)));
                const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
                for (const violation of violations) {
                  failures.push(
                    `${state}: ${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join('; ')})`,
                  );
                }
              },
              language,
            );
            expect(failures).toEqual([]);
          } finally {
            await context.close();
          }
        });
      }
    }
  }

  // The pseudo-locale lengthens every message by about 40 %. Extra shell letter spacing
  // exercises wide system fonts without depending on which fonts the runner has installed.
  for (const viewport of VIEWPORTS.filter(({ name }) => name !== 'desktop')) {
    test(`reflows longer text without clipping (en-XA, ${viewport.name})`, async ({ browser }) => {
      const language = uiLanguage(PSEUDO_LOCALE);
      const account = await createBrowserAccount(`a11y-pseudo-${viewport.size.width}`);
      const context = await newIsolatedContext(browser, {
        viewport: viewport.size,
        timeZone: 'UTC',
        language,
      });
      const page = await context.newPage();
      const failures: string[] = [];
      try {
        await walkEveryState(
          page,
          account,
          async (state) => {
            await page.evaluate(() => {
              for (const element of document.querySelectorAll(
                '.top-bar-context, .top-bar-context *, .bottom-nav-link > span, .bottom-nav-add > span:not(.bottom-nav-add-icon)',
              )) {
                if (element instanceof HTMLElement) element.style.letterSpacing = '0.15em';
              }
            });
            failures.push(...(await layoutFaults(page, state)));
            failures.push(
              ...(
                await page.evaluate(() => {
                  const faults: string[] = [];
                  const chip = document.querySelector('.time-zone-chip');
                  const icon = chip?.querySelector('svg');
                  if (chip && icon) {
                    const chipBox = chip.getBoundingClientRect();
                    const iconBox = icon.getBoundingClientRect();
                    const iconSize = Number.parseFloat(
                      getComputedStyle(document.documentElement).fontSize,
                    );
                    if (
                      iconBox.width > 0 &&
                      (iconBox.width < iconSize - 0.5 ||
                        iconBox.left < chipBox.left - 0.5 ||
                        iconBox.right > chipBox.right + 0.5)
                    ) {
                      faults.push('time-zone icon shrinks or escapes its chip');
                    }
                  }
                  for (const label of document.querySelectorAll(
                    '.bottom-nav-link > span, .bottom-nav-add > span:not(.bottom-nav-add-icon)',
                  )) {
                    const box = label.getBoundingClientRect();
                    const item = label.parentElement!.getBoundingClientRect();
                    if (
                      box.width > 0 &&
                      (box.left < item.left - 0.5 ||
                        box.right > item.right + 0.5 ||
                        box.top < item.top - 0.5 ||
                        box.bottom > item.bottom + 0.5)
                    ) {
                      faults.push('bottom navigation label escapes its item');
                    }
                  }
                  return faults;
                })
              ).map((fault) => `${state}: ${fault}`),
            );
            for (const clipped of await truncatedText(page)) {
              // By design (shell.css) a phone shortens the zone name beside the date range;
              // the full name stays in the chip's accessible name and in the entry form.
              if (clipped.startsWith('span.time-zone-name ')) continue;
              failures.push(`${state}: ${clipped}`);
            }
            const screenshots = process.env['OWNHEALTH_SCREENSHOTS'];
            if (screenshots && viewport.name === '320 px' && state === 'empty dashboard') {
              const folder = path.join(
                process.cwd(),
                'screenshots',
                screenshots,
                'en-xa-stress-320',
              );
              await mkdir(folder, { recursive: true });
              await page.locator('.top-bar').screenshot({ path: path.join(folder, 'top-bar.png') });
              await page
                .locator('.bottom-nav')
                .screenshot({ path: path.join(folder, 'bottom-nav.png') });
            }
          },
          language,
        );
        expect(failures).toEqual([]);
      } finally {
        await context.close();
      }
    });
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
    await goTo(page, 'history');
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
