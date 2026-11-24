import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REPORT_TIME_ZONE,
  formatUtcOffset,
  isSupportedTimeZone,
  isValidUtcOffsetMinutes,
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

describe('built-in trackers', () => {
  it('defines every built-in key with a known kind', () => {
    for (const key of BUILTIN_TRACKER_KEYS) {
      expect(TRACKER_KINDS).toContain(BUILTIN_TRACKERS[key].kind);
    }
  });
});
