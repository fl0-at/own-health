'use client';

import {
  API_V1_PATHS,
  DashboardResponseSchema,
  ProblemSchema,
  type DashboardResponse,
} from '@ownhealth/contracts';
import { useCallback, useEffect, useState } from 'react';

import type { DisplayRange } from '../shell/display-provider';

export interface DashboardState {
  readonly dashboard: DashboardResponse | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly sessionExpired: boolean;
  readonly retry: () => void;
}

const SESSION_EXPIRED = 'Your session expired. Sign in again to reload the dashboard.';

function problemMessage(value: unknown): string | null {
  const parsed = ProblemSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  switch (parsed.data.code) {
    case 'date_range_too_large':
      return 'Choose a date range of 365 days or fewer.';
    case 'invalid_time_zone':
      return 'The browser time zone could not be used. Retry with a valid time zone.';
    case 'unauthenticated':
      return SESSION_EXPIRED;
    default:
      return parsed.data.message;
  }
}

/**
 * Loads the blood-pressure dashboard for the active range. A failed load is
 * reported as an error and never as an empty dashboard.
 */
export function useDashboard(
  timeZone: string | null,
  range: DisplayRange | null,
  trackerReady: boolean,
  refreshVersion: number,
): DashboardState {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!timeZone || !trackerReady || !range) {
      return;
    }
    const controller = new AbortController();
    const frame = window.requestAnimationFrame(() => {
      setLoading(true);
      setDashboard(null);
      setError(null);
      void (async () => {
        const query = new URLSearchParams({
          fromDate: range.fromDate,
          throughDate: range.throughDate,
          timeZone,
        });
        try {
          const response = await fetch(
            `${API_V1_PATHS.bloodPressureDashboard}?${query.toString()}`,
            { credentials: 'same-origin', cache: 'no-store', signal: controller.signal },
          );
          if (!response.ok) {
            const body: unknown = await response.json().catch(() => null);
            setError(
              problemMessage(body) ??
                (response.status === 401
                  ? SESSION_EXPIRED
                  : 'The dashboard could not be loaded. Retry.'),
            );
            return;
          }
          const parsed = DashboardResponseSchema.safeParse(await response.json());
          if (!parsed.success) {
            setError('The dashboard response could not be verified. Retry.');
            return;
          }
          setDashboard(parsed.data);
        } catch {
          if (!controller.signal.aborted) {
            setError('The server could not be reached. Dashboard data is unavailable.');
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      })();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [attempt, range, refreshVersion, timeZone, trackerReady]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  return {
    dashboard,
    loading,
    error,
    sessionExpired: error === SESSION_EXPIRED,
    retry,
  };
}
