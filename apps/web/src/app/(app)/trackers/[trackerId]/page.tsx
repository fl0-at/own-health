import { notFound } from 'next/navigation';
import * as z from 'zod';

import { Dashboard } from '@/components/dashboard/dashboard';
import { TrackerDetail } from '@/components/dashboard/tracker-views';
import { ActiveRangeText } from '@/components/shell/active-range-text';
import { trackerDisplayName } from '@/components/tracker-name';
import { requireSession } from '@/server/auth/current-session';
import { getDb } from '@/server/db';
import { getTracker } from '@/server/diary/trackers';
import { DiaryServiceError } from '@/server/diary/errors';
import { getTranslator } from '@/server/i18n/request-locale';

export const instant = false;

export default async function TrackerPage({
  params,
}: {
  readonly params: Promise<{ trackerId: string }>;
}) {
  const session = await requireSession();
  const id = z.uuid().safeParse((await params).trackerId);
  if (!id.success) notFound();
  const tracker = await getTracker(getDb(), session.user.id, id.data).catch((error) => {
    if (error instanceof DiaryServiceError && error.status === 404) notFound();
    throw error;
  });
  const t = await getTranslator();
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{trackerDisplayName(tracker, t)}</h1>
        <ActiveRangeText context={tracker.kind === 'blood_pressure' ? 'bloodPressure' : 'other'} />
      </header>
      {tracker.archivedAt ? <p role="note">{t('trackerPage.archived')}</p> : null}
      {tracker.kind === 'blood_pressure' ? (
        <Dashboard trackerId={tracker.id} />
      ) : (
        <TrackerDetail trackerId={tracker.id} />
      )}
    </>
  );
}
