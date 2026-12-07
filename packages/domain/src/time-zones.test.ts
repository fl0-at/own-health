import { describe, expect, it } from 'vitest';

import { TRACKER_VALUE_FIXTURES } from './fixtures';
import {
  formatLocalDateTime,
  getLocalDateRange,
  getPresetDateRange,
  groupTimeZonesByRegion,
  resolveLocalDateTime,
  sameTimeZone,
  toLocalDate,
} from './time';
import { aggregateTrackerDays, aggregateTrackerRange } from './tracker-aggregation';

// The device records new entries; the settings zone draws day boundaries.
const DEVICE = 'America/New_York';
const SETTINGS = 'Europe/Vienna';
const one = TRACKER_VALUE_FIXTURES.count[1];

function capture(localDateTime: string, timeZone = DEVICE) {
  return resolveLocalDateTime(localDateTime, timeZone);
}

describe('day boundaries across daylight saving in both directions', () => {
  it.each([
    // zone, date, start, end, hours
    [SETTINGS, '2026-03-29', '2026-03-28T23:00:00.000Z', '2026-03-29T22:00:00.000Z', 23],
    [SETTINGS, '2026-10-25', '2026-10-24T22:00:00.000Z', '2026-10-25T23:00:00.000Z', 25],
    [DEVICE, '2026-03-08', '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z', 23],
    [DEVICE, '2026-11-01', '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', 25],
  ] as const)('%s %s lasts its local hours', (zone, date, start, end, hours) => {
    const range = getLocalDateRange(date, date, zone);
    expect(range).toMatchObject({ startInclusive: start, endExclusive: end });
    expect((Date.parse(range.endExclusive) - Date.parse(range.startInclusive)) / 3_600_000).toBe(
      hours,
    );
  });

  it('refuses to guess skipped and repeated device wall times', () => {
    expect(() => capture('2026-03-08T02:30')).toThrowError(
      expect.objectContaining({ code: 'nonexistent_local_time' }),
    );
    expect(() => capture('2026-11-01T01:30')).toThrowError(
      expect.objectContaining({ code: 'ambiguous_local_time' }),
    );
  });
});

describe('a New York device with Vienna settings', () => {
  it('records the device zone and its offset on either side of the device transition', () => {
    expect(capture('2026-03-07T21:00')).toEqual({
      instant: '2026-03-08T02:00:00.000Z',
      timeZone: DEVICE,
      utcOffsetMinutes: -300,
    });
    expect(capture('2026-03-08T21:00')).toEqual({
      instant: '2026-03-09T01:00:00.000Z',
      timeZone: DEVICE,
      utcOffsetMinutes: -240,
    });
  });

  it('places an evening device reading on the next settings day', () => {
    // 19:30 in New York is 00:30 the next morning in Vienna, still before its switch.
    const evening = capture('2026-03-28T19:30');
    expect(toLocalDate(evening.instant, DEVICE)).toBe('2026-03-28');
    expect(toLocalDate(evening.instant, SETTINGS)).toBe('2026-03-29');
    // Between the two transitions the zones are five hours apart instead of six.
    expect(formatLocalDateTime(evening.instant, SETTINGS)).toBe('2026-03-29T00:30:00');
    expect(formatLocalDateTime(capture('2026-04-05T19:30').instant, SETTINGS)).toBe(
      '2026-04-06T01:30:00',
    );
    expect(formatLocalDateTime(capture('2026-03-01T19:30').instant, SETTINGS)).toBe(
      '2026-03-02T01:30:00',
    );
  });

  it('groups device readings by the 23-hour Vienna day', () => {
    const readings = [
      capture('2026-03-28T17:30'), // 22:30 Vienna 28 March
      capture('2026-03-28T19:30'), // 00:30 Vienna 29 March
      capture('2026-03-29T17:30'), // 23:30 Vienna 29 March
      capture('2026-03-29T18:30'), // 00:30 Vienna 30 March
    ].map(({ instant }, index) => ({ id: String(index), occurredAt: instant, data: one }));
    const result = aggregateTrackerRange('count', readings, {
      fromDate: '2026-03-29',
      throughDate: '2026-03-29',
      timeZone: SETTINGS,
    });
    expect(result.summary).toMatchObject({ count: 2 });
    expect(aggregateTrackerDays('count', readings, SETTINGS).map((day) => day.localDate)).toEqual([
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
    ]);
    // The same readings grouped by the device zone fall on different days.
    expect(aggregateTrackerDays('count', readings, DEVICE).map((day) => day.localDate)).toEqual([
      '2026-03-28',
      '2026-03-29',
    ]);
  });

  it('groups device readings by the 25-hour Vienna day and across the device fall-back', () => {
    const vienna = [
      capture('2026-10-24T18:30'), // 00:30 Vienna 25 October, before the repeated hour
      capture('2026-10-25T18:30'), // 23:30 Vienna 25 October, after it
    ].map(({ instant }) => ({ occurredAt: instant, data: one }));
    expect(aggregateTrackerDays('count', vienna, SETTINGS)).toEqual([
      { localDate: '2026-10-25', summary: { kind: 'count', count: 2, total: '4294967294' } },
    ]);

    // New York repeats 01:00–02:00 on 1 November; Vienna has already changed.
    const late = capture('2026-11-01T18:30');
    expect(late.utcOffsetMinutes).toBe(-300);
    expect(toLocalDate(late.instant, SETTINGS)).toBe('2026-11-02');
    expect(toLocalDate(capture('2026-10-31T18:30').instant, SETTINGS)).toBe('2026-10-31');
  });

  it('chooses presets from the settings day, not the device day', () => {
    // 22:30 on 28 March in New York is already 29 March in Vienna.
    const now = capture('2026-03-28T22:30').instant;
    expect(getPresetDateRange(7, SETTINGS, now)).toEqual({
      fromDate: '2026-03-23',
      throughDate: '2026-03-29',
    });
    expect(getPresetDateRange(7, DEVICE, now)).toEqual({
      fromDate: '2026-03-22',
      throughDate: '2026-03-28',
    });
  });
});

