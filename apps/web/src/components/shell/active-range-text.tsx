'use client';

import { formatLocalDateSpan } from '../format';
import { useDiary } from '../diary/diary-provider';
import { useDisplay } from './display-provider';

/**
 * States which range and time zone the page shows. The range is shared by the
 * dashboard, its charts and the history page.
 */
export function ActiveRangeText({
  prefix,
  history = false,
}: {
  readonly prefix: string;
  readonly history?: boolean;
}) {
  const { timeZone, range } = useDisplay();
  const { trackers } = useDiary();
  if (!timeZone || !range) {
    return null;
  }
  return (
    <p className="page-subtitle" data-testid="active-range">
      {history &&
      trackers.length > 0 &&
      trackers.every((tracker) => tracker.kind === 'blood_pressure')
        ? 'Every blood-pressure reading from'
        : prefix}{' '}
      {formatLocalDateSpan(range.fromDate, range.throughDate)}, in {timeZone}.
    </p>
  );
}
