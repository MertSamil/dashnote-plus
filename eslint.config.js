'use strict';
// Static analysis: ESLint core correctness rules + Mozilla no-unsanitized (DOM XSS sinks) + eslint-plugin-security.
const js = require('@eslint/js');
const globals = require('globals');
const nounsanitized = require('eslint-plugin-no-unsanitized');
const security = require('eslint-plugin-security');

module.exports = [
  { ignores: ['dist/**', 'node_modules/**', 'test-results/**', 'data/**'] },
  js.configs.recommended,
  nounsanitized.configs.recommended,
  security.configs.recommended,
  {
    // `module` is only touched behind a typeof guard (dual export for the Node unit tests).
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser, DN: 'writable', module: 'readonly' } },
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      // Store/collection lookups are keyed by our own constants and ids; this rule only produces noise here.
      'security/detect-object-injection': 'off'
    }
  },
  {
    files: ['electron/**', 'scripts/**', 'tests/**', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } }
  },
  {
    // Every fs path in main.js is built from the data folder or appDir; serveApp() confines request paths to appDir.
    files: ['electron/main.js'],
    rules: { 'security/detect-non-literal-fs-filename': 'off' }
  },
  {
    files: ['tests/**'],
    languageOptions: { globals: { ...globals.browser, ...globals.node, DN: 'readonly' } },
    rules: { 'security/detect-non-literal-fs-filename': 'off' }
  },
  { files: ['tests/unit.test.js'], languageOptions: { globals: { DN: 'off' } } } // declares its own DN from the vm sandbox
];
