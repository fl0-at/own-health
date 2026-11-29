import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REPORT_TIME_ZONE,
  getLocalDateRange,
  getLocalDateTickInstants,
  getPresetDateRange,
  formatUtcOffset,
  isSupportedTimeZone,
  isValidUtcOffsetMinutes,
  listLocalDates,
  LocalTimeError,
  resolveLocalDateTime,
  toLocalDate,
} from './time';
import { BUILTIN_TRACKER_KEYS, BUILTIN_TRACKERS, TRACKER_KINDS } from './trackers';

describe('UTC offsets', () => {
  it.each([-720, -210, 0, 60, 120, 345, 840])('accepts %i minutes', (offset) => {
    expect(isValidUtcOffsetMinutes(offset)).toBe(true);
  });

  it.each([-721, 841, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s', (offset) => {
    expect(isValidUtcOffsetMinutes(offset)).toBe(false);
  });

  it('formats offsets including half-hour and negative zones', () => {
    expect(formatUtcOffset(0)).toBe('+00:00');
    expect(formatUtcOffset(120)).toBe('+02:00');
    expect(formatUtcOffset(-210)).toBe('-03:30');
    expect(formatUtcOffset(345)).toBe('+05:45');
    expect(() => formatUtcOffset(900)).toThrow(RangeError);
  });
});

describe('time zones', () => {
  it('accepts IANA names including the default report zone', () => {
    expect(isSupportedTimeZone(DEFAULT_REPORT_TIME_ZONE)).toBe(true);
    expect(isSupportedTimeZone('America/Argentina/Buenos_Aires')).toBe(true);
    expect(isSupportedTimeZone('UTC')).toBe(true);
  });

  it.each(['', 'Europe/Nowhere', '+02:00', 'Europe/Vienna; DROP TABLE', 'x'.repeat(65)])(
    'rejects %j',
    (name) => {
      expect(isSupportedTimeZone(name)).toBe(false);
    },
  );
});

describe('local wall-time resolution', () => {
  it('resolves an ordinary local time and preserves its offset', () => {
    expect(resolveLocalDateTime('2026-03-29T03:30:00', 'Europe/Vienna')).toEqual({
      instant: '2026-03-29T01:30:00.000Z',
      timeZone: 'Europe/Vienna',
      utcOffsetMinutes: 120,
    });
  });

  it('rejects ambiguous and nonexistent local times rather than choosing an instant', () => {
    expect(() => resolveLocalDateTime('2026-10-25T02:30:00', 'Europe/Vienna')).toThrowError(
      expect.objectContaining({ code: 'ambiguous_local_time' }),
    );
    expect(() => resolveLocalDateTime('2026-03-29T02:30:00', 'Europe/Vienna')).toThrowError(
      expect.objectContaining({ code: 'nonexistent_local_time' }),
    );
  });

  it('rejects invalid local times and unsupported zones', () => {
    expect(() => resolveLocalDateTime('2026-02-30T12:00', 'UTC')).toThrowError(
      new LocalTimeError('invalid_local_time'),
    );
    expect(() => resolveLocalDateTime('2026-01-01T12:00', 'Europe/Nowhere')).toThrowError(
      new LocalTimeError('invalid_time_zone'),
    );
  });
});

describe('local date ranges', () => {
  it('uses calendar boundaries across 23-hour and 25-hour DST days', () => {
    expect(getLocalDateRange('2026-03-29', '2026-03-29', 'Europe/Vienna')).toMatchObject({
      startInclusive: '2026-03-28T23:00:00.000Z',
      endExclusive: '2026-03-29T22:00:00.000Z',
    });
    expect(getLocalDateRange('2026-10-25', '2026-10-25', 'Europe/Vienna')).toMatchObject({
      startInclusive: '2026-10-24T22:00:00.000Z',
      endExclusive: '2026-10-25T23:00:00.000Z',
    });
  });

  it('places readable chart ticks on local dates, including across daylight saving', () => {
    expect(getLocalDateTickInstants('2026-03-28', '2026-03-30', 'Europe/Vienna')).toEqual([
      '2026-03-27T23:00:00.000Z',
      '2026-03-28T23:00:00.000Z',
      '2026-03-29T22:00:00.000Z',
    ]);
    expect(getLocalDateTickInstants('2026-03-29', '2026-03-29', 'Europe/Vienna')).toEqual([
      '2026-03-28T23:00:00.000Z',
    ]);
    const annualTicks = getLocalDateTickInstants('2026-01-01', '2026-12-31', 'UTC');
    expect(annualTicks).toHaveLength(5);
    expect(annualTicks[0]).toBe('2026-01-01T00:00:00.000Z');
    expect(annualTicks[4]).toBe('2026-12-31T00:00:00.000Z');
  });

  it('includes today and the preceding N-1 calendar days in presets', () => {
    expect(getPresetDateRange(7, 'Europe/Vienna', '2026-03-29T12:00:00.000Z')).toEqual({
      fromDate: '2026-03-23',
      throughDate: '2026-03-29',
    });
  });

  it('rejects reversed and overlong ranges', () => {
    expect(() => getLocalDateRange('2026-03-30', '2026-03-29', 'UTC')).toThrowError(
      new LocalTimeError('invalid_local_time'),
    );
    expect(() => getLocalDateRange('2025-01-01', '2026-01-01', 'UTC')).toThrow(
      'date_range_too_large',
    );
  });

  it('lists every calendar date of a range, including across DST and leap days', () => {
    expect(listLocalDates('2028-02-27', '2028-03-01')).toEqual([
      '2028-02-27',
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
    ]);
    expect(listLocalDates('2026-03-29', '2026-03-29')).toEqual(['2026-03-29']);
    expect(listLocalDates('2026-01-01', '2026-12-31')).toHaveLength(365);
    expect(() => listLocalDates('2026-03-30', '2026-03-29')).toThrow(LocalTimeError);
    expect(() => listLocalDates('2025-01-01', '2026-01-01')).toThrow('date_range_too_large');
  });

  it('maps an instant to its local calendar date in the display zone', () => {
    expect(toLocalDate('2026-10-24T22:30:00.000Z', 'Europe/Vienna')).toBe('2026-10-25');
    expect(toLocalDate('2026-10-24T22:30:00.000Z', 'UTC')).toBe('2026-10-24');
    expect(toLocalDate('2026-03-01T02:00:00.000Z', 'America/Argentina/Buenos_Aires')).toBe(
      '2026-02-28',
    );
    expect(() => toLocalDate('2026-03-01T02:00:00.000Z', 'Europe/Nowhere')).toThrowError(
      new LocalTimeError('invalid_time_zone'),
    );
  });
});

describe('built-in trackers', () => {
  it('defines every built-in key with a known kind', () => {
    for (const key of BUILTIN_TRACKER_KEYS) {
      expect(TRACKER_KINDS).toContain(BUILTIN_TRACKERS[key].kind);
    }
  });
});
