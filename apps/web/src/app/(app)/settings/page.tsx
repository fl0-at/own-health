import type { Metadata } from 'next';

import { SettingsPage } from '@/components/settings/settings-page';
import { requireSession } from '@/server/auth/current-session';
import { getLanguageChoices, getTranslator } from '@/server/i18n/request-locale';
import { loadProfile, loadTimeZoneChoices } from '@/server/settings/load';

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslator())('nav.settings') };
}

export default async function Page() {
  const session = await requireSession();
  const [profile, timeZones, { languages }, t] = await Promise.all([
    loadProfile(session.user.id),
    loadTimeZoneChoices(),
    getLanguageChoices(),
    getTranslator(),
  ]);
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{t('nav.settings')}</h1>
        <p className="page-subtitle">{t('settings.subtitle')}</p>
      </header>
      <SettingsPage initialProfile={profile} timeZones={timeZones} languages={languages} />
    </>
  );
}
