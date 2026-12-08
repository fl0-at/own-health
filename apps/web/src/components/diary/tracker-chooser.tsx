'use client';

import { useTranslations } from 'use-intl';

import { trackerDisplayName } from '../tracker-name';
import { Sheet } from '../ui/sheet';
import { useDiary } from './diary-provider';
import styles from './tracker-chooser.module.css';
import { TrackerIcon } from './tracker-icon';

export function TrackerChooser() {
  const t = useTranslations();
  const { trackers, chooserOpen, closeSheet, chooseTracker } = useDiary();
  const active = trackers.filter((tracker) => tracker.archivedAt === null);
  return (
    <Sheet
      open={chooserOpen}
      onClose={closeSheet}
      titleId="tracker-chooser-heading"
      title={t('entry.chooser.title')}
      description={t('entry.chooser.description')}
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
              <span>{trackerDisplayName(tracker, t)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
