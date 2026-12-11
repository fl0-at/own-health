import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  type BrowserAccount,
} from './support/accounts';
import { seed, utcDaysAgo, type SeedReading } from './support/seed';
import {
  finiteAnimationsFinished,
  hasHorizontalOverflow,
  newIsolatedContext,
  signIn,
} from './support/ui';
import { expect, test } from './support/fixtures';

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
/** A phone with the on-screen keyboard open. */
const SHORT_PHONE = { width: 390, height: 420 } as const;
const MIN_TARGET_PX = 44;
/** en-US "medium" date and "short" time, for example "Apr 15, 2026, 10:34 AM". */
const DATE_TIME = String.raw`[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}\s[AP]M`;

test.afterAll(async () => {
  await closeBrowserTestDb();
});

const READINGS: readonly SeedReading[] = [
  { occurredAt: utcDaysAgo(2, 8), systolic: 121, diastolic: 79, pulse: 64, note: 'Synthetic note' },
  { occurredAt: utcDaysAgo(1, 9), systolic: 126, diastolic: 81, pulse: null },
];

async function signInWithHistory(
  page: Page,
  account: BrowserAccount,
  readings: readonly SeedReading[] = READINGS,
): Promise<void> {
  await signIn(page, account);
  await seed(account, readings);
  await page.goto('/history');
  await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading readings' })).toHaveCount(0);
  // Enabled only once the tracker is ready and the list has loaded.
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
}

function row(page: Page, values: string): Locator {
  return page.getByRole('listitem').filter({ hasText: values });
}

function confirmDialog(page: Page, name: string): Locator {
  return page.getByRole('alertdialog', { name });
}

function entrySheet(page: Page, name = 'Add a blood-pressure reading'): Locator {
  return page.getByRole('dialog', { name });
}

