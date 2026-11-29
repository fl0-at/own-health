import type { Metadata } from 'next';

import { Dashboard } from '@/components/dashboard/dashboard';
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
        <ActiveRangeText prefix="Blood-pressure readings from" />
      </header>
      <Dashboard />
    </>
  );
}
