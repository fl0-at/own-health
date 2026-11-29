/**
 * Display formatting shared by the shell, the dashboard and the history page.
 * Local calendar dates (`YYYY-MM-DD`) are formatted as plain dates: they are
 * anchored at noon UTC and formatted in UTC, so no time zone can shift them.
 */

function plainDate(localDate: string): Date {
  return new Date(`${localDate}T12:00:00Z`);
}

/** "Oct 31 – Nov 29, 2026" for an inclusive range of local calendar dates. */
export function formatLocalDateSpan(fromDate: string, throughDate: string): string {
  const format = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return fromDate === throughDate
    ? format.format(plainDate(fromDate))
    : format.formatRange(plainDate(fromDate), plainDate(throughDate));
}

/** "Nov 3, 2026" for a single local calendar date. */
export function formatLocalDate(localDate: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    plainDate(localDate),
  );
}

/** An instant in the display time zone, with or without the time of day. */
export function formatInstant(instant: string, timeZone: string, withTime = true): string {
  return new Intl.DateTimeFormat(
    undefined,
    withTime
      ? { dateStyle: 'medium', timeStyle: 'short', timeZone }
      : { dateStyle: 'medium', timeZone },
  ).format(new Date(instant));
}

/** Axis tick label for a local-day start, for example "Mar 1". */
export function formatDateTick(instant: number, timeZone: string, includeYear: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: '2-digit' } : {}),
    timeZone,
  }).format(new Date(instant));
}
