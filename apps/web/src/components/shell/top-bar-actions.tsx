'use client';

import { sameTimeZone } from '@ownhealth/domain';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';

import { useDiary } from '../diary/diary-provider';
import { GlobeIcon, PlusIcon, SettingsIcon } from '../ui/icons';
import { useDisplay } from './display-provider';
import styles from './top-bar-actions.module.css';

export function SettingsLink() {
  const t = useTranslations();
  const pathname = usePathname();
  return (
    <Link
      className={`button button-secondary ${styles.settings}`}
      href="/settings"
      aria-label={t('nav.settings')}
      aria-current={pathname === '/settings' ? 'page' : undefined}
    >
      <SettingsIcon />
    </Link>
  );
}

/** Primary action of the top bar on tablet and desktop. */
export function AddReadingButton() {
  const t = useTranslations();
  const { openSheet } = useDiary();
  return (
    <button className="button add-reading-button" type="button" onClick={openSheet}>
      <PlusIcon />
      <span>{t('shell.addReading')}</span>
    </button>
  );
}

/** Display time zone of dates and days on screen (the settings zone); opens Settings. */
export function TimeZoneChip() {
  const t = useTranslations();
  const { timeZone } = useDisplay();
  const pathname = usePathname();
  return (
    <Link
      className="chip time-zone-chip"
      href="/settings"
      aria-current={pathname === '/settings' ? 'page' : undefined}
    >
      <GlobeIcon />
      {t.rich('shell.timeZoneChip', {
        zone: timeZone ?? t('common.unavailable'),
        hidden: (chunks) => <span className="visually-hidden">{chunks}</span>,
        name: (chunks) => <span className="time-zone-name">{chunks}</span>,
      })}
    </Link>
  );
}

/** Says so in plain text when this device's zone is not the settings zone. */
export function DeviceTimeZoneNote() {
  const t = useTranslations();
  const { timeZone, deviceTimeZone } = useDisplay();
  if (!timeZone || !deviceTimeZone || sameTimeZone(timeZone, deviceTimeZone)) return null;
  return (
    <p className={styles.deviceNote} data-testid="device-time-zone-note">
      {t('shell.deviceTimeZone', { deviceZone: deviceTimeZone, zone: timeZone })}
    </p>
  );
}
