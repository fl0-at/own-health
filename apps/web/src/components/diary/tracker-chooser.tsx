'use client';

import { Sheet } from '../ui/sheet';
import { useDiary } from './diary-provider';
import styles from './tracker-chooser.module.css';
import { TrackerIcon } from './tracker-icon';

export function TrackerChooser() {
  const { trackers, chooserOpen, closeSheet, chooseTracker } = useDiary();
  const active = trackers.filter((tracker) => tracker.archivedAt === null);
  return (
    <Sheet
      open={chooserOpen}
      onClose={closeSheet}
      titleId="tracker-chooser-heading"
      title="Choose a tracker"
      description="Select the tracker for your reading."
      className={styles.chooser}
    >
      <ul className={styles.list}>
        {active.map((tracker, index) => (
          <li key={tracker.id}>
            <button
              className={`button button-secondary ${styles.choice ?? ''}`}
              type="button"
              data-autofocus={index === 0 ? true : undefined}
              onClick={() => void chooseTracker(tracker.id)}
            >
              <TrackerIcon tracker={tracker} />
              <span>{tracker.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
