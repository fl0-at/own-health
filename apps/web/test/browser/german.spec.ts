import { randomUUID } from 'node:crypto';

import AxeBuilder from '@axe-core/playwright';
import {
  GenericEntryListResponseSchema,
  ProfileSchema,
  SettingsSchema,
} from '@ownhealth/contracts';
import type { Page } from '@playwright/test';

import { closeBrowserTestDb, createBrowserAccount, type BrowserAccount } from './support/accounts';
import { seed, utcDaysAgo } from './support/seed';
import { seedTrackers } from './support/trackers';
import { setUiLanguageCookie, uiLanguage } from './support/i18n';
import { unitsForm } from './support/settings';
import {
  applySettingsTimeZone,
  hasHorizontalOverflow,
  newIsolatedContext,
  signIn,
} from './support/ui';
import { expect, test } from './support/fixtures';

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

test('saving units or the zone keeps German picked on the login page of an English browser', async ({
  browser,
}) => {
  const german = uiLanguage('de');
  const account = await createBrowserAccount('de-cookie-kept');
  // An en-US browser: sign-in infers English, the select stays "browser language" and the
  // cookie, which outranks an inferred language, decides.
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  await setUiLanguageCookie(context, german);
  const page = await context.newPage();
  try {
    await signIn(page, account, {}, german);
    await page
      .getByRole('link', { name: german.text('nav.settings'), exact: true })
      .filter({ visible: true })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: german.text('nav.settings') }),
    ).toBeVisible();
    const units = unitsForm(page, german);
    await units
      .getByLabel(german.text('settings.timeZone.label'), { exact: true })
      .selectOption('Asia/Tokyo');
    await units.getByRole('button', { name: german.text('settings.units.save') }).click();
    await expect(
      units.getByRole('status').filter({ hasText: german.text('settings.status.saved') }),
    ).toBeVisible();
    expect(
      (await context.cookies()).find((cookie) => cookie.name === 'ownhealth-locale')?.value,
    ).toBe('de');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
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
    await expect(kpi('Erfasste Tage')).toContainText('von 14 Tagen');
    await expect(kpi('Erfasste Tage')).toContainText('2 Tage mit Messwerten und 12 Tage ohne.');

    const pressure = page.getByRole('region', { name: 'Blutdruck', exact: true });
    const legend = pressure.getByRole('list', { name: 'Diagrammlegende' });
    await expect(legend).toContainText(
      'Jeder Balken ist ein Messwert: oben systolisch, unten diastolisch.',
    );
    await expect(legend).toContainText(
      'Systolischer Mittelwert 125,3 mmHg (n=3, gestrichelte Linie)',
    );
    const chart = pressure.getByRole('group', {
      name: /^Systolische und diastolische Blutdruck-Messwerte/,
    });
    await expect(chart.getByTestId('pressure-bar')).toHaveCount(3);
    await expect(chart.getByTestId('pressure-readout')).toContainText('Neuester');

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
    await row.getByRole('button', { name: /^Löschen \(Messwert 130\/84 mmHg vom / }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Diesen Messwert löschen?' });
    await expect(confirm).toContainText('Das Löschen kann nicht rückgängig gemacht werden.');
    await confirm.getByRole('button', { name: 'Messwert behalten' }).click();
    await expect(confirm).toBeHidden();
    await expect(row).toBeVisible();
  } finally {
    await context.close();
  }
});

