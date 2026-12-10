import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { LocaleTagSchema } from '@ownhealth/contracts';
import { CatalogueError, negotiateLocale, resolveLocale } from '@ownhealth/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TestLocalesRefused, testLocalesEnabled } from '../../test-locales';
import {
  CATALOGUE_DIR,
  InvalidCatalogueDirectory,
  loadCatalogueRegistry,
  resolveCatalogueDir,
  UnreadableCatalogue,
} from './catalogues';

const shipped = (name: string) => readFileSync(path.join(CATALOGUE_DIR, name), 'utf8');
let dir: string;
let lines: string[];

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'ownhealth-catalogues-'));
  lines = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
  rmSync(dir, { recursive: true, force: true });
});

const write = (name: string, text: string) => writeFileSync(path.join(dir, name), text);
const env = { testLocales: undefined, imageBuild: false };

describe('testLocalesEnabled', () => {
  it('is off unless set to 1, and refused in the image', () => {
    expect(testLocalesEnabled(undefined, { imageBuild: true })).toBe(false);
    expect(testLocalesEnabled('', { imageBuild: true })).toBe(false);
    expect(testLocalesEnabled('1', { imageBuild: false })).toBe(true);
    expect(() => testLocalesEnabled('1', { imageBuild: true })).toThrow(TestLocalesRefused);
    for (const value of ['true', '0', 'yes']) {
      expect(() => testLocalesEnabled(value, { imageBuild: false })).toThrow(TestLocalesRefused);
    }
  });

  it('stops the image build when test locales are requested', async () => {
    vi.stubEnv('OWNHEALTH_STANDALONE', '1');
    vi.stubEnv('OWNHEALTH_TEST_LOCALES', '1');
    // A fresh module instance: compare by name, not by class identity.
    await expect(import('../../../next.config')).rejects.toMatchObject({
      name: 'TestLocalesRefused',
    });
    vi.resetModules();
    vi.stubEnv('OWNHEALTH_STANDALONE', '0');
    await expect(import('../../../next.config')).resolves.toBeDefined();
  });
});

describe('loadCatalogueRegistry', () => {
  it('offers a language added as a catalogue file only, and skips an invalid one', () => {
    write('en.json', shipped('en.json'));
    // A synthetic language: the German catalogue under a private-use-like tag.
    const synthetic = JSON.parse(shipped('de.json')) as { $meta: Record<string, string> };
    synthetic.$meta = { ...synthetic.$meta, locale: 'xx', name: 'Xx', englishName: 'Synthetic' };
    write('xx.json', JSON.stringify(synthetic));
    write('fr.json', '{ "$meta": ');

    const registry = loadCatalogueRegistry(dir, env);

    expect(registry.tags).toEqual(['en', 'xx']);
    expect(registry.info('xx')).toMatchObject({ name: 'Xx', kind: 'shipped' });
    expect(LocaleTagSchema.safeParse('xx').success).toBe(true);
    expect(negotiateLocale(['xx-YY', 'en'], registry.tags)).toBe('xx');
    expect(resolveLocale({ cookie: 'xx' }, registry.tags, 'en').locale).toBe('xx');
    expect(registry.info('fr')).toBeUndefined();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      level: 'warn',
      event: 'i18n.catalogue.skipped',
      catalogue: 'fr.json',
    });
  });

  it('stops on an invalid source catalogue and logs only its file name', () => {
    write('en.json', JSON.stringify({ $meta: JSON.parse(shipped('en.json')).$meta, a: '{x' }));
    write('de.json', shipped('de.json'));

    expect(() => loadCatalogueRegistry(dir, env)).toThrow(CatalogueError);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      level: 'error',
      event: 'i18n.catalogue.fatal',
      catalogue: 'en.json',
    });
    expect(lines[0]).not.toContain('{x');
  });

  it('skips an unreadable translation and logs only its file name', () => {
    write('en.json', shipped('en.json'));
    write('de.json', shipped('de.json'));
    mkdirSync(path.join(dir, 'fr.json'));

    const registry = loadCatalogueRegistry(dir, env);

    expect(registry.tags).toEqual(['en', 'de']);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      level: 'warn',
      event: 'i18n.catalogue.skipped',
      catalogue: 'fr.json',
      reason: 'unreadable',
    });
    expect(lines[0]).not.toContain(dir);
  });

  it('stops when the source catalogue cannot be read', () => {
    mkdirSync(path.join(dir, 'en.json'));
    write('de.json', shipped('de.json'));

    expect(() => loadCatalogueRegistry(dir, env)).toThrow(UnreadableCatalogue);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      level: 'error',
      event: 'i18n.catalogue.fatal',
      catalogue: 'en.json',
      reason: 'unreadable',
    });
    expect(lines[0]).not.toContain(dir);
  });

  it('adds the test locales only when enabled, never in the image', () => {
    write('en.json', shipped('en.json'));
    expect(loadCatalogueRegistry(dir, { testLocales: '1', imageBuild: false }).tags).toEqual([
      'en',
      'en-XA',
      'ru-x-test',
    ]);
    expect(() => loadCatalogueRegistry(dir, { testLocales: '1', imageBuild: true })).toThrow(
      TestLocalesRefused,
    );
    expect(JSON.parse(lines.at(-1) ?? '')).toMatchObject({
      event: 'i18n.catalogue.fatal',
      reason: 'test_locales_refused',
    });
  });
});

describe('resolveCatalogueDir', () => {
  it('falls back to the repository path when OWNHEALTH_CATALOGUE_DIR is unset', () => {
    expect(resolveCatalogueDir(undefined)).toBe(CATALOGUE_DIR);
    expect(readFileSync(path.join(CATALOGUE_DIR, 'en.json'), 'utf8')).toContain('"$meta"');
    expect(lines).toHaveLength(0);
  });

  it('accepts an absolute path', () => {
    expect(resolveCatalogueDir(dir)).toBe(path.resolve(dir));
    expect(resolveCatalogueDir(`${dir}${path.sep}`)).toBe(path.resolve(dir));
  });

  it('refuses an empty, relative or padded path and logs no value', () => {
    for (const value of [
      '',
      ' ',
      'packages/i18n/catalogues',
      '../../packages/i18n/catalogues',
      ` ${dir}`,
      `${dir}\0`,
    ]) {
      lines = [];
      expect(() => resolveCatalogueDir(value)).toThrow(InvalidCatalogueDirectory);
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0] ?? '')).toMatchObject({
        level: 'error',
        event: 'i18n.catalogue.fatal',
        reason: 'invalid_directory',
      });
      expect(lines[0]).not.toContain('packages');
    }
  });

  it('stops when the configured directory does not exist', () => {
    expect(() => loadCatalogueRegistry(path.join(dir, 'missing'), env)).toThrow();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      level: 'error',
      event: 'i18n.catalogue.fatal',
      reason: 'unreadable',
    });
    expect(lines[0]).not.toContain(dir);
  });

  it('is what getCatalogueRegistry reads', async () => {
    write('en.json', shipped('en.json'));
    vi.stubEnv('OWNHEALTH_CATALOGUE_DIR', dir);
    vi.stubEnv('OWNHEALTH_TEST_LOCALES', '');
    const { getCatalogueRegistry } = await import('./catalogues');
    expect(getCatalogueRegistry().tags).toEqual(['en']);

    vi.resetModules();
    vi.stubEnv('OWNHEALTH_CATALOGUE_DIR', 'relative/catalogues');
    const fresh = await import('./catalogues');
    expect(() => fresh.getCatalogueRegistry()).toThrow(fresh.InvalidCatalogueDirectory);
  });
});
