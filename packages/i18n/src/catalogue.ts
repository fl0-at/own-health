/**
 * Message catalogues: one JSON file per language in `catalogues/`, named after its
 * language tag. `$meta` describes the language; every other key is a nested
 * message tree whose leaves are ICU MessageFormat strings.
 */

export interface MessageTree {
  readonly [key: string]: string | MessageTree;
}

export type TextDirection = 'ltr';

export interface CatalogueMeta {
  /** BCP 47 tag; equals the file name without `.json`. */
  readonly locale: string;
  /** Autonym, shown in the language picker (for example "Deutsch"). */
  readonly name: string;
  readonly englishName: string;
  readonly direction: TextDirection;
}

export interface Catalogue {
  readonly meta: CatalogueMeta;
  readonly messages: MessageTree;
}

export interface CatalogueFile {
  readonly fileName: string;
  readonly text: string;
}

/** The source language. Every other catalogue falls back to it key by key. */
export const SOURCE_LOCALE = 'en';

export const KEY_SEGMENT = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Flattens a message tree into dotted keys, in document order. */
export function flattenMessages(tree: MessageTree, prefix = ''): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const dotted = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      flat.set(dotted, value);
    } else {
      for (const [nestedKey, nestedValue] of flattenMessages(value, dotted)) {
        flat.set(nestedKey, nestedValue);
      }
    }
  }
  return flat;
}

/** Rebuilds a nested message tree from dotted keys. */
export function unflattenMessages(flat: ReadonlyMap<string, string>): MessageTree {
  const root: Record<string, unknown> = {};
  for (const [dotted, message] of flat) {
    const segments = dotted.split('.');
    const leaf = segments.pop();
    if (leaf === undefined) continue;
    let node = root;
    for (const segment of segments) {
      const next = node[segment];
      if (typeof next === 'object' && next !== null) {
        node = next as Record<string, unknown>;
      } else {
        const created: Record<string, unknown> = {};
        node[segment] = created;
        node = created;
      }
    }
    node[leaf] = message;
  }
  return root as MessageTree;
}
