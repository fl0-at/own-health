import { describe, expect, it } from 'vitest';

import {
  buildRegistry,
  CatalogueError,
  flattenMessages,
  messageSignature,
  negotiateLocale,
  parseAcceptLanguage,
  parseMessage,
  PLURAL_TEST_LOCALE,
  pluralTestLocalize,
  PSEUDO_LOCALE,
  pseudoLocalize,
  resolveLocale,
  validateCatalogue,
  validateMessages,
  type CatalogueFile,
} from './index';

const meta = (locale: string, extra: Record<string, unknown> = {}) => ({
  locale,
  name: `Name ${locale}`,
  englishName: `English ${locale}`,
  direction: 'ltr',
  ...extra,
});
const file = (locale: string, body: Record<string, unknown>, fileName = `${locale}.json`) => ({
  fileName,
  text: JSON.stringify({ $meta: meta(locale), ...body }),
});

const EN = file('en', {
  greeting: { hello: 'Hello {name}' },
  entries: '{count, plural, =0 {No entries} one {# entry} other {# entries}}',
});

describe('validateCatalogue', () => {
  const source = validateCatalogue(EN, null).catalogue!;

  it('accepts a complete translation', () => {
    const report = validateCatalogue(
      file('de', {
        greeting: { hello: 'Hallo {name}' },
        entries: '{count, plural, =0 {Keine Einträge} one {# Eintrag} other {# Einträge}}',
      }),
      source,
    );
    expect(report.errors).toEqual([]);
    expect(report.catalogue?.meta.locale).toBe('de');
  });

  it.each([
    ['broken JSON', { fileName: 'de.json', text: '{' }, 'not valid JSON'],
    ['a region tag', file('de-AT', {}), 'language-only'],
    ['a file name that differs from the tag', file('de', {}, 'fr.json'), 'file name'],
    [
      'right-to-left',
      { fileName: 'ar.json', text: JSON.stringify({ $meta: meta('ar', { direction: 'rtl' }) }) },
      'right-to-left',
    ],
    ['an invalid key', file('de', { 'bad key': 'x' }), 'invalid key segment'],
    ['a non-string message', file('de', { greeting: { hello: 1 } }), 'must be a string'],
    ['invalid ICU syntax', file('de', { greeting: { hello: 'Hallo {name' } }), 'invalid ICU'],
    ['a renamed placeholder', file('de', { greeting: { hello: 'Hallo {nom}' } }), 'placeholders'],
    ['a dropped placeholder', file('de', { greeting: { hello: 'Hallo' } }), 'placeholders'],
    ['a plural turned into a value', file('de', { entries: '{count} Einträge' }), 'placeholders'],
    [
      'a plural without other',
      file('de', { entries: '{count, plural, one {# Eintrag}}' }),
      'invalid ICU',
    ],
  ] as [string, CatalogueFile, string][])('rejects %s', (_label, input, expected) => {
    const report = validateCatalogue(input, source);
    expect(report.catalogue).toBeNull();
    expect(report.errors.join('\n')).toContain(expected);
  });

  it('reports missing and extra keys without rejecting the catalogue', () => {
    const report = validateCatalogue(
      file('de', { greeting: { hello: 'Hallo {name}', bye: 'x' } }),
      source,
    );
    expect(report.errors).toEqual([]);
    expect(report.missingKeys).toEqual(['entries']);
    expect(report.extraKeys).toEqual(['greeting.bye']);
  });
});

describe('plural categories', () => {
  const english = new Map([['n', '{count, plural, one {# item} other {# items}}']]);

  it('requires every CLDR category of the language', () => {
    expect(validateMessages('ru', english, null)).toEqual(['"n": plural "count" lacks few, many']);
    expect(validateMessages('pl', english, null)).toEqual(['"n": plural "count" lacks few, many']);
    expect(
      validateMessages(
        'ru',
        new Map([['n', '{count, plural, one {#} few {#} many {#} other {#}}']]),
        null,
      ),
    ).toEqual([]);
  });

  it('rejects categories the language never selects', () => {
    expect(
      validateMessages(
        'en',
        new Map([['n', '{count, plural, zero {none} one {#} other {#}}']]),
        null,
      ),
    ).toEqual(['"n": plural "count" has unused zero']);
  });

  it('checks plurals nested in selects and tags', () => {
    expect(
      validateMessages(
        'ru',
        new Map([['n', '{kind, select, a {<b>{count, plural, one {#} other {#}}</b>} other {x}}']]),
        null,
      ),
    ).toEqual(['"n": plural "count" lacks few, many']);
  });

  it('accepts all six categories where CLDR has them', () => {
    expect(
      validateMessages(
        'ar',
        new Map([['n', '{c, plural, zero {0} one {1} two {2} few {f} many {m} other {o}}']]),
        null,
      ),
    ).toEqual([]);
  });
});

