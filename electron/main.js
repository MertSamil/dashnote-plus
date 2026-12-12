'use strict';
const { app, BrowserWindow, ipcMain, shell, globalShortcut, session, net, safeStorage, protocol, nativeTheme, Menu, powerMonitor, Tray, Notification: SysNotice, screen: electronScreen, dialog, clipboard } = require('electron');
const winstate = require('./winstate');
const { fitBounds, settle } = winstate;
const { resolveDataDir } = require('./datadir');
const { createGrants, attachedPaths } = require('./grants');
const path = require('path');
const cloudMod = require('./cloud');
const fs = require('fs');

// Portable: data lives next to the exe (or in ./data when run from source).
const baseDir = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..');
const dataDir = resolveDataDir({ baseDir, appData: app.getPath('appData'), override: process.env.DASHNOTE_DATA });
const dataFile = path.join(dataDir, 'dashnote.json');
const backupDir = path.join(dataDir, 'backups');
try { fs.mkdirSync(backupDir, { recursive: true }); } catch (e) { /* reported on save */ }
app.setPath('userData', path.join(dataDir, 'electron-profile'));
const grants = createGrants(path.join(dataDir, 'grants.json')); // paths the user picked in a native dialog

// The UI is served from a private app:// origin instead of file://, so pages get no file-system reach
// (GrantFileProtocolExtraPrivileges fuse can stay off) and V8 can cache compiled scripts between launches.
const appDir = path.join(__dirname, '..', 'app');
const APP_ORIGIN = 'app://dashnote';
const APP_INDEX = APP_ORIGIN + '/index.html';
const isAppUrl = (u) => String(u).startsWith(APP_ORIGIN + '/');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, codeCache: true } }]);
const ICON = path.join(__dirname, 'icon.ico');
const TITLEBAR_H = 38;
const HEX = /^#[0-9a-fA-F]{6}$/;
const MIME = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const fileCache = new Map(); // packaged files never change, so each is read from the asar once
function serveApp(req) {
  const deny = (status) => new Response(null, { status });
  let u;
  try { u = new URL(req.url); } catch (e) { return deny(400); }
  if (u.host !== 'dashnote') return deny(404);
  if (req.method !== 'GET') return deny(405);
  let rel;
  try { rel = decodeURIComponent(u.pathname); } catch (e) { return deny(400); }
  const file = path.resolve(appDir, '.' + rel);
  const inside = path.relative(appDir, file);
  const type = MIME[path.extname(file).toLowerCase()];
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || !type) return deny(404);
  let body = fileCache.get(file);
  if (!body) {
    try { body = fs.readFileSync(file); } catch (e) { return deny(404); }
    if (app.isPackaged) fileCache.set(file, body);
  }
  const headers = { 'content-type': type, 'x-content-type-options': 'nosniff' };
  // frame-ancestors is not settable from the meta CSP. The desktop renderer never talks to the network itself
  // (integrations go through dn:http in this process), so connect-src is narrowed to in-page data only.
  if (type.startsWith('text/html')) headers['content-security-policy'] = "frame-ancestors 'none'; connect-src 'self' data: blob:";
  return new Response(body, { status: 200, headers });
}

const COLLS = ['projects', 'tasks', 'folders', 'notes', 'stickies', 'media'];
const SAVE_KEYS = new Set(COLLS.concat(['settings', 'meta']));
const STICKY_KEYS = new Set(['stickies', 'media', 'settings', 'meta']); // what a sticky window may read and write
const CAPTURE_READ = new Set(['tasks', 'notes', 'projects', 'folders', 'settings', 'meta']);
const CAPTURE_WRITE = new Set(['tasks', 'notes']);
const HUD_READ = new Set(['tasks', 'projects', 'settings', 'meta']);
const HUD_WRITE = new Set(['tasks']);

let state = null; // merged, decrypted state object
let mainWin = null;
let captureWin = null;
let hudWin = null;
const windows = new Map(); // webContents.id -> { win, kind: 'main' | 'sticky' | 'capture' | 'hud', stickyId }
const stickyWins = new Map(); // stickyId -> BrowserWindow
let places = null; // remembered window positions
let exiting = false; // windows closing because the app quits stay "open" for the next start
let startHidden = false; // started by Windows sign-in with the tray on: the main window loads but is not shown
let mainReveal = null; // shows the main window once it has loaded; set until it is first shown

