import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { DiaryNotice } from '@/components/diary/diary-notice';
import { DiaryProvider } from '@/components/diary/diary-provider';
import { EntrySheet } from '@/components/diary/entry-sheet';
import { TrackerStatus } from '@/components/diary/tracker-status';
import { LogoutButton } from '@/components/logout-button';
import { BottomNav, SideNav } from '@/components/shell/navigation';
import { DateRangeSelector } from '@/components/shell/date-range-selector';
import { DisplayProvider } from '@/components/shell/display-provider';
import {
  AddReadingButton,
  DeviceTimeZoneNote,
  TimeZoneChip,
} from '@/components/shell/top-bar-actions';
import { ThemeSelect } from '@/components/theme-select';
import { BrandMark } from '@/components/ui/icons';
import { ConfirmProvider } from '@/components/ui/confirm-dialog';
import { requireSession } from '@/server/auth/current-session';
import { getTranslator } from '@/server/i18n/request-locale';
import { loadSettings } from '@/server/settings/load';
import { SettingsProvider } from '@/components/settings/settings-provider';
import { SettingsLink } from '@/components/shell/top-bar-actions';
import { parseThemeCookie, THEME_COOKIE_NAME } from '@/theme-cookie';

export const instant = false;

/**
 * App shell of the authenticated area: sidebar (desktop), rail (tablet) or
 * bottom navigation (phone), a top bar, and the entry sheet. Layouts are not
 * re-rendered on every navigation, so each page below also calls
 * `requireSession()` itself.
 */
export default async function AuthenticatedLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await requireSession();
  const settings = await loadSettings(session.user.id);
  const theme = parseThemeCookie((await cookies()).get(THEME_COOKIE_NAME)?.value) ?? 'system';
  const t = await getTranslator();
  return (
    <SettingsProvider initial={settings}>
      <DisplayProvider>
        <ConfirmProvider>
          <DiaryProvider>
            <a className="skip-link" href="#main">
              {t('shell.skipToContent')}
            </a>
            <div className="app-shell">
              <aside className="sidebar">
                <div className="sidebar-inner">
                  <p className="brand">
                    <BrandMark className="brand-mark" />
                    <span className="brand-name">OwnHealth</span>
                  </p>
                  <SideNav />
                </div>
              </aside>
              <div className="app-column">
                <header className="top-bar">
                  <p className="brand top-bar-brand">
                    <BrandMark className="brand-mark" />
                    <span className="brand-name">OwnHealth</span>
                  </p>
                  <div className="top-bar-context">
                    <DateRangeSelector />
                    <TimeZoneChip />
                  </div>
                  <div className="top-bar-actions">
                    <AddReadingButton />
                    <ThemeSelect initial={theme} />
                    <SettingsLink />
                    <p className="account">
                      <span className="account-identity">
                        {t.rich('shell.signedInAs', {
                          identity: (chunks) => <span data-testid="signed-in-email">{chunks}</span>,
                          email: session.user.email,
                          name: session.user.name,
                        })}
                      </span>
                    </p>
                    <LogoutButton />
                  </div>
                </header>
                <main id="main" className="app-content" tabIndex={-1}>
                  <DeviceTimeZoneNote />
                  <TrackerStatus inPage />
                  <DiaryNotice />
                  {children}
                </main>
              </div>
              <BottomNav />
            </div>
            <EntrySheet />
          </DiaryProvider>
        </ConfirmProvider>
      </DisplayProvider>
    </SettingsProvider>
  );
}