test('German weight entry, strict decimal comma, settings and exact unit conversion', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const account = await createBrowserAccount('de-weight');
  const context = await newIsolatedContext(browser, {
    locale: 'de-DE',
    timeZone: 'UTC',
    viewport: DESKTOP,
  });
  const page = await context.newPage();
  try {
    await signInGerman(page, account);
    const headers = { Origin: new URL(page.url()).origin };
    const trackerId = randomUUID();
    const created = await page.request.post('/api/v1/trackers', {
      headers,
      data: {
        mutationId: randomUUID(),
        entityId: trackerId,
        operation: 'create',
        baseVersion: null,
        payload: {
          kind: 'numeric',
          builtinKey: 'weight',
          name: null,
          unit: 'kg',
          displayPrecision: 3,
          configSchemaVersion: 1,
        },
      },
    });
    expect(created.status()).toBe(201);
    const storedValues = async () => {
      const response = await page.request.get(
        `/api/v1/entries?trackerId=${trackerId}&timeZone=UTC`,
      );
      expect(response.status()).toBe(200);
      return GenericEntryListResponseSchema.parse(await response.json()).entries.map((entry) =>
        entry.data.kind === 'numeric' ? entry.data.values.value : null,
      );
    };
    // The overview loads only after the diary has applied its tracker directory.
    await page.reload();
    await expect(page.getByRole('link', { name: 'Gewicht anzeigen', exact: true })).toBeVisible();

    const openWeightForm = async () => {
      await page.getByRole('button', { name: 'Messwert hinzufügen', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Tracker auswählen' })
        .getByRole('button', { name: 'Gewicht', exact: true })
        .click();
      return page.getByRole('dialog', { name: 'Gewicht hinzufügen' });
    };

    // A dot is not the German decimal separator: rejected with the generic message.
    let form = await openWeightForm();
    await form.getByLabel('Gewicht (kg)').fill('72.5');
    await form.getByRole('button', { name: 'Messwert speichern' }).click();
    await expect(
      form
        .getByText(
          'Bitte das Dezimaltrennzeichen deiner Sprache verwenden und keine Tausendertrennzeichen.',
        )
        .first(),
    ).toBeVisible();
    expect(await storedValues()).toEqual([]);

    // The decimal comma is stored as the canonical dot.
    await form.getByLabel('Gewicht (kg)').fill('72,5');
    await form.getByRole('button', { name: 'Messwert speichern' }).click();
    await expect(form).toBeHidden();
    await expect.poll(storedValues).toEqual(['72.5']);

    // History is German, and the edit form prefills with the decimal comma.
    const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
    await nav.getByRole('link', { name: 'Verlauf', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Messwertverlauf' })).toBeVisible();
    await expect(
      page.getByText('72,5 kg', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: /^Bearbeiten \(Messwert Gewicht, 72,5 kg vom / })
      .click();
    form = page.getByRole('dialog', { name: 'Messwert bearbeiten' });
    await expect(form.getByLabel('Gewicht (kg)')).toHaveValue('72,5');
    await form.getByRole('button', { name: 'Bearbeiten abbrechen' }).click();
    await expectNoAxeViolations(page, 'history de');

    // Settings in German; a kg → lb → kg round trip never changes the stored value.
    await nav.getByRole('link', { name: 'Einstellungen', exact: true }).click();
    const units = page
      .getByRole('form', { name: 'Anzeige und Einheiten' })
      .filter({ visible: true });
    await expect(units.getByText('Aktuelle Einheiten:', { exact: false })).toBeVisible();
    await expectNoAxeViolations(page, 'settings de');
    const saveUnits = async (unit: 'kg' | 'lb') => {
      await units.getByRole('radio', { name: unit, exact: true }).check();
      await units.getByRole('button', { name: 'Anzeige und Einheiten speichern' }).click();
      await expect(units.getByRole('status').filter({ hasText: 'Gespeichert' })).toBeVisible();
      expect(
        SettingsSchema.parse(await (await page.request.get('/api/v1/settings')).json()).weightUnit,
      ).toBe(unit);
    };
    await saveUnits('lb');
    await nav.getByRole('link', { name: 'Übersicht', exact: true }).click();
    const weightCard = page
      .getByTestId('tracker-overview')
      .locator('section')
      .filter({ has: page.getByRole('link', { name: 'Gewicht anzeigen', exact: true }) });
    await expect(weightCard).toContainText('159,8');
    await expect(weightCard).toContainText('lb');
    form = await openWeightForm();
    await form.getByLabel('Gewicht (kg)').fill('72,5');
    await expect(form.getByRole('status')).toContainText('Entspricht 159,8 lb');
    await form.getByRole('button', { name: 'Schließen' }).click();

    await nav.getByRole('link', { name: 'Einstellungen', exact: true }).click();
    await saveUnits('kg');
    await nav.getByRole('link', { name: 'Übersicht', exact: true }).click();
    await expect(weightCard).toContainText('72,5');
    await expect(weightCard).toContainText('kg');
    expect(await storedValues()).toEqual(['72.5']);

    // Profile height: decimal comma in, canonical out, decimal comma prefilled.
    await nav.getByRole('link', { name: 'Einstellungen', exact: true }).click();
    const profile = page
      .getByRole('form', { name: 'Profil', exact: true })
      .filter({ visible: true });
    await profile.getByLabel('Körpergröße (cm, optional)').fill('180.5');
    await profile.getByRole('button', { name: 'Profil speichern' }).click();
    await expect(
      profile.getByRole('alert', { name: 'Profilfehler prüfen' }).getByRole('link'),
    ).toHaveText(
      'Bitte das Dezimaltrennzeichen deiner Sprache verwenden und keine Tausendertrennzeichen.',
    );
    await profile.getByLabel('Körpergröße (cm, optional)').fill('180,5');
    await profile.getByRole('button', { name: 'Profil speichern' }).click();
    await expect(profile.getByRole('status').filter({ hasText: 'Gespeichert' })).toBeVisible();
    expect(
      ProfileSchema.parse(await (await page.request.get('/api/v1/profile')).json()).heightCm,
    ).toBe('180.5');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(
      page
        .getByRole('form', { name: 'Profil', exact: true })
        .filter({ visible: true })
        .getByLabel('Körpergröße (cm, optional)'),
    ).toHaveValue('180,5');
  } finally {
    await context.close();
  }
});
