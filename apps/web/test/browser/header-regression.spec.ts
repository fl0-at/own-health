import { closeBrowserTestDb, createBrowserAccount, type BrowserAccount } from './support/accounts';
import { test, expect } from './support/fixtures';
import { uiLanguage } from './support/i18n';
import {
  SHELL_TEXT_STRESS,
  elementsBeyondViewport,
  fontsReady,
  hasHorizontalOverflow,
  newIsolatedContext,
  rangeTrigger,
  setRange,
  stressShellText,
} from './support/ui';

let account: BrowserAccount;
test.beforeAll(async () => {
  account = await createBrowserAccount('long-account-name-for-layout-check-very-long-abcdefghij');
});
test.afterAll(closeBrowserTestDb);

for (const tag of ['en', 'de']) {
  test(`date-range panel fits between the trigger and the bottom navigation (${tag}, 568x320 landscape)`, async ({
    browser,
  }) => {
    const language = uiLanguage(tag);
    const context = await newIsolatedContext(browser, {
      viewport: { width: 568, height: 320 },
      timeZone: 'UTC',
      language,
    });
    const page = await context.newPage();
    try {
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.getByLabel(language.text('auth.email')).fill(account.email);
      await page.getByLabel(language.text('auth.password')).fill(account.password);
      await page.getByRole('button', { name: language.text('auth.submit') }).click();
      await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
      await fontsReady(page);

      const trigger = rangeTrigger(page, language);
      await trigger.click();
      const presets = page.getByRole('group', { name: language.text('range.presets') });
      await expect(presets).toBeVisible();
      const panel = page.locator(`[id="${await trigger.getAttribute('aria-controls')}"]`);
      const nav = page
        .getByRole('navigation', { name: language.text('nav.main') })
        .filter({ visible: true });
      await expect(nav).toBeVisible();

      const triggerBox = (await trigger.boundingBox())!;
      const panelBox = (await panel.boundingBox())!;
      const navBox = (await nav.boundingBox())!;
      expect(panelBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);
      expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(navBox.y);
      // A usable scrollport: room for more than one control row inside the padding.
      const contentHeight = await panel.evaluate((element) => {
        const style = getComputedStyle(element);
        return (
          element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
        );
      });
      expect(contentHeight).toBeGreaterThanOrEqual(88);

      const controls = [
        ...(await presets.getByRole('button').all()),
        page.getByLabel(language.text('range.from'), { exact: true }),
        page.getByLabel(language.text('range.through'), { exact: true }),
        page.getByRole('button', { name: language.text('range.apply') }),
      ];
      // Five presets (7, 14, 30, 90 and 365 days), two dates and Apply.
      expect(controls).toHaveLength(8);
      for (const control of controls) {
        await control.scrollIntoViewIfNeeded();
        const box = (await control.boundingBox())!;
        const name = await control.evaluate((element) => element.outerHTML.slice(0, 80));
        expect(box.y, name).toBeGreaterThanOrEqual(panelBox.y);
        expect(box.y + box.height, name).toBeLessThanOrEqual(navBox.y);
        expect(box.x + box.width, name).toBeLessThanOrEqual(568);
        expect(
          await control.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            const hit = document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2,
            );
            return hit !== null && (hit === element || element.contains(hit));
          }),
          name,
        ).toBe(true);
      }
      expect(await elementsBeyondViewport(page)).toEqual([]);

      await page.getByLabel(language.text('range.from'), { exact: true }).fill('2025-09-10');
      await page.getByLabel(language.text('range.through'), { exact: true }).fill('2026-09-09');
      await page.getByRole('button', { name: language.text('range.apply') }).click();
      await expect(presets).toBeHidden();
    } finally {
      await context.close();
    }
  });
}

