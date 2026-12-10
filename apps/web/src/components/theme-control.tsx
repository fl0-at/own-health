'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { monitor, moon, sun } from '@ownhealth/icons';
import { useTranslations } from 'use-intl';

import {
  parseThemeCookie,
  THEME_COOKIE_MAX_AGE_SECONDS,
  THEME_COOKIE_NAME,
  type ThemePreference,
} from '@/theme-cookie';

import { Icon } from './ui/icon';
import styles from './theme-control.module.css';

const OPTIONS: readonly ThemePreference[] = ['system', 'light', 'dark'];
const ICONS = { system: monitor, light: sun, dark: moon } as const;
const CHANGE_EVENT = 'ownhealth:theme-change';

function writePreference(preference: ThemePreference): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const root = document.documentElement;
  if (preference === 'system') {
    document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    delete root.dataset['theme'];
  } else {
    document.cookie = `${THEME_COOKIE_NAME}=${preference}; Path=/; Max-Age=${String(THEME_COOKIE_MAX_AGE_SECONDS)}; SameSite=Lax${secure}`;
    root.dataset['theme'] = preference;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

/** The choice as the server rendered it (`data-theme` on `<html>`), shared by every control. */
function useThemePreference(initial: ThemePreference): ThemePreference {
  return useSyncExternalStore(
    subscribe,
    () => parseThemeCookie(document.documentElement.dataset['theme']) ?? 'system',
    () => initial,
  );
}

function useThemeLabel(): (preference: ThemePreference) => string {
  const t = useTranslations();
  return (preference) =>
    preference === 'dark'
      ? t('shell.theme.dark')
      : preference === 'light'
        ? t('shell.theme.light')
        : t('shell.theme.system');
}

/**
 * The three theme options as a radio group. A choice applies at once and stores only the
 * theme on this device (docs/adr/0009). The checked option shows its radio, a filled icon
 * and a selected fill, so the state never rests on colour or the icon alone.
 */
export function ThemeChoice({
  initial,
  layout = 'row',
}: {
  readonly initial: ThemePreference;
  readonly layout?: 'row' | 'column';
}) {
  const t = useTranslations();
  const label = useThemeLabel();
  const name = useId();
  const preference = useThemePreference(initial);
  return (
    <fieldset className={styles.choice}>
      <legend className={styles.legend}>{t('shell.theme.label')}</legend>
      <div className={layout === 'column' ? styles.column : styles.row}>
        {OPTIONS.map((option) => {
          const checked = preference === option;
          return (
            <label key={option} className={styles.option}>
              <input
                type="radio"
                name={name}
                value={option}
                checked={checked}
                onChange={() => writePreference(option)}
              />
              {checked ? (
                <Icon icon={ICONS[option]} weight="fill" />
              ) : (
                <Icon icon={ICONS[option]} />
              )}
              <span>{label(option)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Top-bar theme control on every layout: a 44 px button showing the current choice that
 * opens a non-modal panel with the options. Escape or a click outside closes it.
 */
export function ThemeMenu({ initial }: { readonly initial: ThemePreference }) {
  const t = useTranslations();
  const label = useThemeLabel();
  const preference = useThemePreference(initial);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    function closeOnOutsidePointer(event: PointerEvent): void {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
  }

  return (
    <div className={styles.menu} ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        className={`button button-secondary ${styles.trigger}`}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        <Icon icon={ICONS[preference]} />
        <span className="visually-hidden">
          {t('shell.theme.current', { theme: label(preference) })}
        </span>
      </button>
      <div id={panelId} className={styles.panel} hidden={!open}>
        <ThemeChoice initial={initial} layout="column" />
      </div>
    </div>
  );
}
