import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));

// `server-only` throws when imported outside the Next.js server compiler.
// Tests exercise server modules directly, so it resolves to an empty module.
const alias = {
  '@': src,
  'server-only': fileURLToPath(new URL('./test/support/server-only-stub.ts', import.meta.url)),
};

const integrationDefaults = {
  environment: 'node' as const,
  globalSetup: 'test/support/global-setup.ts',
  testTimeout: 30_000,
  hookTimeout: 120_000,
  // One shared server and database: run files one after another.
  fileParallelism: false,
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        // Must run first, on a database that has never held an account.
        resolve: { alias },
        test: {
          ...integrationDefaults,
          name: 'bootstrap',
          include: ['test/bootstrap/**/*.test.ts'],
        },
      },
      {
        resolve: { alias },
        test: {
          ...integrationDefaults,
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
        },
      },
    ],
  },
});