describe('messageSignature', () => {
  it('records arguments, selectors and tags', () => {
    expect(
      Object.fromEntries(
        messageSignature(parseMessage('{name} <b>{count, plural, other {# {unit}}}</b>')),
      ),
    ).toEqual({ name: 'plain', '<b>': 'tag', count: 'plural', unit: 'plain' });
  });

  it('distinguishes formatters and lists select keys, including nested selects', () => {
    expect(
      Object.fromEntries(
        messageSignature(
          parseMessage(
            '{n, number} {d, date, short} {t, time} {o, selectordinal, other {#}} ' +
              '{a, select, yes {{b, select, x {{a}} other {}}} other {}}',
          ),
        ),
      ),
    ).toEqual({
      n: 'number',
      d: 'date',
      t: 'time',
      o: 'selectordinal',
      a: 'select[other|yes]',
      b: 'select[other|x]',
    });
  });
});

describe('placeholder kinds and select keys', () => {
  const source = validateCatalogue(
    file('en', {
      summary: '{value}{hasPulse, select, yes {, pulse {pulse}} other {}}',
      nested: '{a, select, on {{b, select, yes {B} other {-}}} other {x}}',
      when: '{at, date, medium}',
      count: '{n, plural, one {# entry} other {# entries}}',
    }),
    null,
  ).catalogue!;
  const de = (overrides: Record<string, string>) =>
    validateCatalogue(
      file('de', {
        summary: '{value}{hasPulse, select, yes {, Puls {pulse}} other {}}',
        nested: '{a, select, on {{b, select, yes {B} other {-}}} other {x}}',
        when: '{at, date, long}',
        count: '{n, plural, one {# Eintrag} other {{n} Einträge}}',
        ...overrides,
      }),
      source,
    );

  it('accepts other styles, other plural branches and the selector shown as a value', () => {
    expect(de({}).errors).toEqual([]);
  });

  it.each([
    [
      '{value} swapped for {value, number}',
      { summary: '{value, number}{hasPulse, select, yes {, Puls {pulse}} other {}}' },
    ],
    ['a date shown as a time', { when: '{at, time}' }],
    [
      'a renamed select case',
      { summary: '{value}{hasPulse, select, ja {, Puls {pulse}} other {}}' },
    ],
    [
      'an added select case',
      { summary: '{value}{hasPulse, select, yes {, Puls {pulse}} no {} other {}}' },
    ],
    [
      'a renamed nested select case',
      { nested: '{a, select, on {{b, select, ja {B} other {-}}} other {x}}' },
    ],
    ['a plural turned into an ordinal', { count: '{n, selectordinal, one {#.} other {#.}}' }],
  ])('rejects %s', (_label, overrides) => {
    const report = de(overrides);
    expect(report.catalogue).toBeNull();
    expect(report.errors.join('\n')).toContain('placeholders');
  });

  it('keeps plural categories locale-specific', () => {
    const russian = validateCatalogue(
      file('ru', {
        count: '{n, plural, one {#} few {#} many {#} other {#}}',
      }),
      source,
    );
    expect(russian.errors).toEqual([]);
  });
});

describe('negotiation', () => {
  it('orders Accept-Language by quality and drops wildcards and invalid weights', () => {
    expect(parseAcceptLanguage('fr;q=0.5, de-AT, *, en;q=0.9, it;q=0, es;q=2')).toEqual([
      'de-AT',
      'en',
      'fr',
    ]);
    expect(parseAcceptLanguage(null)).toEqual([]);
  });

  it('looks up by truncation only', () => {
    expect(negotiateLocale(['de-AT'], ['en', 'de'])).toBe('de');
    expect(negotiateLocale(['DE-at-x-private'], ['en', 'de'])).toBe('de');
    expect(negotiateLocale(['de'], ['en', 'de-AT'])).toBeNull();
    expect(negotiateLocale(['not a tag', 'fr', 'en-GB'], ['en', 'de'])).toBe('en');
    expect(negotiateLocale(['ru'], ['en', 'ru-x-test'])).toBeNull();
  });

  it('resolves account choice, cookie, inferred account, browser, then fallback', () => {
    const available = ['en', 'de', 'fr'];
    const resolve = (inputs: Parameters<typeof resolveLocale>[0]) =>
      resolveLocale(inputs, available, 'en');
    expect(
      resolve({ account: { locale: 'fr', source: 'user' }, cookie: 'de', acceptLanguage: 'en' }),
    ).toEqual({ locale: 'fr', origin: 'account' });
    expect(
      resolve({
        account: { locale: 'fr', source: 'inferred' },
        cookie: 'de',
        acceptLanguage: 'en',
      }),
    ).toEqual({ locale: 'de', origin: 'cookie' });
    expect(
      resolve({ account: { locale: 'fr', source: 'inferred' }, acceptLanguage: 'de' }),
    ).toEqual({ locale: 'fr', origin: 'account' });
    expect(
      resolve({ account: { locale: 'en', source: 'default' }, acceptLanguage: 'de-CH' }),
    ).toEqual({ locale: 'de', origin: 'browser' });
    expect(resolve({ account: { locale: 'xx', source: 'user' }, cookie: 'yy' })).toEqual({
      locale: 'en',
      origin: 'fallback',
    });
  });

  it('ignores stored tags that are not an exact registry match; only the browser truncates', () => {
    const available = ['en', 'de'];
    expect(resolveLocale({ cookie: 'en-XA', acceptLanguage: 'de-DE' }, available, 'en')).toEqual({
      locale: 'de',
      origin: 'browser',
    });
    expect(
      resolveLocale(
        { account: { locale: 'en-GB', source: 'user' }, acceptLanguage: 'de' },
        available,
        'en',
      ),
    ).toEqual({ locale: 'de', origin: 'browser' });
    expect(
      resolveLocale(
        { account: { locale: 'de-AT', source: 'inferred' }, cookie: 'DE', acceptLanguage: 'en' },
        available,
        'en',
      ),
    ).toEqual({ locale: 'en', origin: 'browser' });
    expect(resolveLocale({ cookie: 'de' }, available, 'en')).toEqual({
      locale: 'de',
      origin: 'cookie',
    });
  });
});

