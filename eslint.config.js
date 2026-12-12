'use strict';
// Static analysis: ESLint core correctness rules + Mozilla no-unsanitized (DOM XSS sinks) + eslint-plugin-security.
const js = require('@eslint/js');
const globals = require('globals');
const nounsanitized = require('eslint-plugin-no-unsanitized');
const security = require('eslint-plugin-security');

module.exports = [
  { ignores: ['dist/**', 'out/**', 'node_modules/**', 'test-results/**', 'data/**'] },
  js.configs.recommended,
  nounsanitized.configs.recommended,
  security.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser } },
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
    // Renderer sources are ES modules bundled by Vite; they share state through the DN export of app/js/dn.js.
    files: ['app/js/**', '**/*.mjs'],
    languageOptions: { sourceType: 'module' }
  },
  {
    files: ['electron/**', 'scripts/**', 'tests/**', 'eslint.config.js', 'vite.config.mjs'],
    languageOptions: { globals: { ...globals.node } }
  },
  {
    // Every fs path here is built from the data folder or appDir; serveApp() confines request paths to appDir, and
    // dn:openPath only reaches paths the user picked in a dialog. updater.js only touches dataDir/update.json.
    files: ['electron/storage.js', 'electron/protocol.js', 'electron/ipc.js', 'electron/updater.js', 'electron/main.js'],
    rules: { 'security/detect-non-literal-fs-filename': 'off' }
  },
  {
    files: ['tests/**'],
    languageOptions: { globals: { ...globals.browser, ...globals.node, DN: 'readonly' } },
    rules: { 'security/detect-non-literal-fs-filename': 'off' }
  },
  { files: ['tests/unit.test.mjs'], languageOptions: { globals: { DN: 'off' } } } // imports DN from app/js/dn.js
];
