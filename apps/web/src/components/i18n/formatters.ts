'use client';

import { useCallback, useMemo } from 'react';
import { useLocale, useTranslations } from 'use-intl';

import { createFormatters, type Formatters } from './create-formatters';
import { renderMessage, type UiMessage } from './ui-message';

export {
  createFormatters,
  type DurationMessage,
  type Formatters,
  type Translator,
} from './create-formatters';

/** Renders message descriptors kept in state in the current language. */
export function useMessageText(): (message: UiMessage) => string {
  const t = useTranslations();
  return useCallback((message: UiMessage) => renderMessage(t, message), [t]);
}

export function useFormatters(): Formatters {
  const locale = useLocale();
  const t = useTranslations();
  return useMemo(() => createFormatters(locale, (key, values) => t(key, values)), [locale, t]);
}
