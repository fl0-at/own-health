'use client';

import { useTranslations } from 'use-intl';

import { trackerDisplayName } from '../tracker-name';
import { Sheet } from '../ui/sheet';
import { useDiary } from './diary-provider';
import { TrackerStatus } from './tracker-status';
import { TRACKER_WEB_REGISTRY } from './tracker-registry';
import { TrackerChooser } from './tracker-chooser';

/**
 * The entry form hosted in a Sheet (slide-over on desktop, bottom sheet on phones).
 * Until the tracker is ready the open sheet explains why; while closed it
 * renders no setup panel, because the page already shows one.
 */
export function EntrySheet() {
  const t = useTranslations();
  const {
    sheetOpen,
    closeSheet,
    genericEditing: editing,
    trackerReady,
    draftTracker,
    trackers,
    formLocked,
    openSheet,
  } = useDiary();
  const Form = TRACKER_WEB_REGISTRY[draftTracker?.kind ?? 'blood_pressure'].form;
  return (
    <>
      <TrackerChooser />
      <Sheet
        open={sheetOpen}
        onClose={closeSheet}
        titleId="entry-heading"
        title={
          editing
            ? t('entry.sheet.edit')
            : draftTracker && draftTracker.kind !== 'blood_pressure'
              ? t('entry.sheet.add', { tracker: trackerDisplayName(draftTracker, t) })
              : t('entry.sheet.addBloodPressure')
        }
        description={t('entry.sheet.description')}
      >
        {trackerReady ? (
          <>
            {draftTracker &&
            trackers.filter((tracker) => tracker.archivedAt === null).length > 1 ? (
              <button
                className="button button-secondary"
                type="button"
                disabled={formLocked}
                onClick={openSheet}
              >
                {t('entry.sheet.changeTracker')}
              </button>
            ) : null}
            <Form />
          </>
        ) : sheetOpen ? (
          <TrackerStatus />
        ) : null}
      </Sheet>
    </>
  );
}
