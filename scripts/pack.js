'use strict';
// Builds a portable folder: dist/DashNote+-win32-x64/ (DashNote+.exe + resources). No installer, no admin rights.
const { packager } = require('@electron/packager');
const path = require('path');
const root = path.join(__dirname, '..');
(async () => {
  const out = await packager({
    dir: root, out: path.join(root, 'dist'), name: 'DashNote+', platform: 'win32', arch: 'x64', overwrite: true, asar: true, prune: true,
    ignore: [/^\/dist/, /^\/tests/, /^\/test-results/, /^\/data/, /^\/scripts/, /^\/\.git/, /^\/node_modules\/(?!.*never)/, /ANALYSIS|SABAH/]
  });
  console.log('Built:', out.join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
