import {
  parse,
  TYPE,
  type MessageFormatElement,
  type PluralOrSelectOption,
} from '@formatjs/icu-messageformat-parser';

export type ArgumentKind =
  'plain' | 'number' | 'date' | 'time' | 'plural' | 'selectordinal' | 'select' | 'tag';

export function parseMessage(message: string): MessageFormatElement[] {
  return parse(message, { requiresOtherClause: true, shouldParseSkeletons: false });
}

function kindOf(element: MessageFormatElement): ArgumentKind | null {
  switch (element.type) {
    case TYPE.argument:
      return 'plain';
    case TYPE.number:
      return 'number';
    case TYPE.date:
      return 'date';
    case TYPE.time:
      return 'time';
    case TYPE.plural:
      return element.pluralType === 'ordinal' ? 'selectordinal' : 'plural';
    case TYPE.select:
      return 'select';
    case TYPE.tag:
      return 'tag';
    default:
      return null;
  }
}

/**
 * Usages a selector makes redundant: a plural argument shown as `{n}` or `{n, number}`
 * displays the same number as `#`, and a select argument shown as `{s}` is its string.
 */
const ABSORBED: Partial<Record<ArgumentKind, readonly ArgumentKind[]>> = {
  plural: ['plain', 'number'],
  selectordinal: ['plain', 'number'],
  select: ['plain'],
};

/**
 * Placeholder signature of a message: every argument and rich-text tag with the kinds
 * it is used as (`plain`, `number`, `date`, `time`, `plural`, `selectordinal`, `select`,
 * `tag`). Select arguments also list their case keys, from every select on that argument
 * including nested ones, because the caller passes exactly those values. Plural
 * categories are not part of the signature: they are locale-specific
 * ({@link pluralProblems}). A translation must have exactly the signature of its source.
 */
export function messageSignature(ast: readonly MessageFormatElement[]): Map<string, string> {
  const kinds = new Map<string, Set<ArgumentKind>>();
  const selectKeys = new Map<string, Set<string>>();
  const visit = (elements: readonly MessageFormatElement[]): void => {
    for (const element of elements) {
      const kind = kindOf(element);
      if (kind !== null && 'value' in element) {
        const name = kind === 'tag' ? `<${element.value}>` : element.value;
        const used = kinds.get(name) ?? new Set<ArgumentKind>();
        used.add(kind);
        kinds.set(name, used);
      }
      if (element.type === TYPE.select) {
        const keys = selectKeys.get(element.value) ?? new Set<string>();
        for (const key of Object.keys(element.options)) keys.add(key);
        selectKeys.set(element.value, keys);
      }
      if (element.type === TYPE.tag) visit(element.children);
      if (element.type === TYPE.plural || element.type === TYPE.select) {
        for (const option of Object.values<PluralOrSelectOption>(element.options)) {
          visit(option.value);
        }
      }
    }
  };
  visit(ast);
  const signature = new Map<string, string>();
  for (const [name, used] of kinds) {
    for (const selector of used) {
      for (const absorbed of ABSORBED[selector] ?? []) used.delete(absorbed);
    }
    const description = [...used]
      .sort()
      .map((kind) =>
        kind === 'select' ? `select[${[...(selectKeys.get(name) ?? [])].sort().join('|')}]` : kind,
      )
      .join('+');
    signature.set(name, description);
  }
  return signature;
}

export function pluralCategories(locale: string, type: Intl.PluralRuleType): readonly string[] {
  return new Intl.PluralRules(locale, { type }).resolvedOptions().pluralCategories;
}

/**
 * Every plural must list exactly the CLDR categories of the locale (exact `=n`
 * selectors are allowed in addition). Missing categories would silently fall back
 * to `other`; unknown ones can never be selected.
 */
export function pluralProblems(locale: string, ast: readonly MessageFormatElement[]): string[] {
  const problems: string[] = [];
  const visit = (elements: readonly MessageFormatElement[]): void => {
    for (const element of elements) {
      if (element.type === TYPE.tag) visit(element.children);
      if (element.type === TYPE.select) {
        for (const option of Object.values<PluralOrSelectOption>(element.options)) {
          visit(option.value);
        }
      }
      if (element.type === TYPE.plural) {
        const required = pluralCategories(locale, element.pluralType ?? 'cardinal');
        const present = Object.keys(element.options).filter((key) => !key.startsWith('='));
        const missing = required.filter((category) => !present.includes(category));
        const unknown = present.filter((category) => !required.includes(category));
        if (missing.length > 0) {
          problems.push(`plural "${element.value}" lacks ${missing.join(', ')}`);
        }
        if (unknown.length > 0) {
          problems.push(`plural "${element.value}" has unused ${unknown.join(', ')}`);
        }
        for (const option of Object.values<PluralOrSelectOption>(element.options)) {
          visit(option.value);
        }
      }
    }
  };
  visit(ast);
  return problems;
}
