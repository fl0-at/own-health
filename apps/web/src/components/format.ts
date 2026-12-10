/**
 * Display formatting shared by the shell, the dashboard and the history page. Every
 * function takes the UI locale explicitly; nothing falls back to the runtime default.
 * Local calendar dates (`YYYY-MM-DD`) are formatted as plain dates: they are anchored
 * at noon UTC and formatted in UTC, so no time zone can shift them.
 */

function plainDate(localDate: string): Date {
  return new Date(`${localDate}T12:00:00Z`);
}

/** "Oct 31 – Nov 29, 2026" (en) for an inclusive range of local calendar dates. */
export function formatLocalDateSpan(fromDate: string, throughDate: string, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return fromDate === throughDate
    ? format.format(plainDate(fromDate))
    : // ICU versions differ on the spacing around the range dash (Node 26 emits thin
      // spaces, Chromium plain ones); normalise so server and client render the same text.
      format.formatRange(plainDate(fromDate), plainDate(throughDate)).replace(/\u2009/g, ' ');
}

/** "Nov 3, 2026" (en) for a single local calendar date. */
export function formatLocalDate(localDate: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    plainDate(localDate),
  );
}

/** An instant in the display time zone, with or without the time of day. */
export function formatInstant(
  instant: string,
  timeZone: string,
  locale: string,
  withTime = true,
): string {
  return new Intl.DateTimeFormat(
    locale,
    withTime
      ? { dateStyle: 'medium', timeStyle: 'short', timeZone }
      : { dateStyle: 'medium', timeZone },
  ).format(new Date(instant));
}

/** Axis tick label for a local-day start, for example "Mar 1" (en). */
export function formatDateTick(
  instant: number,
  timeZone: string,
  locale: string,
  includeYear: boolean,
): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: '2-digit' } : {}),
    timeZone,
  }).format(new Date(instant));
}
