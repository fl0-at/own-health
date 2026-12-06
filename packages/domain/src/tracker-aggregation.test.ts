import { describe, expect, it } from 'vitest';

import { TRACKER_VALUE_FIXTURES } from './fixtures';
import {
  aggregateTrackerDays,
  aggregateTrackerValues,
  aggregateTrackerRange,
  formatExactDecimalMean,
  formatDurationSeconds,
} from './tracker-aggregation';
import { isTrackerValues } from './tracker-values';

describe('tracker value validation', () => {
  it('accepts each normalized synthetic value shape', () => {
    for (const values of Object.values(TRACKER_VALUE_FIXTURES).flat()) {
      expect(isTrackerValues(values)).toBe(true);
    }
  });

  it.each([
    { kind: 'numeric', schemaVersion: 1, values: { value: '1.0' } },
    { kind: 'numeric', schemaVersion: 1, values: { value: 'NaN' } },
    { kind: 'count', schemaVersion: 1, values: { count: -1 } },
    { kind: 'duration', schemaVersion: 1, values: { seconds: 0.1 } },
    { kind: 'blood_pressure', schemaVersion: 1, values: { systolicMmhg: 120 } },
    { kind: 'count', schemaVersion: 2, values: { count: 1 } },
    { kind: 'count', schemaVersion: 1, values: { count: 1, other: 2 } },
  ])('rejects invalid shape %o', (value) => {
    expect(isTrackerValues(value)).toBe(false);
  });
});

