'use strict';
// IPC: only our own top-level pages may call in, and each kind of window gets only what it needs.
// Every argument from a renderer is validated here before it reaches storage, windows, the tray or the shell.
const { ipcMain, shell, clipboard, dialog, Notification: SysNotice } = require('electron');
const path = require('path');
const fs = require('fs');
const { attachedPaths } = require('./grants');
const { isAppUrl } = require('./protocol');
const { openExternalSafe } = require('./windows');

const COLLS = ['projects', 'tasks', 'folders', 'notes', 'stickies', 'media'];
const SAVE_KEYS = new Set(COLLS.concat(['settings', 'meta']));
const STICKY_KEYS = new Set(['stickies', 'media', 'settings', 'meta']); // what a sticky window may read and write
const CAPTURE_READ = new Set(['tasks', 'notes', 'projects', 'folders', 'settings', 'meta']);
const CAPTURE_WRITE = new Set(['tasks', 'notes']);
const STICKY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const NOTICE_ID = /^[\w-]{1,64}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => String(v == null ? '' : v).slice(0, max);
function pick(obj, keys) { const out = {}; if (obj) Object.keys(obj).forEach((k) => { if (keys.has(k)) out[k] = obj[k]; }); return out; }
function readKeysFor(kind) {
  if (kind === 'sticky') return STICKY_KEYS;
  if (kind === 'capture') return CAPTURE_READ;
  return SAVE_KEYS;
}
function writeKeysFor(kind) {
  if (kind === 'sticky') return STICKY_KEYS;
  if (kind === 'capture') return CAPTURE_WRITE;
  return SAVE_KEYS;
}

/**
 * @param {object} o
 * @param {ReturnType<import('./storage').createStorage>} o.store
 * @param {ReturnType<import('./windows').createWindows>} o.wins
 * @param {ReturnType<import('./tray').createTray>} o.tray
 * @param {ReturnType<import('./grants').createGrants>} o.grants
 * @param {string} o.dataDir
 * @param {string} o.icon
 * @param {() => void} o.onSettings  called after a window saved new settings
 */
