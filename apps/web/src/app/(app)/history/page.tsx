import type { Metadata } from 'next';

import { HistoryView } from '@/components/diary/history-view';
import { requireSession } from '@/server/auth/current-session';

export const instant = false;

export const metadata: Metadata = { title: 'History' };

export default async function HistoryPage() {
  await requireSession();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">History</h1>
        <p className="page-subtitle">Every blood-pressure reading, newest first.</p>
      </header>
      <HistoryView />
    </>
  );
}
