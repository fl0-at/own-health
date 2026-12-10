'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  API_V1_PATHS,
  TrackerOverviewResponseSchema,
  TrackerDetailResponseSchema,
  type TrackerOverviewResponse,
  type TrackerDetailResponse,
} from '@ownhealth/contracts';

import { problemKey, type ProblemKey } from '../i18n/ui-message';
import { useDisplay } from '../shell/display-provider';
import { useDiary } from '../diary/diary-provider';

/** Catalogue keys for a failed overview or tracker-detail load. */
export type TrackerDashboardError =
  | 'trackerViews.error.sessionExpired'
  | 'trackerViews.error.tooLarge'
  | 'trackerViews.error.loadFailed'
  | 'trackerViews.error.unreachable'
  | ProblemKey;

export function useTrackerDashboard(trackerId?: string) {
  const pathname = usePathname();
  const { range, timeZone } = useDisplay();
  const fromDate = range?.fromDate;
  const throughDate = range?.throughDate;
  const { directoryReady, dashboardRefreshVersion } = useDiary();
  const [data, setData] = useState<TrackerOverviewResponse | TrackerDetailResponse | null>(null);
  const [error, setError] = useState<TrackerDashboardError | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const key = JSON.stringify([
    trackerId,
    fromDate,
    throughDate,
    timeZone,
    dashboardRefreshVersion,
    attempt,
  ]);
  const visible = pathname === (trackerId ? `/trackers/${trackerId}` : '/');
  useEffect(() => {
    if (!visible || !directoryReady || !fromDate || !throughDate || !timeZone) return;
    const controller = new AbortController();
    const frame = window.requestAnimationFrame(() => {
      setLoadedKey(key);
      setLoading(true);
      setData(null);
      setError(null);
      setSessionExpired(false);
      void (async () => {
        try {
          const query = new URLSearchParams({
            fromDate,
            throughDate,
            timeZone,
          });
          const path = trackerId
            ? API_V1_PATHS.trackerDetail.replace('{trackerId}', trackerId)
            : API_V1_PATHS.trackerOverview;
          const response = await fetch(`${path}?${query.toString()}`, {
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
          });
          const body: unknown = await response.json();
          if (!response.ok) {
            const problem = problemKey(body);
            if (!controller.signal.aborted) {
              setSessionExpired(response.status === 401);
              setError(
                response.status === 401
                  ? 'trackerViews.error.sessionExpired'
                  : problem === 'errors.date_range_too_large'
                    ? 'trackerViews.error.tooLarge'
                    : (problem ?? 'trackerViews.error.loadFailed'),
              );
            }
            return;
          }
          const parsed = trackerId
            ? TrackerDetailResponseSchema.safeParse(body)
            : TrackerOverviewResponseSchema.safeParse(body);
          if (!parsed.success) throw new Error('Unverified diary response.');
          if (!controller.signal.aborted) setData(parsed.data);
        } catch {
          if (!controller.signal.aborted) setError('trackerViews.error.unreachable');
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      })();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [key, directoryReady, fromDate, throughDate, timeZone, trackerId, visible]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return loadedKey === key
    ? { data, error, sessionExpired, loading, retry }
    : { data: null, error: null, sessionExpired: false, loading: true, retry };
}
