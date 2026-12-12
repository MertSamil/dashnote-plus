'use strict';
// Entry point: wires storage, windows, tray and IPC together and runs the app lifecycle.
//   storage.js  the data file: load, atomic writes, backups
//   protocol.js app:// serving the built renderer (out/renderer)
//   windows.js  main / sticky / capture windows, their places and zoom
//   tray.js     tray icon and start with Windows
//   ipc.js      every dn:* channel, validated per window kind
const { app, globalShortcut, session } = require('electron');
const path = require('path');
const { resolveDataDir } = require('./datadir');
const { createGrants, attachedPaths } = require('./grants');
const { createStorage } = require('./storage');
const protocol = require('./protocol');
const { createWindows } = require('./windows');
const { createTray } = require('./tray');
const { registerIpc, isPlainObject } = require('./ipc');

// Portable: data lives next to the exe (or in ./data when run from source).
const baseDir = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..');
const dataDir = resolveDataDir({ baseDir, appData: app.getPath('appData'), override: process.env.DASHNOTE_DATA });
app.setPath('userData', path.join(dataDir, 'electron-profile'));
const grants = createGrants(path.join(dataDir, 'grants.json')); // paths the user picked in a native dialog
protocol.registerScheme();
const ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');

const store = createStorage(dataDir);
let tray = null;
const wins = createWindows({ store, icon: ICON, hasTray: () => tray.active });
tray = createTray({ icon: ICON, wins });

// ---------- spelling ----------
// Off by default: on Windows Chromium downloads the dictionaries from Google the first time it is switched on.
// The empty language list keeps it from fetching anything while it is off.
let spellOn = null;
function applySpellcheck() {
  const s = store.settings();
  const on = !!(s && s.spell === true);
  if (on === spellOn) return;
  spellOn = on;
  const ses = session.defaultSession;
  ses.setSpellCheckerEnabled(on);
  const have = new Set(ses.availableSpellCheckerLanguages);
  ses.setSpellCheckerLanguages(on ? ['tr', 'en-US'].filter((l) => have.has(l)) : []);
}
function applyAppPrefs() {
  wins.applyScale();
  const s = store.settings();
  tray.apply(isPlainObject(s) && isPlainObject(s.remind) ? s.remind : {});
}

registerIpc({ store, wins, tray, grants, dataDir, icon: ICON, onSettings: () => { applySpellcheck(); applyAppPrefs(); } });

function lockDownSession(ses) {
  // Only the clipboard write used by "Copy as Markdown" is granted; everything else (camera, mic,
  // geolocation, notifications, HID/USB/serial, ...) is denied.
  const allowed = new Set(['clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((wc, permission, cb) => cb(allowed.has(permission)));
  ses.setPermissionCheckHandler((wc, permission) => allowed.has(permission));
  ses.setDevicePermissionHandler(() => false);
  ses.on('will-download', (ev) => ev.preventDefault());
}

app.on('web-contents-created', (ev, wc) => {
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});

if (!app.requestSingleInstanceLock()) { app.quit(); } else {
  app.on('second-instance', () => { if (wins.started) wins.showMain(); }); // also when it sits in the tray or only stickies are open
  app.setAppUserModelId('com.dashnote.plus');
  app.whenReady().then(() => {
    protocol.serve();
    lockDownSession(session.defaultSession);
    store.load();
    store.removeLegacyFiles();
    if (!grants.existed) grants.seed(attachedPaths(store.state));
    applySpellcheck();
    applyAppPrefs();
    const startHidden = tray.active && process.argv.includes('--hidden');
    store.backup('start');
    setInterval(() => store.backup('hourly'), 60 * 60 * 1000).unref();
    wins.start(dataDir, startHidden);
    globalShortcut.register('Control+Alt+N', () => { wins.showMain(); wins.sendMain('dn:newSticky'); });
    const s = store.settings();
    const capKey = (s && s.capture && s.capture.shortcut) || 'Alt+Space';
    try {
      if (!globalShortcut.register(capKey, wins.openCapture)) {
        globalShortcut.register('Control+Shift+Space', wins.openCapture);
      }
    } catch (e) { /* ignore if OS blocks accelerator */ }
  });
  app.on('before-quit', () => { wins.quitting(); store.flushSync(); });
  app.on('will-quit', () => { store.flushSync(); globalShortcut.unregisterAll(); tray.destroy(); });
  app.on('window-all-closed', () => app.quit());
}
