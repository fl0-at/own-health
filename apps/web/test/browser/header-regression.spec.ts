import { closeBrowserTestDb, createBrowserAccount, type BrowserAccount } from './support/accounts';
import { test, expect } from './support/fixtures';
import { uiLanguage } from './support/i18n';
import {
  SHELL_TEXT_STRESS,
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