describe('exact tracker aggregation', () => {
  it('uses 23-hour and 25-hour inclusive local days rather than fixed UTC days', () => {
    for (const [date, start, beforeEnd, end] of [
      ['2026-03-29', '2026-03-28T23:00:00Z', '2026-03-29T21:59:59Z', '2026-03-29T22:00:00Z'],
      ['2026-10-25', '2026-10-24T22:00:00Z', '2026-10-25T22:59:59Z', '2026-10-25T23:00:00Z'],
    ] as const) {
      const result = aggregateTrackerRange(
        'duration',
        [start, beforeEnd, end].map((occurredAt, index) => ({
          id: String(index),
          occurredAt,
          data: TRACKER_VALUE_FIXTURES.duration[0],
        })),
        { fromDate: date, throughDate: date, timeZone: 'Europe/Vienna' },
      );
      expect(result.summary).toMatchObject({ count: 2, total: '4294967294' });
    }
    expect(() =>
      aggregateTrackerRange(
        'count',
        [{ id: 'a', occurredAt: 'invalid', data: TRACKER_VALUE_FIXTURES.count[0] }],
        { fromDate: '2026-03-29', throughDate: '2026-03-29', timeZone: 'UTC' },
      ),
    ).toThrow(TypeError);
  });
  it('selects local DST boundaries, ties, observed zero and missing days', () => {
    for (const date of ['2026-03-29', '2026-10-25']) {
      const result = aggregateTrackerRange(
        'count',
        [
          { id: 'b', occurredAt: `${date}T01:30:00Z`, data: TRACKER_VALUE_FIXTURES.count[0] },
          { id: 'a', occurredAt: `${date}T00:30:00Z`, data: TRACKER_VALUE_FIXTURES.count[0] },
        ],
        {
          fromDate: date,
          throughDate: date.slice(0, -2) + (date.endsWith('29') ? '30' : '26'),
          timeZone: 'Europe/Vienna',
        },
      );
      expect(result.chart.points).toMatchObject([
        { observed: true, sampleCount: 2, summary: { total: '0' } },
        { observed: false, sampleCount: 0, summary: null },
      ]);
    }
    const result = aggregateTrackerRange(
      'numeric',
      [
        { id: 'b', occurredAt: '2026-03-29T01:30:00Z', data: TRACKER_VALUE_FIXTURES.numeric[0] },
        { id: 'a', occurredAt: '2026-03-29T01:30:00Z', data: TRACKER_VALUE_FIXTURES.numeric[1] },
      ],
      { fromDate: '2026-03-29', throughDate: '2026-03-29', timeZone: 'Europe/Vienna' },
    );
    expect(result.summary).toMatchObject({ latest: TRACKER_VALUE_FIXTURES.numeric[0] });
    expect(
      aggregateTrackerRange('duration', [], {
        fromDate: '2026-03-29',
        throughDate: '2026-03-29',
        timeZone: 'UTC',
      }).chart.points,
    ).toEqual([{ localDate: '2026-03-29', observed: false, sampleCount: 0, summary: null }]);
  });

  it('uses raw numeric points at 1000 and daily at 1001; large fractional sums stay exact', () => {
    const rows = Array.from({ length: 1001 }, (_, index) => ({
      id: String(index).padStart(4, '0'),
      occurredAt: '2026-03-29T08:00:00Z',
      data: TRACKER_VALUE_FIXTURES.numeric[1],
    }));
    const query = { fromDate: '2026-03-29', throughDate: '2026-03-29', timeZone: 'UTC' };
    expect(aggregateTrackerRange('numeric', rows.slice(0, 1000), query).chart.mode).toBe('raw');
    expect(aggregateTrackerRange('numeric', rows, query)).toMatchObject({
      summary: { mean: { sum: '1000999999999999.998999', sampleCount: 1001 } },
      chart: { mode: 'daily', points: [{ observed: true, sampleCount: 1001 }] },
    });
    expect(formatExactDecimalMean({ sum: '-0.000003', sampleCount: 2 }, 6)).toBe('-0.000002');
    expect(formatDurationSeconds('9007199254740993')).toBe('2501999792983 h 36 min 33 s');
  });
  it('keeps BP pulse counts distinct and preserves latest', () => {
    const values = TRACKER_VALUE_FIXTURES.blood_pressure;
    expect(aggregateTrackerValues('blood_pressure', values)).toEqual({
      kind: 'blood_pressure',
      count: 2,
      latest: values[1],
      systolicMean: { sum: '250', sampleCount: 2 },
      diastolicMean: { sum: '164', sampleCount: 2 },
      pulseMean: { sum: '60', sampleCount: 1 },
    });
  });

  it('computes exact decimal sums and extrema without floating point', () => {
    const values = TRACKER_VALUE_FIXTURES.numeric;
    expect(aggregateTrackerValues('numeric', values)).toEqual({
      kind: 'numeric',
      count: 2,
      latest: values[1],
      mean: { sum: '999999999999.999998', sampleCount: 2 },
      minimum: '-0.000001',
      maximum: '999999999999.999999',
    });
  });

  it('sums counts and seconds exactly, including totals above 32-bit range', () => {
    expect(aggregateTrackerValues('count', TRACKER_VALUE_FIXTURES.count)).toEqual({
      kind: 'count',
      count: 2,
      total: '2147483647',
    });
    expect(aggregateTrackerValues('duration', TRACKER_VALUE_FIXTURES.duration)).toEqual({
      kind: 'duration',
      count: 2,
      total: '4294967294',
    });
  });

  it('distinguishes no observations from recorded zero and rejects mixed kinds', () => {
    expect(aggregateTrackerValues('numeric', [])).toMatchObject({
      count: 0,
      mean: null,
      minimum: null,
      maximum: null,
    });
    expect(aggregateTrackerValues('count', [TRACKER_VALUE_FIXTURES.count[0]])).toEqual({
      kind: 'count',
      count: 1,
      total: '0',
    });
    expect(() => aggregateTrackerValues('numeric', TRACKER_VALUE_FIXTURES.count)).toThrow(
      TypeError,
    );
  });

  it('groups both instances of the repeated DST hour into one observed local day', () => {
    const one = TRACKER_VALUE_FIXTURES.count[1];
    expect(
      aggregateTrackerDays(
        'count',
        [
          { occurredAt: '2026-10-25T00:30:00Z', data: one },
          { occurredAt: '2026-10-25T01:30:00Z', data: one },
        ],
        'Europe/Vienna',
      ),
    ).toEqual([
      {
        localDate: '2026-10-25',
        summary: { kind: 'count', count: 2, total: '4294967294' },
      },
    ]);
    expect(() => aggregateTrackerDays('count', [], 'Europe/Invalid')).toThrow();
  });
});
