import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PROBLEM_CODES } from '@ownhealth/contracts';
import { BUILTIN_TRACKER_KEYS, BUILTIN_TRACKERS } from '@ownhealth/domain';
import { describe, expect, it } from 'vitest';

import {
  buildRegistry,
  flattenMessages,
  SOURCE_LOCALE,
  validateCatalogue,
  type Catalogue,
  type CatalogueFile,
} from '../src/index';
import { GENERATED_TYPES, renderSourceMessageTypes, SOURCE_CATALOGUE } from './render-types';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const catalogueDir = fileURLToPath(new URL('../catalogues/', import.meta.url));
const glossaryDir = fileURLToPath(new URL('../glossary/', import.meta.url));

const files: CatalogueFile[] = readdirSync(catalogueDir)
  .filter((name) => name.endsWith('.json'))
  .map((fileName) => ({ fileName, text: readFileSync(join(catalogueDir, fileName), 'utf8') }));
const sourceReport = validateCatalogue(
  files.find((file) => file.fileName === `${SOURCE_LOCALE}.json`)!,
  null,
);
const source = sourceReport.catalogue as Catalogue;
const sourceKeys = [...flattenMessages(source.messages).keys()];
const translations = files.filter((file) => file.fileName !== `${SOURCE_LOCALE}.json`);

/** Namespaces whose keys are built from codes at run time; covered by the tests below. */
const DYNAMIC_NAMESPACES = ['errors.', 'trackers.', 'units.'];
const DISPLAY_UNITS = ['kg', 'lb', 'cm', 'ft_in', 'bpm'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === 'node_modules' || name === 'generated' ? [] : sourceFiles(path);
    }
    return /\.(?:ts|tsx|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const webSource = sourceFiles(join(root, 'apps/web/src'))
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n');

describe('source catalogue', () => {
  it('is valid', () => {
    expect(sourceReport.errors).toEqual([]);
  });

  it('matches the generated message types (run `pnpm messages:types` after editing en.json)', () => {
    expect(readFileSync(GENERATED_TYPES, 'utf8').replaceAll('\r\n', '\n')).toBe(
      renderSourceMessageTypes(readFileSync(SOURCE_CATALOGUE, 'utf8')),
    );
  });

  it('has a message for every API problem code, one for unknown codes, and nothing else under errors', () => {
    const errorKeys = sourceKeys.filter((key) => key.startsWith('errors.'));
    expect(errorKeys.sort()).toEqual(
      [...PROBLEM_CODES.map((code) => `errors.${code}`), 'errors.unknown'].sort(),
    );
  });

  it('names every built-in tracker', () => {
    const trackerKeys = sourceKeys.filter((key) => key.startsWith('trackers.'));
    expect(trackerKeys.sort()).toEqual(
      BUILTIN_TRACKER_KEYS.map((key) => `trackers.${key}.name`).sort(),
    );
  });

  it('labels every display and canonical unit', () => {
    const units = new Set([
      ...DISPLAY_UNITS,
      ...Object.values(BUILTIN_TRACKERS).flatMap((tracker) =>
        tracker.canonicalUnit === null ? [] : [tracker.canonicalUnit],
      ),
    ]);
    const unitKeys = sourceKeys.filter((key) => key.startsWith('units.'));
    expect(unitKeys.sort()).toEqual([...units].map((unit) => `units.${unit}.short`).sort());
  });

  it('has no unused keys: each static key appears literally in the web source', () => {
    const unused = sourceKeys.filter(
      (key) =>
        !DYNAMIC_NAMESPACES.some((namespace) => key.startsWith(namespace)) &&
        !webSource.includes(`'${key}'`),
    );
    expect(unused).toEqual([]);
  });
});

describe.each(translations.map((file) => [file.fileName, file] as const))('%s', (_name, file) => {
  const report = validateCatalogue(file, source);

  it('is valid: ICU syntax, placeholders and plural categories of its language', () => {
    expect(report.errors).toEqual([]);
  });

  it('translates every key and has no extra keys', () => {
    expect({ missing: report.missingKeys, extra: report.extraKeys }).toEqual({
      missing: [],
      extra: [],
    });
  });

  it('has a glossary', () => {
    const tag = file.fileName.replace(/\.json$/, '');
    expect(readdirSync(glossaryDir)).toContain(`${tag}.md`);
  });

  it('is not listed anywhere in source code: adding a language is a catalogue-only change', () => {
    const tag = file.fileName.replace(/\.json$/, '');
    const offenders = [
      ...sourceFiles(join(root, 'apps/web/src')),
      ...readdirSync(join(root, 'packages')).flatMap((pkg) => {
        const dir = join(root, 'packages', pkg, 'src');
        try {
          return sourceFiles(dir);
        } catch {
          return [];
        }
      }),
    ].filter((path) => {
      const text = readFileSync(path, 'utf8');
      return text.includes(`'${tag}'`) || text.includes(`"${tag}"`);
    });
    expect(offenders).toEqual([]);
  });
});

describe('shipped registry', () => {
  it('offers every valid catalogue and skips none', () => {
    const { registry, skipped } = buildRegistry(files, { testLocales: false });
    expect(skipped).toEqual([]);
    expect(registry.tags).toEqual([
      SOURCE_LOCALE,
      ...translations.map((file) => file.fileName.replace(/\.json$/, '')).sort(),
    ]);
    expect(registry.locales.every((locale) => locale.kind === 'shipped')).toBe(true);
  });
});
