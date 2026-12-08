import type { Browser, BrowserContext, Page } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  revokeBrowserSessions,
  uniqueBrowserClientIp,
  type BrowserAccount,
} from './support/accounts';
import { expect, test } from './support/fixtures';

test.afterAll(async () => {
  await closeBrowserTestDb();
});

async function newIsolatedContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    extraHTTPHeaders: { 'x-ownhealth-client-ip': uniqueBrowserClientIp() },
  });
}

async function signIn(page: Page, account: BrowserAccount): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('signed-in-email')).toHaveText(account.email);
}

test('signs in, signs out, and does not restore protected identity on browser back', async ({
  browser,
}) => {
  const account = await createBrowserAccount('login');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();

  await signIn(page, account);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(account.email);

  const backResponse = await page.goBack({ waitUntil: 'domcontentloaded' });
  if (backResponse) {
    expect(backResponse.request().isNavigationRequest()).toBe(true);
    expect(await backResponse.text()).not.toContain(account.email);
  }
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByTestId('signed-in-email')).toHaveCount(0);

  const sessionResponse = await page.evaluate(async () => {
    const response = await fetch('/api/v1/auth/session', { cache: 'no-store' });
    return { status: response.status, body: await response.text() };
  });
  expect(sessionResponse.status).toBe(401);
  expect(sessionResponse.body).not.toContain(account.email);
  await context.close();
});

test('requires a valid session for protected-route navigation', async ({ browser }) => {
  const account = await createBrowserAccount('protected');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();

  for (const destination of ['/', '/settings']) {
    const response = await page.goto(destination);
    if (response) {
      const html = await response.text();
      expect(html).not.toContain(account.email);
      expect(html).not.toContain(account.name);
    }
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByTestId('signed-in-email')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(account.email);
  }
  await context.close();
});

test('rejects an expired session without exposing protected identity', async ({ browser }) => {
  const account = await createBrowserAccount('expired');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  await expireBrowserSessions(account.id);
  const response = await page.goto('/');
  if (response) {
    const html = await response.text();
    expect(html).not.toContain(account.email);
    expect(html).not.toContain(account.name);
  }
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByTestId('signed-in-email')).toHaveCount(0);
  await context.close();
});

test('rejects a revoked session immediately without exposing protected identity', async ({
  browser,
}) => {
  const account = await createBrowserAccount('revoked');
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await signIn(page, account);

  await revokeBrowserSessions(account.id);
  const response = await page.goto('/');
  if (response) {
    const html = await response.text();
    expect(html).not.toContain(account.email);
    expect(html).not.toContain(account.name);
  }
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByTestId('signed-in-email')).toHaveCount(0);
  await context.close();
});

test('keeps two browser contexts isolated and preserves the other session on logout', async ({
  browser,
}) => {
  const first = await createBrowserAccount('context-one');
  const second = await createBrowserAccount('context-two');
  const firstContext = await newIsolatedContext(browser);
  const secondContext = await newIsolatedContext(browser);
  const firstPage = await firstContext.newPage();
  const secondPage = await secondContext.newPage();

  await signIn(firstPage, first);
  await signIn(secondPage, second);
  await expect(firstPage.locator('body')).not.toContainText(second.email);
  await expect(secondPage.locator('body')).not.toContainText(first.email);

  await firstPage.getByRole('button', { name: 'Sign out' }).click();
  await expect(firstPage.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(secondPage.getByTestId('signed-in-email')).toHaveText(second.email);
  await expect(secondPage.locator('body')).not.toContainText(first.email);

  await firstContext.close();
  await secondContext.close();
});
