import { expect, type Page } from '@playwright/test';
import {
  TrackerListResponseSchema,
  TrackerDetailResponseSchema,
  type GenericTracker,
} from '@ownhealth/contracts';
import { fillTrackerDays, aggregateTrackerDays } from '@ownhealth/domain';

import { trackerDisplayName } from '../../../src/components/tracker-name';
import { english, type UiLanguage } from './i18n';
import { choosePreset, setRange } from './ui';

export async function openOverview(page: Page, language: UiLanguage = english) {
  await page
    .getByRole('navigation', { name: language.text('nav.main') })
    .getByRole('link', { name: language.text('nav.dashboard'), exact: true })
    .click();
  await expect(page.getByTestId('tracker-overview')).toBeVisible();
}

export async function showNumericDailyFixture(
  page: Page,
  tracker: GenericTracker,
  language: UiLanguage = english,
) {
  const pattern = `**/api/v1/trackers/${tracker.id}/dashboard?**`;
  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    const detail = TrackerDetailResponseSchema.parse(await response.json());
    if (!('summary' in detail) || detail.chart.mode !== 'raw' || detail.summary.kind !== 'numeric')
      throw new Error('Expected numeric fixture.');
    await route.fulfill({
      response,
      json: {
        ...detail,
        chart: {
          mode: 'daily',
          points: fillTrackerDays(
            detail.fromDate,
            detail.throughDate,
            aggregateTrackerDays('numeric', detail.chart.points, detail.timeZone),
          ),
        },
      },
    });
  });
  await choosePreset(page, 7, language);
  await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toContainText(
    language.text('chart.scalar.statusDaily'),
  );
  await page
    .getByText(language.text('trackerViews.table.summary'), { exact: true })
    .filter({ visible: true })
    .click();
  return async () => {
    await page.unroute(pattern);
    await choosePreset(page, 30, language);
  };
}

export async function walkAggregationViews(
  page: Page,
  trackers: readonly GenericTracker[],
  visit: (state: string) => Promise<void>,
  language: UiLanguage = english,
) {
  const retryDiary = page.getByRole('button', { name: language.text('trackerViews.retry') });
  const sessionExpired = language.text('common.sessionExpired');
  await openOverview(page, language);
  await choosePreset(page, 30, language);
  await expect(page.getByTestId('tracker-overview')).toBeVisible();
  await visit('tracker overview');
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let continued!: () => void;
  const completed = new Promise<void>((resolve) => {
    continued = resolve;
  });
  await page.route('**/api/v1/dashboard/overview?**', async (route) => {
    await held;
    try {
      await route.continue();
    } finally {
      continued();
    }
  });
  const requested = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/api/v1/dashboard/overview',
  );
  try {
    await choosePreset(page, 7, language);
    await requested;
    await expect(page.getByTestId('tracker-view-loading').filter({ visible: true })).toBeVisible();
    await visit('overview loading');
  } finally {
    release();
    await completed;
    await page.unroute('**/api/v1/dashboard/overview?**');
  }
  await expect(page.getByTestId('tracker-overview')).toBeVisible();
  await choosePreset(page, 30, language);
  const directory = TrackerListResponseSchema.parse(
    await (await page.request.get('/api/v1/trackers')).json(),
  );
  const bp = directory.trackers.find((tracker) => tracker.builtinKey === 'blood_pressure');
  for (const tracker of [...(bp ? [bp] : []), ...trackers]) {
    await page
      .getByRole('link', {
        name: language.text('trackerViews.overview.view', {
          name: trackerDisplayName(tracker, (key) => language.text(key)),
        }),
        exact: true,
      })
      .click();
    if (tracker.kind === 'blood_pressure')
      await expect(page.getByTestId('dashboard-reading-count')).toBeVisible();
    else {
      await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toBeVisible();
      await page
        .getByText(language.text('trackerViews.table.summary'), { exact: true })
        .filter({ visible: true })
        .click();
    }
    await visit(`${tracker.kind} detail`);
    if (tracker.kind === 'numeric') {
      const restore = await showNumericDailyFixture(page, tracker, language);
      await visit('numeric daily means');
      await restore();
    }
    if (tracker.kind !== 'blood_pressure') {
      await setRange(page, '2020-01-01', '2020-01-02', language);
      await expect(page.getByTestId('detail-empty').filter({ visible: true })).toBeVisible();
      await visit(`${tracker.kind} detail empty`);
      await choosePreset(page, 30, language);
      const route = '**/api/v1/trackers/*/dashboard?**';
      await page.route(route, (r) =>
        r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
      );
      await choosePreset(page, 7, language);
      await expect(page.getByTestId('tracker-view-error').filter({ visible: true })).toBeVisible();
      await visit(`${tracker.kind} detail error`);
      await page.unroute(route);
      await retryDiary.click();
      await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toBeVisible();
      await page.route(route, (r) =>
        r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
      );
      await choosePreset(page, 90, language);
      await expect(page.getByTestId('tracker-view-error').filter({ visible: true })).toContainText(
        sessionExpired,
      );
      await visit(`${tracker.kind} detail expired session`);
      await page.unroute(route);
      await retryDiary.click();
      await expect(page.getByTestId('tracker-detail').filter({ visible: true })).toBeVisible();
      await choosePreset(page, 30, language);
    }
    await openOverview(page, language);
  }
  await page.route('**/api/v1/dashboard/overview?**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
  );
  await choosePreset(page, 7, language);
  await expect(page.getByTestId('tracker-view-error').filter({ visible: true })).toBeVisible();
  await visit('overview error');
  await page.unroute('**/api/v1/dashboard/overview?**');
  await retryDiary.click();
  await expect(page.getByTestId('tracker-overview')).toBeVisible();
  await page.route('**/api/v1/dashboard/overview?**', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
  );
  await choosePreset(page, 90, language);
  await expect(page.getByTestId('tracker-view-error').filter({ visible: true })).toContainText(
    sessionExpired,
  );
  await visit('overview expired session');
  await page.unroute('**/api/v1/dashboard/overview?**');
  await retryDiary.click();
  await expect(page.getByTestId('tracker-overview')).toBeVisible();
  await choosePreset(page, 30, language);
}
