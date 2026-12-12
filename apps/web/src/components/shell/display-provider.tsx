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
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { useSettings } from '../settings/settings-provider';

export const RANGE_PRESET_DAYS = [7, 14, 30, 90, 365] as const;
export const DEFAULT_RANGE_PRESET_DAYS = 14;

export interface DisplayRange {
  readonly fromDate: string;
  readonly throughDate: string;
  /** The preset that produced this range, or null for a custom range. */
  readonly presetDays: number | null;
}

interface DisplayContextValue {
  /** The settings time zone for display and day boundaries; null if settings failed to load. */
  readonly timeZone: string | null;
  /** This device's IANA zone, used for new entries; null until hydrated. */
  readonly deviceTimeZone: string | null;
  /** Inclusive local calendar dates in `timeZone`; null without settings. */
  readonly range: DisplayRange | null;
  readonly choosePreset: (days: number) => void;
  /** Applies a custom range; returns the catalogue key of the problem instead when it is invalid. */
  readonly applyCustomRange: (fromDate: string, throughDate: string) => RangeProblem | null;
}

export type RangeProblem =
  | 'range.error.missingDates'
  | 'range.error.tooLarge'
  | 'range.error.order'
  | 'range.error.noTimeZone';

const DisplayContext = createContext<DisplayContextValue | null>(null);

export function useDisplay(): DisplayContextValue {
  const value = useContext(DisplayContext);
  if (!value) {
    throw new Error('useDisplay must be used inside <DisplayProvider>.');
  }
  return value;
}

export function browserTimeZone(): string {
  const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return resolved || DEFAULT_UI_TIME_ZONE;
}

/** Returns the catalogue key of the problem when a custom range cannot be shown. */
export function customRangeError(
  fromDate: string,
  throughDate: string,
  timeZone: string,
): Exclude<RangeProblem, 'range.error.noTimeZone'> | null {
  if (!fromDate || !throughDate) {
    return 'range.error.missingDates';
  }
  try {
    getLocalDateRange(fromDate, throughDate, timeZone);
    return null;
  } catch (rangeError) {
    if (rangeError instanceof RangeError && rangeError.message === 'date_range_too_large') {
      return 'range.error.tooLarge';
    }
    if (rangeError instanceof LocalTimeError) {
      return 'range.error.order';
    }
    throw rangeError;
  }
}

/**
 * The display time zone and the active date range, shared by the top bar,
 * the dashboard and the history page. The display zone is the saved settings
 * zone, loaded with the layout on the server; it is null only when settings
 * could not be loaded. The device zone is only used to record new entries.
 * The range lives only in this client state: it survives navigation inside the
 * app and resets to the last 14 days on a full page load. Nothing is stored in
 * a cookie, in web storage or in the URL.
 */
export function DisplayProvider({ children }: { readonly children: ReactNode }) {
  const { settings } = useSettings();
  const timeZone = settings?.timeZone ?? null;
  const deviceTimeZone = useSyncExternalStore(subscribeToNothing, browserTimeZone, () => null);
  const [state, setState] = useState<{ zone: string | null; range: DisplayRange | null }>(() => ({
    zone: timeZone,
    range: timeZone ? presetRange(DEFAULT_RANGE_PRESET_DAYS, timeZone) : null,
  }));
  let range = state.range;
  if (state.zone !== timeZone) {
    // A new settings zone moves "today"; presets follow it, custom dates stay.
    range = !timeZone
      ? null
      : range && range.presetDays === null
        ? range
        : presetRange(range?.presetDays ?? DEFAULT_RANGE_PRESET_DAYS, timeZone);
    setState({ zone: timeZone, range });
  }

  const choosePreset = useCallback(
    (days: number) => {
      if (!timeZone) {
        return;
      }
      // A new object even for the same preset, so choosing it again reloads.
      setState({ zone: timeZone, range: presetRange(days, timeZone) });
    },
    [timeZone],
  );

  const applyCustomRange = useCallback(
    (fromDate: string, throughDate: string): RangeProblem | null => {
      if (!timeZone) {
        return 'range.error.noTimeZone';
      }
      const problem = customRangeError(fromDate, throughDate, timeZone);
      if (problem === null) {
        setState({ zone: timeZone, range: { fromDate, throughDate, presetDays: null } });
      }
      return problem;
    },
    [timeZone],
  );

  const value = useMemo(
    () => ({ timeZone, deviceTimeZone, range, choosePreset, applyCustomRange }),
    [timeZone, deviceTimeZone, range, choosePreset, applyCustomRange],
  );
  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;
}

function presetRange(days: number, timeZone: string): DisplayRange {
  return { ...getPresetDateRange(days, timeZone), presetDays: days };
}

function subscribeToNothing(): () => void {
  return () => {};
}
