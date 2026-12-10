import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import type { Request } from '@playwright/test';
import { TrackerListResponseSchema, TrackerDetailResponseSchema } from '@ownhealth/contracts';
import {
  formatLocalDateTime,
  formatDurationSeconds,
  formatExactDecimalMean,
} from '@ownhealth/domain';

import {
  createBrowserAccount,
  closeBrowserTestDb,
  expireBrowserSessions,
} from './support/accounts';
import { archiveTracker, seedTrackers } from './support/trackers';
import { openOverview, walkAggregationViews, showNumericDailyFixture } from './support/aggregation';
import {
  choosePreset,
  elementsBeyondViewport,
  finiteAnimationsFinished,
  newIsolatedContext,
  setRange,
  signIn,
} from './support/ui';
import { utcDaysAgo } from './support/seed';
import { scalarDataFor } from '../../src/components/dashboard/scalar-data';
import { trackerDisplayName } from '../../src/components/tracker-name';
import { englishFormatters, englishT } from '../support/english';
import { expect, test } from './support/fixtures';

test.afterAll(closeBrowserTestDb);

for (const kind of ['numeric', 'count', 'duration'] as const) {
  test(`${kind} chart points, tooltips, table rows and KPIs agree exactly`, async ({ browser }) => {
    const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
    const page = await context.newPage();
    try {
      await signIn(page, await createBrowserAccount(`chart-agreement-${kind}`));
      const trackers = await seedTrackers(page);
      const tracker = trackers.find((tracker) => tracker.kind === kind)!;
      const zeroOrNegative = await page.request.post(`/api/v1/trackers/${tracker.id}/entries`, {
        headers: { Origin: new URL(page.url()).origin },
        data: {
          mutationId: randomUUID(),
          entityId: randomUUID(),
          operation: 'create',
          baseVersion: null,
          payload: {
            data: {
              kind,
              schemaVersion: 1,
              values:
                kind === 'numeric'
                  ? { value: '-0.000001' }
                  : kind === 'count'
                    ? { count: 0 }
                    : { seconds: 0 },
            },
            measurementTime: {
              measuredAtLocal: formatLocalDateTime(utcDaysAgo(1, 8).toISOString(), 'UTC'),
              timeZone: 'UTC',
            },
            confirmUnusualValue: true,
          },
        },
      });
      expect(zeroOrNegative.status()).toBe(201);
      const response = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === `/api/v1/trackers/${tracker.id}/dashboard`,
      );
      await page.goto(`/trackers/${tracker.id}`);
      const detail = TrackerDetailResponseSchema.parse(await (await response).json());
      if (!('summary' in detail)) throw new Error('Expected scalar detail.');
      await expect(page.getByTestId('scalar-chart')).toBeVisible();
      await page.getByText('View data table', { exact: true }).click();
      const expected = scalarDataFor(detail, englishFormatters, englishT);
      const markers = page.getByTestId('scalar-chart').locator('[data-exact]');
      await expect(markers).toHaveCount(expected.filter((point) => point.observed).length);
      expect(
        await markers.evaluateAll((markers) =>
          markers.map((marker) => ({
            exact: marker.getAttribute('data-exact'),
            samples: Number(marker.getAttribute('data-samples')),
          })),
        ),
      ).toEqual(
        expected
          .filter((point) => point.observed)
          .map((point) => ({ exact: point.exact, samples: point.samples })),
      );
      const rows = page.getByRole('table').locator('tbody tr');
      await expect(rows).toHaveCount(expected.length);
      for (const [index, point] of expected.entries()) {
        await expect(rows.nth(index)).toHaveAttribute('data-exact', point.exact ?? '');
        await expect(rows.nth(index)).toHaveAttribute('data-samples', String(point.samples));
        await expect(rows.nth(index).locator('td').nth(1)).toContainText(point.text);
      }
      await expect(page.getByTestId('scalar-count')).toHaveText(String(detail.summary.count));
      if (detail.summary.kind === 'numeric') {
        await expect(page.getByTestId('scalar-value')).toHaveText(
          detail.summary.latest!.values.value,
        );
        await expect(page.getByTestId('scalar-mean')).toHaveText(
          formatExactDecimalMean(detail.summary.mean, tracker.displayPrecision ?? 1)!,
        );
        await expect(
          page.getByTestId('scalar-chart').locator('.recharts-reference-line'),
        ).toHaveCount(1);
      } else if ('total' in detail.summary) {
        await expect(page.getByTestId('scalar-value')).toHaveText(
          kind === 'duration' ? formatDurationSeconds(detail.summary.total) : detail.summary.total,
        );
        expect(
          expected.reduce((sum, point) => sum + BigInt(point.exact ?? '0'), 0n).toString(),
        ).toBe(detail.summary.total);
      }
      await expect(markers.first().locator('title')).toContainText(
        expected.find((point) => point.observed)!.text,
      );
      // Hover like a pointer, by position: Recharts re-renders the active mark in its own
      // layer, so an element-bound hover would chase the remounted node.
      const box = (await markers.first().boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.locator('.recharts-tooltip-wrapper')).toContainText(
        expected.find((point) => point.observed)!.text,
      );
      // The hovered mark is selected with a ring, not by colour alone.
      await expect(page.getByTestId('scalar-chart').getByTestId('selection-ring')).toHaveCount(1);
      if (kind === 'numeric') {
        const dailyResponse = page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === `/api/v1/trackers/${tracker.id}/dashboard`,
        );
        const restore = await showNumericDailyFixture(page, tracker);
        const daily = TrackerDetailResponseSchema.parse(await (await dailyResponse).json());
        if (!('summary' in daily)) throw new Error('Expected daily numeric detail.');
        const dailyData = scalarDataFor(daily, englishFormatters, englishT);
        await expect(rows).toHaveCount(dailyData.length);
        await expect(markers).toHaveCount(dailyData.filter((point) => point.observed).length);
        expect(
          await markers.evaluateAll((markers) =>
            markers.map((marker) => marker.getAttribute('data-exact')),
          ),
        ).toEqual(dailyData.filter((point) => point.observed).map((point) => point.exact));
        await expect(page.getByTestId('scalar-count')).toHaveText(String(daily.summary.count));
        await expect(
          page.getByTestId('scalar-chart').locator('.recharts-reference-line'),
        ).toHaveCount(1);
        for (const [index, point] of dailyData.entries()) {
          await expect(rows.nth(index)).toHaveAttribute('data-exact', point.exact ?? '');
        }
        await restore();
      }
    } finally {
      await context.close();
    }
  });
}

