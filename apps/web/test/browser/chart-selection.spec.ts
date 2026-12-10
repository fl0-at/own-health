import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { formatLocalDateTime } from '@ownhealth/domain';
import type { Locator, Page } from '@playwright/test';

import { closeBrowserTestDb, createBrowserAccount } from './support/accounts';
import { seed, utcDaysAgo } from './support/seed';
import { seedTrackers } from './support/trackers';
import { finiteAnimationsFinished, newIsolatedContext, signIn } from './support/ui';
import { expect, test } from './support/fixtures';

/**
 * One rule for every chart: data marks use `dataInk`, the selected mark is full accent
 * plus a ring, and mean lines stay neutral. Each chart type is selected from the
 * keyboard in both themes; with OWNHEALTH_SCREENSHOTS set, each selected card is
 * captured.
 */

const label = process.env['OWNHEALTH_SCREENSHOTS'];
const DESKTOP = { width: 1440, height: 900 } as const;

test.afterAll(closeBrowserTestDb);

/** The computed colour of a token, as `getComputedStyle` reports fills and strokes. */
function token(page: Page, name: string): Promise<string> {
  return page.evaluate((variable) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${variable})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, name);
}

function paint(element: Locator): Promise<{ fill: string; stroke: string }> {
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    return { fill: style.fill, stroke: style.stroke };
  });
}

/** Every fill and stroke a chart paints, without the transparent ones. */
function paintedColors(chart: Locator): Promise<string[]> {
  return chart.evaluate((root) => {
    const colors = new Set<string>();
    for (const node of root.querySelectorAll('svg *')) {
      if (!(node instanceof SVGGraphicsElement) || node.closest('defs, clipPath')) continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      const style = getComputedStyle(node);
      for (const color of [style.fill, style.stroke]) {
        if (color !== 'none' && color !== 'rgba(0, 0, 0, 0)') colors.add(color);
      }
    }
    return [...colors];
  });
}

/** Moves a Recharts keyboard selection right until a mark carries the ring. */
async function selectFromKeyboard(page: Page, chart: Locator): Promise<void> {
  await chart.locator('svg.recharts-surface').first().focus();
  const ring = chart.getByTestId('selection-ring');
  for (let step = 0; step < 40 && (await ring.count()) === 0; step += 1) {
    await page.keyboard.press('ArrowRight');
  }
  await expect(ring).toHaveCount(1);
}

async function addEntries(
  page: Page,
  trackerId: string,
  kind: 'numeric' | 'count' | 'duration',
  entries: readonly { readonly daysAgo: number; readonly values: Record<string, unknown> }[],
): Promise<void> {
  const headers = { Origin: new URL(page.url()).origin };
  for (const { daysAgo, values } of entries) {
    const response = await page.request.post(`/api/v1/trackers/${trackerId}/entries`, {
      headers,
      data: {
        mutationId: randomUUID(),
        entityId: randomUUID(),
        operation: 'create',
        baseVersion: null,
        payload: {
          data: { kind, schemaVersion: 1, values },
          measurementTime: {
            measuredAtLocal: formatLocalDateTime(utcDaysAgo(daysAgo, 9).toISOString(), 'UTC'),
            timeZone: 'UTC',
          },
          note: null,
          confirmUnusualValue: true,
        },
      },
    });
    expect(response.status()).toBe(201);
  }
}