describe('pseudo-locale', () => {
  it('accents and expands text but keeps placeholders, plurals and tags intact', () => {
    const pseudo = pseudoLocalize(
      'Hello {name}, <b>{count, plural, one {# entry} other {# entries}}</b>',
    );
    expect(pseudo.startsWith('⟦Ĥééļļöö {name}')).toBe(true);
    expect(pseudo.endsWith('⟧')).toBe(true);
    expect(Object.fromEntries(messageSignature(parseMessage(pseudo)))).toEqual({
      name: 'plain',
      '<b>': 'tag',
      count: 'plural',
    });
    const letters = (text: string) => text.replace(/[^\p{L}]/gu, '').length;
    expect(letters(pseudoLocalize('Measurements are stored unchanged'))).toBeGreaterThanOrEqual(
      Math.ceil(letters('Measurements are stored unchanged') * 1.3),
    );
  });
});

describe('plural test locale', () => {
  it('rewrites plurals to the categories of the locale and marks each branch', () => {
    const message = pluralTestLocalize(
      '{count, plural, =0 {No entries} one {# entry} other {# entries}}',
      PLURAL_TEST_LOCALE,
    );
    expect(message).toBe(
      '{count,plural,one{⟨one⟩# entry} few{⟨few⟩# entries} many{⟨many⟩# entries} other{⟨other⟩# entries} =0{No entries}}',
    );
    expect(validateMessages(PLURAL_TEST_LOCALE, new Map([['n', message]]), null)).toEqual([]);
  });
});

describe('buildRegistry', () => {
  const de = file('de', { greeting: { hello: 'Hallo {name}' } });

  it('lists languages only from files and completes translations from the source', () => {
    const { registry, skipped } = buildRegistry([de, EN], { testLocales: false });
    expect(skipped).toEqual([]);
    expect(registry.tags).toEqual(['en', 'de']);
    expect(registry.info('de')).toEqual({
      tag: 'de',
      name: 'Name de',
      englishName: 'English de',
      direction: 'ltr',
      kind: 'shipped',
    });
    expect(Object.fromEntries(flattenMessages(registry.messages('de')))).toEqual({
      'greeting.hello': 'Hallo {name}',
      entries: '{count, plural, =0 {No entries} one {# entry} other {# entries}}',
    });
    expect(registry.messages('zz')).toBe(registry.messages('en'));
  });

  it('skips an invalid translation and keeps serving the others', () => {
    const broken = file('fr', { greeting: { hello: 'Bonjour {name' } });
    const { registry, skipped } = buildRegistry([EN, broken, de], { testLocales: false });
    expect(registry.tags).toEqual(['en', 'de']);
    expect(skipped.map((report) => report.fileName)).toEqual(['fr.json']);
  });

  it('refuses to start without a valid source catalogue', () => {
    expect(() => buildRegistry([de], { testLocales: false })).toThrow(CatalogueError);
    expect(() =>
      buildRegistry([file('en', { greeting: '{oops' }), de], { testLocales: false }),
    ).toThrow(CatalogueError);
  });

  it('adds the pseudo and plural test locales only when asked', () => {
    expect(buildRegistry([EN], { testLocales: false }).registry.tags).toEqual(['en']);
    const { registry } = buildRegistry([EN], { testLocales: true });
    expect(registry.tags).toEqual(['en', PSEUDO_LOCALE, PLURAL_TEST_LOCALE]);
    expect(registry.locales.filter((locale) => locale.kind === 'test')).toHaveLength(2);
    const pseudo = flattenMessages(registry.messages(PSEUDO_LOCALE));
    expect(pseudo.get('greeting.hello')).toMatch(/^⟦.*\{name\}⟧$/);
  });
});
