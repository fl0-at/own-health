/**
 * Time metadata rules. Instants are stored in UTC; each entry additionally
 * keeps the original IANA time zone and UTC offset for faithful display.
 */

/** UTC-12:00, the westernmost offset in use. */
export const MIN_UTC_OFFSET_MINUTES = -720;
/** UTC+14:00, the easternmost offset in use. */
export const MAX_UTC_OFFSET_MINUTES = 840;

export const TIME_ZONE_MAX_LENGTH = 64;

export const DEFAULT_REPORT_TIME_ZONE = 'Europe/Vienna';

export function isValidUtcOffsetMinutes(value: number): boolean {
  return (
    Number.isInteger(value) && value >= MIN_UTC_OFFSET_MINUTES && value <= MAX_UTC_OFFSET_MINUTES
  );
}

/** Formats an offset as `+02:00` / `-03:30`. Throws on an out-of-range offset. */
export function formatUtcOffset(offsetMinutes: number): string {
  if (!isValidUtcOffsetMinutes(offsetMinutes)) {
    throw new RangeError('UTC offset is outside the supported range');
  }
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.trunc(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');
  return `${sign}${hours}:${minutes}`;
}

const TIME_ZONE_SYNTAX = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;

/**
 * Checks that a string is a time zone identifier the current runtime knows.
 * Fixed-offset pseudo zones such as `+02:00` are rejected: the original zone
 * must be an IANA name, the offset is stored separately.
 */
export function isSupportedTimeZone(name: string): boolean {
  if (name.length === 0 || name.length > TIME_ZONE_MAX_LENGTH || !TIME_ZONE_SYNTAX.test(name)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