function registerIpc({ store, wins, tray, grants, dataDir, icon, onSettings }) {
  function senderInfo(e) {
    const frame = e.senderFrame;
    if (!frame || frame !== e.sender.mainFrame) return null;
    if (!isAppUrl(frame.url)) return null;
    return wins.all.get(e.sender.id) || null;
  }
  function handle(channel, fn) {
    ipcMain.handle(channel, (e, ...args) => {
      const who = senderInfo(e);
      if (!who) throw new Error('forbidden');
      return fn(e, who, ...args);
    });
  }

  // ---------- data ----------
  handle('dn:load', (e, who) => {
    const state = store.state;
    if (!state) return state;
    if (who.kind === 'main') return state;
    return pick(state, readKeysFor(who.kind));
  });
  handle('dn:save', (e, who, partial) => {
    if (!isPlainObject(partial)) throw new Error('invalid-save');
    const allowed = writeKeysFor(who.kind);
    const clean = {};
    for (const k of Object.keys(partial)) {
      if (!allowed.has(k)) continue;
      const v = partial[k];
      if (COLLS.includes(k) ? !Array.isArray(v) : !isPlainObject(v)) throw new Error('invalid-save');
      clean[k] = v;
    }
    const state = store.state;
    // Media is append-merged by id so two windows pasting images at once never drop each other's; a full replace (GC) says so.
    if (clean.media && !partial.mediaReplace && state && Array.isArray(state.media)) {
      const seen = new Set(clean.media.map((m) => m && m.id));
      clean.media = clean.media.concat(state.media.filter((m) => m && !seen.has(m.id)));
    }
    if (!Object.keys(clean).length) return true;
    store.set(Object.assign({}, state || {}, clean));
    if (clean.settings) onSettings();
    for (const [id, w] of wins.all) {
      if (id === e.sender.id || w.win.isDestroyed()) continue;
      const out = w.kind === 'main' ? clean : pick(clean, readKeysFor(w.kind));
      if (Object.keys(out).length) w.win.webContents.send('dn:external', out);
    }
    return store.write();
  });

  // ---------- windows ----------
  handle('dn:openSticky', (e, who, id) => { if (who.kind === 'main' && STICKY_ID.test(String(id))) wins.openSticky(String(id)); });
  handle('dn:closeSelf', (e, who) => {
    if (who.win.isDestroyed()) return;
    if (who.stickyId) wins.forgetOpen(who.stickyId);
    who.win.close();
  });
  // Window controls act only on the calling window.
  handle('dn:win', (e, who, action, arg) => {
    const w = who.win; if (w.isDestroyed()) return false;
    if (action === 'minimize') w.minimize();
    else if (action === 'maximize') { if (w.isMaximized()) w.unmaximize(); else w.maximize(); }
    else if (action === 'pin' && who.kind === 'sticky') w.setAlwaysOnTop(arg === true);
    // The editor's own right-click menu: a page may not read the clipboard, so the window pastes for it.
    else if (action === 'paste') w.webContents.paste();
    // Native min/max/close buttons follow the active theme.
    else if (action === 'titlebar' && who.kind === 'main' && process.platform !== 'darwin' && arg && HEX.test(arg.color) && HEX.test(arg.symbolColor)) {
      w.setTitleBarOverlay({ color: arg.color, symbolColor: arg.symbolColor, height: wins.TITLEBAR_H });
      w.setBackgroundColor(arg.color);
    }
    else return false;
    return true;
  });
  handle('dn:openCapture', (e, who) => { if (who.kind !== 'main') throw new Error('forbidden'); wins.openCapture(); return true; });

  // ---------- shell, clipboard and files ----------
  handle('dn:openDataFolder', (e, who) => (who.kind === 'main' ? shell.openPath(dataDir) : undefined));
  handle('dn:openExternal', (e, who, url) => openExternalSafe(url));
  handle('dn:readClipboard', (e, who) => {
    if (who.kind !== 'main' && who.kind !== 'capture') throw new Error('forbidden');
    return String(clipboard.readText() || '').slice(0, 4096);
  });
  // A path opens only if the user picked it in this process's file dialog AND it is still attached to a live
  // task or note. The renderer alone can no longer make the app launch an arbitrary file.
  function isOpenablePath(target) {
    return grants.has(target) && attachedPaths(store.state).includes(target);
  }
  handle('dn:pickFiles', async (e, who, opts) => {
    if (who.kind !== 'main') throw new Error('forbidden');
    const folder = !!(isPlainObject(opts) && opts.folder);
    const res = await dialog.showOpenDialog(wins.main || who.win, {
      properties: folder ? ['openDirectory'] : ['openFile', 'multiSelections']
    });
    if (res.canceled) return { canceled: true, files: [] };
    grants.add(res.filePaths || []);
    return {
      canceled: false,
      files: (res.filePaths || []).map((p) => ({
        path: p,
        name: path.basename(p) || p,
        kind: folder ? 'folder' : 'file'
      }))
    };
  });
  handle('dn:openPath', async (e, who, req) => {
    if (who.kind !== 'main') throw new Error('forbidden');
    if (!isPlainObject(req) || !isOpenablePath(req.path)) throw new Error('path-not-attached');
    if (!fs.existsSync(req.path)) return false;
    if (req.reveal) { shell.showItemInFolder(req.path); return true; }
    const err = await shell.openPath(req.path);
    return !err;
  });

  // ---------- reminders: Windows notifications asked for by the main window ----------
  // The renderer keeps the schedule; here we only show the toast and hand its click or button back.
  const notices = new Map(); // task id -> Notification, held so its events still arrive
  handle('dn:notify', (e, who, p) => {
    if (who.kind !== 'main' || !isPlainObject(p) || !NOTICE_ID.test(String(p.id)) || !SysNotice.isSupported()) return false;
    const id = String(p.id);
    const opts = { title: text(p.title, 200), body: text(p.body, 300), silent: !!p.silent, icon };
    const choices = Array.isArray(p.choices) ? p.choices.slice(0, 3).map((c) => text(c, 40)) : [];
    if (choices.length && p.snooze && p.complete) {
      opts.actions = [{ type: 'selection', text: text(p.snooze, 40), items: choices }, { type: 'button', text: text(p.complete, 40) }];
    }
    const old = notices.get(id);
    if (old) old.close();
    const n = new SysNotice(opts);
    const forget = () => { if (notices.get(id) === n) notices.delete(id); };
    n.on('click', () => { forget(); wins.showMain(); wins.sendMain('dn:notifyAction', { id, action: 'click' }); });
    n.on('action', (ev, index) => {
      forget();
      const at = ev && typeof ev.actionIndex === 'number' ? ev.actionIndex : index;
      const sel = ev && typeof ev.selectionIndex === 'number' ? ev.selectionIndex : -1;
      if (at === 0) wins.sendMain('dn:notifyAction', { id, action: 'snooze', choice: Math.max(0, sel) });
      else if (at === 1) wins.sendMain('dn:notifyAction', { id, action: 'complete' });
    });
    notices.delete(id);
    notices.set(id, n);
    if (notices.size > 50) notices.delete(notices.keys().next().value);
    n.show();
    return true;
  });

  // ---------- tray ----------
  handle('dn:trayState', (e, who, p) => {
    if (who.kind !== 'main' || !isPlainObject(p) || !isPlainObject(p.labels)) return false;
    const labels = {};
    for (const k of tray.KEYS) labels[k] = text(p.labels[k], 60);
    tray.setState({ labels, status: text(p.status, 80), muted: p.muted === true });
    return true;
  });
}

module.exports = { registerIpc, isPlainObject };