test('overview batches summaries and only the visible detail refetches after several visits', async ({
  browser,
}) => {
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  const sent: string[] = [];
  const pending = new Set<Request>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/')) {
      sent.push(url.pathname);
      pending.add(request);
    }
  });
  page.on('requestfinished', (request) => pending.delete(request));
  page.on('requestfailed', (request) => pending.delete(request));
  const settle = async () => {
    await expect.poll(() => pending.size).toBe(0);
    await page.waitForTimeout(150);
    return sent.splice(0);
  };
  try {
    await signIn(page, await createBrowserAccount('aggregation-requests'));
    const trackers = await seedTrackers(page);
    await page.goto('/');
    await expect(page.getByTestId('tracker-overview')).toBeVisible();
    await settle();
    await page.reload();
    await expect(page.getByTestId('tracker-overview')).toBeVisible();
    const overview = await settle();
    expect(overview.filter((url) => url === '/api/v1/dashboard/overview')).toHaveLength(1);
    expect(
      overview.filter((url) => url.includes('/dashboard') && url !== '/api/v1/dashboard/overview'),
    ).toEqual([]);
    expect(overview.filter((url) => url === '/api/v1/entries')).toEqual([]);
    for (const tracker of trackers) {
      await page.getByRole('link', { name: `View ${tracker.name}`, exact: true }).click();
      await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toBeVisible();
      await page.getByText('View data table', { exact: true }).filter({ visible: true }).click();
      await expect(page.getByRole('table').filter({ visible: true })).toContainText(
        tracker.kind === 'numeric' ? '12.345678' : tracker.kind === 'count' ? '4' : '2 h 15 min',
      );
      await settle();
      await openOverview(page);
      await settle();
    }
    const current = trackers[0]!;
    await page.getByRole('link', { name: `View ${current.name}`, exact: true }).click();
    await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toBeVisible();
    await settle();
    await choosePreset(page, 7);
    await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toBeVisible();
    expect(await settle()).toEqual([`/api/v1/trackers/${current.id}/dashboard`]);
    await openOverview(page);
    await settle();
    await choosePreset(page, 90);
    await expect(page.getByTestId('tracker-overview')).toBeVisible();
    expect(await settle()).toEqual(['/api/v1/dashboard/overview']);
  } finally {
    await context.close();
  }
});

