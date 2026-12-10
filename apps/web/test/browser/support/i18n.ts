import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { buildRegistry, PSEUDO_LOCALE, type CatalogueFile } from '@ownhealth/i18n';
import type { BrowserContext } from '@playwright/test';
import type { Messages } from 'use-intl';
import { createTranslator } from 'use-intl/core';

import {
  createFormatters,
  type Formatters,
  type Translator,
} from '../../../src/components/i18n/create-formatters';
import { LOCALE_COOKIE_NAME } from '../../../src/locale-cookie';

const CATALOGUE_DIR = fileURLToPath(
  new URL('../../../../../packages/i18n/catalogues/', import.meta.url),
);

function catalogueFiles(): CatalogueFile[] {
  return readdirSync(CATALOGUE_DIR)
    .filter((fileName) => fileName.endsWith('.json'))
    .map((fileName) => ({
      fileName,
      text: readFileSync(`${CATALOGUE_DIR}${fileName}`, 'utf8'),
    }));
}

// The registry the test server builds (OWNHEALTH_TEST_LOCALES=1 in playwright.config.ts).
const { registry, skipped } = buildRegistry(catalogueFiles(), { testLocales: true });
if (skipped.length > 0) {
  throw new Error(`Invalid catalogues: ${skipped.map((report) => report.fileName).join(', ')}`);
}

/** Every shipped language, from the catalogue files on disk (test locales excluded). */
export function shippedLanguageTags(): string[] {
  return registry.locales.filter((info) => info.kind === 'shipped').map((info) => info.tag);
}

/** Identity handlers for the tags used in rich messages; tests read the plain text. */
const plain = (chunks: string | readonly string[]) =>
  typeof chunks === 'string' ? chunks : chunks.join('');
const PLAIN_TAGS = { hidden: plain, label: plain, name: plain };
const SENTINEL = '\u0000';
// Chromium may put a space where a tag starts or ends (the hidden spans are positioned), so
// a prefix pattern allows whitespace at every tag boundary.
const BOUNDARY = '\u0001';
const bounded = (chunks: string | readonly string[]) => `${BOUNDARY}${plain(chunks)}${BOUNDARY}`;
const BOUNDED_TAGS = { hidden: bounded, label: bounded, name: bounded };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

type Values = Record<string, string | number>;

/** A UI language as the app renders it, for locating and asserting localised text. */
export interface UiLanguage {
  readonly tag: string;
  /** The browser's language (Accept-Language and navigator.language). */
  readonly browserLocale: string;
  readonly format: Formatters;
  /** The plain text of a message (rich-text tags removed), as screen readers get it. */
  readonly text: (key: string, values?: Values) => string;
  /** Matches text that starts like `key`, up to the placeholder `until`. */
  readonly startsWith: (key: string, until: string, values?: Values) => RegExp;
}

const languages = new Map<string, UiLanguage>();

export function uiLanguage(tag: string): UiLanguage {
  const known = languages.get(tag);
  if (known) return known;
  if (registry.info(tag) === undefined) throw new Error(`No catalogue for ${tag}.`);
  const t: Translator = createTranslator({
    locale: tag,
    messages: registry.messages(tag) as unknown as Messages,
    // A missing key or value is a broken test, not a fallback.
    onError: (error) => {
      throw error;
    },
  });
  // Untyped keys: tests look messages up by name at run time.
  const loose = t as unknown as {
    markup: (key: string, values: Record<string, unknown>) => string;
  };
  const markup = (key: string, values: Record<string, unknown>) => loose.markup(key, values);
  const text = (key: string, values: Values = {}) => markup(key, { ...PLAIN_TAGS, ...values });
  const language: UiLanguage = {
    tag,
    browserLocale: tag === 'en' || tag === PSEUDO_LOCALE ? 'en-US' : tag,
    format: createFormatters(tag, (key, values) => t(key, values)),
    text,
    startsWith: (key, until, values = {}) => {
      const rendered = markup(key, { ...BOUNDED_TAGS, ...values, [until]: SENTINEL });
      const [start = ''] = rendered.split(SENTINEL);
      return new RegExp(`^${start.split(BOUNDARY).map(escapeRegExp).join('\\s*')}`);
    },
  };
  languages.set(tag, language);
  return language;
}

export const english = uiLanguage('en');

/** Selects the UI language for signed-out pages and default-language accounts (ADR 0009). */
export async function setUiLanguageCookie(context: BrowserContext, language: UiLanguage) {
  const origin = process.env['OWNHEALTH_ORIGIN'];
  if (!origin) throw new Error('OWNHEALTH_ORIGIN is required.');
  await context.addCookies([{ name: LOCALE_COOKIE_NAME, value: language.tag, url: origin }]);
}