// ---------- at-rest protection of the Azure DevOps PAT (Windows DPAPI via safeStorage) ----------
let patCache = { plain: null, enc: null };
function canEncrypt() { try { return safeStorage.isEncryptionAvailable(); } catch (e) { return false; } }
function encryptPat(plain) {
  if (!plain || !canEncrypt()) return null;
  if (patCache.plain === plain) return patCache.enc;
  const enc = safeStorage.encryptString(plain).toString('base64');
  patCache = { plain, enc };
  return enc;
}
function decryptPat(enc) {
  try { const plain = safeStorage.decryptString(Buffer.from(String(enc), 'base64')); patCache = { plain, enc }; return plain; }
  catch (e) { return ''; } // other machine/user: DPAPI key not available -> user re-enters the PAT
}
function toDisk(s) {
  const ado = s && s.settings && s.settings.ado;
  if (!ado || !ado.pat) return s;
  const enc = encryptPat(ado.pat);
  if (!enc) return s; // no OS keystore: keep previous behaviour
  const out = Object.assign({}, s, { settings: Object.assign({}, s.settings, { ado: Object.assign({}, ado, { pat: '', patEnc: enc }) }) });
  return out;
}
function fromDisk(s) {
  const ado = s && s.settings && s.settings.ado;
  if (ado && ado.patEnc) { ado.pat = decryptPat(ado.patEnc); delete ado.patEnc; }
  return s;
}

// ---------- persistence: coalesced, atomic, asynchronous writes ----------
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return undefined; } }
function newestBackup() {
  try {
    const f = fs.readdirSync(backupDir).filter((n) => n.endsWith('.json')).sort().pop();
    return f ? readJson(path.join(backupDir, f)) : undefined;
  } catch (e) { return undefined; }
}
function loadState() {
  let s = readJson(dataFile);
  if (s === undefined && fs.existsSync(dataFile)) { s = newestBackup(); } // corrupt main file -> recover
  state = s && typeof s === 'object' ? fromDisk(s) : null;
}

let dirty = false, writing = null, waiters = [], quitting = false;
function serialize() { return JSON.stringify(toDisk(state)); }
async function writeLoop() {
  while (dirty && !quitting) {
    dirty = false;
    const batch = waiters; waiters = [];
    try {
      const data = serialize();
      await fs.promises.mkdir(dataDir, { recursive: true });
      const tmp = dataFile + '.tmp';
      await fs.promises.writeFile(tmp, data);
      if (!quitting) await fs.promises.rename(tmp, dataFile); // after quit the synchronous flush owns the file
      batch.forEach((w) => w.resolve(true));
    } catch (err) { batch.forEach((w) => w.reject(err)); }
  }
  writing = null;
}
function scheduleWrite() {
  dirty = true;
  const p = new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  if (!writing) writing = new Promise((r) => setImmediate(r)).then(writeLoop); // coalesce bursts into one write
  return p;
}
function flushSync() { // used on quit: nothing may be lost
  const pending = dirty || writing;
  quitting = true;
  if (!pending) return;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = dataFile + '.quit.tmp';
    fs.writeFileSync(tmp, serialize());
    fs.renameSync(tmp, dataFile);
    dirty = false;
  } catch (e) { /* last resort; hourly backups still exist */ }
}
function backup(tag) {
  try {
    if (!fs.existsSync(dataFile)) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(dataFile, path.join(backupDir, stamp + (tag ? '-' + tag : '') + '.json'));
    const files = fs.readdirSync(backupDir).filter((n) => n.endsWith('.json')).sort();
    files.slice(0, Math.max(0, files.length - 20)).forEach((n) => { try { fs.unlinkSync(path.join(backupDir, n)); } catch (e) { /* ignore */ } });
  } catch (e) { /* non-fatal */ }
}

