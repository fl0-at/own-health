import {
  TYPE,
  type MessageFormatElement,
  type PluralOrSelectOption,
} from '@formatjs/icu-messageformat-parser';
import { printAST } from '@formatjs/icu-messageformat-parser/printer.js';

import { parseMessage, pluralCategories } from './icu';

type Transform = (elements: MessageFormatElement[]) => MessageFormatElement[];

function mapOptions(
  options: Record<string, PluralOrSelectOption>,
  transform: Transform,
): Record<string, PluralOrSelectOption> {
  return Object.fromEntries(
    Object.entries(options).map(([key, option]) => [
      key,
      { ...option, value: transform(option.value) },
    ]),
  );
}

/** Applies `literal` to every literal text, including text inside tags, plurals and selects. */
function mapLiterals(
  elements: readonly MessageFormatElement[],
  literal: (text: string) => string,
): MessageFormatElement[] {
  const recurse: Transform = (nested) => mapLiterals(nested, literal);
  return elements.map((element) => {
    switch (element.type) {
      case TYPE.literal:
        return { type: TYPE.literal, value: literal(element.value) };
      case TYPE.tag:
        return { ...element, children: recurse(element.children) };
      case TYPE.plural:
        return { ...element, options: mapOptions(element.options, recurse) };
      case TYPE.select:
        return { ...element, options: mapOptions(element.options, recurse) };
      default:
        return element;
    }
  });
}

const ACCENTED: Readonly<Record<string, string>> = {
  a: 'å',
  b: 'ƀ',
  c: 'ç',
  d: 'ð',
  e: 'é',
  f: 'ƒ',
  g: 'ĝ',
  h: 'ĥ',
  i: 'î',
  j: 'ĵ',
  k: 'ķ',
  l: 'ļ',
  m: 'ɱ',
  n: 'ñ',
  o: 'ö',
  p: 'þ',
  q: 'ǫ',
  r: 'ŕ',
  s: 'š',
  t: 'ţ',
  u: 'û',
  v: 'ṽ',
  w: 'ŵ',
  x: 'ẋ',
  y: 'ý',
  z: 'ž',
  A: 'Å',
  B: 'Ɓ',
  C: 'Ç',
  D: 'Ð',
  E: 'É',
  F: 'Ƒ',
  G: 'Ĝ',
  H: 'Ĥ',
  I: 'Î',
  J: 'Ĵ',
  K: 'Ķ',
  L: 'Ļ',
  M: 'Ṁ',
  N: 'Ñ',
  O: 'Ö',
  P: 'Þ',
  Q: 'Ǫ',
  R: 'Ŕ',
  S: 'Š',
  T: 'Ţ',
  U: 'Û',
  V: 'Ṽ',
  W: 'Ŵ',
  X: 'Ẋ',
  Y: 'Ý',
  Z: 'Ž',
};

/**
 * Accents every letter and doubles vowels, which lengthens text by roughly 40 %
 * (the usual expansion of German or Finnish over English) while keeping it
 * breakable at the same places.
 */
function pseudoText(text: string): string {
  let result = '';
  for (const character of text) {
    const accented = ACCENTED[character];
    result += accented ?? character;
    if (accented && /[aeiouAEIOU]/.test(character)) result += accented;
  }
  return result;
}

/**
 * The pseudo-locale `en-XA` (test builds only): accented, expanded English wrapped
 * in ⟦ ⟧, so untranslated literals, clipped text and concatenation stand out.
 * Placeholders, plural selectors and tags are unchanged.
 */
export function pseudoLocalize(message: string): string {
  const ast = mapLiterals(parseMessage(message), pseudoText);
  return printAST([{ type: TYPE.literal, value: '⟦' }, ...ast, { type: TYPE.literal, value: '⟧' }]);
}

/**
 * The plural test locale (test builds only): English text, but every cardinal
 * plural is rewritten for `locale`'s CLDR categories and each branch is marked
 * `⟨category⟩`, so tests can assert which category was selected.
 */
export function pluralTestLocalize(message: string, locale: string): string {
  const rewrite = (elements: readonly MessageFormatElement[]): MessageFormatElement[] =>
    elements.map((element) => {
      if (element.type === TYPE.tag) return { ...element, children: rewrite(element.children) };
      if (element.type === TYPE.select) {
        return { ...element, options: mapOptions(element.options, rewrite) };
      }
      if (element.type !== TYPE.plural) return element;
      const options: Record<string, PluralOrSelectOption> = {};
      for (const [key, option] of Object.entries(element.options)) {
        if (key.startsWith('=')) options[key] = { ...option, value: rewrite(option.value) };
      }
      for (const category of pluralCategories(locale, element.pluralType ?? 'cardinal')) {
        const base = element.options[category] ?? element.options['other'];
        options[category] = {
          value: [{ type: TYPE.literal, value: `⟨${category}⟩` }, ...rewrite(base?.value ?? [])],
        };
      }
      return { ...element, options };
    });
  return printAST(rewrite(parseMessage(message)));
}
