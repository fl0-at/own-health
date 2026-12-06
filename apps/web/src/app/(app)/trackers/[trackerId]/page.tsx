import { notFound } from 'next/navigation';
import * as z from 'zod';

import { Dashboard } from '@/components/dashboard/dashboard';
import { TrackerDetail } from '@/components/dashboard/tracker-views';
import { ActiveRangeText } from '@/components/shell/active-range-text';
import { requireSession } from '@/server/auth/current-session';
import { getDb } from '@/server/db';
import { getTracker } from '@/server/diary/trackers';
import { DiaryServiceError } from '@/server/diary/errors';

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
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{tracker.name}</h1>
        <ActiveRangeText
          prefix={
            tracker.kind === 'blood_pressure' ? 'Blood-pressure readings from' : 'Observations from'
          }
        />
      </header>
      {tracker.archivedAt ? (
        <p role="note">Archived tracker: entries remain available for viewing.</p>
      ) : null}
      {tracker.kind === 'blood_pressure' ? (
        <Dashboard trackerId={tracker.id} />
      ) : (
        <TrackerDetail trackerId={tracker.id} />
      )}
    </>
  );
}
