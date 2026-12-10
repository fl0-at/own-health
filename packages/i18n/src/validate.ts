import {
  flattenMessages,
  KEY_SEGMENT,
  SOURCE_LOCALE,
  type Catalogue,
  type CatalogueFile,
  type MessageTree,
} from './catalogue';
import { messageSignature, parseMessage, pluralProblems } from './icu';

/** Shipped catalogues use language-only tags (ADR 0012). */
export const SHIPPED_LOCALE_TAG = /^[a-z]{2,3}$/;

export interface CatalogueReport {
  readonly fileName: string;
  /** Problems that make the catalogue unusable: it is skipped (or, for `en`, fatal). */
  readonly errors: readonly string[];
  /** Source keys without a translation. At runtime they fall back to `en`. */
  readonly missingKeys: readonly string[];
  /** Keys that do not exist in the source. At runtime they are ignored. */
  readonly extraKeys: readonly string[];
  readonly catalogue: Catalogue | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readTree(value: Record<string, unknown>, path: string, errors: string[]): MessageTree {
  const tree: Record<string, string | MessageTree> = {};
  for (const [key, child] of Object.entries(value)) {
    const dotted = path ? `${path}.${key}` : key;
    if (!KEY_SEGMENT.test(key)) {
      errors.push(`invalid key segment "${dotted}"`);
    } else if (typeof child === 'string') {
      tree[key] = child;
    } else if (isRecord(child)) {
      tree[key] = readTree(child, dotted, errors);
    } else {
      errors.push(`"${dotted}" must be a string or an object`);
    }
  }
  return tree;
}

function readMeta(value: unknown, fileName: string, errors: string[]): Catalogue['meta'] | null {
  if (!isRecord(value)) {
    errors.push('missing $meta');
    return null;
  }
  const { locale, name, englishName, direction } = value;
  if (typeof locale !== 'string' || !SHIPPED_LOCALE_TAG.test(locale)) {
    errors.push('$meta.locale must be a lowercase language-only tag');
    return null;
  }
  let canonical: string | undefined;
  try {
    canonical = Intl.getCanonicalLocales(locale)[0];
  } catch {
    canonical = undefined;
  }
  if (canonical !== locale) errors.push('$meta.locale is not a canonical language tag');
  if (fileName !== `${locale}.json`) errors.push('file name must be <$meta.locale>.json');
  if (typeof name !== 'string' || name.trim() === '') errors.push('$meta.name is required');
  if (typeof englishName !== 'string' || englishName.trim() === '') {
    errors.push('$meta.englishName is required');
  }
  if (direction !== 'ltr') {
    errors.push('$meta.direction must be "ltr" (right-to-left is not supported yet)');
  }
  for (const key of Object.keys(value)) {
    if (!['locale', 'name', 'englishName', 'direction'].includes(key)) {
      errors.push(`unknown $meta field "${key}"`);
    }
  }
  return errors.length > 0
    ? null
    : { locale, name: String(name), englishName: String(englishName), direction: 'ltr' };
}

function sameSignature(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...a].every(([name, kind]) => b.get(name) === kind);
}

function describeSignature(signature: ReadonlyMap<string, string>): string {
  return [...signature].map(([name, kind]) => `${name}:${kind}`).join(', ') || 'none';
}

/** Validates message syntax, placeholders and plural categories of one locale's messages. */
export function validateMessages(
  locale: string,
  messages: ReadonlyMap<string, string>,
  source: ReadonlyMap<string, string> | null,
): string[] {
  const errors: string[] = [];
  for (const [key, message] of messages) {
    let ast;
    try {
      ast = parseMessage(message);
    } catch (error) {
      errors.push(`"${key}": invalid ICU syntax (${error instanceof Error ? error.message : ''})`);
      continue;
    }
    for (const problem of pluralProblems(locale, ast)) errors.push(`"${key}": ${problem}`);
    const sourceMessage = source?.get(key);
    if (sourceMessage !== undefined) {
      const expected = messageSignature(parseMessage(sourceMessage));
      const actual = messageSignature(ast);
      if (!sameSignature(expected, actual)) {
        errors.push(
          `"${key}": placeholders ${describeSignature(actual)} differ from source ${describeSignature(expected)}`,
        );
      }
    }
  }
  return errors;
}

/**
 * Validates one catalogue file. `source` is the validated `en` catalogue, or null
 * when validating `en` itself.
 */
export function validateCatalogue(file: CatalogueFile, source: Catalogue | null): CatalogueReport {
  const errors: string[] = [];
  const empty = { fileName: file.fileName, missingKeys: [], extraKeys: [], catalogue: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(file.text);
  } catch {
    return { ...empty, errors: ['not valid JSON'] };
  }
  if (!isRecord(parsed)) return { ...empty, errors: ['must be a JSON object'] };
  const { $meta, ...rest } = parsed;
  const meta = readMeta($meta, file.fileName, errors);
  const messages = readTree(rest, '', errors);
  if (!meta) return { ...empty, errors };
  if (source === null && meta.locale !== SOURCE_LOCALE) {
    errors.push(`the source catalogue must be ${SOURCE_LOCALE}`);
  }

  const flat = flattenMessages(messages);
  const sourceFlat = source ? flattenMessages(source.messages) : null;
  errors.push(...validateMessages(meta.locale, flat, sourceFlat));
  const missingKeys = sourceFlat ? [...sourceFlat.keys()].filter((key) => !flat.has(key)) : [];
  const extraKeys = sourceFlat ? [...flat.keys()].filter((key) => !sourceFlat.has(key)) : [];
  return {
    fileName: file.fileName,
    errors,
    missingKeys,
    extraKeys,
    catalogue: errors.length === 0 ? { meta, messages } : null,
  };
}
