'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'use-intl';

import { createFormatters, type Formatters } from './create-formatters';

export {
  createFormatters,
  type DurationMessage,
  type Formatters,
  type Translator,
} from './create-formatters';
export function useFormatters(): Formatters {
  const locale = useLocale();
  const t = useTranslations();
  return useMemo(() => createFormatters(locale, (key, values) => t(key, values)), [locale, t]);
}
