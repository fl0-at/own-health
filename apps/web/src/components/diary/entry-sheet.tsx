'use client';

import { Sheet } from '../ui/sheet';
import { useDiary } from './diary-provider';
import { TrackerStatus } from './tracker-status';
import { TRACKER_WEB_REGISTRY } from './tracker-registry';

const BloodPressureForm = TRACKER_WEB_REGISTRY.blood_pressure.form;

/**
 * The entry form hosted in a Sheet (slide-over on desktop, bottom sheet on phones).
 * Until the tracker is ready the open sheet explains why; while closed it
 * renders no setup panel, because the page already shows one.
 */
export function EntrySheet() {
  const { sheetOpen, closeSheet, editing, trackerReady } = useDiary();
  return (
    <Sheet
      open={sheetOpen}
      onClose={closeSheet}
      titleId="entry-heading"
      title={editing ? 'Edit reading' : 'Add a blood-pressure reading'}
      description="Measurements are saved exactly as entered."
    >
      {trackerReady ? <BloodPressureForm /> : sheetOpen ? <TrackerStatus /> : null}
    </Sheet>
  );
}
