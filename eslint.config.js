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
    // The app: ES modules run in the browser, starting at js/main.js. Leaflet (L) is a classic script.
    files: ['js/**/*.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.browser, L: 'readonly' } },
  },
  {
    // Classic scripts: theme.js runs before the page is drawn; config.js is written by the build.
    files: ['js/theme.js', 'js/config.js'],
    languageOptions: { sourceType: 'script' },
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
];
