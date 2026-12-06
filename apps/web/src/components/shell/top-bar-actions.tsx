'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useDiary } from '../diary/diary-provider';
import { GlobeIcon, PlusIcon, SettingsIcon } from '../ui/icons';
import { useDisplay } from './display-provider';
import styles from './top-bar-actions.module.css';

export function SettingsLink() {
  const pathname = usePathname();
  return (
    <Link
      className={`button button-secondary ${styles.settings}`}
      href="/settings"
      aria-label="Settings"
      aria-current={pathname === '/settings' ? 'page' : undefined}
    >
      <SettingsIcon />
    </Link>
  );
}

/** Primary action of the top bar on tablet and desktop. */
export function AddReadingButton() {
  const { openSheet } = useDiary();
  return (
    <button className="button add-reading-button" type="button" onClick={openSheet}>
      <PlusIcon />
      <span>Add reading</span>
    </button>
  );
}

/** Display time zone of dates and times on screen (the browser's zone). */
export function TimeZoneChip() {
  const { timeZone } = useDisplay();
  return (
    <p className="chip time-zone-chip">
      <GlobeIcon />
      <span className="visually-hidden">Display time zone: </span>
      <span>{timeZone ?? 'Detecting…'}</span>
    </p>
  );
}
