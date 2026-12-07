'use client';

import { sameTimeZone } from '@ownhealth/domain';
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

/** Display time zone of dates and days on screen (the settings zone); opens Settings. */
export function TimeZoneChip() {
  const { timeZone } = useDisplay();
  const pathname = usePathname();
  return (
    <Link
      className="chip time-zone-chip"
      href="/settings"
      aria-current={pathname === '/settings' ? 'page' : undefined}
    >
      <GlobeIcon />
      <span className="visually-hidden">Display time zone: </span>
      <span className="time-zone-name">{timeZone ?? 'Unavailable'}</span>
      <span className="visually-hidden"> (change in Settings)</span>
    </Link>
  );
}

/** Says so in plain text when this device's zone is not the settings zone. */
export function DeviceTimeZoneNote() {
  const { timeZone, deviceTimeZone } = useDisplay();
  if (!timeZone || !deviceTimeZone || sameTimeZone(timeZone, deviceTimeZone)) return null;
  return (
    <p className={styles.deviceNote} data-testid="device-time-zone-note">
      This device is in {deviceTimeZone}. Dates and days are shown in {timeZone}, the zone in
      Settings; new entries record the device zone.
    </p>
  );
}
