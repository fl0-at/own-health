'use client';

import {
  DEFAULT_UI_TIME_ZONE,
  getLocalDateRange,
  getPresetDateRange,
  LocalTimeError,
} from '@ownhealth/domain';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const RANGE_PRESET_DAYS = [7, 30, 90, 365] as const;
export const DEFAULT_RANGE_PRESET_DAYS = 30;

export interface DisplayRange {
  readonly fromDate: string;
  readonly throughDate: string;
  /** The preset that produced this range, or null for a custom range. */
  readonly presetDays: number | null;
}

interface DisplayContextValue {
  /** The browser's IANA time zone; null until it has been detected. */
  readonly timeZone: string | null;
  /** Inclusive local calendar dates in `timeZone`; null until detected. */
  readonly range: DisplayRange | null;
  readonly choosePreset: (days: number) => void;
  /** Applies a custom range; returns an error message instead when it is invalid. */
  readonly applyCustomRange: (fromDate: string, throughDate: string) => string | null;
}

const DisplayContext = createContext<DisplayContextValue | null>(null);

export function useDisplay(): DisplayContextValue {
  const value = useContext(DisplayContext);
  if (!value) {
    throw new Error('useDisplay must be used inside <DisplayProvider>.');
  }
  return value;
}

function browserTimeZone(): string {
  const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return resolved || DEFAULT_UI_TIME_ZONE;
}

/** Returns a user-facing message when a custom range cannot be shown. */
export function customRangeError(
  fromDate: string,
  throughDate: string,
  timeZone: string,
): string | null {
  if (!fromDate || !throughDate) {
    return 'Choose both a start date and an end date.';
  }
  try {
    getLocalDateRange(fromDate, throughDate, timeZone);
    return null;
  } catch (rangeError) {
    if (rangeError instanceof RangeError && rangeError.message === 'date_range_too_large') {
      return 'Choose a date range of 365 days or fewer.';
    }
    if (rangeError instanceof LocalTimeError) {
      return 'Choose a valid date range in chronological order.';
    }
    throw rangeError;
  }
}

/**
 * The display time zone and the active date range, shared by the top bar,
 * the dashboard and the history page. Both live only in this client state in
 * the authenticated layout: they survive navigation inside the app and reset
 * to the browser time zone and the last 30 days on a full page load. Nothing
 * is stored in a cookie, in web storage or in the URL.
 */
export function DisplayProvider({ children }: { readonly children: ReactNode }) {
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const [range, setRange] = useState<DisplayRange | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const zone = browserTimeZone();
      setTimeZone(zone);
      setRange({
        ...getPresetDateRange(DEFAULT_RANGE_PRESET_DAYS, zone),
        presetDays: DEFAULT_RANGE_PRESET_DAYS,
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const choosePreset = useCallback(
    (days: number) => {
      if (!timeZone) {
        return;
      }
      // A new object even for the same preset, so choosing it again reloads.
      setRange({ ...getPresetDateRange(days, timeZone), presetDays: days });
    },
    [timeZone],
  );

  const applyCustomRange = useCallback(
    (fromDate: string, throughDate: string): string | null => {
      if (!timeZone) {
        return 'Detecting the browser time zone. Try again in a moment.';
      }
      const problem = customRangeError(fromDate, throughDate, timeZone);
      if (problem === null) {
        setRange({ fromDate, throughDate, presetDays: null });
      }
      return problem;
    },
    [timeZone],
  );

  const value = useMemo(
    () => ({ timeZone, range, choosePreset, applyCustomRange }),
    [timeZone, range, choosePreset, applyCustomRange],
  );
  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;
}