for (const viewport of [
  { name: 'desktop', size: DESKTOP },
  { name: 'phone', size: PHONE },
]) {
  test(`history row actions are named, large enough and do not overflow (${viewport.name})`, async ({
    browser,
  }) => {
    const account = await createBrowserAccount(`history-rows-${viewport.name}`);
    const context = await newIsolatedContext(browser, { viewport: viewport.size, timeZone: 'UTC' });
    const page = await context.newPage();
    try {
      await signInWithHistory(page, account);
      const reading = row(page, '121/79 mmHg');
      await expect(reading).toContainText('Synthetic note');
      // The original zone equals the settings zone here, so it is not repeated on the row.
      await expect(reading.getByTestId('original-time-zone')).toHaveCount(0);
      await expect(row(page, '126/81 mmHg')).toContainText('Pulse not recorded');

      const edit = reading.getByRole('button', { name: /^Edit reading/ });
      const remove = reading.getByRole('button', { name: /^Delete reading/ });
      await expect(edit).toHaveAccessibleName(
        new RegExp(String.raw`^Edit reading 121/79 mmHg from ${DATE_TIME}$`),
      );
      await expect(remove).toHaveAccessibleName(
        new RegExp(String.raw`^Delete reading 121/79 mmHg from ${DATE_TIME}$`),
      );
      // The visible label starts the accessible name (WCAG 2.5.3 label in name).
      await expect(edit).toHaveText(/^Edit/);
      await expect(remove).toHaveText(/^Delete/);

      for (const button of [edit, remove]) {
        const box = await button.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
        expect(box?.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      }
      if (viewport.name === 'phone') {
        // On phones the actions sit under the reading rather than squeezing it.
        const values = await reading.getByText('121/79', { exact: true }).boundingBox();
        const action = await edit.boundingBox();
        expect(action?.y).toBeGreaterThan((values?.y ?? 0) + (values?.height ?? 0));
      }
      expect(await hasHorizontalOverflow(page)).toBe(false);
    } finally {
      await context.close();
    }
  });
}

test('delete confirmation is a keyboard-operable dialog that returns focus', async ({
  browser,
}) => {
  const account = await createBrowserAccount('history-confirm-keyboard');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWithHistory(page, account);
    const remove = row(page, '126/81 mmHg').getByRole('button', { name: /^Delete reading/ });
    await remove.focus();
    await page.keyboard.press('Enter');

    const dialog = confirmDialog(page, 'Delete this reading?');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('126/81 mmHg');
    await expect(dialog).toContainText('Deleting cannot be undone.');
    // The safe choice has focus; Enter alone never deletes.
    await expect(dialog.getByRole('button', { name: 'Keep reading' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(remove).toBeFocused();
    await expect(row(page, '126/81 mmHg')).toHaveCount(1);

    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('button', { name: 'Keep reading' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(remove).toBeFocused();
    await expect(row(page, '126/81 mmHg')).toHaveCount(1);

    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Delete reading' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Reading deleted.', { exact: true })).toBeVisible();
    await expect(row(page, '126/81 mmHg')).toHaveCount(0);
    await expect(row(page, '121/79 mmHg')).toHaveCount(1);
    // The row and its button are gone; focus stays in the history, not at the page start.
    await expect(page.getByRole('heading', { name: 'Reading history' })).toBeFocused();
  } finally {
    await context.close();
  }
});

test('a value at the storage limit is confirmed in a dialog, not a browser prompt', async ({
  browser,
}) => {
  const account = await createBrowserAccount('history-boundary');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  page.on('dialog', (dialog) => {
    throw new Error(`Unexpected browser dialog: ${dialog.message()}`);
  });
  try {
    await signIn(page, account);
    let posts = 0;
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        /\/api\/v1\/trackers\/[^/]+\/entries$/.test(request.url())
      ) {
        posts += 1;
      }
    });
    await page.getByRole('button', { name: 'Add reading' }).click();
    const sheet = entrySheet(page);
    await sheet.getByLabel('Systolic (mmHg)').fill('999');
    await sheet.getByLabel('Diastolic (mmHg)').fill('80');
    await sheet.getByRole('button', { name: 'Save reading' }).click();

    const dialog = confirmDialog(page, 'Save a value at the storage limit?');
    await expect(dialog).toContainText('This is not a clinical warning.');
    await expect(dialog.getByRole('button', { name: 'Review values' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Review values' }).click();
    await expect(dialog).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('Systolic (mmHg)')).toHaveValue('999');
    await expect(sheet.getByLabel('Diastolic (mmHg)')).toHaveValue('80');
    expect(posts).toBe(0);

    await sheet.getByRole('button', { name: 'Save reading' }).click();
    await dialog.getByRole('button', { name: 'Save exactly as entered' }).click();
    await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
    expect(posts).toBe(1);
  } finally {
    await context.close();
  }
});

test('unsaved values are only discarded after confirmation', async ({ browser }) => {
  const account = await createBrowserAccount('history-discard');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWithHistory(page, account);
    await page.getByRole('button', { name: 'Add reading' }).click();
    const sheet = entrySheet(page);
    await sheet.getByLabel('Systolic (mmHg)').fill('140');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();

    // Editing a saved reading would replace the unsaved draft: ask first.
    const edit = row(page, '121/79 mmHg').getByRole('button', { name: /^Edit reading/ });
    await edit.click();
    const discardDraft = confirmDialog(page, 'Discard the unsaved reading?');
    await expect(discardDraft).toContainText('Editing this reading replaces them.');
    await expect(discardDraft.getByRole('button', { name: 'Keep values' })).toBeFocused();
    await discardDraft.getByRole('button', { name: 'Keep values' }).click();
    await expect(discardDraft).toBeHidden();
    await expect(edit).toBeFocused();
    await page.getByRole('button', { name: 'Add reading' }).click();
    await expect(sheet.getByLabel('Systolic (mmHg)')).toHaveValue('140');
    await sheet.getByRole('button', { name: 'Close' }).click();

    await edit.click();
    await discardDraft.getByRole('button', { name: 'Discard values' }).click();
    const editSheet = entrySheet(page, 'Edit reading');
    await expect(editSheet).toBeVisible();
    await expect(editSheet.getByLabel('Systolic (mmHg)')).toHaveValue('121');

    // Cancelling an edit with changes asks too; keeping them leaves the sheet as it was.
    await editSheet.getByLabel('Systolic (mmHg)').fill('123');
    await editSheet.getByRole('button', { name: 'Cancel edit' }).click();
    const discardChanges = confirmDialog(page, 'Discard your unsaved changes?');
    await expect(discardChanges).toContainText('Cancelling the edit discards them.');
    await discardChanges.getByRole('button', { name: 'Keep values' }).click();
    await expect(editSheet).toBeVisible();
    await expect(editSheet.getByLabel('Systolic (mmHg)')).toHaveValue('123');
    await editSheet.getByRole('button', { name: 'Cancel edit' }).click();
    await discardChanges.getByRole('button', { name: 'Discard values' }).click();
    await expect(editSheet).toBeHidden();
    await expect(row(page, '121/79 mmHg')).toHaveCount(1);

    // An unchanged edit is cancelled without a question.
    await edit.click();
    await expect(editSheet).toBeVisible();
    await editSheet.getByRole('button', { name: 'Cancel edit' }).click();
    await expect(editSheet).toBeHidden();
    await expect(discardChanges).toBeHidden();
  } finally {
    await context.close();
  }
});

test('a failed history load is an error with Retry, never an empty diary', async ({ browser }) => {
  const account = await createBrowserAccount('history-error');
  const context = await newIsolatedContext(browser, { viewport: PHONE, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWithHistory(page, account);
    await page.route('**/api/v1/entries?**', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
    );
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();

    const error = page.getByTestId('history-error');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText('History unavailable');
    await expect(error).toContainText('this does not mean your diary is empty');
    await expect(page.getByTestId('history-empty')).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: 'mmHg' })).toHaveCount(0);

    await page.unroute('**/api/v1/entries?**');
    await error.getByRole('button', { name: 'Retry history' }).click();
    await expect(error).toHaveCount(0);
    await expect(row(page, '121/79 mmHg')).toHaveCount(1);
    await expect(row(page, '126/81 mmHg')).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test('an expired session in history keeps the page and recovers after signing in', async ({
  browser,
}) => {
  const account = await createBrowserAccount('history-expired');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWithHistory(page, account);
    await expireBrowserSessions(account.id);
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();

    const error = page.getByTestId('history-error');
    await expect(error).toContainText('Session expired');
    await expect(error).toContainText('this does not mean your diary is empty');
    await expect(error.getByRole('link', { name: 'Open sign in in a new tab' })).toHaveAttribute(
      'href',
      '/login',
    );
    await expect(page.getByTestId('history-empty')).toHaveCount(0);

    // Signing in again in another tab of the same browser lets this page retry.
    const other = await context.newPage();
    await signIn(other, account);
    await other.close();
    await error.getByRole('button', { name: 'Retry history' }).click();
    await expect(error).toHaveCount(0);
    await expect(row(page, '121/79 mmHg')).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test('a failed tracker setup is reported with Retry setup', async ({ browser }) => {
  const account = await createBrowserAccount('history-setup');
  const context = await newIsolatedContext(browser, { viewport: PHONE, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await page.route('**/api/v1/trackers', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
        : route.continue(),
    );
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.getByLabel('E-mail').fill(account.email);
    await page.getByLabel('Password').fill(account.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    // Only the page shows the failure; the closed entry sheet renders no duplicate.
    const failure = page.getByTestId('tracker-setup-error');
    await expect(failure).toHaveCount(1);
    await expect(page.locator('#main').getByTestId('tracker-setup-error')).toHaveCount(1);
    await expect(failure).toHaveAttribute('role', 'alert');
    await expect(failure).toContainText('Blood-pressure setup is not ready');
    await expect(failure).toContainText('Blood-pressure setup failed. Retry.');
    await expect(page.getByTestId('dashboard-reading-count')).toHaveCount(0);

    await page.unroute('**/api/v1/trackers');
    await failure.getByRole('button', { name: 'Retry setup' }).click();
    await expect(failure).toHaveCount(0);
    await expect(page.getByTestId('tracker-overview')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('the entry sheet stays usable in a short viewport', async ({ browser }) => {
  const account = await createBrowserAccount('history-short');
  const context = await newIsolatedContext(browser, { viewport: SHORT_PHONE, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await page.getByRole('button', { name: 'Add reading' }).click();
    const sheet = entrySheet(page);
    await expect(sheet).toBeVisible();
    await finiteAnimationsFinished(page);

    const save = sheet.getByRole('button', { name: 'Save reading' });
    await expect(save).toBeInViewport();
    const body = sheet.locator('.sheet-body');
    const metrics = await body.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    // The content is taller than the visible sheet, so it scrolls inside the sheet...
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    const box = await sheet.boundingBox();
    expect((box?.y ?? -1) >= 0).toBe(true);
    expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(SHORT_PHONE.height);
    expect(await hasHorizontalOverflow(page)).toBe(false);

    // ...while Save stays reachable wherever the user is in the form.
    await sheet.getByLabel('Systolic (mmHg)').fill('117');
    await sheet.getByLabel('Diastolic (mmHg)').fill('76');
    await sheet.getByLabel('Note (optional)').fill('Short viewport');
    await expect(save).toBeInViewport();
    await body.evaluate((element) => element.scrollTo({ top: 0 }));
    await expect(save).toBeInViewport();
    await save.click();
    await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test.describe('automated accessibility checks', () => {
  for (const viewport of [
    { name: 'desktop', size: DESKTOP },
    { name: 'phone', size: PHONE },
  ]) {
    for (const colorScheme of ['dark', 'light'] as const) {
      test(`history, entry sheet and confirm dialogs pass axe (${viewport.name}, ${colorScheme})`, async ({
        browser,
      }) => {
        const account = await createBrowserAccount(`history-axe-${viewport.name}-${colorScheme}`);
        const context = await newIsolatedContext(browser, {
          viewport: viewport.size,
          colorScheme,
          timeZone: 'UTC',
        });
        const page = await context.newPage();
        const scan = async () => {
          await finiteAnimationsFinished(page);
          return (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
              .analyze()
          ).violations;
        };
        try {
          await signInWithHistory(page, account);
          expect(await scan()).toEqual([]);

          await row(page, '121/79 mmHg')
            .getByRole('button', { name: /^Delete reading/ })
            .click();
          const deleteDialog = confirmDialog(page, 'Delete this reading?');
          await expect(deleteDialog).toBeVisible();
          expect(await scan()).toEqual([]);
          await page.keyboard.press('Escape');
          await expect(deleteDialog).toBeHidden();

          await page.getByRole('button', { name: 'Add reading' }).click();
          const sheet = entrySheet(page);
          await expect(sheet).toBeVisible();
          expect(await scan()).toEqual([]);

          await sheet.getByLabel('Systolic (mmHg)').fill('999');
          await sheet.getByLabel('Diastolic (mmHg)').fill('80');
          await sheet.getByRole('button', { name: 'Save reading' }).click();
          const boundary = confirmDialog(page, 'Save a value at the storage limit?');
          await expect(boundary).toBeVisible();
          expect(await scan()).toEqual([]);
          await boundary.getByRole('button', { name: 'Review values' }).click();
          await sheet.getByRole('button', { name: 'Close' }).click();
          await expect(sheet).toBeHidden();

          await row(page, '121/79 mmHg')
            .getByRole('button', { name: /^Edit reading/ })
            .click();
          const discard = confirmDialog(page, 'Discard the unsaved reading?');
          await expect(discard).toBeVisible();
          expect(await scan()).toEqual([]);
          await discard.getByRole('button', { name: 'Keep values' }).click();

          await page.route('**/api/v1/entries?**', (route) =>
            route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
          );
          await page.getByRole('button', { name: 'Refresh', exact: true }).click();
          await expect(page.getByTestId('history-error')).toBeVisible();
          expect(await scan()).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
  }
});