test('scalar details and overview distinguish empty, error, loading and expired session', async ({
  browser,
}) => {
  const account = await createBrowserAccount('aggregation-states');
  const context = await newIsolatedContext(browser, { timeZone: 'UTC' });
  const page = await context.newPage();
  try {
    await signIn(page, account);
    const trackers = await seedTrackers(page);
    await page.goto('/');
    await expect(page.getByTestId('tracker-overview')).toBeVisible();
    const tracker = trackers[0]!;
    await page.getByRole('link', { name: `View ${tracker.name}`, exact: true }).click();
    await expect(page.getByTestId('tracker-detail')).toBeVisible();
    await setRange(page, '2020-01-01', '2020-01-02');
    await expect(page.getByTestId('detail-empty')).toBeVisible();
    const pattern = '**/api/v1/trackers/*/dashboard?**';
    await page.route(pattern, (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
    );
    await choosePreset(page, 7);
    await expect(page.getByTestId('tracker-view-error')).toContainText(
      'does not mean your diary is empty',
    );
    await expect(page.getByTestId('tracker-detail')).toHaveCount(0);
    await page.unroute(pattern);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let continued!: () => void;
    const completed = new Promise<void>((resolve) => {
      continued = resolve;
    });
    await page.route(pattern, async (route) => {
      await held;
      try {
        await route.continue();
      } finally {
        continued();
      }
    });
    const requested = page.waitForRequest(
      (request) => new URL(request.url()).pathname === `/api/v1/trackers/${tracker.id}/dashboard`,
    );
    await page.getByRole('button', { name: 'Retry diary' }).click();
    await requested;
    try {
      await expect(
        page.getByTestId('tracker-view-loading').filter({ visible: true }),
      ).toBeVisible();
    } finally {
      release();
      await completed;
    }
    await expect(page.getByTestId('tracker-detail')).toBeVisible();
    await page.unroute(pattern);
    await expireBrowserSessions(account.id);
    await choosePreset(page, 30);
    await expect(page.getByTestId('tracker-view-error')).toContainText('Session expired');
    await expect(page.getByRole('link', { name: 'Open sign in in a new tab' })).toBeVisible();
    const signInTab = await context.newPage();
    await signIn(signInTab, account);
    await signInTab.close();
    await openOverview(page);
    await expireBrowserSessions(account.id);
    await choosePreset(page, 90);
    await expect(page.getByTestId('tracker-view-error').filter({ visible: true })).toContainText(
      'Session expired',
    );
  } finally {
    await context.close();
  }
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 320, height: 720 },
]) {
  test(`aggregation views support reduced motion and forced colours at ${viewport.width}px`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await newIsolatedContext(browser, {
      viewport,
      timeZone: 'UTC',
      reducedMotion: 'reduce',
      forcedColors: 'active',
    });
    const page = await context.newPage();
    try {
      await signIn(page, await createBrowserAccount('aggregation-platform'));
      const trackers = await seedTrackers(page);
      await page.goto('/');
      await walkAggregationViews(page, trackers, async () => {
        await finiteAnimationsFinished(page);
        expect(await elementsBeyondViewport(page)).toEqual([]);
        expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
        const nav = page
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: 'Dashboard' });
        await expect(nav).toHaveAttribute('aria-current', 'page');
        await nav.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(nav).toBeFocused();
        const focus = await nav.evaluate((element) => {
          const style = getComputedStyle(element);
          const marker = element.matches('.bottom-nav-link')
            ? element.querySelector('svg')!
            : element;
          return {
            outline: style.outlineStyle,
            border: getComputedStyle(marker).borderStyle,
            decoration: style.textDecorationLine,
          };
        });
        expect(focus.outline).not.toBe('none');
        expect(focus.decoration).toContain('underline');
        expect(focus.border).not.toBe('none');
        const chart = page.getByTestId('scalar-chart').filter({ visible: true });
        if (await chart.count()) {
          const marker = chart.locator('[data-exact]').first();
          await expect(marker).toBeVisible();
          const drawing = await marker.evaluate((element) => {
            const shape = element.matches('path')
              ? element
              : element.querySelector('rect, circle')!;
            const style = getComputedStyle(shape);
            return { tag: shape.tagName, fill: style.fill, stroke: style.stroke };
          });
          expect(drawing.fill).not.toBe('none');
          if (
            await page
              .getByText('outlined bars, square at observed zero', { exact: false })
              .filter({ visible: true })
              .count()
          ) {
            expect(drawing.stroke).not.toBe('none');
            expect(drawing.fill).not.toBe(drawing.stroke);
          }
        }
      });
    } finally {
      await context.close();
    }
  });
}

