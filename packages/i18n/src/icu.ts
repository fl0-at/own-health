import {
  parse,
  TYPE,
  type MessageFormatElement,
  type PluralOrSelectOption,
} from '@formatjs/icu-messageformat-parser';

export type ArgumentKind = 'value' | 'plural' | 'select' | 'tag';

export function parseMessage(message: string): MessageFormatElement[] {
  return parse(message, { requiresOtherClause: true, shouldParseSkeletons: false });
}

function kindOf(element: MessageFormatElement): ArgumentKind | null {
  switch (element.type) {
    case TYPE.argument:
    case TYPE.number:
    case TYPE.date:
    case TYPE.time:
      return 'value';
    case TYPE.plural:
      return 'plural';
    case TYPE.select:
      return 'select';
    case TYPE.tag:
      return 'tag';
    default:
      return null;
  }
}

/**
 * Placeholder signature of a message: every argument and rich-text tag with its kind.
 * A translation must have exactly the signature of its source message.
 */
export function messageSignature(ast: readonly MessageFormatElement[]): Map<string, ArgumentKind> {
  const signature = new Map<string, ArgumentKind>();
  const visit = (elements: readonly MessageFormatElement[]): void => {
    for (const element of elements) {
      const kind = kindOf(element);
      if (kind !== null && 'value' in element) {
        const name = kind === 'tag' ? `<${element.value}>` : element.value;
        const previous = signature.get(name);
        // A value argument may be used again as plural/select selector; the selector wins.
        if (previous === undefined || previous === 'value') signature.set(name, kind);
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
