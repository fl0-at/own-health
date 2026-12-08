import { durationParts, formatFixedDecimal } from '@ownhealth/domain';
import type { Messages } from 'use-intl';
import type { createTranslator } from 'use-intl/core';

import { formatDateTick, formatInstant, formatLocalDate, formatLocalDateSpan } from '../format';
/** The app's translator, as passed to plain functions that build messages. */
export type Translator = ReturnType<typeof createTranslator<Messages, never>>;

/** The catalogue message that names hours, minutes and seconds. */
export type DurationMessage = (
  key: 'format.duration',
  values: { hours: string; minutes: string; seconds: string; withSeconds: 'yes' | 'no' },
) => string;

/** Locale-bound display formatting. Values stay canonical everywhere else. */
export interface Formatters {
  readonly locale: string;
  /** Fixed-point text ("121.0", "72.5") with the locale's decimal separator, every digit kept. */
  readonly decimal: (text: string) => string;
  /** A whole count, grouped for reading ("1,234" in English). */
  readonly count: (value: number | string) => string;
  /** Exact integer seconds as hours, minutes and (when present) seconds. */
  readonly duration: (seconds: number | string) => string;
  readonly localDate: (localDate: string) => string;
  readonly localDateSpan: (fromDate: string, throughDate: string) => string;
  readonly instant: (instant: string, timeZone: string, withTime?: boolean) => string;
  readonly dateTick: (instant: number, timeZone: string, includeYear: boolean) => string;
}

export function createFormatters(locale: string, message: DurationMessage): Formatters {
  const grouped = (value: number | string | bigint) =>
    formatFixedDecimal(String(value), locale, { grouping: true });
  return {
    locale,
    decimal: (text) => formatFixedDecimal(text, locale),
    count: grouped,
    duration: (seconds) => {
      const parts = durationParts(seconds);
      return message('format.duration', {
        hours: grouped(parts.hours),
        minutes: String(parts.minutes),
        seconds: String(parts.seconds),
        withSeconds: parts.seconds === 0n ? 'no' : 'yes',
      });
    },
    localDate: (localDate) => formatLocalDate(localDate, locale),
    localDateSpan: (fromDate, throughDate) => formatLocalDateSpan(fromDate, throughDate, locale),
    instant: (instant, timeZone, withTime = true) =>
      formatInstant(instant, timeZone, locale, withTime),
    dateTick: (instant, timeZone, includeYear) =>
      formatDateTick(instant, timeZone, locale, includeYear),
  };
}