// ---------- IPC: only our own top-level pages may call in ----------
function senderInfo(e) {
  const frame = e.senderFrame;
  if (!frame || frame !== e.sender.mainFrame) return null;
  if (!isAppUrl(frame.url)) return null;
  return windows.get(e.sender.id) || null;
}
function handle(channel, fn) {
  ipcMain.handle(channel, (e, ...args) => {
    const who = senderInfo(e);
    if (!who) throw new Error('forbidden');
    return fn(e, who, ...args);
  });
}
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function pick(obj, keys) { const out = {}; if (obj) Object.keys(obj).forEach((k) => { if (keys.has(k)) out[k] = obj[k]; }); return out; }
function readKeysFor(kind) {
  if (kind === 'sticky') return STICKY_KEYS;
  if (kind === 'capture') return CAPTURE_READ;
  if (kind === 'hud') return HUD_READ;
  return SAVE_KEYS;
}
function writeKeysFor(kind) {
  if (kind === 'sticky') return STICKY_KEYS;
  if (kind === 'capture') return CAPTURE_WRITE;
  if (kind === 'hud') return HUD_WRITE;
  return SAVE_KEYS;
}
function sanitizeForAux(out) {
  if (!out || !isPlainObject(out.settings)) return out;
  const copy = Object.assign({}, out);
  const st = Object.assign({}, copy.settings);
  if (isPlainObject(st.ado)) st.ado = Object.assign({}, st.ado, { pat: '', patEnc: undefined });
  copy.settings = st;
  return copy;
}

handle('dn:load', (e, who) => {
  if (!state) return state;
  if (who.kind === 'main') return state;
  return sanitizeForAux(pick(state, readKeysFor(who.kind)));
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
  // Media is append-merged by id so two windows pasting images at once never drop each other's; a full replace (GC) says so.
  if (clean.media && !partial.mediaReplace && state && Array.isArray(state.media)) {
    const seen = new Set(clean.media.map((m) => m && m.id));
    clean.media = clean.media.concat(state.media.filter((m) => m && !seen.has(m.id)));
  }
  if (!Object.keys(clean).length) return true;
  state = Object.assign({}, state || {}, clean);
  if (clean.settings) { applySpellcheck(); applyAppPrefs(); }
  for (const [id, w] of windows) {
    if (id === e.sender.id || w.win.isDestroyed()) continue;
    const out = w.kind === 'main' ? clean : sanitizeForAux(pick(clean, readKeysFor(w.kind)));
    if (Object.keys(out).length) w.win.webContents.send('dn:external', out);
  }
  return scheduleWrite();
});

// Outbound HTTP for the optional integrations (Azure DevOps, ICS). Uses Chromium's network stack, so the
// system proxy/PAC and the Windows certificate store (corporate root CAs) apply.
const HTTP_METHODS = new Set(['GET', 'POST', 'PATCH']);
const HTTP_HEADERS = new Set(['authorization', 'accept', 'content-type']);
const MAX_BODY = 1024 * 1024, MAX_RESPONSE = 32 * 1024 * 1024, TIMEOUT = 20000;
handle('dn:http', async (e, who, req) => {
  if (who.kind !== 'main' || !isPlainObject(req)) throw new Error('invalid-request');
  const u = new URL(String(req.url || ''));
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('https-required');
  if (u.username || u.password) throw new Error('invalid-request');
  const method = String(req.method || 'GET').toUpperCase();
  if (!HTTP_METHODS.has(method)) throw new Error('invalid-request');
  const headers = {};
  if (isPlainObject(req.headers)) {
    for (const [k, v] of Object.entries(req.headers)) {
      if (HTTP_HEADERS.has(k.toLowerCase()) && typeof v === 'string' && !/[\r\n]/.test(v)) headers[k] = v;
    }
  }
  let body;
  if (req.body != null && method !== 'GET') {
    if (typeof req.body !== 'string' || req.body.length > MAX_BODY) throw new Error('invalid-request');
    body = req.body;
  }
  const hasAuth = Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');
  const res = await net.fetch(u.href, {
    method, headers, body, credentials: 'omit', cache: 'no-store',
    redirect: hasAuth ? 'error' : 'follow', // never replay credentials to another location
    signal: AbortSignal.timeout(TIMEOUT)
  });
  const chunks = []; let size = 0;
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) { reader.cancel().catch(() => {}); throw new Error('response-too-large'); }
      chunks.push(Buffer.from(value));
    }
  }
  return { status: res.status, ok: res.ok, text: Buffer.concat(chunks).toString('utf8') };
});