for (const colorScheme of ['dark', 'light'] as const) {
  test(`every chart marks data in dataInk and the selected mark in accent with a ring (${colorScheme})`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const output = path.join(process.cwd(), 'screenshots', label ?? 'unused', 'chart-selection');
    if (label) await mkdir(output, { recursive: true });
    const context = await newIsolatedContext(browser, {
      viewport: DESKTOP,
      colorScheme,
      timeZone: 'UTC',
    });
    const page = await context.newPage();
    const shot = async (card: Locator, name: string) => {
      if (!label) return;
      await finiteAnimationsFinished(page);
      await page.evaluate(() => document.fonts.ready);
      await card.screenshot({
        path: path.join(output, `${name}-${colorScheme}.png`),
        animations: 'disabled',
      });
    };
    try {
      const account = await createBrowserAccount(`chart-selection-${colorScheme}`);
      await signIn(page, account);
      await seed(account, [
        { occurredAt: utcDaysAgo(6, 7), systolic: 124, diastolic: 82, pulse: 66 },
        { occurredAt: utcDaysAgo(4, 7), systolic: 118, diastolic: 77, pulse: 61 },
        { occurredAt: utcDaysAgo(3, 19), systolic: 131, diastolic: 85, pulse: 72 },
        { occurredAt: utcDaysAgo(2, 7), systolic: 84, diastolic: 88, pulse: 58 },
        { occurredAt: utcDaysAgo(1, 7), systolic: 121, diastolic: 79, pulse: 64 },
      ]);
      const trackers = await seedTrackers(page);
      const byKind = (kind: string) => trackers.find((tracker) => tracker.kind === kind)!;
      await addEntries(page, byKind('numeric').id, 'numeric', [
        { daysAgo: 6, values: { value: '4.2' } },
        { daysAgo: 4, values: { value: '6.8' } },
        { daysAgo: 1, values: { value: '5.1' } },
      ]);
      await addEntries(page, byKind('count').id, 'count', [
        { daysAgo: 6, values: { count: 2 } },
        { daysAgo: 4, values: { count: 0 } },
        { daysAgo: 1, values: { count: 5 } },
      ]);
      await addEntries(page, byKind('duration').id, 'duration', [
        { daysAgo: 5, values: { seconds: 1800 } },
        { daysAgo: 1, values: { seconds: 3600 } },
      ]);
      await page.reload();

      const dataInk = await token(page, '--color-data-ink');
      const accent = await token(page, '--color-accent');
      const meanLine = await token(page, '--color-mean-line');
      const forbidden = [await token(page, '--color-danger'), await token(page, '--color-success')];
      expect(new Set([dataInk, accent, meanLine]).size).toBe(3);

      // Dashboard: KPI sparklines draw marks in dataInk and mean lines neutral.
      await expect(page.getByTestId('dashboard-reading-count')).toHaveText('5');
      const sparkFills = await page.locator('main').evaluate((root) =>
        [...root.querySelectorAll('svg[preserveAspectRatio="none"] *')].map((node) => {
          const style = getComputedStyle(node);
          return {
            tag: node.tagName,
            cls: node.getAttribute('class') ?? '',
            fill: style.fill,
            stroke: style.stroke,
          };
        }),
      );
      const sparkBars = sparkFills.filter((node) => node.tag === 'rect' && /bar/.test(node.cls));
      expect(sparkBars.length).toBeGreaterThan(0);
      expect(sparkBars.every((node) => node.fill === dataInk)).toBe(true);
      const sparkMeans = sparkFills.filter((node) => node.tag === 'line');
      expect(sparkMeans.length).toBeGreaterThan(0);
      expect(sparkMeans.every((node) => node.stroke === meanLine)).toBe(true);
      const sparkMarkers = sparkFills.filter((node) => node.tag === 'path');
      expect(sparkMarkers.length).toBeGreaterThan(0);
      expect(sparkMarkers.every((node) => node.stroke === dataInk)).toBe(true);

      // Blood pressure: bars in dataInk; the keyboard selection is full accent with a ring.
      const pressureCard = page.getByRole('region', { name: 'Blood pressure', exact: true });
      const pressure = pressureCard.getByRole('group', { name: /^Systolic and diastolic/ });
      const bars = pressure.getByTestId('pressure-bar');
      expect((await paint(bars.first())).fill).toBe(dataInk);
      const pressureLegend = pressureCard.getByRole('list', { name: 'Chart legend' });
      expect((await paint(pressureLegend.locator('svg rect').first())).fill).toBe(dataInk);
      await pressure.focus();
      await page.keyboard.press('Home');
      const chosenBar = pressure.locator('[data-testid="pressure-bar"][data-selected="true"]');
      await expect(chosenBar).toHaveCount(1);
      expect((await paint(chosenBar)).fill).toBe(accent);
      expect((await paint(pressure.getByTestId('selection-ring'))).stroke).toBe(accent);
      expect((await paint(bars.nth(1))).fill).toBe(dataInk);
      expect((await paint(pressure.getByTestId('mean-systolic'))).stroke).toBe(meanLine);
      for (const color of await paintedColors(pressure)) expect(forbidden).not.toContain(color);
      await shot(pressureCard, 'bp-bars-selected');
      await page.keyboard.press('Escape');

      // Pulse (Recharts): diamonds and their legend swatch in dataInk, the mean line and
      // its swatch neutral; the keyboard selection is full accent with a ring.
      const pulseCard = page.getByRole('region', { name: 'Pulse', exact: true });
      const pulse = pulseCard.getByRole('img', { name: /Pulse readings/ });
      const diamonds = pulse.locator('.recharts-scatter-symbol path');
      expect((await paint(diamonds.first())).fill).toBe(dataInk);
      expect((await paint(pulse.locator('.recharts-reference-line line'))).stroke).toBe(meanLine);
      const swatches = pulseCard.getByRole('list', { name: 'Chart legend' }).locator('svg');
      expect((await paint(swatches.nth(0).locator('path'))).fill).toBe(dataInk);
      expect((await paint(swatches.nth(1).locator('line'))).stroke).toBe(meanLine);
      await selectFromKeyboard(page, pulse);
      const chosenPulse = pulse.getByTestId('selected-mark');
      expect((await paint(chosenPulse.locator('path'))).fill).toBe(accent);
      expect((await paint(pulse.getByTestId('selection-ring'))).stroke).toBe(accent);
      for (const color of await paintedColors(pulse)) expect(forbidden).not.toContain(color);
      await shot(pulseCard, 'pulse-points-selected');

      // Tracker pages (Recharts): numeric (weight-style) points, count bars, duration
      // bars. Unselected marks in dataInk, the selected one in accent with a ring.
      for (const kind of ['numeric', 'count', 'duration'] as const) {
        await page.goto(`/trackers/${byKind(kind).id}`);
        const chart = page.getByTestId('scalar-chart').filter({ visible: true });
        await expect(chart).toBeVisible();
        // The innermost section holding the chart is its card.
        const card = page.locator('section', { has: chart }).filter({ visible: true }).last();
        const marks = chart.locator('[data-exact]');
        await expect(marks.first()).toBeVisible();
        const plain =
          kind === 'numeric'
            ? marks.first()
            : chart.locator('[data-observed="true"] rect[class*="bar"]').first();
        const plainPaint = await paint(plain);
        expect(kind === 'duration' ? plainPaint.stroke : plainPaint.fill).toBe(dataInk);
        if (kind === 'numeric') {
          expect((await paint(chart.locator('.recharts-reference-line line'))).stroke).toBe(
            meanLine,
          );
        }
        await selectFromKeyboard(page, chart);
        const chosen = chart.getByTestId('selected-mark');
        await expect(chosen).toHaveCount(1);
        const shape = chosen
          .locator('path, rect:not([data-testid]), circle:not([data-testid])')
          .first();
        const chosenPaint = await paint(shape);
        if (kind === 'numeric') expect(chosenPaint.fill).toBe(accent);
        else expect([chosenPaint.fill, chosenPaint.stroke]).toContain(accent);
        expect((await paint(chart.getByTestId('selection-ring'))).stroke).toBe(accent);
        for (const color of await paintedColors(chart)) expect(forbidden).not.toContain(color);
        await shot(card, `${kind}-${kind === 'numeric' ? 'points' : 'bars'}-selected`);
      }
    } finally {
      await context.close();
    }
  });
}
