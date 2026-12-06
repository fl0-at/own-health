import type { Metadata } from 'next';

import { TrackerOverview } from '@/components/dashboard/tracker-views';
import { ActiveRangeText } from '@/components/shell/active-range-text';
import { requireSession } from '@/server/auth/current-session';

export const instant = false;

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  await requireSession();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <ActiveRangeText prefix="Tracker summaries from" />
      </header>
      <TrackerOverview />
    </>
  );
}
