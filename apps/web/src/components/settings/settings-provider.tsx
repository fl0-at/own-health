'use client';

import { SettingsSchema, type Settings } from '@ownhealth/contracts';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import type { Loaded } from '@/settings-data';
import { uiMessage, type UiMessage } from '../i18n/ui-message';
import { readResource, ResourceFailure } from './resource';

const SettingsContext = createContext<{
  settings: Settings | null;
  error: UiMessage | null;
  expired: boolean;
  loading: boolean;
  visit: number;
  update: (value: Settings) => void;
  retry: () => Promise<void>;
} | null>(null);

export function SettingsProvider({
  initial,
  children,
}: {
  readonly initial: Loaded<Settings>;
  readonly children: ReactNode;
}) {
  const pathname = usePathname();
  // Next retains pages during navigation; a new visit must not retain unsaved form drafts.
  const [navigation, setNavigation] = useState({ pathname, visit: 0 });
  if (pathname !== navigation.pathname) {
    setNavigation({
      pathname,
      visit: navigation.visit + (navigation.pathname === '/settings' ? 1 : 0),
    });
  }
  const [settings, setSettings] = useState(initial.value);
  const [error, setError] = useState<UiMessage | null>(() =>
    initial.failed ? uiMessage('settings.error.loadFailed') : null,
  );
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const update = (value: Settings) => {
    setSettings(value);
    setError(null);
    setExpired(false);
  };
  const retry = async () => {
    setLoading(true);
    try {
      update(await readResource('/api/v1/settings', SettingsSchema));
    } catch (error) {
      setError(uiMessage('settings.error.loadFailed'));
      setExpired(error instanceof ResourceFailure && error.expired);
    } finally {
      setLoading(false);
    }
  };
  return (
    <SettingsContext.Provider
      value={{ settings, error, expired, loading, update, retry, visit: navigation.visit }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings requires SettingsProvider.');
  return context;
}
