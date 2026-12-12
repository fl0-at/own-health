import { writeFile } from 'node:fs/promises';

import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Request } from '@playwright/test';

import {
  closeBrowserTestDb,
  createBrowserAccount,
  expireBrowserSessions,
  type BrowserAccount,
} from './support/accounts';
import { seed, utcDaysAgo, type SeedReading } from './support/seed';
import { choosePreset, newIsolatedContext, signIn, openBloodPressure } from './support/ui';
import { expect, test } from './support/fixtures';

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

/** Whether a computed `rgb(r, g, b)` colour is a neutral grey (R = G = B). */
function isNeutral(color: string): boolean {
  const channels = color.match(/\d+(\.\d+)?/g)?.slice(0, 3) ?? [];
  return channels.length === 3 && new Set(channels).size === 1;
}

test.afterAll(async () => {
  await closeBrowserTestDb();
});

/** Signs in, seeds readings once the tracker exists and reloads the dashboard. */
async function signInWith(
  page: Page,
  account: BrowserAccount,
  readings: readonly SeedReading[],
  inDefaultRange = readings.length,
): Promise<void> {
  await signIn(page, account);
  await seed(account, readings);
  await page.reload();
  await expect(page.getByTestId('dashboard-reading-count')).toHaveText(String(inDefaultRange));
}

function kpi(page: Page, name: string) {
  return page.getByRole('region', { name, exact: true });
}

test('KPI cards follow their definitions and sparklines have text equivalents', async ({
  browser,
}) => {
  const account = await createBrowserAccount('dash-kpi');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(
      page,
      account,
      [
        { occurredAt: utcDaysAgo(2, 8), systolic: 120, diastolic: 80, pulse: 60 },
        { occurredAt: utcDaysAgo(2, 9), systolic: 130, diastolic: 84, pulse: null },
        { occurredAt: utcDaysAgo(1, 8), systolic: 126, diastolic: 82, pulse: 66 },
        // Outside the default 30-day range: never counted.
        { occurredAt: utcDaysAgo(45, 8), systolic: 150, diastolic: 95, pulse: 90 },
      ],
      3,
    );

    const latest = kpi(page, 'Latest reading');
    await expect(latest.getByTestId('dashboard-latest')).toHaveText('126/82');
    await expect(latest).toContainText('mmHg');
    await expect(latest).toContainText('Pulse 66 bpm');
    await expect(latest.locator('time')).toHaveAttribute(
      'datetime',
      utcDaysAgo(1, 8).toISOString(),
    );

    // Exact, measurement-weighted means with their sample counts.
    const mean = kpi(page, 'Period mean');
    await expect(mean.getByTestId('dashboard-mean')).toHaveText('125.3/82.0');
    await expect(mean).toContainText('Mean of 3 readings');
    await expect(mean).toContainText('Pulse mean 63.0 bpm (n=2)');

    await expect(kpi(page, 'Readings').getByTestId('dashboard-reading-count')).toHaveText('3');
    const days = kpi(page, 'Days logged');
    await expect(days.getByTestId('dashboard-days-logged')).toHaveText('2');
    await expect(days).toContainText('of 14 days');

    // Sparklines are decorative for assistive technology; each has a text equivalent.
    for (const name of ['Period mean', 'Readings', 'Days logged']) {
      const svg = kpi(page, name).locator('svg');
      await expect(svg).toHaveAttribute('aria-hidden', 'true');
      await expect(svg).toHaveAttribute('focusable', 'false');
    }
    await expect(mean).toContainText(
      'systolic from 120 to 130 mmHg (round markers, dashed mean line), diastolic from 80 to 84 mmHg (square markers, dotted mean line)',
    );
    await expect(kpi(page, 'Readings')).toContainText('Readings per day: at most 2');
    await expect(days).toContainText(
      '2 days with readings and 12 days without. Longest stretch without readings:',
    );
    // Days without readings stay visible as baseline ticks (14 slots, 12 of them empty).
    await expect(kpi(page, 'Days logged').locator('svg rect')).toHaveCount(14);
  } finally {
    await context.close();
  }
});

