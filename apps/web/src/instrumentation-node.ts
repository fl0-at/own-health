import { getCatalogueRegistry } from './server/i18n/catalogues';

// Node.js runtime only; imported by instrumentation.ts.
try {
  getCatalogueRegistry();
} catch {
  // Already logged without message text by the loader.
  process.exit(1);
}
