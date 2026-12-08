'use client';

import { useTranslations } from 'use-intl';

import { useDiary } from '../diary/diary-provider';
import { useFormatters } from '../i18n/formatters';
import { useDisplay } from './display-provider';

/** Which data the page shows; each context is a full sentence in the catalogue. */
export type RangeContext = 'dashboard' | 'history' | 'bloodPressure' | 'other';

/**
 * States which range and time zone the page shows. The range is shared by the
 * dashboard, its charts and the history page.
 */
export function ActiveRangeText({ context }: { readonly context: RangeContext }) {
  const t = useTranslations();
  const fmt = useFormatters();
  const { timeZone, range } = useDisplay();
  const { trackers } = useDiary();
  if (!timeZone || !range) {
    return null;
  }
  const onlyBloodPressure =
    context === 'history' &&
    trackers.length > 0 &&
    trackers.every((tracker) => tracker.kind === 'blood_pressure');
  return (
    <p className="page-subtitle" data-testid="active-range">
      {t('range.active', {
        context: onlyBloodPressure ? 'historyBloodPressure' : context,
        span: fmt.localDateSpan(range.fromDate, range.throughDate),
        zone: timeZone,
      })}
    </p>
  );
}
