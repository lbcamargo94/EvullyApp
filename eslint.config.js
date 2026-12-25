import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Builds a `no-restricted-imports` rule for an architecture boundary (ARCHITECTURE.md §8). */
const forbid = (layer, patterns) => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: patterns.map((group) => ({
        group: [group],
        message: `${layer} must not import ${group} (ARCHITECTURE.md §8).`,
      })),
    },
  ],
});

const node = ['node:*', 'fs', 'path', 'os', 'child_process'];
const infra = ['kysely', 'better-sqlite3', 'electron', 'electron-log*', '@nestjs/*'];
/** Use cases and ports reach infrastructure only through ports. */
const inner = [...node, ...infra, 'adm-zip', 'zod', '**/adapters/**', '**/main/**'];
const ui = ['react', 'react-dom', 'react-dom/*', '@radix-ui/*', '@evully/ui', '@evully/app-web'];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/next-env.d.ts',
      '**/out/**',
      '**/dist/**',
      '**/release/**',
      '**/coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      complexity: ['error', 12],
      'max-depth': ['error', 3],
    },
  },
  {
    files: ['**/*.tsx', 'packages/app-core/**/*.ts'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Accessibility (DESIGN.md §6, WCAG 2.2 AA).
    files: ['**/*.tsx'],
    ...jsxA11y.flatConfigs.recommended,
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // Focus moves to the first field only after the user opens a form or dialog.
      'jsx-a11y/no-autofocus': 'off',
    },
  },
  {
    files: ['packages/domain/src/**'],
    rules: forbid('packages/domain', [...node, ...infra, ...ui, 'zod', '@evully/*']),
  },
  {
    files: ['packages/contracts/src/**'],
    rules: forbid('packages/contracts', [...node, ...infra, ...ui, '@evully/*']),
  },
  {
    // Legal texts are plain data: only the domain's version and rules.
    files: ['packages/legal/src/**'],
    rules: forbid('packages/legal', [
      ...node,
      ...infra,
      ...ui,
      'zod',
      '@evully/contracts',
      '@evully/app-*',
      '@evully/tokens',
    ]),
  },
  {
    files: ['packages/app-core/src/**'],
    rules: forbid('packages/app-core', [
      ...node,
      ...infra,
      'react-dom',
      'react-dom/*',
      'react-native',
      '@radix-ui/*',
      '@evully/ui',
      '@evully/app-web',
    ]),
  },
  {
    files: ['packages/ui/src/**'],
    rules: forbid('packages/ui', [...node, ...infra, '@evully/app-*', '@evully/domain']),
  },
  {
    files: ['packages/app-web/src/**'],
    rules: forbid('packages/app-web', [...node, ...infra]),
  },
  {
    files: ['apps/desktop/src/renderer/**'],
    rules: forbid('the desktop renderer', [...node, ...infra.filter((p) => p !== 'electron')]),
  },
  {
    // Use cases and ports: domain, contracts and other ports only.
    files: ['apps/desktop/src/modules/*/application/**', 'apps/desktop/src/modules/*/ports/**'],
    rules: forbid('application/ports', [...inner, '**/database/**']),
  },
  {
    // NestJS modules are decorated classes with no body.
    files: ['apps/api/src/**'],
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] },
  },
  {
    // API use cases and ports: plain TypeScript, no NestJS, Kysely or zod (ARCHITECTURE.md §4.3).
    files: ['apps/api/src/modules/*/application/**', 'apps/api/src/modules/*/ports/**'],
    rules: forbid('application/ports', [...inner, '**/database/**', 'fastify', '@fastify/*']),
  },
  {
    // The export works on raw table rows (ARCHITECTURE.md §9, 10/11/2026): it may
    // name the row types of database/schema, never import database code.
    files: [
      'apps/desktop/src/modules/exports/application/**',
      'apps/desktop/src/modules/exports/ports/**',
    ],
    rules: {
      ...forbid('application/ports', inner),
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/database/**', '!**/database/schema'],
              message: 'application/ports must not import database code (ARCHITECTURE.md §8).',
            },
            {
              group: ['**/database/schema'],
              allowTypeImports: true,
              message: 'Only row types may come from database/schema (ARCHITECTURE.md §8).',
            },
          ],
        },
      ],
    },
  },
);