for (const { tag, viewport, stress } of [
  { tag: 'en-XA', viewport: { width: 320, height: 720 }, stress: true },
  { tag: 'de', viewport: { width: 390, height: 844 }, stress: false },
]) {
  test(`bottom navigation never covers the end of the page (${tag}, ${viewport.width} px)`, async ({
    browser,
  }) => {
    const language = uiLanguage(tag);
    const context = await newIsolatedContext(browser, { viewport, timeZone: 'UTC', language });
    const page = await context.newPage();
    try {
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.getByLabel(language.text('auth.email')).fill(account.email);
      await page.getByLabel(language.text('auth.password')).fill(account.password);
      await page.getByRole('button', { name: language.text('auth.submit') }).click();
      await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
      await page.goto('/settings', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await fontsReady(page);
      if (stress) await stressShellText(page);
      const nav = page
        .getByRole('navigation', { name: language.text('nav.main') })
        .filter({ visible: true });
      await expect(nav).toBeVisible();

      // The reserved space follows the rendered bar, including growth after the stress.
      await expect
        .poll(() =>
          nav.evaluate((element) => {
            const measured = getComputedStyle(document.documentElement)
              .getPropertyValue('--bottom-nav-space')
              .trim();
            return measured === `${Math.ceil(element.getBoundingClientRect().height)}px`;
          }),
        )
        .toBe(true);

      const navTop = async () => (await nav.boundingBox())!.y;
      const lastControl = page
        .locator('main')
        .locator('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled])')
        .filter({ visible: true })
        .last();
      await page.evaluate(() => window.scrollTo(0, 0));
      await lastControl.focus();
      await expect(lastControl).toBeFocused();
      const focused = (await lastControl.boundingBox())!;
      expect(focused.y + focused.height).toBeLessThanOrEqual(await navTop());

      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const contentBottom = await page.evaluate(() =>
        Math.max(
          ...[...document.querySelectorAll('main *')]
            .filter((element) => element.checkVisibility())
            .map((element) => element.getBoundingClientRect())
            .filter((rect) => rect.height > 0)
            .map((rect) => rect.bottom),
        ),
      );
      expect(contentBottom).toBeLessThanOrEqual(await navTop());
      const lastBox = (await lastControl.boundingBox())!;
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(await navTop());
    } finally {
      await context.close();
    }
  });
}

for (const tag of ['en', 'de', 'en-XA']) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 720 },
    { width: 1280, height: 720 },
  ]) {
    test(`compact header and reachable content (${tag}, ${viewport.width} px)`, async ({
      browser,
    }) => {
      const language = uiLanguage(tag);
      const context = await newIsolatedContext(browser, { viewport, timeZone: 'UTC', language });
      const page = await context.newPage();
      try {
        await page.goto('/login', { waitUntil: 'domcontentloaded' });
        await page.getByLabel(language.text('auth.email')).fill(account.email);
        await page.getByLabel(language.text('auth.password')).fill(account.password);
        await page.getByRole('button', { name: language.text('auth.submit') }).click();
        await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
        await fontsReady(page);
        await stressShellText(page);
        const banner = page.getByRole('banner');
        const header = await banner.boundingBox();
        expect(header).not.toBeNull();
        if (viewport.width < 640) expect(header!.height).toBeLessThan(120);
        if (viewport.width >= 1024) {
          const identity = page.getByTestId('signed-in-email');
          await expect(identity).toBeVisible();
          const identityBox = await identity.boundingBox();
          expect(identityBox!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
        }
        expect(await hasHorizontalOverflow(page)).toBe(false);

        await setRange(page, '2025-09-10', '2026-09-09', language);
        await fontsReady(page);
        const afterRange = await banner.boundingBox();
        if (viewport.width < 640) expect(afterRange!.height).toBeLessThan(120);
        expect(await hasHorizontalOverflow(page)).toBe(false);

        if (viewport.width === 390) {
          // Force the long custom range onto more lines, as a much wider font would.
          await stressShellText(page, SHELL_TEXT_STRESS.wide, '.top-bar-context *');
          const widerHeader = await banner.boundingBox();
          expect(widerHeader!.height).toBeLessThan(120);
          const trigger = rangeTrigger(page, language);
          const visibleDate = await trigger.locator('span:not(.visually-hidden)').innerText();
          await expect(trigger).toHaveAccessibleName(
            new RegExp(visibleDate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
          );
          expect(await hasHorizontalOverflow(page)).toBe(false);
        }

        const link = page.getByRole('link', {
          name: language.text('trackerViews.overview.view', {
            name: language.text('trackers.blood_pressure.name'),
          }),
          exact: true,
        });
        await expect(link).toBeVisible();
        await page.evaluate(() => {
          const main = document.querySelector('main')!;
          const spacer = document.createElement('div');
          spacer.style.blockSize = '100vh';
          main.prepend(spacer);
          main.style.minBlockSize = '200vh';
        });
        await link.evaluate((element) => element.scrollIntoView({ block: 'start' }));
        const scrolledHeader = await banner.boundingBox();
        const linkBox = await link.boundingBox();
        expect(linkBox!.y).toBeGreaterThanOrEqual(scrolledHeader!.y + scrolledHeader!.height);
        await link.click();
        await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }
}
