'use strict';
const { app, BrowserWindow, ipcMain, shell, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');

// Portable: data lives next to the exe (or in ./data when run from source).
const baseDir = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..');
const dataDir = process.env.DASHNOTE_DATA || path.join(baseDir, 'data');
const dataFile = path.join(dataDir, 'dashnote.json');
const backupDir = path.join(dataDir, 'backups');
try { fs.mkdirSync(backupDir, { recursive: true }); } catch (e) { /* reported on save */ }
app.setPath('userData', path.join(dataDir, 'electron-profile'));

let state = null; // merged state object
const windows = new Set();
let mainWin = null;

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
  state = s || null;
}
function writeAtomic(obj) {
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = dataFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, dataFile);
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

ipcMain.handle('dn:load', () => state);
ipcMain.handle('dn:save', (e, partial) => {
  state = Object.assign({}, state || {}, partial);
  writeAtomic(state);
  windows.forEach((w) => { if (!w.isDestroyed() && w.webContents !== e.sender) w.webContents.send('dn:external', partial); });
  return true;
});
ipcMain.handle('dn:http', (e, req) => new Promise((resolve, reject) => {
  try {
    const u = new URL(req.url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new Error('Unsupported protocol'));
    const lib = u.protocol === 'https:' ? https : http;
    const r = lib.request(u, { method: req.method || 'GET', headers: req.headers || {}, timeout: 20000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, text: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('timeout', () => r.destroy(new Error('Request timed out')));
    r.on('error', reject);
    if (req.body) r.write(req.body);
    r.end();
  } catch (err) { reject(err); }
}));
ipcMain.handle('dn:openSticky', (e, id) => { openSticky(String(id)); });
ipcMain.handle('dn:closeSelf', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); });
ipcMain.handle('dn:openDataFolder', () => shell.openPath(dataDir));
ipcMain.handle('dn:openExternal', (e, url) => { if (/^https?:\/\//i.test(String(url))) return shell.openExternal(String(url)); });

function harden(win) {
  windows.add(win);
  win.on('closed', () => windows.delete(win));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('file://')) { ev.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); } });
}
const webPrefs = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true };
const indexFile = path.join(__dirname, '..', 'app', 'index.html');

function createMain() {
  mainWin = new BrowserWindow({ width: 1280, height: 820, minWidth: 380, minHeight: 480, title: 'DashNote+', backgroundColor: '#f7f7f5', autoHideMenuBar: true, show: false, webPreferences: webPrefs });
  mainWin.setMenuBarVisibility(false);
  harden(mainWin);
  mainWin.loadFile(indexFile);
  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.on('closed', () => { mainWin = null; });
}
function openSticky(id) {
  const win = new BrowserWindow({ width: 280, height: 300, minWidth: 180, minHeight: 140, frame: false, alwaysOnTop: true, title: 'Sticky', skipTaskbar: false, webPreferences: webPrefs });
  harden(win);
  win.loadFile(indexFile, { query: { sticky: id } });
}

if (!app.requestSingleInstanceLock()) { app.quit(); } else {
  app.on('second-instance', () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });
  app.whenReady().then(() => {
    loadState();
    backup('start');
    setInterval(() => backup('hourly'), 60 * 60 * 1000).unref();
    createMain();
    globalShortcut.register('Control+Alt+N', () => { if (!mainWin) createMain(); mainWin.show(); mainWin.focus(); mainWin.webContents.send('dn:newSticky'); });
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
