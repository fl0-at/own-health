// ESLint flat configuration for the whole workspace.
//
// Besides general correctness rules, this file enforces project rules that
// must not depend on reviewers remembering them (see
// .github/copilot-instructions.md): no opt-in caching, no remote fonts, no
// web storage, no browser dialogs, and no server or Node code in the
// platform-neutral packages.
//
// eslint-config-next is not used: it bundles plugins that do not support
// ESLint 10 yet. The Next.js and React Hooks plugins are configured directly.
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const NO_OPT_IN_CACHING = {
  selector: 'ExpressionStatement[directive=/^use cache/]',
  message:
    'Caching is forbidden: every response may contain per-user data. See docs/adr/0004 before proposing an exception.',
};

// Browser dialogs cannot be styled or tested reliably and block the page.
const BROWSER_DIALOGS = ['alert', 'confirm', 'prompt'];
const BROWSER_DIALOG_MESSAGE =
  'Browser dialogs are forbidden. Use useConfirm() (ConfirmDialog) or a StatePanel; see docs/design-system.md.';

const FORBIDDEN_EVERYWHERE = [
  {
    name: 'next/cache',
    importNames: [
      'unstable_cache',
      'cacheLife',
      'cacheTag',
      'unstable_cacheLife',
      'unstable_cacheTag',
    ],
    message: 'Caching is forbidden: every response may contain per-user data. See docs/adr/0004.',
  },
  {
    name: 'next/font/google',
    message: 'Remote fonts are forbidden. Bundle font files locally or use the system font stack.',
  },
];

const SERVER_ONLY_MODULES = [
  { name: 'server-only', message: 'This code must stay free of server-only modules.' },
  { name: '@ownhealth/database', message: 'Prisma and database access are server-only.' },
  { name: 'pg', message: 'Database access is server-only.' },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      'packages/database/src/generated/**',
      'packages/contracts/openapi/**',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-restricted-syntax': ['error', NO_OPT_IN_CACHING],
      'no-restricted-imports': ['error', { paths: FORBIDDEN_EVERYWHERE }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
    },
  },

  // Plain JavaScript (tooling scripts and this file): no type information.
  {
    files: ['**/*.mjs', '**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },

  // Platform-neutral packages: consumed by the browser and, later, by React
  // Native. No Node, framework, or server imports.
  {
    files: [
      'packages/contracts/src/**/*.ts',
      'packages/domain/src/**/*.ts',
      'packages/design-tokens/src/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [...FORBIDDEN_EVERYWHERE, ...SERVER_ONLY_MODULES],
          patterns: [
            {
              group: [
                'node:*',
                'next',
                'next/*',
                'react',
                'react-dom',
                'react-native',
                '@prisma/*',
                'better-auth',
                'better-auth/*',
              ],
              message:
                'packages/contracts, packages/domain and packages/design-tokens must stay platform-neutral.',
            },
          ],
        },
      ],
      'no-restricted-globals': ['error', 'process', 'Buffer', 'window', 'document', '__dirname'],
    },
  },

  // Web application.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin, 'react-hooks': reactHooks },
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      ...nextPlugin.configs['core-web-vitals'].rules,
      ...reactHooks.configs['recommended-latest'].rules,
      // Tokens and health data never go into web storage.
      'no-restricted-globals': [
        'error',
        'localStorage',
        'sessionStorage',
        'indexedDB',
        ...BROWSER_DIALOGS.map((name) => ({ name, message: BROWSER_DIALOG_MESSAGE })),
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'localStorage', message: 'Web storage is forbidden.' },
        { object: 'window', property: 'sessionStorage', message: 'Web storage is forbidden.' },
        ...['window', 'globalThis', 'self'].flatMap((object) =>
          BROWSER_DIALOGS.map((property) => ({
            object,
            property,
            message: BROWSER_DIALOG_MESSAGE,
          })),
        ),
      ],
    },
  },
  {
    // Application code logs only through the allow-listed logger.
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/**/*.test.ts'],
    rules: { 'no-console': 'error' },
  },
  {
    // Only server services, the CLI and tests touch the database package.
    files: [
      'apps/web/src/app/**/*.{ts,tsx}',
      'apps/web/src/components/**/*.{ts,tsx}',
      'apps/web/src/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...FORBIDDEN_EVERYWHERE,
            {
              name: '@ownhealth/database',
              message:
                'Go through a service in src/server. Pages and Route Handlers never query the database directly.',
            },
            { name: 'pg', message: 'Go through a service in src/server.' },
          ],
        },
      ],
    },
  },
  {
    // Client components and the proxy never import server code.
    files: [
      'apps/web/src/components/**/*.{ts,tsx}',
      'apps/web/src/proxy.ts',
      'apps/web/src/session-cookie.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [...FORBIDDEN_EVERYWHERE, ...SERVER_ONLY_MODULES],
          patterns: [
            {
              group: [
                '@/server/*',
                '@/server/**',
                '**/server/**',
                '@/cli/*',
                'better-auth',
                'better-auth/*',
                '@node-rs/*',
                'node:*',
              ],
              message: 'Client components and proxy.ts must not import server code.',
            },
          ],
        },
      ],
    },
  },

  // Tests may use loose assertions on parsed JSON.
  {
    files: ['**/*.test.ts', '**/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
    },
  },
);
