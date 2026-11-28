'use client';

import { useId, useState } from 'react';

import {
  parseThemeCookie,
  THEME_COOKIE_MAX_AGE_SECONDS,
  THEME_COOKIE_NAME,
  type ThemePreference,
} from '@/theme-cookie';

const OPTIONS: readonly { readonly value: ThemePreference; readonly label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

function writePreference(preference: ThemePreference): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const root = document.documentElement;
  if (preference === 'system') {
    document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    delete root.dataset['theme'];
    return;
  }
  document.cookie = `${THEME_COOKIE_NAME}=${preference}; Path=/; Max-Age=${String(THEME_COOKIE_MAX_AGE_SECONDS)}; SameSite=Lax${secure}`;
  root.dataset['theme'] = preference;
}

/** Theme control. Stores nothing but the theme choice (docs/adr/0009). */
export function ThemeSelect({ initial }: { readonly initial: ThemePreference }) {
  const id = useId();
  const [preference, setPreference] = useState<ThemePreference>(initial);

  return (
    <div className="theme-select">
      <label className="visually-hidden" htmlFor={id}>
        Theme
      </label>
      <select
        id={id}
        className="select select-compact"
        value={preference}
        onChange={(event) => {
          const next = parseThemeCookie(event.target.value) ?? 'system';
          setPreference(next);
          writePreference(next);
        }}
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label} theme
          </option>
        ))}
      </select>
    </div>
  );
}
