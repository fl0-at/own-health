import { describe, expect, it } from 'vitest';
import { TrackerDetailResponseSchema } from '@ownhealth/contracts';
import { aggregateTrackerRange, aggregateTrackerDays, fillTrackerDays } from '@ownhealth/domain';

import { englishFormatters, englishT } from '../../../test/support/english';
import {
  axisTickFormatter,
  scalarDataFor as project,
  scalarTooltip as tooltip,
  scalarAxis,
  totalsDataFor,
  type ScalarDatum,
  type ScalarDetail,
} from './scalar-data';

const scalarDataFor = (detail: ScalarDetail, weightUnit?: 'kg' | 'lb') =>
  project(detail, englishFormatters, englishT, weightUnit);
const scalarTooltip = (point: ScalarDatum, unit: string) =>
  tooltip(
    point,
    unit === 'seconds' ? { kind: 'seconds', text: 'seconds' } : { kind: 'unit', text: unit },
    englishT,
  );

const query = { fromDate: '2026-10-24', throughDate: '2026-10-26', timeZone: 'Europe/Vienna' };

function fixture(kind: 'numeric' | 'count' | 'duration', dailyNumeric = false) {
  const observations = (kind === 'numeric' ? ['-0.000001', '0.25'] : [0, 7]).map(
    (value, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      occurredAt: index ? '2026-10-25T01:30:00.000Z' : '2026-10-24T12:00:00.000Z',
      data:
        kind === 'numeric'
          ? { kind, schemaVersion: 1 as const, values: { value: String(value) } }
          : kind === 'count'
            ? { kind, schemaVersion: 1 as const, values: { count: Number(value) } }
            : { kind, schemaVersion: 1 as const, values: { seconds: Number(value) } },
    }),
  );
  const aggregation = aggregateTrackerRange(kind, observations, query);
  const parsed = TrackerDetailResponseSchema.parse({
    ...query,
    tracker: {
      id: '00000000-0000-4000-8000-000000000010',
      kind,
      name: `Synthetic ${kind}`,
      unit: kind === 'duration' ? 's' : 'units',
      displayPrecision: 6,
      inputMin: null,
      inputMax: null,
      builtinKey: null,
      configSchemaVersion: 1,
      version: 1,
      archivedAt: null,
    },
    summary: aggregation.summary,
    chart: dailyNumeric
      ? {
          mode: 'daily',
          points: fillTrackerDays(
            query.fromDate,
            query.throughDate,
            aggregateTrackerDays(kind, observations, query.timeZone),
          ),
        }
      : aggregation.chart,
  });
  if (!('summary' in parsed)) throw new Error('Expected scalar fixture.');
  return parsed;
}

