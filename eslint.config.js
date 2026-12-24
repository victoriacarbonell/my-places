import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'vendor/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    rules: {
      // Small, readable functions.
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 12],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      // Modern, unambiguous JavaScript.
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'smart'],
      'no-shadow': 'error',
      'no-param-reassign': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-unused-vars': ['error', { caughtErrors: 'all' }],
    },
  },
  {
    // The app: classic scripts loaded by index.html, run in the browser.
    files: ['js/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, L: 'readonly', supabase: 'readonly', mountCaptcha: 'readonly' },
    },
  },
  {
    files: ['sw.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.serviceworker } },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.{js,mjs}', '*.config.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
  {
    // Tests drive the app step by step: a test is as long as the story it tells.
    files: ['tests/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.browser } },
    rules: { 'max-lines-per-function': 'off', 'max-lines': 'off' },
  },
  {
    // TEMPORARY: js/app.js predates these rules and is being split into modules.
    // Remove this block once that is done.
    files: ['js/app.js'],
    rules: {
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
      'max-lines': 'off',
      'no-var': 'off',
      'prefer-const': 'off',
      'no-shadow': 'off',
      'no-empty': 'off',
      'no-cond-assign': 'off',
      'no-param-reassign': 'off',
      'no-unused-vars': 'off',
    },
  },
];
