import 'server-only';

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import {
  buildRegistry,
  CatalogueError,
  type CatalogueFile,
  type CatalogueRegistry,
} from '@ownhealth/i18n';

import { testLocalesEnabled } from '../../test-locales';
import { log } from '../logging/logger';

/** `packages/i18n/catalogues`, relative to `apps/web` in the repository and in the image. */
export const CATALOGUE_DIR = path.join(process.cwd(), '..', '..', 'packages', 'i18n', 'catalogues');

export function readCatalogueFiles(dir: string): CatalogueFile[] {
  return readdirSync(dir)
    .filter((fileName) => fileName.endsWith('.json'))
    .map((fileName) => ({ fileName, text: readFileSync(path.join(dir, fileName), 'utf8') }));
}

/**
 * Validates the catalogues in `dir`. An invalid source catalogue (`en`) throws; any
 * other invalid catalogue is logged by file name and not offered, and the app stays up.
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
  try {
    result = buildRegistry(readCatalogueFiles(dir), { testLocales });
  } catch (error) {
    if (error instanceof CatalogueError) {
      log('error', 'i18n.catalogue.fatal', { catalogue: error.fileName, reason: 'invalid' });
    } else {
      log('error', 'i18n.catalogue.fatal', {
        reason: 'unreadable',
        errorName: error instanceof Error ? error.name : 'unknown',
      });
    }
    throw error;
  }
  for (const report of result.skipped) {
    log('warn', 'i18n.catalogue.skipped', { catalogue: report.fileName, reason: 'invalid' });
  }
  return result.registry;
}

// Static, validated message catalogues (no user data); read once per process.
let registry: CatalogueRegistry | undefined;

export function getCatalogueRegistry(): CatalogueRegistry {
  registry ??= loadCatalogueRegistry(CATALOGUE_DIR, {
    testLocales: process.env['OWNHEALTH_TEST_LOCALES'],
    // Inlined at build time by next.config.ts `env`, which needs dot access.
    imageBuild: process.env.OWNHEALTH_IMAGE_BUILD === '1',
  });
  return registry;
}
