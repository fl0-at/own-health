import type { Metadata } from 'next';
import { cookies } from 'next/headers';

import { SettingsPage } from '@/components/settings/settings-page';
import { requireSession } from '@/server/auth/current-session';
import { getLanguageChoices, getTranslator } from '@/server/i18n/request-locale';
import { loadProfile, loadTimeZoneChoices } from '@/server/settings/load';
import { parseThemeCookie, THEME_COOKIE_NAME } from '@/theme-cookie';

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
  const theme = parseThemeCookie((await cookies()).get(THEME_COOKIE_NAME)?.value) ?? 'system';
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{t('nav.settings')}</h1>
        <p className="page-subtitle">{t('settings.subtitle')}</p>
      </header>
      <SettingsPage
        initialProfile={profile}
        timeZones={timeZones}
        languages={languages}
        theme={theme}
      />
    </>
  );
}