test('captures production overview, each kind, empty and error states in both themes and sizes', async ({
  browser,
}) => {
  const label = process.env['OWNHEALTH_SCREENSHOTS'];
  test.skip(!label, 'Set OWNHEALTH_SCREENSHOTS to capture production screenshots.');
  test.setTimeout(240_000);
  const output = path.join(process.cwd(), 'screenshots', label ?? 'unused', 'aggregation');
  await mkdir(output, { recursive: true });
  for (const viewport of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    for (const theme of ['dark', 'light'] as const) {
      const context = await newIsolatedContext(browser, {
        viewport,
        colorScheme: theme,
        timeZone: 'UTC',
      });
      const page = await context.newPage();
      const shot = async (name: string) => {
        await finiteAnimationsFinished(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: path.join(output, `${name}-${viewport.name}-${theme}.png`),
          fullPage: true,
          animations: 'disabled',
        });
        if (viewport.name === 'phone') {
          await page.screenshot({
            path: path.join(output, `${name}-${viewport.name}-${theme}-viewport.png`),
            animations: 'disabled',
          });
        }
      };
      try {
        await signIn(page, await createBrowserAccount('aggregation-screens'));
        const trackers = await seedTrackers(page);
        await page.goto('/');
        await expect(page.getByTestId('tracker-overview')).toBeVisible();
        await shot('overview');
        const directory = TrackerListResponseSchema.parse(
          await (await page.request.get('/api/v1/trackers')).json(),
        ).trackers;
        const bpTracker = directory.find((tracker) => tracker.kind === 'blood_pressure')!;
        const bpEntry = await page.request.post(`/api/v1/trackers/${bpTracker.id}/entries`, {
          headers: { Origin: new URL(page.url()).origin },
          data: {
            mutationId: randomUUID(),
            entityId: randomUUID(),
            operation: 'create',
            baseVersion: null,
            payload: {
              data: {
                kind: 'blood_pressure',
                schemaVersion: 1,
                values: { systolicMmhg: 120, diastolicMmhg: 80, pulseBpm: 60 },
              },
              measurementTime: {
                measuredAtLocal: formatLocalDateTime(utcDaysAgo(1, 8).toISOString(), 'UTC'),
                timeZone: 'UTC',
              },
            },
          },
        });
        expect(bpEntry.status()).toBe(201);
        await page.reload();
        await expect(page.getByTestId('tracker-overview')).toBeVisible();
        await shot('overview');
        for (const tracker of directory) {
          await page
            .getByRole('link', {
              name: `View ${trackerDisplayName(tracker, englishT)}`,
              exact: true,
            })
            .click();
          const bp = tracker.kind === 'blood_pressure';
          await expect(
            page
              .getByTestId(bp ? 'dashboard-reading-count' : 'tracker-detail')
              .filter({ visible: true }),
          ).toBeVisible();
          if (!bp)
            await page
              .getByText('View data table', { exact: true })
              .filter({ visible: true })
              .click();
          await shot(`${tracker.kind}-detail`);
          if (tracker.kind === 'numeric') {
            const restore = await showNumericDailyFixture(page, tracker);
            await shot('numeric-daily-means');
            await restore();
          }
          await setRange(page, '2020-01-01', '2020-01-02');
          await expect(
            page
              .getByTestId(bp ? 'dashboard-reading-count' : 'detail-empty')
              .filter({ visible: true }),
          ).toBeVisible();
          await shot(`${tracker.kind}-empty`);
          const pattern = '**/api/v1/trackers/*/dashboard?**';
          await page.route(pattern, (route) =>
            route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
          );
          await choosePreset(page, 7);
          await expect(
            page
              .getByTestId(bp ? 'dashboard-error' : 'tracker-view-error')
              .filter({ visible: true }),
          ).toBeVisible();
          await shot(`${tracker.kind}-error`);
          await page.unroute(pattern);
          await openOverview(page);
          await choosePreset(page, 30);
          await expect(page.getByTestId('tracker-overview')).toBeVisible();
        }
        await page.route('**/api/v1/dashboard/overview?**', (route) =>
          route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
        );
        await choosePreset(page, 7);
        await expect(
          page.getByTestId('tracker-view-error').filter({ visible: true }),
        ).toBeVisible();
        await shot('overview-error');
        await page.unroute('**/api/v1/dashboard/overview?**');
        for (const tracker of directory) await archiveTracker(page, tracker);
        await page.reload();
        await expect(page.getByTestId('overview-empty')).toBeVisible();
        await shot('overview-empty');
        expect(trackers).toHaveLength(3);
      } finally {
        await context.close();
      }
    }
  }
});
