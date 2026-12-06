import { Temporal } from '@js-temporal/polyfill';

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
export const DEFAULT_UI_TIME_ZONE = 'UTC';
export const MAX_DATE_RANGE_DAYS = 365;

const LOCAL_DATE_TIME_SYNTAX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;

export type LocalTimeErrorCode =
  | 'invalid_local_time'
  | 'invalid_time_zone'
  | 'ambiguous_local_time'
  | 'nonexistent_local_time'
  | 'unsupported_utc_offset';

export class LocalTimeError extends Error {
  constructor(readonly code: LocalTimeErrorCode) {
    super(code);
    this.name = 'LocalTimeError';
  }
}

export interface ResolvedLocalDateTime {
  readonly instant: string;
  readonly timeZone: string;
  readonly utcOffsetMinutes: number;
}

export interface LocalDateRange {
  readonly fromDate: string;
  readonly throughDate: string;
  readonly startInclusive: string;
  readonly endExclusive: string;
}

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

/**
 * Resolves a browser-local wall time without guessing across DST transitions.
 * The returned instant is UTC; the original zone and offset are retained.
 */
export function resolveLocalDateTime(
  localDateTime: string,
  timeZone: string,
): ResolvedLocalDateTime {
  if (!LOCAL_DATE_TIME_SYNTAX.test(localDateTime)) {
    throw new LocalTimeError('invalid_local_time');
  }
  if (!isSupportedTimeZone(timeZone)) {
    throw new LocalTimeError('invalid_time_zone');
  }

  let local: Temporal.PlainDateTime;
  try {
    local = Temporal.PlainDateTime.from(localDateTime, { overflow: 'reject' });
  } catch (error) {
    if (error instanceof RangeError) {
      throw new LocalTimeError('invalid_local_time');
    }
    throw error;
  }

  let zoned: Temporal.ZonedDateTime;
  try {
    zoned = local.toZonedDateTime(timeZone, { disambiguation: 'reject' });
  } catch (error) {
    if (!(error instanceof RangeError)) {
      throw error;
    }

    const earlier = local.toZonedDateTime(timeZone, { disambiguation: 'earlier' });
    const later = local.toZonedDateTime(timeZone, { disambiguation: 'later' });
    const earlierMatches = earlier.toPlainDateTime().equals(local);
    const laterMatches = later.toPlainDateTime().equals(local);
    if (earlierMatches && laterMatches && earlier.epochNanoseconds !== later.epochNanoseconds) {
      throw new LocalTimeError('ambiguous_local_time');
    }
    throw new LocalTimeError('nonexistent_local_time');
  }

  const offsetNanoseconds = zoned.offsetNanoseconds;
  if (offsetNanoseconds % 60_000_000_000 !== 0) {
    throw new LocalTimeError('unsupported_utc_offset');
  }
  const utcOffsetMinutes = offsetNanoseconds / 60_000_000_000;
  if (!isValidUtcOffsetMinutes(utcOffsetMinutes)) {
    throw new LocalTimeError('unsupported_utc_offset');
  }

  return {
    instant: zoned.toInstant().toString({ fractionalSecondDigits: 3 }),
    timeZone,
    utcOffsetMinutes,
  };
}

/** Converts a UTC instant to a `datetime-local` value in the requested zone. */
export function formatLocalDateTime(instant: string, timeZone: string): string {
  if (!isSupportedTimeZone(timeZone)) {
    throw new LocalTimeError('invalid_time_zone');
  }
  return Temporal.Instant.from(instant)
    .toZonedDateTimeISO(timeZone)
    .toPlainDateTime()
    .toString({ smallestUnit: 'second' });
}

/** Returns the half-open UTC interval for inclusive local calendar dates. */
export function getLocalDateRange(
  fromDate: string,
  throughDate: string,
  timeZone: string,
): LocalDateRange {
  if (!isSupportedTimeZone(timeZone)) {
    throw new LocalTimeError('invalid_time_zone');
  }

  let from: Temporal.PlainDate;
  let through: Temporal.PlainDate;
  try {
    from = Temporal.PlainDate.from(fromDate, { overflow: 'reject' });
    through = Temporal.PlainDate.from(throughDate, { overflow: 'reject' });
  } catch (error) {
    if (error instanceof RangeError) {
      throw new LocalTimeError('invalid_local_time');
    }
    throw error;
  }

  const days = from.until(through, { largestUnit: 'day' }).days + 1;
  if (days < 1) {
    throw new LocalTimeError('invalid_local_time');
  }
  if (days > MAX_DATE_RANGE_DAYS) {
    throw new RangeError('date_range_too_large');
  }

  const start = from.toZonedDateTime({ timeZone }).startOfDay().toInstant();
  const end = through.add({ days: 1 }).toZonedDateTime({ timeZone }).startOfDay().toInstant();
  return {
    fromDate: from.toString(),
    throughDate: through.toString(),
    startInclusive: start.toString({ fractionalSecondDigits: 3 }),
    endExclusive: end.toString({ fractionalSecondDigits: 3 }),
  };
}

