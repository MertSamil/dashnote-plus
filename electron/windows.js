'use strict';
// Every window of the app: the main window, popped-out stickies and the Quick Capture box. Keeps the registry the IPC
// layer checks callers against, locks navigation to app://, remembers window places and the interface zoom.
const { app, BrowserWindow, Menu, nativeTheme, shell, screen: electronScreen } = require('electron');
const path = require('path');
const winstate = require('./winstate');
const { fitBounds, settle } = winstate;
const { APP_INDEX, isAppUrl } = require('./protocol');

const TITLEBAR_H = 38;
const MENU_TEXT = {
  tr: { cut: 'Kes', copy: 'Kopyala', paste: 'Yapıştır', all: 'Tümünü seç', learn: 'Sözlüğe ekle' },
  en: { cut: 'Cut', copy: 'Copy', paste: 'Paste', all: 'Select all', learn: 'Add to dictionary' }
};
const webPrefs = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false, sandbox: true,
  webSecurity: true, allowRunningInsecureContent: false, experimentalFeatures: false,
  webviewTag: false, navigateOnDragDrop: false, safeDialogs: true, spellcheck: true,
  devTools: !app.isPackaged
};

function openExternalSafe(url) {
  let u;
  try { u = new URL(String(url)); } catch (err) { return undefined; }
  if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') return shell.openExternal(u.href);
  return undefined;
}

function scaleFactor(u, win) {
  if (typeof u === 'number' && u >= 50 && u <= 300) return u / 100;
  const w = electronScreen.getDisplayMatching(win.getBounds()).workAreaSize.width;
  return w >= 3000 ? 1.5 : w >= 2400 ? 1.25 : 1;
}

/**
 * @param {object} o
 * @param {ReturnType<import('./storage').createStorage>} o.store
 * @param {string} o.icon
 * @param {() => boolean} o.hasTray  closing the main window only hides it while the tray icon is there
 */
