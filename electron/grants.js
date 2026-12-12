'use strict';
// Paths the user picked in a native file dialog. The renderer can write anything into dashnote.json,
// so the main process keeps its own record of what the user really chose and only opens (or, for the
// inbox file, reads and rewrites) paths listed here. Stored next to the data, outside the renderer's reach.
const fs = require('fs');
const path = require('path');

const MAX_FILES = 5000;
const MAX_LEN = 1024;

function validPath(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= MAX_LEN && p.indexOf('\0') < 0 &&
    !/^[a-z][a-z0-9+.-]*:\/\//i.test(p) && path.isAbsolute(p);
}

function createGrants(file, opts) {
  const platform = (opts && opts.platform) || process.platform;
  // Windows paths are case-insensitive; normalise so C:\A\b.txt and c:\a\B.TXT match.
  const key = (p) => { const r = path.resolve(p); return platform === 'win32' ? r.toLowerCase() : r; };
  let files = new Map(); // key -> original path, insertion order = age
  let inbox = '';
  let existed = false;

  try {
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    existed = true;
    if (d && Array.isArray(d.files)) d.files.filter(validPath).slice(-MAX_FILES).forEach((p) => files.set(key(p), p));
    if (d && validPath(d.inbox)) inbox = d.inbox;
  } catch (e) { existed = fs.existsSync(file); } // unreadable file: start empty, never trust a guess

  function persist() {
    const data = JSON.stringify({ v: 1, files: Array.from(files.values()), inbox });
    const tmp = file + '.tmp';
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(tmp, data);
      fs.renameSync(tmp, file);
      existed = true;
    } catch (e) { /* grants stay in memory for this run */ }
  }

  return {
    /** True when the grants file was there at start; false on the first run after the upgrade. */
    get existed() { return existed; },
    has(p) { return validPath(p) && files.has(key(p)); },
    add(paths) {
      let changed = false;
      for (const p of paths || []) {
        if (!validPath(p)) continue;
        const k = key(p);
        if (files.has(k)) files.delete(k); // re-picking refreshes its age
        files.set(k, p);
        changed = true;
      }
      while (files.size > MAX_FILES) files.delete(files.keys().next().value);
      if (changed) persist();
      return changed;
    },
    isInbox(p) { return !!inbox && validPath(p) && key(p) === key(inbox); },
    setInbox(p) { if (!validPath(p)) return false; inbox = p; persist(); return true; },
    /** One-time trust of what was already attached before grants existed, so upgrading breaks no links. */
    seed(paths, inboxPath) {
      if (existed) return false;
      (paths || []).filter(validPath).slice(-MAX_FILES).forEach((p) => files.set(key(p), p));
      if (validPath(inboxPath)) inbox = inboxPath;
      persist();
      return true;
    }
  };
}

/** Every file/folder path attached to a live task or note. */
function attachedPaths(state) {
  const out = [];
  for (const coll of ['tasks', 'notes']) {
    const list = state && Array.isArray(state[coll]) ? state[coll] : [];
    for (const rec of list) {
      if (!rec || rec.deletedAt || !Array.isArray(rec.files)) continue;
      for (const f of rec.files) if (f && typeof f.path === 'string') out.push(f.path);
    }
  }
  return out;
}

module.exports = { createGrants, attachedPaths, validPath };