test('pressure bars draw each reading from diastolic to systolic, with means and a readout', async ({
  browser,
}) => {
  const account = await createBrowserAccount('dash-chart');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(page, account, [
      { occurredAt: utcDaysAgo(3, 8), systolic: 120, diastolic: 80, pulse: 60 },
      { occurredAt: utcDaysAgo(2, 8), systolic: 130, diastolic: 84, pulse: 64 },
      { occurredAt: utcDaysAgo(1, 8), systolic: 75, diastolic: 90, pulse: null },
      { occurredAt: utcDaysAgo(1, 9), systolic: 100, diastolic: 100, pulse: null },
    ]);

    const pressure = page.getByRole('region', { name: 'Blood pressure', exact: true });
    await expect(pressure).toContainText('Individual readings');
    const legend = pressure.getByRole('list', { name: 'Chart legend' });
    await expect(legend).toContainText('Each bar is one reading: top systolic, bottom diastolic.');
    await expect(legend).toContainText('Systolic mean 106.3 mmHg (n=4, dashed line)');
    await expect(legend).toContainText('Diastolic mean 88.5 mmHg (n=4, dotted line)');
    // Reversed and equal pairs are stored as entered; an outlined bar says so.
    await expect(legend).toContainText(
      'Outlined bar: diastolic is equal to or above systolic in this reading.',
    );

    const chart = pressure.getByRole('group', {
      name: /Systolic and diastolic blood-pressure readings/,
    });
    const bars = chart.getByTestId('pressure-bar');
    await expect(bars).toHaveCount(4);
    const geometry = await bars.evaluateAll((rects) =>
      rects.map((rect) => {
        const box = rect.getBoundingClientRect();
        return {
          systolic: rect.getAttribute('data-systolic'),
          diastolic: rect.getAttribute('data-diastolic'),
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
          fill: getComputedStyle(rect).fill,
        };
      }),
    );
    expect(geometry.map((bar) => `${bar.systolic}/${bar.diastolic}`)).toEqual([
      '120/80',
      '130/84',
      '75/90',
      '100/100',
    ]);
    // Higher values sit higher: 130/84 reaches above 120/80, and its bottom is higher too.
    expect(geometry[1]!.top).toBeLessThan(geometry[0]!.top);
    expect(geometry[1]!.bottom).toBeLessThan(geometry[0]!.bottom);
    // Two readings on one day stand side by side, in time order, without touching.
    expect(geometry[3]!.left).toBeGreaterThan(geometry[2]!.right);
    expect(geometry[3]!.left - geometry[2]!.right).toBeLessThan(4);
    // The equal pair keeps a visible minimum height; outlined bars are not filled with ink.
    expect(geometry[3]!.bottom - geometry[3]!.top).toBeGreaterThanOrEqual(4);
    expect(geometry[2]!.fill).not.toBe(geometry[0]!.fill);
    expect(geometry[3]!.fill).toBe(geometry[2]!.fill);
    // Data marks are tinted (muted Iris), not neutral ink.
    expect(isNeutral(geometry[0]!.fill)).toBe(false);

    // Mean lines differ in dash pattern, not only in colour.
    const dashes = await chart
      .locator('[data-testid^="mean-"]')
      .evaluateAll((lines) => lines.map((line) => getComputedStyle(line).strokeDasharray));
    expect(dashes).toHaveLength(2);
    expect(dashes[0]).not.toBe(dashes[1]);
    expect(dashes.every((dash) => dash !== 'none')).toBe(true);

    // The readout names the latest bar exactly; arrow keys move it and announce it.
    const readout = chart.getByTestId('pressure-readout');
    await expect(readout).toContainText('Latest');
    await expect(readout).toContainText('100/100 mmHg');
    const ring = chart.getByTestId('selection-ring');
    const paint = (bar: Locator) =>
      bar.evaluate((rect) => ({
        fill: getComputedStyle(rect).fill,
        stroke: getComputedStyle(rect).stroke,
      }));
    await expect(ring).toHaveCount(0);
    await chart.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(readout).toContainText('Selected');
    await expect(readout).toContainText('75/90 mmHg');
    await expect(chart.locator('[aria-live="polite"]')).toContainText('75/90 mmHg');
    // Selection is marked by a ring, not by colour alone, and a selected outlined bar
    // stays hollow while its outline takes the accent.
    await expect(ring).toHaveCount(1);
    const selectedHollow = await paint(bars.nth(2));
    const plainHollow = await paint(bars.nth(3));
    await expect(bars.nth(2)).toHaveAttribute('data-selected', 'true');
    expect(selectedHollow.fill).toBe(plainHollow.fill);
    expect(selectedHollow.stroke).not.toBe(plainHollow.stroke);
    await page.keyboard.press('Home');
    await expect(readout).toContainText('120/80 mmHg');
    await expect(readout).toContainText('pulse 60 bpm');
    // A selected filled bar takes the full accent; the others keep the muted tint.
    await expect(ring).toHaveCount(1);
    await expect(bars.nth(0)).toHaveAttribute('data-selected', 'true');
    expect((await paint(bars.nth(0))).fill).not.toBe(geometry[1]!.fill);
    expect((await paint(bars.nth(1))).fill).toBe(geometry[1]!.fill);
    expect(await ring.evaluate((rect) => getComputedStyle(rect).stroke)).toBe(
      (await paint(bars.nth(0))).fill,
    );
    await page.keyboard.press('Escape');
    await expect(readout).toContainText('Latest');
    await expect(ring).toHaveCount(0);

    const pulse = page.getByRole('region', { name: 'Pulse', exact: true });
    await expect(pulse.getByRole('list', { name: 'Chart legend' })).toContainText(
      "Each tick is one reading's pulse.",
    );
    await expect(pulse.getByRole('group', { name: /Pulse readings/ })).toBeVisible();
    await expect(pulse.getByTestId('pressure-bar')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('a single reading draws one bar without a mean line', async ({ browser }) => {
  const account = await createBrowserAccount('dash-single');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(page, account, [
      { occurredAt: utcDaysAgo(4, 8), systolic: 121, diastolic: 79, pulse: null },
    ]);
    const pressure = page.getByRole('region', { name: 'Blood pressure', exact: true });
    const chart = pressure.getByRole('group', { name: /blood-pressure readings/ });
    await expect(chart.getByTestId('pressure-bar')).toHaveCount(1);
    await expect(chart.locator('[data-testid^="mean-"]')).toHaveCount(0);
    await expect(pressure.getByRole('list', { name: 'Chart legend' })).not.toContainText('mean');
    await expect(pressure.getByRole('list', { name: 'Chart legend' })).not.toContainText(
      'Outlined',
    );
    // No pulse recorded: the pulse card explains it instead of drawing an empty chart.
    const pulse = page.getByRole('region', { name: 'Pulse', exact: true });
    await expect(pulse).toContainText('No pulse readings in this range.');
    await expect(pulse.getByRole('group')).toHaveCount(0);
    await expect(kpi(page, 'Period mean')).toContainText('No pulse readings');
    await expect(kpi(page, 'Latest reading')).toContainText('Pulse not recorded');
  } finally {
    await context.close();
  }
});

test('the recent-readings card is read-only and links to the full history', async ({ browser }) => {
  const account = await createBrowserAccount('dash-recent');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(
      page,
      account,
      Array.from({ length: 7 }, (_, index) => ({
        occurredAt: utcDaysAgo(index + 1, 8),
        systolic: 110 + index,
        diastolic: 70,
        pulse: 60,
      })),
    );
    const recent = page.getByRole('region', { name: 'Recent readings', exact: true });
    const rows = recent.getByRole('listitem');
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText('110/70 mmHg');
    await expect(rows.last()).toContainText('114/70 mmHg');
    await expect(recent.getByRole('button')).toHaveCount(0);

    await recent.getByRole('link', { name: 'View all readings' }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('dashboard and history share one range and time zone', async ({ browser }) => {
  const account = await createBrowserAccount('dash-range');
  const context = await newIsolatedContext(browser, {
    viewport: DESKTOP,
    timeZone: 'Europe/Vienna',
  });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    await seed(account, [
      { occurredAt: utcDaysAgo(3, 8), systolic: 122, diastolic: 78, pulse: null },
      { occurredAt: utcDaysAgo(60, 8), systolic: 141, diastolic: 88, pulse: null },
    ]);
    await page.reload();
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
    const dashboardRange = await page.getByTestId('active-range').textContent();
    expect(dashboardRange).toContain('Europe/Vienna');

    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'History' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
    // Next keeps the previous route mounted but hidden (cacheComponents), so match the visible one.
    await expect(page.getByTestId('active-range').filter({ visible: true })).toHaveText(
      dashboardRange!.replace('Blood-pressure readings from', 'Every blood-pressure reading from'),
    );
    await expect(page.getByRole('listitem').filter({ hasText: '122/78 mmHg' })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: '141/88 mmHg' })).toHaveCount(0);

    // Widening the range on the history page also widens the dashboard.
    await choosePreset(page, 90);
    await expect(page.getByRole('listitem').filter({ hasText: '141/88 mmHg' })).toBeVisible();
    await nav.getByRole('link', { name: 'Dashboard' }).click();
    await openBloodPressure(page);
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('2');
    await page.getByRole('button', { name: /^Date range:/ }).click();
    await expect(
      page
        .getByRole('group', { name: 'Quick date ranges' })
        .getByRole('button', { name: 'Last 90 days' }),
    ).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await context.close();
  }
});

test('navigation and range changes fetch each resource once, for the current range only', async ({
  browser,
}) => {
  const account = await createBrowserAccount('dash-requests');
  const context = await newIsolatedContext(browser, {
    viewport: DESKTOP,
    timeZone: 'Europe/Vienna',
  });
  const page = await context.newPage();
  const requests: string[] = [];
  const pending = new Set<Request>();
  const isApi = (request: Request) => new URL(request.url()).pathname.startsWith('/api/v1/');
  page.on('request', (request) => {
    if (isApi(request)) {
      const url = new URL(request.url());
      pending.add(request);
      requests.push(`${request.method()} ${url.pathname}${url.search}`);
    }
  });
  page.on('response', (response) => pending.delete(response.request()));
  page.on('requestfailed', (request) => pending.delete(request));
  /** Waits for 500 ms without any API request, then returns and clears what was sent. */
  const settle = async (): Promise<string[]> => {
    const deadline = Date.now() + 10_000;
    for (let quiet = 0; quiet < 5;) {
      if (Date.now() > deadline) {
        throw new Error(
          `API requests did not settle: ${[...pending].map((request) => request.url()).join(', ')}`,
        );
      }
      const before = requests.length;
      await page.waitForTimeout(100);
      quiet = pending.size === 0 && requests.length === before ? quiet + 1 : 0;
    }
    return record(requests.splice(0));
  };
  let phase = 'sign-in';
  const observed: string[] = [];
  const record = (sent: string[]) => {
    observed.push(`${phase}:`, ...sent.map((request) => `  ${request}`));
    return sent;
  };
  const duplicates = (sent: readonly string[]) =>
    sent.filter((request, index) => sent.indexOf(request) !== index);
  const fromDates = (sent: readonly string[]) => [
    ...new Set(
      sent
        .map((request) => new URL(request.split(' ')[1]!, page.url()).searchParams.get('fromDate'))
        .filter(Boolean),
    ),
  ];
  const dashboardRequests = (sent: readonly string[]) =>
    sent.filter((request) => /^GET \/api\/v1\/trackers\/[^/]+\/dashboard\?/.test(request));
  const entryListRequests = (sent: readonly string[]) =>
    sent.filter((request) => request.startsWith('GET /api/v1/entries?'));
  const nav = page.getByRole('navigation', { name: 'Main' });

  try {
    await signIn(page, account);
    await seed(account, [
      { occurredAt: utcDaysAgo(3, 8), systolic: 122, diastolic: 78, pulse: 61 },
    ]);
    await settle();
    phase = 'dashboard: reload';
    await page.reload();
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
    await expect(
      page.getByRole('region', { name: 'Recent readings', exact: true }).getByRole('listitem'),
    ).toContainText('122/78');
    const initial = await settle();
    expect(duplicates(initial)).toEqual([]);
    expect(dashboardRequests(initial)).toHaveLength(1);
    expect(entryListRequests(initial)).toHaveLength(1);
    const [defaultFrom] = fromDates(initial);

    phase = 'dashboard to history';
    await nav.getByRole('link', { name: 'History' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: '122/78 mmHg' })).toBeVisible();
    const toHistory = await settle();
    // The hidden dashboard does not reload; the shared list is already current.
    expect(toHistory).toEqual([]);

    phase = 'history: last 90 days';
    await choosePreset(page, 90);
    const historyRange = await settle();
    expect(historyRange).toHaveLength(1);
    expect(entryListRequests(historyRange)).toHaveLength(1);
    const [widerFrom] = fromDates(historyRange);
    expect(widerFrom).not.toBe(defaultFrom);

    phase = 'history to dashboard';
    await nav.getByRole('link', { name: 'Dashboard' }).click();
    await openBloodPressure(page);
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
    const toDashboard = await settle();
    // The dashboard catches up once, for the range chosen while it was hidden.
    expect(dashboardRequests(toDashboard)).toHaveLength(1);
    expect(
      toDashboard.filter((request) => request.startsWith('GET /api/v1/dashboard/overview')),
    ).toHaveLength(1);
    expect(toDashboard).toHaveLength(2);
    expect(fromDates(toDashboard)).toEqual([widerFrom]);

    phase = 'dashboard: last 7 days';
    await choosePreset(page, 7);
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
    const dashboardRange = await settle();
    expect(dashboardRange).toHaveLength(2);
    expect(dashboardRequests(dashboardRange)).toHaveLength(1);
    expect(entryListRequests(dashboardRange)).toHaveLength(1);
    expect(fromDates(dashboardRange)).toHaveLength(1);
    expect(fromDates(dashboardRange)).not.toContain(widerFrom);
  } finally {
    // Kept in test-results for review: what each step actually requested.
    await writeFile(test.info().outputPath('api-requests.txt'), `${observed.join('\n')}\n`);
    await context.close();
  }
});

test('a failed load is reported as an error, never as an empty diary', async ({ browser }) => {
  const account = await createBrowserAccount('dash-error');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(page, account, [
      { occurredAt: utcDaysAgo(2, 8), systolic: 120, diastolic: 80, pulse: 60 },
    ]);
    await page.route('**/api/v1/trackers/*/dashboard?**', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
    );
    await choosePreset(page, 7);
    const alert = page.getByRole('alert').filter({ hasText: 'Dashboard unavailable' });
    await expect(alert).toContainText('The dashboard could not be loaded. Retry.');
    await expect(alert).toContainText('this does not mean your diary is empty');
    await expect(page.getByTestId('dashboard-reading-count')).toHaveCount(0);
    await expect(page.getByText('No blood-pressure readings in this range.')).toHaveCount(0);

    await page.unroute('**/api/v1/trackers/*/dashboard?**');
    await alert.getByRole('button', { name: 'Retry dashboard' }).click();
    await expect(page.getByTestId('dashboard-reading-count')).toHaveText('1');
    await expect(alert).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('a failed recent-readings load is an error with Retry, never an empty card', async ({
  browser,
}) => {
  const account = await createBrowserAccount('dash-recent-error');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(page, account, [
      { occurredAt: utcDaysAgo(2, 8), systolic: 120, diastolic: 80, pulse: 60 },
    ]);
    await page.route('**/api/v1/entries?**', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
    );
    await choosePreset(page, 7);
    const recent = page.getByRole('region', { name: 'Recent readings', exact: true });
    const error = recent.getByTestId('recent-readings-error');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText('Recent readings unavailable');
    await expect(error).toContainText('this does not mean your diary is empty');
    await expect(recent.getByText('Nothing recorded in this range yet.')).toHaveCount(0);

    await page.unroute('**/api/v1/entries?**');
    await error.getByRole('button', { name: 'Retry recent readings' }).click();
    await expect(error).toHaveCount(0);
    await expect(recent.getByRole('listitem').filter({ hasText: '120/80 mmHg' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('an expired session offers sign in on every dashboard error', async ({ browser }) => {
  const account = await createBrowserAccount('dash-expired');
  const context = await newIsolatedContext(browser, { viewport: DESKTOP, timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signInWith(page, account, [
      { occurredAt: utcDaysAgo(2, 8), systolic: 120, diastolic: 80, pulse: 60 },
    ]);
    await expireBrowserSessions(account.id);
    await choosePreset(page, 7);

    for (const testId of ['dashboard-error', 'recent-readings-error']) {
      const panel = page.getByTestId(testId);
      await expect(panel).toContainText('Session expired');
      await expect(panel).toContainText('this does not mean your diary is empty');
      await expect(panel.getByRole('link', { name: 'Open sign in in a new tab' })).toHaveAttribute(
        'href',
        '/login',
      );
    }
    await expect(page.getByTestId('dashboard-reading-count')).toHaveCount(0);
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
      test(`shell and dashboard pass axe (${viewport.name}, ${colorScheme})`, async ({
        browser,
      }) => {
        const account = await createBrowserAccount(`dash-axe-${viewport.name}-${colorScheme}`);
        const context = await newIsolatedContext(browser, {
          viewport: viewport.size,
          colorScheme,
          timeZone: 'UTC',
        });
        const page = await context.newPage();
        try {
          await signInWith(page, account, [
            { occurredAt: utcDaysAgo(3, 7), systolic: 118, diastolic: 76, pulse: 62 },
            { occurredAt: utcDaysAgo(2, 7), systolic: 124, diastolic: 80, pulse: null },
            { occurredAt: utcDaysAgo(1, 19), systolic: 129, diastolic: 83, pulse: 70 },
          ]);
          await expect(
            page.getByTestId('pulse-chart').locator('[data-value]').first(),
          ).toBeVisible();
          const scan = () =>
            new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
              .analyze();
          expect((await scan()).violations).toEqual([]);

          // The open date-range panel and the expanded data table are part of the shell too.
          await page.getByText(/^Accessible data table/).click();
          await page.getByRole('button', { name: /^Date range:/ }).click();
          await expect(page.getByRole('group', { name: 'Quick date ranges' })).toBeVisible();
          expect((await scan()).violations).toEqual([]);
        } finally {
          await context.close();
        }
      });
    }
  }
});
