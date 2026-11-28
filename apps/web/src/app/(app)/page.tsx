import type { Metadata } from 'next';

import { DashboardView } from '@/components/diary/dashboard-view';
import { requireSession } from '@/server/auth/current-session';

export const instant = false;

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  await requireSession();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <p className="page-subtitle">Your health. Your data. Blood-pressure readings over time.</p>
      </header>
      <DashboardView />
    </>
  );
}
