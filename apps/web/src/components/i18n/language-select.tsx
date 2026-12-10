'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { useTranslations } from 'use-intl';

import { writeLocaleCookie } from './i18n-provider';
import styles from './language-select.module.css';

export interface LanguageOption {
  readonly tag: string;
  /** The language's own name (autonym), marked with its tag for assistive technology. */
  readonly name: string;
}

/**
 * Language picker for signed-out pages. It stores only the language on this device
 * (docs/adr/0012); an empty choice forgets it and follows the browser again.
 */
export function LanguageSelect({
  languages,
  initial,
}: {
  readonly languages: readonly LanguageOption[];
  readonly initial: string | null;
}) {
  const t = useTranslations();
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(initial ?? '');
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{t('language.label')}</label>
      <select
        id={id}
        className="select select-compact"
        value={value}
        aria-describedby={`${id}-help`}
        onChange={(event) => {
          setValue(event.target.value);
          writeLocaleCookie(event.target.value || null);
          router.refresh();
        }}
      >
        <option value="">{t('language.browser')}</option>
        {languages.map((language) => (
          <option key={language.tag} value={language.tag} lang={language.tag}>
            {language.name}
          </option>
        ))}
      </select>
      <p className="field-hint" id={`${id}-help`}>
        {t('language.help')}
      </p>
    </div>
  );
}
