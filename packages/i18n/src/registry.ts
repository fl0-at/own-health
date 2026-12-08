import {
  flattenMessages,
  SOURCE_LOCALE,
  unflattenMessages,
  type Catalogue,
  type CatalogueFile,
  type MessageTree,
} from './catalogue';
import { pluralTestLocalize, pseudoLocalize } from './transform';
import { validateCatalogue, type CatalogueReport } from './validate';

/** Test-only locales, available only when test locales are enabled (never in images). */
export const PSEUDO_LOCALE = 'en-XA';
export const PLURAL_TEST_LOCALE = 'ru-x-test';

export type LocaleKind = 'shipped' | 'test';

export interface LocaleInfo {
  readonly tag: string;
  readonly name: string;
  readonly englishName: string;
  readonly direction: 'ltr';
  readonly kind: LocaleKind;
}

export interface CatalogueRegistry {
  readonly sourceLocale: string;
  /** Source language first, then the others by tag. */
  readonly locales: readonly LocaleInfo[];
  readonly tags: readonly string[];
  info(tag: string): LocaleInfo | undefined;
  /** Messages of `tag`, completed key by key from the source catalogue. */
  messages(tag: string): MessageTree;
}

export class CatalogueError extends Error {
  constructor(
    readonly fileName: string,
    readonly problems: readonly string[],
  ) {
    super(`The source catalogue ${fileName} is invalid.`);
    this.name = 'CatalogueError';
  }
}

export interface RegistryResult {
  readonly registry: CatalogueRegistry;
  /** Non-source catalogues that failed validation and are not offered. */
  readonly skipped: readonly CatalogueReport[];
}

function shippedInfo(meta: Catalogue['meta']): LocaleInfo {
  const { locale, name, englishName, direction } = meta;
  return { tag: locale, name, englishName, direction, kind: 'shipped' };
}

function completeFromSource(
  source: ReadonlyMap<string, string>,
  translated: ReadonlyMap<string, string>,
): MessageTree {
  const merged = new Map<string, string>();
  for (const [key, message] of source) merged.set(key, translated.get(key) ?? message);
  return unflattenMessages(merged);
}

/**
 * Builds the registry from catalogue files. The language list comes only from the
 * files present: adding a language is adding a file. An invalid source catalogue
 * throws {@link CatalogueError}; any other invalid catalogue is skipped and reported.
 */
export function buildRegistry(
  files: readonly CatalogueFile[],
  options: { readonly testLocales: boolean },
): RegistryResult {
  const sourceFileName = `${SOURCE_LOCALE}.json`;
  const sourceFile = files.find((file) => file.fileName === sourceFileName);
  if (!sourceFile) throw new CatalogueError(sourceFileName, ['missing']);
  const sourceReport = validateCatalogue(sourceFile, null);
  if (!sourceReport.catalogue) throw new CatalogueError(sourceFileName, sourceReport.errors);
  const source: Catalogue = sourceReport.catalogue;
  const sourceFlat = flattenMessages(source.messages);

  const entries = new Map<string, { info: LocaleInfo; messages: MessageTree }>();
  entries.set(SOURCE_LOCALE, {
    info: shippedInfo(source.meta),
    messages: source.messages,
  });
  const skipped: CatalogueReport[] = [];
  for (const file of [...files].sort((a, b) => a.fileName.localeCompare(b.fileName))) {
    if (file === sourceFile) continue;
    const report = validateCatalogue(file, source);
    if (!report.catalogue) {
      skipped.push(report);
      continue;
    }
    const { meta, messages } = report.catalogue;
    entries.set(meta.locale, {
      info: shippedInfo(meta),
      messages: completeFromSource(sourceFlat, flattenMessages(messages)),
    });
  }

  if (options.testLocales) {
    const derive = (transform: (message: string) => string) =>
      unflattenMessages(new Map([...sourceFlat].map(([key, value]) => [key, transform(value)])));
    entries.set(PSEUDO_LOCALE, {
      info: {
        tag: PSEUDO_LOCALE,
        name: 'Pseudo (en-XA)',
        englishName: 'Pseudo-locale',
        direction: 'ltr',
        kind: 'test',
      },
      messages: derive(pseudoLocalize),
    });
    entries.set(PLURAL_TEST_LOCALE, {
      info: {
        tag: PLURAL_TEST_LOCALE,
        name: 'Plural test (ru-x-test)',
        englishName: 'Plural test locale',
        direction: 'ltr',
        kind: 'test',
      },
      messages: derive((message) => pluralTestLocalize(message, PLURAL_TEST_LOCALE)),
    });
  }

  const locales = [...entries.values()].map((entry) => entry.info);
  const registry: CatalogueRegistry = {
    sourceLocale: SOURCE_LOCALE,
    locales,
    tags: locales.map((info) => info.tag),
    info: (tag) => entries.get(tag)?.info,
    messages: (tag) => (entries.get(tag) ?? entries.get(SOURCE_LOCALE))?.messages ?? {},
  };
  return { registry, skipped };
}
