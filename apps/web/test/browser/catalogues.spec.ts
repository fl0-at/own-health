import { closeBrowserTestDb, createBrowserAccount } from './support/accounts';
import { expect, test } from './support/fixtures';
import { shippedLanguageTags, uiLanguage } from './support/i18n';
import { newIsolatedContext, signIn } from './support/ui';

test.afterAll(async () => {
  await closeBrowserTestDb();
});

// One test per catalogue file in packages/i18n/catalogues, so a newly added language is
// rendered without editing this file. Expected text comes from that language's catalogue.
const tags = shippedLanguageTags();

test('finds the shipped catalogues on disk', () => {
  expect(tags).toEqual(expect.arrayContaining(['en', 'de']));
});

for (const tag of tags) {
  test(`renders the login page and the dashboard in ${tag}`, async ({ browser }) => {
    const language = uiLanguage(tag);
    const account = await createBrowserAccount(`catalogue-${tag}`);
    const context = await newIsolatedContext(browser, { timeZone: 'UTC', language });
    const page = await context.newPage();
    try {
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await expect(
        page.getByRole('heading', { level: 2, name: language.text('auth.heading') }),
      ).toBeVisible();
      await expect(page.getByLabel(language.text('auth.email'))).toBeVisible();

      // Signs in through the localised form and opens the blood-pressure dashboard.
      await signIn(page, account, {}, language);
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      const nav = page.getByRole('navigation', { name: language.text('nav.main') });
      await expect(
        nav.getByRole('link', { name: language.text('nav.dashboard'), exact: true }),
      ).toHaveAttribute('aria-current', 'page');
      await expect(page.getByTestId('dashboard-reading-count')).toHaveText('0');
      await expect(
        page.getByRole('region', {
          name: language.text('dashboard.chart.pressureTitle'),
          exact: true,
        }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
