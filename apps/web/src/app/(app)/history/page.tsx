import type { Metadata } from 'next';

import { HistoryView } from '@/components/diary/history-view';
import { ActiveRangeText } from '@/components/shell/active-range-text';
import { requireSession } from '@/server/auth/current-session';

export const instant = false;

export const metadata: Metadata = { title: 'History' };

export default async function HistoryPage() {
  await requireSession();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">History</h1>
        <ActiveRangeText prefix="Every blood-pressure reading from" />
      </header>
      <HistoryView />
    </>
  );
}
