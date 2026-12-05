import { describe, expect, it } from 'vitest';

import { TRACKER_VALUE_FIXTURES } from './fixtures';
import { aggregateTrackerDays, aggregateTrackerValues } from './tracker-aggregation';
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