const STICKY_ID = /^[A-Za-z0-9_-]{1,64}$/;
handle('dn:openSticky', (e, who, id) => { if (who.kind === 'main' && STICKY_ID.test(String(id))) openSticky(String(id)); });
handle('dn:closeSelf', (e, who) => {
  if (who.win.isDestroyed()) return;
  if (who.stickyId) forgetOpen(who.stickyId);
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
    w.setTitleBarOverlay({ color: arg.color, symbolColor: arg.symbolColor, height: TITLEBAR_H });
    w.setBackgroundColor(arg.color);
  }
  else return false;
  return true;
});
handle('dn:openDataFolder', (e, who) => (who.kind === 'main' ? shell.openPath(dataDir) : undefined));
handle('dn:openExternal', (e, who, url) => openExternalSafe(url));
handle('dn:openCapture', (e, who) => { if (who.kind !== 'main') throw new Error('forbidden'); openCapture(); return true; });
handle('dn:openHud', (e, who) => { if (who.kind !== 'main') throw new Error('forbidden'); openHud(); return true; });
handle('dn:readClipboard', (e, who) => {
  if (who.kind !== 'main' && who.kind !== 'capture') throw new Error('forbidden');
  return String(clipboard.readText() || '').slice(0, 4096);
});
handle('dn:resizeOverlay', (e, who, bounds) => {
  if (who.kind !== 'capture' && who.kind !== 'hud') throw new Error('forbidden');
  if (!isPlainObject(bounds) || who.win.isDestroyed()) return false;
  const cur = who.win.getBounds();
  const w = typeof bounds.width === 'number' && isFinite(bounds.width) ? Math.min(680, Math.max(280, Math.round(bounds.width))) : cur.width;
  const h = typeof bounds.height === 'number' && isFinite(bounds.height) ? Math.min(320, Math.max(48, Math.round(bounds.height))) : cur.height;
  who.win.setSize(w, h);
  return true;
});
handle('dn:focusMain', (e, who) => {
  if (who.kind !== 'capture' && who.kind !== 'hud') throw new Error('forbidden');
  showMain();
  return true;
});

