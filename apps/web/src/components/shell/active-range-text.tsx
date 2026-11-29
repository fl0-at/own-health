'use client';

import { formatLocalDateSpan } from '../format';
import { useDisplay } from './display-provider';

/**
 * States which range and time zone the page shows. The range is shared by the
 * dashboard, its charts and the history page.
 */
export function ActiveRangeText({ prefix }: { readonly prefix: string }) {
  const { timeZone, range } = useDisplay();
  if (!timeZone || !range) {
    return null;
  }
  return (
    <p className="page-subtitle" data-testid="active-range">
      {prefix} {formatLocalDateSpan(range.fromDate, range.throughDate)}, in {timeZone}.
    </p>
  );
}
