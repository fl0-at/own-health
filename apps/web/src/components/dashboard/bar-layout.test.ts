import { describe, expect, it } from 'vitest';

import {
  barLayout,
  barLeft,
  dayIndexer,
  exactDailyMeans,
  fitsIndividually,
  placeTicks,
  pressureBars,
  readingsByDay,
} from './bar-layout';

const reading = (
  occurredAt: string,
  systolic: number,
  diastolic: number,
  pulse: number | null,
) => ({
  kind: 'reading' as const,
  id: '00000000-0000-4000-8000-000000000000',
  occurredAt,
  systolicMmhg: systolic,
  diastolicMmhg: diastolic,
  pulseBpm: pulse,
});

describe('barLayout', () => {
  // Plot widths of the real layouts (docs/design-system.md): 320 px phone ≈ 220, 390 px
  // phone ≈ 290, desktop chart card ≈ 650.
  it.each([
    // width, days, most per day, mode, bar width
    [220, 30, 2, 'daily', 3],
    [290, 30, 2, 'daily', 4],
    [650, 30, 2, 'individual', 6],
    [290, 7, 2, 'individual', 8],
    [290, 7, 1, 'individual', 12],
    [220, 14, 2, 'individual', 4],
    [290, 14, 2, 'individual', 6],
    [290, 14, 3, 'individual', 3],
    [220, 14, 3, 'daily', 6],
    [290, 14, 4, 'daily', 8],
    [650, 14, 4, 'individual', 6],
  ] as const)('%i px over %i days with up to %i a day: %s, %i px', (width, days, k, mode, bar) => {
    const layout = barLayout(width, days, k);
    expect(layout.mode).toBe(mode);
    expect(layout.barWidth).toBe(bar);
    expect(layout.slot).toBeCloseTo(width / days);
  });

  it('applies the fit rule: k bars of 3 px, 2 px gaps and 2 px padding each side', () => {
    expect(fitsIndividually(11.9, 2)).toBe(false);
    expect(fitsIndividually(12, 2)).toBe(true);
    expect(fitsIndividually(17, 3)).toBe(true);
    expect(fitsIndividually(22, 4)).toBe(true);
    expect(fitsIndividually(1, 1)).toBe(true);
  });

  it('keeps at least 1 px between days when the range is long', () => {
    expect(barLayout(290, 90, 1).barWidth).toBe(2);
    expect(barLayout(290, 365, 1).barWidth).toBe(1);
    expect(barLayout(290, 365, 3)).toMatchObject({ mode: 'daily', barWidth: 1 });
  });

  it('refuses an empty range', () => {
    expect(() => barLayout(290, 0, 1)).toThrow(RangeError);
  });

  it('centres a day group in its slot', () => {
    const layout = barLayout(290, 7, 2);
    const slot = 290 / 7;
    const group = 2 * layout.barWidth + layout.gap;
    expect(barLeft(layout, 3, 0, 2)).toBeCloseTo(3 * slot + (slot - group) / 2);
    expect(barLeft(layout, 3, 1, 2) - barLeft(layout, 3, 0, 2)).toBe(layout.barWidth + layout.gap);
    expect(barLeft(layout, 0, 0, 1)).toBeCloseTo((slot - layout.barWidth) / 2);
  });
});

describe('readingsByDay', () => {
  it('lists every day of the range, groups by the display zone and sorts by time', () => {
    const days = readingsByDay(
      [
        reading('2026-12-02T18:00:00Z', 120, 80, 60),
        reading('2026-12-01T23:30:00Z', 130, 85, null), // 2 December in Vienna
        reading('2026-12-02T06:00:00Z', 125, 82, 62),
      ],
      { fromDate: '2026-12-01', throughDate: '2026-12-03', timeZone: 'Europe/Vienna' },
    );
    expect(days.map((day) => [day.localDate, day.dayIndex, day.readings.length])).toEqual([
      ['2026-12-01', 0, 0],
      ['2026-12-02', 1, 3],
      ['2026-12-03', 2, 0],
    ]);
    expect(days[1]?.readings.map((r) => r.systolicMmhg)).toEqual([130, 125, 120]);
  });
});

describe('exactDailyMeans', () => {
  it('returns exact integer sums and counts, with pulse over the readings that have one', () => {
    expect(
      exactDailyMeans([
        reading('2026-12-02T06:00:00Z', 121, 79, 64),
        reading('2026-12-02T18:00:00Z', 124, 80, null),
        reading('2026-12-02T20:00:00Z', 118, 77, 61),
      ]),
    ).toEqual({
      systolicMean: { sum: '363', sampleCount: 3 },
      diastolicMean: { sum: '236', sampleCount: 3 },
      pulseMean: { sum: '125', sampleCount: 2 },
      readingCount: 3,
    });
  });

  it('has no mean for a day without readings and no pulse mean without pulses', () => {
    expect(exactDailyMeans([])).toBeNull();
    expect(exactDailyMeans([reading('2026-12-02T06:00:00Z', 121, 79, null)])?.pulseMean).toBeNull();
  });
});

