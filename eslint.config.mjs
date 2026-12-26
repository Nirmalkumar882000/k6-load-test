import js from '@eslint/js';
import globals from 'globals';

// k6 test scripts run inside the k6 runtime, which provides these globals.
const k6Globals = {
  __ENV: 'readonly',
  __VU: 'readonly',
  __ITER: 'readonly',
  open: 'readonly',
};

export default [
  {
    ignores: [
      'node_modules/**',
      'frontend/**',
      'reports/**',
      'load-testing/reports/**',
      'load-testing/data/**',
    ],
  },
  js.configs.recommended,
  {
    // Backend and Node scripts are CommonJS
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-empty': 'warn',
    },
  },
  {
    // k6 scripts and ES-module code
    files: ['backend/modules/database/tests/**/*.js', 'load-testing/tests/**/*.js', 'load-testing/scenarios/**/*.js', 'load-testing/utils/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node, ...k6Globals },
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
];
