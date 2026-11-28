'use client';

import { BloodPressureDashboard } from '../blood-pressure-dashboard';
import { useDiary } from './diary-provider';

/** Connects the dashboard to the shared diary state. */
export function DashboardView() {
  const { timeZone, trackerReady, dashboardRefreshVersion } = useDiary();
  return (
    <BloodPressureDashboard
      timeZone={timeZone}
      trackerReady={trackerReady}
      refreshVersion={dashboardRefreshVersion}
    />
  );
}