describe('pressureBars', () => {
  const base = {
    fromDate: '2026-12-01',
    throughDate: '2026-12-07',
    timeZone: 'UTC',
    todayIsIncomplete: false,
    summary: {
      readingCount: 3,
      daysWithReadings: 2,
      latest: null,
      systolicMean: null,
      diastolicMean: null,
      pulseMean: null,
    },
  };
  const points = [
    { ...reading('2026-12-02T07:00:00Z', 121, 79, 64), id: '00000000-0000-4000-8000-000000000001' },
    {
      ...reading('2026-12-02T19:00:00Z', 125, 81, null),
      id: '00000000-0000-4000-8000-000000000002',
    },
    { ...reading('2026-12-05T07:00:00Z', 80, 82, 60), id: '00000000-0000-4000-8000-000000000003' },
  ];
  const dashboard = { ...base, chart: { mode: 'raw' as const, points } };

  it('draws each reading when the busiest day fits, in time order within its day', () => {
    const result = pressureBars(dashboard, 290);
    expect(result.shows).toBe('readings');
    expect(
      result.bars.map((bar) => [bar.dayIndex, bar.index, bar.count, bar.text.systolic]),
    ).toEqual([
      [1, 0, 2, '121'],
      [1, 1, 2, '125'],
      [4, 0, 1, '80'],
    ]);
    expect(result.bars[2]).toMatchObject({
      systolic: 80,
      diastolic: 82,
      occurredAt: points[2]!.occurredAt,
    });
  });

  it('falls back to exact daily averages when the readings do not fit', () => {
    const result = pressureBars(dashboard, 70);
    expect(result.shows).toBe('days');
    expect(result.bars.map((bar) => [bar.key, bar.text, bar.readingCount])).toEqual([
      ['2026-12-02', { systolic: '123.0', diastolic: '80.0', pulse: '64.0' }, 2],
      ['2026-12-05', { systolic: '80.0', diastolic: '82.0', pulse: '60.0' }, 1],
    ]);
  });

  it('draws a daily response as days, placed on their dates', () => {
    const result = pressureBars(
      {
        ...base,
        chart: {
          mode: 'daily_average',
          points: [
            {
              kind: 'daily_average',
              localDate: '2026-12-03',
              systolicMean: { sum: '245', sampleCount: 2 },
              diastolicMean: { sum: '161', sampleCount: 2 },
              pulseMean: null,
            },
          ],
        },
      },
      650,
    );
    expect(result.shows).toBe('days');
    expect(result.bars).toMatchObject([
      { dayIndex: 2, systolic: 122.5, text: { systolic: '122.5', diastolic: '80.5', pulse: null } },
    ]);
  });

  it('draws nothing for days without readings', () => {
    expect(pressureBars({ ...dashboard, chart: { mode: 'raw', points: [] } }, 290).bars).toEqual(
      [],
    );
  });
});

describe('placeTicks', () => {
  const range = { fromDate: '2026-03-01', throughDate: '2026-03-14' };
  const indexOf = dayIndexer(range);
  const values = [
    { day: '2026-03-02', value: 60 },
    { day: '2026-03-02', value: 72 },
    { day: '2026-03-05', value: 64 },
    { day: '2026-02-28', value: 99 },
  ];

  it("puts a day's ticks side by side, in order, when they fit", () => {
    const { layout, stacked, tickWidth, marks } = placeTicks(
      values,
      (v) => indexOf(v.day),
      290,
      14,
    );
    expect(stacked).toBe(false);
    expect(layout.mode).toBe('individual');
    // Side by side, ticks are as wide as grouped bars.
    expect(tickWidth).toBe(layout.barWidth);
    expect(
      marks.map(({ value, dayIndex, index, count }) => [value, dayIndex, index, count]),
    ).toEqual([
      [60, 1, 0, 2],
      [72, 1, 1, 2],
      [64, 4, 0, 1],
    ]);
  });

  it("stacks a day's ticks at its centre when they do not fit, without averaging", () => {
    const busy = Array.from({ length: 6 }, (_, value) => ({ day: '2026-03-02', value }));
    const { stacked, marks } = placeTicks(busy, (v) => indexOf(v.day), 220, 14);
    expect(stacked).toBe(true);
    expect(marks.map((mark) => mark.value)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(marks.every((mark) => mark.index === 0 && mark.count === 1)).toBe(true);
  });

  it.each([
    // plot width, days, tick width: 70 % of the slot within 4 to 12 px
    [290, 14, 12],
    [290, 30, 7],
    [220, 90, 4],
  ])('draws a lone tick %i px over %i days %i px wide', (width, days, expected) => {
    const one = [{ day: '2026-03-02' }];
    expect(placeTicks(one, (v) => indexOf(v.day), width, days).tickWidth).toBe(expected);
  });

  it('leaves out values outside the range and handles no values', () => {
    expect(placeTicks([], () => 0, 290, 14).marks).toEqual([]);
    expect(indexOf('2026-03-15')).toBeUndefined();
  });
});
