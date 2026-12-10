import 'server-only';

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import {
  buildRegistry,
  CatalogueError,
  SOURCE_LOCALE,
  type CatalogueFile,
  type CatalogueRegistry,
} from '@ownhealth/i18n';

import { testLocalesEnabled } from '../../test-locales';
import { log } from '../logging/logger';

/**
 * `packages/i18n/catalogues`, relative to `apps/web`: the working directory of local
 * development and tests, and of the standalone server, which changes into its own
 * directory (`apps/web/server.js`). The fallback when `OWNHEALTH_CATALOGUE_DIR` is unset.
 */
export const CATALOGUE_DIR = path.join(process.cwd(), '..', '..', 'packages', 'i18n', 'catalogues');

export class InvalidCatalogueDirectory extends Error {
  constructor() {
    super('OWNHEALTH_CATALOGUE_DIR must be an absolute path or unset.');
    this.name = 'InvalidCatalogueDirectory';
  }
}

/**
 * The catalogue directory: `OWNHEALTH_CATALOGUE_DIR` when set (the container image sets
 * it, so the path does not depend on the working directory), otherwise
 * {@link CATALOGUE_DIR}. A set value must be an absolute path; an empty or relative
 * value is a configuration error, not a reason to fall back silently. Logs
 * `i18n.catalogue.fatal` without the value and throws {@link InvalidCatalogueDirectory}.
 */
export function resolveCatalogueDir(value: string | undefined): string {
  if (value === undefined) return CATALOGUE_DIR;
  if (value.trim() !== value || value.includes('\0') || !path.isAbsolute(value)) {
    log('error', 'i18n.catalogue.fatal', { reason: 'invalid_directory' });
    throw new InvalidCatalogueDirectory();
  }
  return path.resolve(value);
}

export class UnreadableCatalogue extends Error {
  constructor(readonly fileName: string) {
    super(`The catalogue ${fileName} cannot be read.`);
    this.name = 'UnreadableCatalogue';
  }
}

/**
 * Reads every `.json` file in `dir` separately. A file that cannot be read is reported
 * by name and left out, except the source catalogue, which throws
 * {@link UnreadableCatalogue}. An unreadable directory throws as well.
 */
export function readCatalogueFiles(dir: string): {
  files: CatalogueFile[];
  unreadable: string[];
} {
  const files: CatalogueFile[] = [];
  const unreadable: string[] = [];
  for (const fileName of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    try {
      files.push({ fileName, text: readFileSync(path.join(dir, fileName), 'utf8') });
    } catch {
      if (fileName === `${SOURCE_LOCALE}.json`) throw new UnreadableCatalogue(fileName);
      unreadable.push(fileName);
    }
  }
  return { files, unreadable };
}

/**
 * Validates the catalogues in `dir`. An invalid or unreadable source catalogue (`en`)
 * throws; any other invalid or unreadable catalogue is logged by file name and not
 * offered, and the app stays up.
 */
export function loadCatalogueRegistry(
  dir: string,
  env: { readonly testLocales: string | undefined; readonly imageBuild: boolean },
): CatalogueRegistry {
  let testLocales;
  try {
    testLocales = testLocalesEnabled(env.testLocales, { imageBuild: env.imageBuild });
  } catch (error) {
    log('error', 'i18n.catalogue.fatal', { reason: 'test_locales_refused' });
    throw error;
  }
  let result;
  let unreadable: string[];
  try {
    const read = readCatalogueFiles(dir);
    unreadable = read.unreadable;
    result = buildRegistry(read.files, { testLocales });
  } catch (error) {
    if (error instanceof CatalogueError) {
      log('error', 'i18n.catalogue.fatal', { catalogue: error.fileName, reason: 'invalid' });
    } else if (error instanceof UnreadableCatalogue) {
      log('error', 'i18n.catalogue.fatal', { catalogue: error.fileName, reason: 'unreadable' });
    } else {
      log('error', 'i18n.catalogue.fatal', {
        reason: 'unreadable',
        errorName: error instanceof Error ? error.name : 'unknown',
      });
    }
    throw error;
  }
  for (const fileName of unreadable) {
    log('warn', 'i18n.catalogue.skipped', { catalogue: fileName, reason: 'unreadable' });
  }
  for (const report of result.skipped) {
    log('warn', 'i18n.catalogue.skipped', { catalogue: report.fileName, reason: 'invalid' });
  }
  return result.registry;
}

// Static, validated message catalogues (no user data); read once per process.
let registry: CatalogueRegistry | undefined;

export function getCatalogueRegistry(): CatalogueRegistry {
  registry ??= loadCatalogueRegistry(resolveCatalogueDir(process.env['OWNHEALTH_CATALOGUE_DIR']), {
    testLocales: process.env['OWNHEALTH_TEST_LOCALES'],
    // Inlined at build time by next.config.ts `env`, which needs dot access.
    imageBuild: process.env.OWNHEALTH_IMAGE_BUILD === '1',
  });
  return registry;
}
