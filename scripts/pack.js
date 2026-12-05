'use strict';
// Builds a portable folder: dist/DashNote+-win32-x64/ (DashNote+.exe + resources). No installer, no admin rights.
// Then flips Electron fuses so the shipped binary cannot be repurposed as a generic Node runtime or debugged/injected.
const { packager } = require('@electron/packager');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const path = require('path');
const root = path.join(__dirname, '..');
(async () => {
  const out = await packager({
    dir: root, out: path.join(root, 'dist'), name: 'DashNote+', platform: 'win32', arch: 'x64', overwrite: true, asar: true, prune: true,
    ignore: [/^\/dist/, /^\/tests/, /^\/test-results/, /^\/data/, /^\/scripts/, /^\/\.git/, /^\/node_modules\/(?!.*never)/, /ANALYSIS|SABAH|eslint\.config/]
  });
  for (const dir of out) {
    await flipFuses(path.join(dir, 'DashNote+.exe'), {
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false, // ELECTRON_RUN_AS_NODE cannot turn the exe into node.exe
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false, // NODE_OPTIONS (--require ...) ignored
      [FuseV1Options.EnableNodeCliInspectArguments]: false, // --inspect / --inspect-brk ignored
      [FuseV1Options.EnableCookieEncryption]: true, // OS-encrypted cookie store
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true, // tampered app.asar refuses to load
      [FuseV1Options.OnlyLoadAppFromAsar]: true, // no app/ folder side-loading next to the asar
      [FuseV1Options.GrantFileProtocolExtraPrivileges]: false // UI is served from app://, file:// needs no extra rights
    });
  }
  console.log('Built:', out.join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
