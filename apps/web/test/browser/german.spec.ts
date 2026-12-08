import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { closeBrowserTestDb, createBrowserAccount, type BrowserAccount } from './support/accounts';
import { seed, utcDaysAgo } from './support/seed';
import { seedTrackers } from './support/trackers';
import { applySettingsTimeZone, hasHorizontalOverflow, newIsolatedContext } from './support/ui';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const DESKTOP = { width: 1440, height: 900 } as const;

test.afterAll(async () => {
  await closeBrowserTestDb();
});

async function expectNoAxeViolations(page: Page, state: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(
    violations.map((violation) => `${state}: ${violation.id}`),
    state,
  ).toEqual([]);
}

/** Signs in through the German form; the browser language is inferred at sign-in. */
async function signInGerman(page: Page, account: BrowserAccount): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-Mail-Adresse').fill(account.email);
  await page.getByLabel('Passwort').fill(account.password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
  await applySettingsTimeZone(page);
  await expect(page.getByRole('button', { name: 'Messwert hinzufügen' })).toBeVisible();
}

test('German login page, API error mapping and reflow', async ({ browser }) => {
  const account = await createBrowserAccount('de-login');
  const context = await newIsolatedContext(browser, { locale: 'de-DE', timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByRole('heading', { level: 2, name: 'Anmelden' })).toBeVisible();
    await expect(page.getByText('Deine Gesundheit. Deine Daten.')).toBeVisible();
    await expectNoAxeViolations(page, 'login de');

    await page.getByLabel('E-Mail-Adresse').fill(account.email);
    await page.getByLabel('Passwort').fill(`${account.password}-wrong`);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.getByRole('region', { name: 'Anmelden' }).getByRole('alert')).toHaveText(
      'E-Mail-Adresse oder Passwort ist falsch.',
    );

    await page.setViewportSize({ width: 320, height: 800 });
    expect(await hasHorizontalOverflow(page)).toBe(false);
  } finally {
    await context.close();
  }
});

test('German shell, overview and blood-pressure dashboard', async ({ browser }) => {
  test.setTimeout(90_000);
  const account = await createBrowserAccount('de-dashboard');
  const context = await newIsolatedContext(browser, {
    locale: 'de-DE',
    timeZone: 'UTC',
    viewport: DESKTOP,
  });
  const page = await context.newPage();
  try {
    await signInGerman(page, account);
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
    for (const name of ['Übersicht', 'Verlauf', 'Einstellungen']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Abmelden' })).toBeVisible();

    // Built-in tracker name from the German catalogue; exact decimals with a decimal comma.
    await seedTrackers(page);
    await seed(account, [
      { occurredAt: utcDaysAgo(2, 8), systolic: 120, diastolic: 80, pulse: 60 },
      { occurredAt: utcDaysAgo(2, 9), systolic: 130, diastolic: 84, pulse: null },
      { occurredAt: utcDaysAgo(1, 8), systolic: 126, diastolic: 82, pulse: 66 },
    ]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('12,345678', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('2 h 15 min', { exact: true }).first()).toBeVisible();
    await expectNoAxeViolations(page, 'overview de');

    await page.getByRole('link', { name: 'Blutdruck anzeigen', exact: true }).click();
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('3');
    const kpi = (name: string) => page.getByRole('region', { name, exact: true });
    await expect(kpi('Letzter Messwert')).toContainText('Puls 66 S/min');
    const mean = kpi('Mittelwert im Zeitraum');
    await expect(mean.getByTestId('dashboard-mean')).toHaveText('125,3/82,0');
    await expect(mean).toContainText('Mittelwert aus 3 Messwerten');
    await expect(mean).toContainText('Puls-Mittelwert 63,0 S/min (n=2)');
    await expect(kpi('Erfasste Tage')).toContainText('von 30 Tagen');
    await expect(kpi('Erfasste Tage')).toContainText('2 Tage mit Messwerten und 28 Tage ohne.');

    const pressure = page.getByRole('region', { name: 'Blutdruck', exact: true });
    const legend = pressure.getByRole('list', { name: 'Diagrammlegende' });
    await expect(legend).toContainText('Systolisch (gefüllte Dreiecke)');
    await expect(legend).toContainText('Mittelwert 125,3 mmHg (n=3, gestrichelte Linie)');
    await expect(
      pressure.getByRole('img', { name: /^Systolische und diastolische Blutdruck-Messwerte/ }),
    ).toBeVisible();

    await page.getByText('Barrierefreie Datentabelle (3 Punkte)').click();
    const table = page.getByRole('table', {
      name: 'Einzelne Blutdruck-Messwerte im gewählten Zeitraum',
    });
    await expect(table.getByRole('columnheader', { name: 'Puls (S/min)' })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Nicht erfasst' })).toBeVisible();
    await expectNoAxeViolations(page, 'blood pressure de');

    // Deletion lives in History; its row actions and ConfirmDialog are already German.
    await nav.getByRole('link', { name: 'Verlauf', exact: true }).click();
    const row = page.getByRole('listitem').filter({ hasText: '130/84' });
    await row.getByRole('button', { name: /^Löschen\s*: Messwert 130\/84 mmHg vom / }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Diesen Messwert löschen?' });
    await expect(confirm).toContainText('Das Löschen kann nicht rückgängig gemacht werden.');
    await confirm.getByRole('button', { name: 'Messwert behalten' }).click();
    await expect(confirm).toBeHidden();
    await expect(row).toBeVisible();
  } finally {
    await context.close();
  }
});