// A path opens only if the user picked it in this process's file dialog AND it is still attached to a live
// task or note. The renderer alone can no longer make the app launch an arbitrary file.
function isOpenablePath(target) {
  return grants.has(target) && attachedPaths(state).includes(target);
}
handle('dn:pickFiles', async (e, who, opts) => {
  if (who.kind !== 'main') throw new Error('forbidden');
  const folder = !!(isPlainObject(opts) && opts.folder);
  const res = await dialog.showOpenDialog(mainWin || who.win, {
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
// The inbox file is read and rewritten, so it must be the one the user picked in the dialog, not any .md the
// renderer names in settings.
function validInboxFile(p) {
  return typeof p === 'string' && /\.(md|txt)$/i.test(p) && grants.isInbox(p);
}
handle('dn:pickInboxFile', async (e, who) => {
  if (who.kind !== 'main') throw new Error('forbidden');
  const res = await dialog.showOpenDialog(mainWin || who.win, {
    properties: ['openFile'],
    filters: [{ name: 'Markdown / Text', extensions: ['md', 'txt'] }]
  });
  const picked = res.canceled || !res.filePaths[0] ? '' : res.filePaths[0];
  if (picked) grants.setInbox(picked);
  return picked;
});
handle('dn:syncInboxFile', (e, who) => {
  if (who.kind !== 'main') throw new Error('forbidden');
  const p = state && state.settings && state.settings.inbox && state.settings.inbox.localPath;
  if (!validInboxFile(p)) return { ok: false, reason: 'no-path', text: '' };
  if (!fs.existsSync(p)) return { ok: false, reason: 'missing', text: '' };
  const stat = fs.statSync(p);
  if (stat.size > 256 * 1024) return { ok: false, reason: 'too-large', text: '' };
  return { ok: true, path: p, text: fs.readFileSync(p, 'utf8') };
});
handle('dn:markInboxFileDone', (e, who, rawLines) => {
  if (who.kind !== 'main') throw new Error('forbidden');
  const p = state && state.settings && state.settings.inbox && state.settings.inbox.localPath;
  if (!validInboxFile(p) || !Array.isArray(rawLines) || !rawLines.length) return false;
  if (!fs.existsSync(p)) return false;
  const set = new Set(rawLines.map((x) => String(x || '').trim()).filter(Boolean));
  const lines = fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  let changed = false;
  const next = lines.map((line) => {
    if (!set.has(line.trim())) return line;
    changed = true;
    const stripped = line.trim().replace(/^[-*+]\s+\[\s*\]\s+/, '').replace(/^[-*+]\s+/, '').trim();
    return '- [x] ' + stripped;
  });
  if (!changed) return true;
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, next.join('\n'), 'utf8');
  fs.renameSync(tmp, p);
  return true;
});

// ---------- reminders: Windows notifications asked for by the main window ----------
// The renderer keeps the schedule; here we only show the toast and hand its click or button back.
const notices = new Map(); // task id -> Notification, held so its events still arrive
const NOTICE_ID = /^[\w-]{1,64}$/;
const text = (v, max) => String(v == null ? '' : v).slice(0, max);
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
handle('dn:notify', (e, who, p) => {
  if (who.kind !== 'main' || !isPlainObject(p) || !NOTICE_ID.test(String(p.id)) || !SysNotice.isSupported()) return false;
  const id = String(p.id);
  const opts = { title: text(p.title, 200), body: text(p.body, 300), silent: !!p.silent, icon: ICON };
  const choices = Array.isArray(p.choices) ? p.choices.slice(0, 3).map((c) => text(c, 40)) : [];
  if (choices.length && p.snooze && p.complete) {
    opts.actions = [{ type: 'selection', text: text(p.snooze, 40), items: choices }, { type: 'button', text: text(p.complete, 40) }];
  }
  const old = notices.get(id);
  if (old) old.close();
  const n = new SysNotice(opts);
  const forget = () => { if (notices.get(id) === n) notices.delete(id); };
  n.on('click', () => { forget(); showMain(); sendMain('dn:notifyAction', { id, action: 'click' }); });
  n.on('action', (ev, index) => {
    forget();
    const at = ev && typeof ev.actionIndex === 'number' ? ev.actionIndex : index;
    const sel = ev && typeof ev.selectionIndex === 'number' ? ev.selectionIndex : -1;
    if (at === 0) sendMain('dn:notifyAction', { id, action: 'snooze', choice: Math.max(0, sel) });
    else if (at === 1) sendMain('dn:notifyAction', { id, action: 'complete' });
  });
  notices.delete(id);
  notices.set(id, n);
  if (notices.size > 50) notices.delete(notices.keys().next().value);
  n.show();
  return true;
});

// ---------- tray: open, quick add, new sticky, one-hour mute, today's status, quit ----------
// The main window sends the labels (in the app's language) and the status line; the menu is rebuilt from them here.
// Windows menus have no bold item, so "Open" is simply first.
let tray = null, autostartOn;
let trayData = { labels: {}, status: '', muted: false };
const TRAY_KEYS = ['open', 'quick', 'sticky', 'mute', 'quit', 'capture', 'hud'];
function buildTrayMenu() {
  if (!tray) return;
  const l = trayData.labels;
  tray.setToolTip(trayData.status ? 'DashNote+\n' + trayData.status : 'DashNote+');
  if (!l.open) { tray.setContextMenu(null); return; }
  const items = [
    { label: l.open, click: () => showMain() },
    { label: l.quick, click: () => { showMain(); sendMain('dn:trayAction', 'quick'); } },
    l.capture ? { label: l.capture, click: () => openCapture() } : null,
    l.hud ? { label: l.hud, click: () => openHud() } : null,
    { label: l.sticky, accelerator: 'Control+Alt+N', registerAccelerator: false, click: () => { showMain(); sendMain('dn:newSticky'); } },
    { type: 'separator' },
    { label: l.mute, type: 'checkbox', checked: trayData.muted, click: () => sendMain('dn:trayAction', 'mute') }
  ].filter(Boolean);
  if (trayData.status) items.push({ label: trayData.status, enabled: false });
  items.push({ type: 'separator' }, { label: l.quit, click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(items));
}
handle('dn:trayState', (e, who, p) => {
  if (who.kind !== 'main' || !isPlainObject(p) || !isPlainObject(p.labels)) return false;
  const labels = {};
  for (const k of TRAY_KEYS) labels[k] = text(p.labels[k], 60);
  trayData = { labels, status: text(p.status, 80), muted: p.muted === true };
  buildTrayMenu();
  return true;
});
// Settings › Reminders › "In the background": the tray icon (closing the window then only hides it) and starting with Windows.
let lastScale;
function scaleFactor(u, win) {
  if (typeof u === 'number' && u >= 50 && u <= 300) return u / 100;
  const w = electronScreen.getDisplayMatching(win.getBounds()).workAreaSize.width;
  return w >= 3000 ? 1.5 : w >= 2400 ? 1.25 : 1;
}
function applyAppPrefs() {
  const u = state && state.settings ? state.settings.uiScale : undefined;
  if (lastScale !== undefined && u !== lastScale && mainWin && !mainWin.isDestroyed()) { lastScale = u; mainWin.webContents.setZoomFactor(scaleFactor(u, mainWin)); }
  const r = (state && isPlainObject(state.settings) && isPlainObject(state.settings.remind)) ? state.settings.remind : {};
  if (r.tray !== false && !tray) {
    tray = new Tray(ICON);
    tray.on('click', () => showMain());
    buildTrayMenu();
  } else if (r.tray === false && tray) {
    tray.destroy();
    tray = null;
    if (mainWin && !mainWin.isVisible()) showMain(); // without the icon a hidden window could not be reached
  }
  const on = r.autostart === true;
  if (on === autostartOn) return;
  autostartOn = on;
  // Windows starts it hidden in the tray; run from source, Electron needs the app folder first.
  const opts = { path: process.execPath, args: app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'] };
  try { if (app.getLoginItemSettings(opts).openAtLogin !== on) app.setLoginItemSettings(Object.assign({ openAtLogin: on }, opts)); } catch (err) { /* left as it was */ }
}

// ---------- optional cloud backup (Google Drive / OneDrive); renderer only ever sees status ----------
let cloud = null;
function cloudPayload() { // what leaves the machine: data only, never the (machine-bound) Azure DevOps PAT
  const s = Object.assign({}, state || {});
  if (s.settings && s.settings.ado) s.settings = Object.assign({}, s.settings, { ado: Object.assign({}, s.settings.ado, { pat: '', patEnc: undefined }) });
  return JSON.stringify(s);
}
function cloudRestore(obj) {
  if (!isPlainObject(obj) || !isPlainObject(obj.settings)) throw new Error('invalid-backup');
  const next = {};
  for (const k of SAVE_KEYS) {
    if (!(k in obj)) continue;
    if (COLLS.includes(k) ? !Array.isArray(obj[k]) : !isPlainObject(obj[k])) throw new Error('invalid-backup');
    next[k] = obj[k];
  }
  backup('pre-restore');
  const keepPat = state && state.settings && state.settings.ado && state.settings.ado.pat;
  if (keepPat && next.settings.ado) next.settings.ado.pat = keepPat;
  state = next;
  applyAppPrefs();
  scheduleWrite().then(() => { for (const w of windows.values()) if (!w.win.isDestroyed()) w.win.webContents.reload(); }).catch(() => {});
}
const mainOnly = (fn) => (e, who, ...a) => { if (who.kind !== 'main' || !cloud) throw new Error('forbidden'); return fn(...a); };
handle('cloud:status', mainOnly(() => cloud.status()));
handle('cloud:setClient', mainOnly((p, id, secret) => cloud.setClient(p, id, secret)));
handle('cloud:connect', mainOnly((p) => cloud.connect(p)));
handle('cloud:disconnect', mainOnly(() => cloud.disconnect()));
handle('cloud:backupNow', mainOnly(() => cloud.backupNow(true)));
handle('cloud:list', mainOnly(() => cloud.list()));
handle('cloud:restore', mainOnly((name) => cloud.restore(String(name))));
handle('cloud:setAuto', mainOnly((on) => cloud.setAuto(!!on)));
handle('cloud:pullInbox', mainOnly(() => cloud.pullInbox()));

function openExternalSafe(url) {
  let u;
  try { u = new URL(String(url)); } catch (err) { return undefined; }
  if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') return shell.openExternal(u.href);
  return undefined;
}

// ---------- spelling and the right-click menu ----------
// Off by default: on Windows Chromium downloads the dictionaries from Google the first time it is switched on.
// The empty language list keeps it from fetching anything while it is off.
let spellOn = null;
function applySpellcheck() {
  const on = !!(state && state.settings && state.settings.spell === true);
  if (on === spellOn) return;
  spellOn = on;
  const ses = session.defaultSession;
  ses.setSpellCheckerEnabled(on);
  const have = new Set(ses.availableSpellCheckerLanguages);
  ses.setSpellCheckerLanguages(on ? ['tr', 'en-US'].filter((l) => have.has(l)) : []);
}
const MENU_TEXT = {
  tr: { cut: 'Kes', copy: 'Kopyala', paste: 'Yapıştır', all: 'Tümünü seç', learn: 'Sözlüğe ekle' },
  en: { cut: 'Cut', copy: 'Copy', paste: 'Paste', all: 'Select all', learn: 'Add to dictionary' }
};
function contextMenu(win, params) {
  const t = MENU_TEXT[state && state.settings && state.settings.lang === 'en' ? 'en' : 'tr'];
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

// ---------- windows ----------
const webPrefs = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true, nodeIntegration: false, nodeIntegrationInWorker: false, sandbox: true,
  webSecurity: true, allowRunningInsecureContent: false, experimentalFeatures: false,
  webviewTag: false, navigateOnDragDrop: false, safeDialogs: true, spellcheck: true,
  devTools: !app.isPackaged
};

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

// Task timers can be set to stop while the screen is locked or the computer sleeps.
function watchPower() {
  let locked = false, asleep = false;
  const send = () => { if (mainWin) mainWin.webContents.send('dn:power', { away: locked || asleep, at: Date.now() }); };
  powerMonitor.on('lock-screen', () => { locked = true; send(); });
  powerMonitor.on('unlock-screen', () => { locked = false; send(); });
  powerMonitor.on('suspend', () => { asleep = true; send(); });
  powerMonitor.on('resume', () => { asleep = false; send(); });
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
  const live = new Set((state && Array.isArray(state.stickies) ? state.stickies : []).filter((x) => x && !x.deletedAt).map((x) => x.id));
  for (const [id, rec] of Object.entries(places.data.stickies)) {
    if (!live.has(id)) delete places.data.stickies[id];
    else if (rec && rec.open) openSticky(id);
  }
}

// On big screens (QHD and 4K at low OS scaling) text comes out tiny, so the first start there zooms the
// interface once. After that the user's own Ctrl +/- / Ctrl 0 stays in charge (Chromium remembers it).
function autoScale(win) {
  const rec = places.data.main || (places.data.main = {});
  if (win.isDestroyed()) return;
  const u = state && state.settings ? state.settings.uiScale : undefined;
  lastScale = u === undefined ? 'auto' : u;
  if (typeof u === 'number') { win.webContents.setZoomFactor(scaleFactor(u, win)); return; }
  if (rec.autoScaled) return;
  const factor = scaleFactor(u, win);
  rec.autoScaled = true;
  if (factor > 1) win.webContents.setZoomFactor(factor);
  places.save();
}
function createMain() {
  const dark = nativeTheme.shouldUseDarkColors;
  const saved = places.data.main || {};
  const min = { minWidth: 380, minHeight: 480 };
  const bounds = fitBounds(saved.bounds, workAreas(), { width: 1280, height: 820, ...min });
  mainWin = new BrowserWindow({
    ...bounds, ...min, title: 'DashNote+', icon: ICON, backgroundColor: dark ? '#151618' : '#f7f7f5',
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
  win.on('close', (ev) => { if (!exiting && tray) { ev.preventDefault(); win.hide(); } });
  win.on('query-session-end', () => { exiting = true; });
  win.on('session-end', () => { exiting = true; });
  win.on('closed', () => { mainWin = null; mainReveal = null; });
}
function openSticky(id) {
  const rec = state && Array.isArray(state.stickies) ? state.stickies.find((x) => x && x.id === id) : null;
  const existing = stickyWins.get(id);
  if (existing && !existing.isDestroyed()) { if (existing.isMinimized()) existing.restore(); existing.focus(); return; }
  const place = places.data.stickies[id] || {};
  const min = { minWidth: 180, minHeight: 140 };
  const bounds = fitBounds(place.bounds, workAreas(), { width: 280, height: 300, ...min });
  const win = new BrowserWindow({ ...bounds, ...min, frame: false, alwaysOnTop: !!(rec && rec.pinned), title: 'Sticky', icon: ICON, skipTaskbar: false, show: false, webPreferences: webPrefs });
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
    resizable: false, maximizable: false, minimizable: false, title: 'Quick Capture', icon: ICON, show: false,
    webPreferences: webPrefs
  });
  register(captureWin, 'capture');
  captureWin.loadURL(APP_INDEX + '?capture=1');
  captureWin.once('ready-to-show', () => { if (captureWin && !captureWin.isDestroyed()) { captureWin.show(); captureWin.focus(); } });
  captureWin.on('blur', () => { if (captureWin && !captureWin.isDestroyed() && !captureWin.webContents.isDevToolsOpened()) captureWin.close(); });
  captureWin.on('closed', () => { captureWin = null; });
}

function openHud() {
  if (hudWin && !hudWin.isDestroyed()) {
    if (hudWin.isMinimized()) hudWin.restore();
    hudWin.show(); hudWin.focus(); return;
  }
  const wa = electronScreen.getPrimaryDisplay().workArea;
  const w = 376, h = 56;
  const x = Math.round(wa.x + wa.width - w - 20);
  const y = Math.round(wa.y + wa.height - h - 20);
  hudWin = new BrowserWindow({
    x, y, width: w, height: h, frame: false, alwaysOnTop: true, skipTaskbar: true,
    resizable: false, maximizable: false, minimizable: false, title: 'Focus HUD', icon: ICON, show: false,
    webPreferences: webPrefs
  });
  register(hudWin, 'hud');
  hudWin.loadURL(APP_INDEX + '?hud=1');
  hudWin.once('ready-to-show', () => { if (hudWin && !hudWin.isDestroyed()) hudWin.show(); });
  hudWin.on('closed', () => { hudWin = null; });
}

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
  app.on('second-instance', () => { if (places) showMain(); }); // also when it sits in the tray or only stickies are open
  app.setAppUserModelId('com.dashnote.plus');
  app.whenReady().then(() => {
    protocol.handle('app', serveApp);
    lockDownSession(session.defaultSession);
    loadState();
    if (!grants.existed) grants.seed(attachedPaths(state), state && state.settings && state.settings.inbox && state.settings.inbox.localPath);
    applySpellcheck();
    applyAppPrefs();
    startHidden = !!tray && process.argv.includes('--hidden');
    cloud = cloudMod.create({ dataDir, getPayload: cloudPayload, applyRestore: cloudRestore });
    backup('start');
    setInterval(() => backup('hourly'), 60 * 60 * 1000).unref();
    places = winstate.create(dataDir);
    createMain();
    reopenStickies();
    watchPower();
    globalShortcut.register('Control+Alt+N', () => { showMain(); sendMain('dn:newSticky'); });
    const capKey = (state && state.settings && state.settings.capture && state.settings.capture.shortcut) || 'Alt+Space';
    try {
      if (!globalShortcut.register(capKey, openCapture)) {
        globalShortcut.register('Control+Shift+Space', openCapture);
      }
    } catch (e) { /* ignore if OS blocks accelerator */ }
  });
  app.on('before-quit', () => { exiting = true; if (places) places.flush(); flushSync(); if (cloud) cloud.stop(); });
  app.on('will-quit', () => { flushSync(); globalShortcut.unregisterAll(); if (tray) { tray.destroy(); tray = null; } });
  app.on('window-all-closed', () => app.quit());
}
