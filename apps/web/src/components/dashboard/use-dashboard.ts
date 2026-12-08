'use client';

import {
  API_V1_PATHS,
  TrackerDetailResponseSchema,
  ProblemSchema,
  type DashboardResponse,
  type ProblemCode,
} from '@ownhealth/contracts';
import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import type { DisplayRange } from '../shell/display-provider';
import { useDiary } from '../diary/diary-provider';

export interface DashboardState {
  readonly dashboard: DashboardResponse | null;
  readonly loading: boolean;
  readonly error: DashboardError | null;
  readonly sessionExpired: boolean;
  readonly retry: () => void;
}

/** Catalogue keys for a failed dashboard load; other problems use their code's message. */
export type DashboardError =
  | 'dashboard.error.sessionExpired'
  | 'dashboard.error.tooLarge'
  | 'dashboard.error.invalidTimeZone'
  | 'dashboard.error.loadFailed'
  | 'dashboard.error.unverified'
  | 'dashboard.error.unreachable'
  | `errors.${ProblemCode}`;

const SESSION_EXPIRED = 'dashboard.error.sessionExpired';

function problemMessage(value: unknown): DashboardError | null {
  const parsed = ProblemSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  switch (parsed.data.code) {
    case 'date_range_too_large':
      return 'dashboard.error.tooLarge';
    case 'invalid_time_zone':
      return 'dashboard.error.invalidTimeZone';
    case 'unauthenticated':
      return SESSION_EXPIRED;
    default:
      return `errors.${parsed.data.code}`;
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
  trackerId?: string,
): DashboardState {
  const pathname = usePathname();
  const { trackers } = useDiary();
  const bpId = trackers.find((tracker) => tracker.builtinKey === 'blood_pressure')?.id;
  const selectedId = trackerId ?? bpId;
  const visible = pathname === `/trackers/${selectedId ?? ''}`;
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<DashboardError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!visible || !selectedId || !timeZone || !trackerReady || !range) {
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
            `${API_V1_PATHS.trackerDetail.replace('{trackerId}', selectedId)}?${query.toString()}`,
            { credentials: 'same-origin', cache: 'no-store', signal: controller.signal },
          );
          if (!response.ok) {
            const body: unknown = await response.json().catch(() => null);
            setError(
              problemMessage(body) ??
                (response.status === 401 ? SESSION_EXPIRED : 'dashboard.error.loadFailed'),
            );
            return;
          }
          const body: unknown = await response.json();
          const detail = TrackerDetailResponseSchema.safeParse(body);
          if (!detail.success || !('dashboard' in detail.data)) {
            setError('dashboard.error.unverified');
            return;
          }
          setDashboard(detail.data.dashboard);
        } catch {
          if (!controller.signal.aborted) {
            setError('dashboard.error.unreachable');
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
  }, [attempt, range, refreshVersion, timeZone, trackerReady, selectedId, visible]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  return {
    dashboard,
    loading,
    error,
    sessionExpired: error === SESSION_EXPIRED,
    retry,
  };
}
