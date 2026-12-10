/** Locale negotiation (RFC 4647 lookup) and the request-locale fallback chain. */

export type LocaleSource = 'default' | 'inferred' | 'user';

const MAX_LANGUAGE_RANGES = 32;

/** Language ranges of an Accept-Language header, by descending quality; `*` is dropped. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  return (header ?? '')
    .split(',')
    .slice(0, MAX_LANGUAGE_RANGES)
    .map((item, index) => {
      const [tag = '', ...parameters] = item.trim().split(';');
      const quality =
        parameters.length === 0 ? 1 : Number(parameters[0]?.trim().replace(/^q=/i, ''));
      return { tag: tag.trim(), quality, index };
    })
    .filter(({ tag, quality }) => tag !== '*' && tag !== '' && quality > 0 && quality <= 1)
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map(({ tag }) => tag);
}

export function canonicalLocale(tag: string): string | null {
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * RFC 4647 lookup: the first requested tag that, after truncating subtags from the
 * end, equals an available tag. `de-AT` finds `de`; `de` never finds `de-AT`.
 */
export function negotiateLocale(
  requested: readonly string[],
  available: readonly string[],
): string | null {
  const byLowerCase = new Map(available.map((tag) => [tag.toLowerCase(), tag]));
  for (const tag of requested) {
    const canonical = canonicalLocale(tag);
    if (canonical === null) continue;
    const subtags = canonical.toLowerCase().split('-');
    while (subtags.length > 0) {
      const match = byLowerCase.get(subtags.join('-'));
      if (match !== undefined) return match;
      subtags.pop();
      if (subtags.at(-1)?.length === 1) subtags.pop();
    }
  }
  return null;
}

export interface LocaleInputs {
  readonly account?: { readonly locale: string; readonly source: LocaleSource } | null;
  readonly cookie?: string | null;
  readonly acceptLanguage?: string | null;
}

export type LocaleOrigin = 'account' | 'cookie' | 'browser' | 'fallback';

/**
 * The UI language of a request: an explicit account choice, then the locale cookie,
 * then a locale inferred at sign-in, then Accept-Language, then `fallback`.
 * Stored tags (account and cookie) are used only when they name an available locale
 * exactly; an unavailable one is ignored, never truncated into another catalogue.
 * Only Accept-Language uses RFC 4647 lookup.
 */
export function resolveLocale(
  inputs: LocaleInputs,
  available: readonly string[],
  fallback: string,
): { locale: string; origin: LocaleOrigin } {
  const pick = (tag: string | null | undefined): string | null =>
    tag && available.includes(tag) ? tag : null;
  const account = inputs.account;
  const candidates: [string | null, LocaleOrigin][] = [
    [account?.source === 'user' ? pick(account.locale) : null, 'account'],
    [pick(inputs.cookie), 'cookie'],
    [account?.source === 'inferred' ? pick(account.locale) : null, 'account'],
    [negotiateLocale(parseAcceptLanguage(inputs.acceptLanguage), available), 'browser'],
  ];
  for (const [locale, origin] of candidates) {
    if (locale !== null) return { locale, origin };
  }
  return { locale: fallback, origin: 'fallback' };
}