describe('scalar response projections', () => {
  for (const kind of ['numeric', 'count', 'duration'] as const) {
    it(`${kind} keeps exact plotted/tooltip/table values and KPI inputs from one response`, () => {
      const detail = fixture(kind);
      const data = scalarDataFor(detail);
      expect(data.filter((point) => point.observed).map((point) => point.exact)).toEqual(
        kind === 'numeric' ? ['-0.000001', '0.25'] : ['0', '7'],
      );
      expect(data.reduce((sum, point) => sum + point.samples, 0)).toBe(detail.summary.count);
      if (detail.summary.kind === 'numeric') {
        expect(detail.summary.mean).toEqual({ sum: '0.249999', sampleCount: 2 });
        expect(data.at(-1)?.exact).toBe(detail.summary.latest?.values.value);
      } else if ('total' in detail.summary) {
        expect(data.reduce((sum, point) => sum + BigInt(point.exact ?? '0'), 0n).toString()).toBe(
          detail.summary.total,
        );
      }
      for (const point of data.filter((point) => point.observed)) {
        expect(scalarTooltip(point, kind === 'duration' ? 'seconds' : 'units')).toContain(
          point.text,
        );
      }
    });
  }
  for (const kind of ['count', 'duration'] as const) {
    it(`${kind} distinguishes missing gaps, explicit zero placeholders and observed zero`, () => {
      const data = scalarDataFor(fixture(kind));
      const gaps = totalsDataFor(data, 'gap');
      const zeroes = totalsDataFor(data, 'zero');
      expect(gaps.map((point) => point.value)).toEqual([0, 7, null]);
      expect(zeroes.map((point) => point.value)).toEqual([0, 7, 0]);
      expect(zeroes.map((point) => point.observed)).toEqual([true, true, false]);
      expect(scalarTooltip(zeroes[2]!, 'units')).toContain('No entries; 0 samples');
      expect(scalarTooltip(zeroes[0]!, kind === 'duration' ? 'seconds' : 'units')).toContain(
        kind === 'duration' ? '0 h 0 min; 1 sample; exact 0 seconds' : '0 units; 1 sample',
      );
    });
  }
  it('daily numeric means retain exact rational inputs and local DST day starts', () => {
    const detail = fixture('numeric', true);
    const data = scalarDataFor(detail);
    expect(data.map((point) => point.exact)).toEqual(['-0.000001 / 1', '0.25 / 1', null]);
    expect(data[1]!.x).toBe(Date.parse('2026-10-24T22:00:00.000Z'));
    expect(data[2]!.x - data[1]!.x).toBe(25 * 3600000);
  });
  it('converts only built-in weight points and rational daily means, keeping stored kg', () => {
    const custom = fixture('numeric');
    custom.tracker.unit = 'kg';
    expect(scalarDataFor(custom, 'lb')).toEqual(scalarDataFor(custom, 'kg'));
    const weight = fixture('numeric', true);
    weight.tracker.unit = 'kg';
    weight.tracker.builtinKey = 'weight';
    const data = scalarDataFor(weight, 'lb');
    expect(data.map((point) => point.text)).toEqual(['0.0', '0.6', 'No entries']);
    expect(data.map((point) => point.exact)).toEqual(['-0.000001 / 1', '0.25 / 1', null]);
    expect(scalarTooltip(data[1]!, 'lb')).toContain('0.6 lb; 1 sample; stored kg 0.25 / 1');
    const customPounds = fixture('numeric', true);
    customPounds.tracker.unit = 'lb';
    const customData = scalarDataFor(customPounds, 'lb');
    expect(scalarTooltip(customData[1]!, 'lb')).toContain('exact 0.25 / 1');
    expect(scalarTooltip(customData[1]!, 'lb')).not.toContain('stored kg');
  });
  it('supports negative, tiny, large, identical and empty coordinate ranges without clamping', () => {
    for (const values of [[-5, -1], [-0.000001, 0.000001], [999999999999], [3, 3], []]) {
      const { domain, ticks } = scalarAxis(values);
      expect(domain[1]).toBeGreaterThan(domain[0]);
      expect(ticks[0]).toBe(domain[0]);
      expect(ticks.at(-1)).toBe(domain[1]);
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.length).toBeLessThanOrEqual(8);
      for (const value of values) {
        expect(domain[0]).toBeLessThan(value);
        expect(domain[1]).toBeGreaterThan(value);
      }
    }
  });
  it.each([
    // values, totals, ticks, decimals
    [[0, 7], true, [0, 2, 4, 6, 8], 0],
    [[0], true, [0, 0.2, 0.4, 0.6, 0.8, 1], 1],
    [[1800, 3600], true, [0, 1000, 2000, 3000, 4000], 0],
    [[70.2, 71.5], false, [70, 70.5, 71, 71.5, 72], 1],
    [[4.2, 6.8, 5.1], false, [3, 4, 5, 6, 7, 8], 0],
    [[150, 210], false, [140, 160, 180, 200, 220], 0],
    [[0.1, 0.35], false, [0, 0.1, 0.2, 0.3, 0.4], 1],
    [[10, 60], false, [0, 20, 40, 60, 80], 0],
    [[0, 11], true, [0, 2.5, 5, 7.5, 10, 12.5], 1],
    [[0, 110], true, [0, 25, 50, 75, 100, 125], 0],
  ] as const)('rounds %j (totals %s) to round ticks', (values, totals, ticks, decimals) => {
    const axis = scalarAxis(values, totals);
    expect(axis.ticks).toEqual(ticks);
    expect(axis.decimals).toBe(decimals);
  });
  it.each([
    // values, totals, English labels
    [[10_550, 10_850], false, ['10.5K', '10.6K', '10.7K', '10.8K', '10.9K']],
    [[10_200, 11_800], false, ['10K', '10.5K', '11K', '11.5K', '12K']],
    [[0, 12_000], true, ['0', '2.5K', '5K', '7.5K', '10K', '12.5K']],
    [[1800, 3600], true, ['0', '1,000', '2,000', '3,000', '4,000']],
    [[0, 11], true, ['0.0', '2.5', '5.0', '7.5', '10.0', '12.5']],
  ] as const)('labels %j (totals %s) exactly', (values, totals, labels) => {
    const axis = scalarAxis(values, totals);
    expect(axis.ticks.map(axisTickFormatter(axis, 'en'))).toEqual(labels);
  });
  it('gives every tick of an axis its own label in every locale', () => {
    const ranges = [
      [10_500, 10_900],
      [10_200, 11_800],
      [0, 12_000],
      [8_000, 31_000],
      [99_000, 101_000],
      [1_234_000, 1_236_000],
      [10_000.1, 10_000.3],
      [-15_000, 15_000],
      [999_999_999_999],
      [0.1, 0.35],
      [70.2, 71.5],
    ];
    for (const locale of ['en', 'de', 'en-XA']) {
      for (const values of ranges) {
        for (const totals of [false, true]) {
          const axis = scalarAxis(values, totals);
          const labels = axis.ticks.map(axisTickFormatter(axis, locale));
          expect(new Set(labels).size, `${locale} ${JSON.stringify(values)}`).toBe(labels.length);
        }
      }
    }
  });
});
