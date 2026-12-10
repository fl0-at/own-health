import type { Metadata } from 'next';

import { HistoryView } from '@/components/diary/history-view';
import { ActiveRangeText } from '@/components/shell/active-range-text';
import { requireSession } from '@/server/auth/current-session';
import { getTranslator } from '@/server/i18n/request-locale';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator())('nav.history') };
}

export default async function HistoryPage() {
  await requireSession();
  const t = await getTranslator();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{t('nav.history')}</h1>
        <ActiveRangeText context="history" />
      </header>
      <HistoryView />
    </>
  );
}