function createWindows({ store, icon, hasTray }) {
  const windows = new Map(); // webContents.id -> { win, kind: 'main' | 'sticky' | 'capture', stickyId }
  const stickyWins = new Map(); // stickyId -> BrowserWindow
  let mainWin = null;
  let captureWin = null;
  let places = null; // remembered window positions
  let exiting = false; // windows closing because the app quits stay "open" for the next start
  let startHidden = false; // started by Windows sign-in with the tray on: the main window loads but is not shown
  let mainReveal = null; // shows the main window once it has loaded; set until it is first shown
  let lastScale;

  function contextMenu(win, params) {
    const s = store.settings();
    const t = MENU_TEXT[s && s.lang === 'en' ? 'en' : 'tr'];
    const wc = win.webContents, items = [];
    if (params.isEditable && params.misspelledWord) {
      params.dictionarySuggestions.forEach((word) => items.push({ label: word, click: () => wc.replaceMisspelling(word) }));
      items.push({ label: t.learn, click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord) }, { type: 'separator' });
    }
    if (params.isEditable) items.push({ role: 'cut', label: t.cut, enabled: params.editFlags.canCut });
    if (params.isEditable || params.selectionText) items.push({ role: 'copy', label: t.copy, enabled: params.editFlags.canCopy });
    if (params.isEditable) items.push({ role: 'paste', label: t.paste, enabled: params.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll', label: t.all });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  }

  function register(win, kind, stickyId) {
    const id = win.webContents.id;
    windows.set(id, { win, kind, stickyId });
    win.on('closed', () => { windows.delete(id); if (stickyId && stickyWins.get(stickyId) === win) stickyWins.delete(stickyId); });
    const wc = win.webContents;
    wc.setWindowOpenHandler(({ url }) => { openExternalSafe(url); return { action: 'deny' }; });
    const lock = (ev, url) => { if (!isAppUrl(url)) { ev.preventDefault(); openExternalSafe(url); } };
    wc.on('will-navigate', lock);
    wc.on('will-redirect', lock);
    wc.on('will-frame-navigate', (ev) => { if (!isAppUrl(ev.url)) ev.preventDefault(); });
    wc.on('will-attach-webview', (ev) => ev.preventDefault());
    wc.on('context-menu', (ev, params) => contextMenu(win, params));
  }

  // ---------- remembered window places ----------
  const workAreas = () => electronScreen.getAllDisplays().map((d) => d.workArea);
  function track(win, onChange) {
    const note = () => { if (!win.isDestroyed() && !win.isMinimized()) { onChange(); places.save(); } };
    ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach((ev) => win.on(ev, note));
    win.on('close', () => { note(); places.flush(); });
  }
  // On scaled screens (125%, 150%) a size passed to the constructor comes out a few pixels larger,
  // so the window would grow on every start. Setting it again gives the saved size; frameless
  // windows (stickies) can still come out 1-2 px larger, so that difference is taken off once.
  function exactBounds(win, bounds) {
    if (bounds.x === undefined) return;
    win.setBounds(bounds);
    const got = win.getBounds();
    const dw = got.width - bounds.width, dh = got.height - bounds.height;
    if ((dw || dh) && Math.abs(dw) <= 4 && Math.abs(dh) <= 4) {
      win.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width - dw, height: bounds.height - dh });
    }
  }
  function forgetOpen(id) {
    const rec = places.data.stickies[id];
    if (rec && rec.open) { rec.open = false; places.flush(); }
  }
  function reopenStickies() {
    const state = store.state;
    const live = new Set((state && Array.isArray(state.stickies) ? state.stickies : []).filter((x) => x && !x.deletedAt).map((x) => x.id));
    for (const [id, rec] of Object.entries(places.data.stickies)) {
      if (!live.has(id)) delete places.data.stickies[id];
      else if (rec && rec.open) openSticky(id);
    }
  }

  // ---------- interface zoom ----------
  // On big screens (QHD and 4K at low OS scaling) text comes out tiny, so the first start there zooms the
  // interface once. After that the user's own Ctrl +/- / Ctrl 0 stays in charge (Chromium remembers it).
  function autoScale(win) {
    const rec = places.data.main || (places.data.main = {});
    if (win.isDestroyed()) return;
    const s = store.settings();
    const u = s ? s.uiScale : undefined;
    lastScale = u === undefined ? 'auto' : u;
    if (typeof u === 'number') { win.webContents.setZoomFactor(scaleFactor(u, win)); return; }
    if (rec.autoScaled) return;
    const factor = scaleFactor(u, win);
    rec.autoScaled = true;
    if (factor > 1) win.webContents.setZoomFactor(factor);
    places.save();
  }
  /** Settings › interface size changed. */
  function applyScale() {
    const s = store.settings();
    const u = s ? s.uiScale : undefined;
    if (lastScale !== undefined && u !== lastScale && mainWin && !mainWin.isDestroyed()) { lastScale = u; mainWin.webContents.setZoomFactor(scaleFactor(u, mainWin)); }
  }

  // ---------- main window ----------
  function createMain() {
    const dark = nativeTheme.shouldUseDarkColors;
    const saved = places.data.main || {};
    const min = { minWidth: 380, minHeight: 480 };
    const bounds = fitBounds(saved.bounds, workAreas(), { width: 1280, height: 820, ...min });
    mainWin = new BrowserWindow({
      ...bounds, ...min, title: 'DashNote+', icon, backgroundColor: dark ? '#151618' : '#f7f7f5',
      // Own title bar in the page; Windows still draws min/max/close (keeps snap layouts and keyboard behaviour).
      titleBarStyle: 'hidden', titleBarOverlay: { color: dark ? '#26272b' : '#f0f0ed', symbolColor: dark ? '#e8e9eb' : '#1f2328', height: TITLEBAR_H },
      autoHideMenuBar: true, show: false, webPreferences: webPrefs
    });
    mainWin.setMenuBarVisibility(false);
    exactBounds(mainWin, bounds);
    register(mainWin, 'main');
    mainWin.loadURL(APP_INDEX);
    const win = mainWin;
    let ready = false, hold = startHidden;
    startHidden = false;
    const reveal = () => {
      mainReveal = null;
      autoScale(win);
      if (saved.maximized) win.maximize();
      win.show();
      if (saved.fullScreen) win.setFullScreen(true);
      // Tracked only once restored, so the not-yet-maximized window never overwrites what was saved.
      track(win, () => {
        const full = win.isFullScreen();
        const prev = places.data.main || {};
        places.data.main = { autoScaled: prev.autoScaled, bounds: settle(win.getNormalBounds(), prev.bounds), maximized: full ? !!prev.maximized : win.isMaximized(), fullScreen: full };
      });
    };
    mainReveal = () => { hold = false; if (ready) reveal(); };
    win.once('ready-to-show', () => { ready = true; if (!hold) reveal(); });
    // With the tray on, closing the window only hides it; quitting (tray menu, sign-out, shutdown) still closes it.
    win.on('close', (ev) => { if (!exiting && hasTray()) { ev.preventDefault(); win.hide(); } });
    win.on('query-session-end', () => { exiting = true; });
    win.on('session-end', () => { exiting = true; });
    win.on('closed', () => { mainWin = null; mainReveal = null; });
  }
  function showMain() {
    if (!mainWin) createMain();
    if (mainReveal) { mainReveal(); return; }
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  }
  function sendMain(channel, payload) {
    if (!mainWin) createMain();
    const wc = mainWin.webContents;
    if (wc.isLoading()) wc.once('did-finish-load', () => { if (!wc.isDestroyed()) wc.send(channel, payload); });
    else wc.send(channel, payload);
  }

  // ---------- popped-out stickies ----------
  function openSticky(id) {
    const state = store.state;
    const rec = state && Array.isArray(state.stickies) ? state.stickies.find((x) => x && x.id === id) : null;
    const existing = stickyWins.get(id);
    if (existing && !existing.isDestroyed()) { if (existing.isMinimized()) existing.restore(); existing.focus(); return; }
    const place = places.data.stickies[id] || {};
    const min = { minWidth: 180, minHeight: 140 };
    const bounds = fitBounds(place.bounds, workAreas(), { width: 280, height: 300, ...min });
    const win = new BrowserWindow({ ...bounds, ...min, frame: false, alwaysOnTop: !!(rec && rec.pinned), title: 'Sticky', icon, skipTaskbar: false, show: false, webPreferences: webPrefs });
    stickyWins.set(id, win);
    register(win, 'sticky', id);
    win.loadURL(APP_INDEX + '?sticky=' + encodeURIComponent(id));
    win.once('ready-to-show', () => win.show());
    exactBounds(win, bounds);
    places.data.stickies[id] = { bounds: place.bounds || win.getBounds(), open: true };
    places.save();
    track(win, () => { const rec = places.data.stickies[id]; if (rec) rec.bounds = settle(win.getNormalBounds(), rec.bounds); });
    // Closed by hand (Alt+F4, taskbar) while the app carries on: do not bring it back next time.
    win.on('close', () => { if (!exiting && mainWin) forgetOpen(id); });
  }

  // ---------- Quick Capture ----------
  function openCapture() {
    if (captureWin && !captureWin.isDestroyed()) {
      if (captureWin.isFocused()) { captureWin.close(); return; }
      captureWin.show(); captureWin.focus(); return;
    }
    const wa = electronScreen.getDisplayNearestPoint(electronScreen.getCursorScreenPoint()).workArea;
    const w = 560, h = 192;
    const x = Math.round(wa.x + (wa.width - w) / 2);
    const y = Math.round(wa.y + Math.min(180, wa.height * 0.2));
    captureWin = new BrowserWindow({
      x, y, width: w, height: h, frame: false, alwaysOnTop: true, skipTaskbar: true,
      resizable: false, maximizable: false, minimizable: false, title: 'Quick Capture', icon, show: false,
      webPreferences: webPrefs
    });
    register(captureWin, 'capture');
    captureWin.loadURL(APP_INDEX + '?capture=1');
    captureWin.once('ready-to-show', () => { if (captureWin && !captureWin.isDestroyed()) { captureWin.show(); captureWin.focus(); } });
    captureWin.on('blur', () => { if (captureWin && !captureWin.isDestroyed() && !captureWin.webContents.isDevToolsOpened()) captureWin.close(); });
    captureWin.on('closed', () => { captureWin = null; });
  }

  return {
    TITLEBAR_H,
    /** webContents.id -> { win, kind, stickyId } of every live window. */
    get all() { return windows; },
    get main() { return mainWin; },
    /** Whether start() has run (window places are loaded). */
    get started() { return !!places; },
    start(dataDir, hidden) { places = winstate.create(dataDir); startHidden = !!hidden; createMain(); reopenStickies(); },
    quitting() { exiting = true; if (places) places.flush(); },
    showMain, sendMain, openSticky, openCapture, forgetOpen, applyScale
  };
}

module.exports = { createWindows, openExternalSafe };
