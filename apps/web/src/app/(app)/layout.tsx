import type { ReactNode } from 'react';

import { LogoutButton } from '@/components/logout-button';
import { requireSession } from '@/server/auth/current-session';

export const instant = false;

/**
 * Shell of the authenticated area. Layouts are not re-rendered on every
 * navigation, so each page below also calls `requireSession()` itself.
 */
export default async function AuthenticatedLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await requireSession();
  return (
    <div className="page authenticated-page">
      <header className="topbar">
        <div>
          <h1 className="brand">OwnHealth</h1>
          <span className="muted">
            Signed in as <span data-testid="signed-in-email">{session.user.email}</span> (
            {session.user.name})
          </span>
        </div>
        <LogoutButton />
      </header>
      {children}
    </div>
  );
}
