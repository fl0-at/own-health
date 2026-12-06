import type { Metadata } from 'next';

import { SettingsPage } from '@/components/settings/settings-page';
import { requireSession } from '@/server/auth/current-session';
import { loadProfile } from '@/server/settings/load';

export const instant = false;
export const metadata: Metadata = { title: 'Settings' };

export default async function Page() {
  const session = await requireSession();
  const profile = await loadProfile(session.user.id);
  return (
    <>
      <header className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Display preferences and optional profile data.</p>
      </header>
      <SettingsPage initialProfile={profile} />
    </>
  );
}
