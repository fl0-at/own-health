import type { Metadata } from 'next';

import { TrackerOverview } from '@/components/dashboard/tracker-views';
import { ActiveRangeText } from '@/components/shell/active-range-text';
import { requireSession } from '@/server/auth/current-session';
import { getTranslator } from '@/server/i18n/request-locale';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator())('nav.dashboard') };
}

export default async function DashboardPage() {
  await requireSession();
  const t = await getTranslator();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{t('nav.dashboard')}</h1>
        <ActiveRangeText context="dashboard" />
      </header>
      <TrackerOverview />
    </>
  );
}
