import type { Metadata } from 'next';

import { SettingsPage } from '@/components/settings/settings-page';
import { requireSession } from '@/server/auth/current-session';
import { getLanguageChoices } from '@/server/i18n/request-locale';
import { loadProfile, loadTimeZoneChoices } from '@/server/settings/load';

export const instant = false;
export const metadata: Metadata = { title: 'Settings' };

export default async function Page() {
  const session = await requireSession();
  const [profile, timeZones, { languages }] = await Promise.all([
    loadProfile(session.user.id),
    loadTimeZoneChoices(),
    getLanguageChoices(),
  ]);
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Display preferences and optional profile data.</p>
      </header>
      <SettingsPage initialProfile={profile} timeZones={timeZones} languages={languages} />
    </>
  );
}
