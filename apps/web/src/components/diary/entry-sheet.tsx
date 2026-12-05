'use client';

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
            ? 'Edit reading'
            : draftTracker && draftTracker.kind !== 'blood_pressure'
              ? `Add ${draftTracker.name}`
              : 'Add a blood-pressure reading'
        }
        description="Measurements are saved exactly as entered."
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
                Change tracker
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