/** Returns up to five local-day starts spanning the selected calendar dates. */
export function getLocalDateTickInstants(
  fromDate: string,
  throughDate: string,
  timeZone: string,
): string[] {
  const range = getLocalDateRange(fromDate, throughDate, timeZone);
  const first = Temporal.PlainDate.from(range.fromDate);
  const last = Temporal.PlainDate.from(range.throughDate);
  const days = first.until(last, { largestUnit: 'day' }).days + 1;
  const count = Math.min(days, 5);

  return Array.from({ length: count }, (_, index) => {
    const offset = count === 1 ? 0 : Math.round((index * (days - 1)) / (count - 1));
    return first
      .add({ days: offset })
      .toZonedDateTime({ timeZone })
      .startOfDay()
      .toInstant()
      .toString({ fractionalSecondDigits: 3 });
  });
}

/** Every calendar date of an inclusive local date range, oldest first. */
export function listLocalDates(fromDate: string, throughDate: string): string[] {
  // Validates both dates, their order and the maximum range length.
  const range = getLocalDateRange(fromDate, throughDate, 'UTC');
  const first = Temporal.PlainDate.from(range.fromDate);
  const days = first.until(Temporal.PlainDate.from(range.throughDate), { largestUnit: 'day' }).days;
  return Array.from({ length: days + 1 }, (_, index) => first.add({ days: index }).toString());
}

/** The local calendar date (`YYYY-MM-DD`) of a UTC instant in the given zone. */
export function toLocalDate(instant: string, timeZone: string): string {
  if (!isSupportedTimeZone(timeZone)) {
    throw new LocalTimeError('invalid_time_zone');
  }
  return Temporal.Instant.from(instant).toZonedDateTimeISO(timeZone).toPlainDate().toString();
}

/** Presets include today and the preceding `days - 1` local calendar days. */
export function getPresetDateRange(
  days: number,
  timeZone: string,
  now: string = Temporal.Now.instant().toString(),
): Pick<LocalDateRange, 'fromDate' | 'throughDate'> {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DATE_RANGE_DAYS) {
    throw new RangeError('days is outside the supported range');
  }
  if (!isSupportedTimeZone(timeZone)) {
    throw new LocalTimeError('invalid_time_zone');
  }
  const today = Temporal.Instant.from(now).toZonedDateTimeISO(timeZone).toPlainDate();
  return {
    fromDate: today.subtract({ days: days - 1 }).toString(),
    throughDate: today.toString(),
  };
}

/**
 * Whether two zone names denote the same zone. Runtimes report ICU's canonical names,
 * which are often the old aliases (`Asia/Calcutta` for `Asia/Kolkata`), so plain string
 * comparison would call a device "elsewhere" although it is in the same zone.
 */
export function sameTimeZone(left: string, right: string): boolean {
  if (left === right) return true;
  try {
    const canonical = (zone: string) =>
      new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
    return canonical(left) === canonical(right);
  } catch {
    return false;
  }
}

export interface TimeZoneGroup {
  readonly region: string;
  readonly zones: readonly string[];
}

/**
 * Groups zone names by their first segment for a choice list. `always` names (the saved
 * and the draft zone) are listed even when the given list omits them.
 * Names without a region are grouped last under "Other".
 */
export function groupTimeZonesByRegion(
  zones: readonly string[],
  ...always: readonly string[]
): TimeZoneGroup[] {
  const groups = new Map<string, Set<string>>();
  for (const zone of [...zones, ...always]) {
    if (!zone) continue;
    const slash = zone.indexOf('/');
    const region = slash > 0 ? zone.slice(0, slash) : 'Other';
    const group = groups.get(region) ?? new Set<string>();
    group.add(zone);
    groups.set(region, group);
  }
  return [...groups.entries()]
    .sort(([left], [right]) =>
      left === 'Other' ? 1 : right === 'Other' ? -1 : left.localeCompare(right, 'en'),
    )
    .map(([region, names]) => ({
      region,
      zones: [...names].sort((left, right) => left.localeCompare(right, 'en')),
    }));
}
