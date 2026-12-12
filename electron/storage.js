'use strict';
// The user's data file: one JSON state object kept in memory, written with coalesced, atomic, asynchronous writes,
// flushed synchronously on quit and copied to backups/ on start and every hour.
const fs = require('fs');
const path = require('path');

// Settings of features that were removed (Azure DevOps, ICS, time tracking, inbox bridge, HUD, skins) and the old
// cloud-backup token file are dropped once on start, so no stale secret (the DevOps token) stays on disk.
const LEGACY_SETTINGS = ['ado', 'ics', 'time', 'inbox', 'hud', 'skin'];
function dropLegacy(s) {
  if (!s || !s.settings || typeof s.settings !== 'object') return false;
  let changed = false;
  for (const k of LEGACY_SETTINGS) if (k in s.settings) { delete s.settings[k]; changed = true; }
  return changed;
}
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return undefined; } }

function createStorage(dataDir) {
  const dataFile = path.join(dataDir, 'dashnote.json');
  const backupDir = path.join(dataDir, 'backups');
  let state = null; // merged, decrypted state object
  let dirty = false, writing = null, waiters = [], quitting = false;

  function newestBackup() {
    try {
      const f = fs.readdirSync(backupDir).filter((n) => n.endsWith('.json')).sort().pop();
      return f ? readJson(path.join(backupDir, f)) : undefined;
    } catch (e) { return undefined; }
  }
  function load() {
    let s = readJson(dataFile);
    if (s === undefined && fs.existsSync(dataFile)) { s = newestBackup(); } // corrupt main file -> recover
    state = s && typeof s === 'object' ? s : null;
    if (dropLegacy(state)) scheduleWrite().catch(() => {});
  }
  function removeLegacyFiles() {
    try { fs.rmSync(path.join(dataDir, 'cloud.secret.json'), { force: true }); } catch (e) { /* best effort */ }
  }
  function serialize() { return JSON.stringify(state); }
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

  return {
    get state() { return state; },
    /** Replaces the in-memory state; call write() to persist it. */
    set(next) { state = next; },
    settings() { return state && state.settings ? state.settings : undefined; },
    load, removeLegacyFiles, write: scheduleWrite, flushSync, backup
  };
}

module.exports = { createStorage, dropLegacy, LEGACY_SETTINGS };
