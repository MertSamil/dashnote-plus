'use strict';
// Builds a portable folder dist/DashNote+-win32-x64/, a zip of it and a per-user installer. No admin rights needed.
// Then flips Electron fuses so the shipped binary cannot be repurposed as a generic Node runtime or debugged/injected.
const { packager } = require('@electron/packager');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const path = require('path');
const fs = require('fs');
const builder = require('electron-builder');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
// The portable app keeps the user's data next to the exe and packager wipes that folder: set it aside, then put it back.
// The copy stays in dist/data-keep, so a failed build loses nothing.
const appData = path.join(root, 'dist', 'DashNote+-win32-x64', 'data');
const keep = path.join(root, 'dist', 'data-keep');
(async () => {
  if (fs.existsSync(appData)) fs.cpSync(appData, keep, { recursive: true, force: true });
  const out = await packager({
    dir: root, out: path.join(root, 'dist'), name: 'DashNote+', platform: 'win32', arch: 'x64', overwrite: true, asar: true, prune: true,
    icon: path.join(root, 'electron', 'icon.ico'),
    ignore: [/^\/app\//, /^\/dist/, /^\/tests/, /^\/test-results/, /^\/data/, /^\/scripts/, /^\/build/, /^\/docs/, /^\/\./, /^\/node_modules\/(?!.*never)/, /README|CHANGELOG|LICENSE|eslint\.config|vite\.config/]
  });
  // Size: the app itself is ~0.4 MB, the rest is Chromium. Drop what DashNote+ never uses:
  // UI strings for languages other than English and Turkish (~48 MB) and the WebGPU shader compiler (~25 MB).
  const LOCALES = new Set(['en-US.pak', 'tr.pak']);
  for (const dir of out) {
    const loc = path.join(dir, 'locales');
    for (const f of fs.readdirSync(loc)) if (!LOCALES.has(f)) fs.rmSync(path.join(loc, f));
    fs.rmSync(path.join(dir, 'dxcompiler.dll'), { force: true });
  }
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
  // Zip to carry to another computer. Made while the folder has no data in it, so personal data never travels along.
  // bsdtar ships with Windows 10+ and writes zip when the name ends in .zip.
  const dist = path.join(root, 'dist'), name = path.basename(out[0]);
  if (fs.existsSync(path.join(out[0], 'data'))) throw new Error('refusing to zip a folder that holds data');
  const zip = 'DashNote+-' + require('../package.json').version + '-win-x64-portable.zip';
  fs.rmSync(path.join(dist, zip), { force: true });
  execFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, name], { cwd: dist, stdio: 'inherit' });
  // The installer wraps the folder exactly as hardened above (signAndEditExecutable would rewrite the exe).
  const version = require('../package.json').version;
  const setup = 'DashNote+-' + version + '-setup.exe';
  await builder.build({
    targets: builder.Platform.WINDOWS.createTarget('nsis', builder.Arch.x64),
    prepackaged: out[0],
    publish: 'never',
    config: {
      appId: 'com.dashnote.plus', productName: 'DashNote+',
      compression: 'maximum', // smallest download; unpacking stays fast
      // app: '.' stops electron-builder from reading app/ (the renderer sources) as a two-package app folder.
      directories: { app: '.', output: path.join('dist', 'installer'), buildResources: 'build' },
      win: { icon: 'electron/icon.ico', signAndEditExecutable: false },
      nsis: {
        oneClick: true, perMachine: false, packElevateHelper: false, deleteAppDataOnUninstall: false, differentialPackage: false,
        artifactName: setup, include: 'build/installer.nsh', installerIcon: '../electron/icon.ico', uninstallerIcon: '../electron/icon.ico'
      }
    }
  });
  fs.copyFileSync(path.join(dist, 'installer', setup), path.join(dist, setup));
  fs.rmSync(path.join(dist, 'installer'), { recursive: true, force: true });
  if (fs.existsSync(keep)) {
    fs.cpSync(keep, appData, { recursive: true, force: true });
    fs.rmSync(keep, { recursive: true, force: true }); // restored: a stale copy would bring old files back next time
  }
  console.log('Built:', out.join(', '), '+', path.join(dist, zip), '+', path.join(dist, setup));
})().catch((e) => { console.error(e); process.exit(1); });