describe('time corrections in the original zone', () => {
  it('reads and resolves an entry in its original zone, whatever the settings zone', () => {
    const original = capture('2026-03-07T21:00');
    const shown = formatLocalDateTime(original.instant, original.timeZone);
    expect(shown).toBe('2026-03-07T21:00:00');
    expect(resolveLocalDateTime(shown, original.timeZone)).toEqual(original);
    // Reading it in the settings zone would move it by six hours on save.
    expect(formatLocalDateTime(original.instant, SETTINGS)).toBe('2026-03-08T03:00:00');
  });

  it('takes the offset of the corrected wall time, across the original zone transition', () => {
    const original = capture('2026-03-07T21:00');
    expect(resolveLocalDateTime('2026-03-08T21:00', original.timeZone)).toEqual({
      instant: '2026-03-09T01:00:00.000Z',
      timeZone: DEVICE,
      utcOffsetMinutes: -240,
    });
  });
});

describe('time-zone choices grouped by region', () => {
  const zones = [
    'Europe/Vienna',
    'America/New_York',
    'America/Argentina/Buenos_Aires',
    'Etc/GMT+5',
  ];

  it('groups by the first segment, sorted, and always lists the given zones', () => {
    expect(groupTimeZonesByRegion(zones, 'UTC', 'Europe/Vienna', 'Asia/Tokyo')).toEqual([
      { region: 'America', zones: ['America/Argentina/Buenos_Aires', 'America/New_York'] },
      { region: 'Asia', zones: ['Asia/Tokyo'] },
      { region: 'Etc', zones: ['Etc/GMT+5'] },
      { region: 'Europe', zones: ['Europe/Vienna'] },
      { region: 'Other', zones: ['UTC'] },
    ]);
  });

  it('ignores empty extras and does not duplicate zones', () => {
    expect(groupTimeZonesByRegion(['Europe/Vienna'], '', 'Europe/Vienna')).toEqual([
      { region: 'Europe', zones: ['Europe/Vienna'] },
    ]);
  });
});

describe('equivalent zone names', () => {
  it('treats current names and the aliases a runtime reports as the same zone', () => {
    expect(sameTimeZone('America/Argentina/Buenos_Aires', 'America/Buenos_Aires')).toBe(true);
    expect(sameTimeZone('Asia/Kolkata', 'Asia/Calcutta')).toBe(true);
    expect(sameTimeZone(DEVICE, DEVICE)).toBe(true);
  });

  it('keeps zones with the same offset today apart, and never throws on unknown names', () => {
    expect(sameTimeZone('Europe/Vienna', 'Europe/Berlin')).toBe(false);
    expect(sameTimeZone(DEVICE, 'America/Toronto')).toBe(false);
    expect(sameTimeZone('Not/A_Zone', DEVICE)).toBe(false);
  });
});
