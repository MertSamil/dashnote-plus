/* Central store: state, CRUD, persistence (debounced partial saves), change events, import/export. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util;
  const COLLS = ['projects', 'tasks', 'folders', 'notes', 'stickies', 'media'];
  const SCHEMA = 2;

  const SKINS = ['classic', 'paper', 'violet', 'graphite', 'sepia', 'contrast', 'ink', 'forest', 'aurora', 'liquid'];
  const DEFAULT_SETTINGS = {
    skin: 'classic', theme: 'system', lang: null, tasksView: 'list', motion: true,
    ado: { enabled: false, org: '', project: '', pat: '', wiql: '', apiVersion: '7.1', pushStatus: false, stateTodo: 'To Do', stateDoing: 'In Progress', stateDone: 'Done', lastSync: 0 },
    ics: { enabled: false, url: '', events: [], lastFetch: 0 }
  };

  const S = DN.store = {
    state: null, adapter: null, listeners: [], dirty: {}, saveTimer: null, status: 'saved',
    noseed: false
  };

  function detectLang() {
    const l = (navigator.language || 'en').toLowerCase();
    return l.indexOf('tr') === 0 ? 'tr' : 'en';
  }

  function migrate(s) {
    s = s && typeof s === 'object' ? s : {};
    const out = { schemaVersion: SCHEMA, meta: s.meta || { created: Date.now() } };
    COLLS.forEach(function (c) { out[c] = Array.isArray(s[c]) ? s[c].filter(function (x) { return x && typeof x === 'object' && x.id; }) : []; });
    const st = s.settings || {};
    out.settings = Object.assign({}, DEFAULT_SETTINGS, st, {
      ado: Object.assign({}, DEFAULT_SETTINGS.ado, st.ado || {}),
      ics: Object.assign({}, DEFAULT_SETTINGS.ics, st.ics || {})
    });
    out.settings.ics.events = Array.isArray(out.settings.ics.events) ? out.settings.ics.events.filter(function (e) { return e && typeof e === 'object' && typeof e.start === 'number' && typeof e.end === 'number'; }) : [];
    if (!out.settings.lang) out.settings.lang = detectLang();
    if (['system', 'dark', 'light'].indexOf(out.settings.theme) < 0) out.settings.theme = 'system';
    if (SKINS.indexOf(out.settings.skin) < 0) out.settings.skin = 'classic';
    if (typeof out.settings.motion !== 'boolean') out.settings.motion = true;
    // normalise records
    out.tasks.forEach(function (t) {
      t.title = String(t.title == null ? '' : t.title);
      if (['todo', 'doing', 'done'].indexOf(t.status) < 0) t.status = 'todo';
      if (['low', 'normal', 'high', 'urgent'].indexOf(t.priority) < 0) t.priority = 'normal';
      if (!Array.isArray(t.tags)) t.tags = [];
      t.body = typeof t.body === 'string' ? t.body : ''; t.due = typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : ''; t.dueTime = typeof t.dueTime === 'string' && /^\d{2}:\d{2}$/.test(t.dueTime) ? t.dueTime : '';
      t.tags = t.tags.filter(function (g) { return typeof g === 'string' && g; });
      if (typeof t.createdAt !== 'number') t.createdAt = Date.now(); if (typeof t.updatedAt !== 'number') t.updatedAt = t.createdAt;
      if (typeof t.order !== 'number') t.order = t.createdAt;
      t.startedAt = typeof t.startedAt === 'number' ? t.startedAt : null;
      t.completedAt = typeof t.completedAt === 'number' ? t.completedAt : null;
      t.spans = Array.isArray(t.spans) ? t.spans.filter(function (x) { return Array.isArray(x) && typeof x[0] === 'number' && typeof x[1] === 'number' && x[1] > x[0]; }) : [];
      t.runningSince = t.status === 'doing' && typeof t.runningSince === 'number' ? t.runningSince : null;
    });
    out.notes.forEach(function (n) { n.title = typeof n.title === 'string' ? n.title : ''; n.body = typeof n.body === 'string' ? n.body : ''; n.createdAt = n.createdAt || Date.now(); n.updatedAt = n.updatedAt || n.createdAt; n.pinned = !!n.pinned; });
    out.stickies.forEach(function (n, i) { n.text = typeof n.text === 'string' ? n.text : ''; n.color = n.color || 'yellow'; n.pinned = !!n.pinned; n.createdAt = n.createdAt || Date.now(); n.updatedAt = n.updatedAt || n.createdAt; if (typeof n.order !== 'number') n.order = n.createdAt; });
    out.projects.forEach(function (p) { p.name = typeof p.name === 'string' && p.name ? p.name : 'Project'; p.color = p.color || 'blue'; p.createdAt = p.createdAt || Date.now(); p.updatedAt = p.updatedAt || p.createdAt; });
    out.media = out.media.filter(function (m) { return typeof m.data === 'string' && m.data.indexOf('data:image/') === 0; });
    out.folders.forEach(function (p) { p.name = typeof p.name === 'string' && p.name ? p.name : 'Folder'; p.createdAt = p.createdAt || Date.now(); p.updatedAt = p.updatedAt || p.createdAt; });
    return out;
  }
  S.migrate = migrate;

  // ---- media: pasted images live once, by content hash; rich text references them with data-mid ----
  let mediaMap = null;
  function mediaIndex() {
    const a = S.state.media;
    if (!mediaMap || mediaMap.arr !== a || mediaMap.len !== a.length) {
      const m = new Map(); for (let i = 0; i < a.length; i++) m.set(a[i].id, a[i].data);
      mediaMap = { arr: a, len: a.length, map: m };
    }
    return mediaMap.map;
  }
  S.mediaGet = function (id) { return mediaIndex().get(id) || ''; };
  S.putMedia = function (id, data) {
    if (mediaIndex().has(id)) return;
    S.state.media.push({ id: id, data: data, createdAt: Date.now() });
    scheduleSave('media');
  };
  /** Drops images no note, task or sticky references any more (trashed items still count). Main window only. */
  const GC_GRACE = 24 * 60 * 60 * 1000; // fresh images survive: their text may not be saved yet, or can be undone
  S.gcMedia = function () {
    if (!S.state.media.length) return 0;
    const used = new Set();
    const scan = function (s) { if (typeof s !== 'string') return; const re = /data-mid="([\w-]+)"/g; let m; while ((m = re.exec(s))) used.add(m[1]); };
    S.state.notes.forEach(function (n) { scan(n.html); });
    S.state.tasks.forEach(function (n) { scan(n.html); });
    S.state.stickies.forEach(function (n) { scan(n.html); });
    const keep = S.state.media.filter(function (m) { return used.has(m.id) || Date.now() - (m.createdAt || 0) < GC_GRACE; });
    const dropped = S.state.media.length - keep.length;
    if (dropped) { S.state.media = keep; S.mediaReplace = true; scheduleSave('media'); }
    return dropped;
  };

  S.on = function (cb) { S.listeners.push(cb); };
  function emit(info) { S.listeners.forEach(function (cb) { try { cb(info || {}); } catch (e) { console.error(e); } }); }
  S.emit = emit;

  function setStatus(s) { if (S.status !== s) { S.status = s; DN.onSaveStatus && DN.onSaveStatus(s); } }

  function scheduleSave(coll) {
    S.dirty[coll] = true;
    setStatus('saving');
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(S.flush, 250);
  }
  S.flush = function () {
    clearTimeout(S.saveTimer); S.saveTimer = null;
    const names = Object.keys(S.dirty);
    if (!names.length) return Promise.resolve();
    const partial = {};
    names.forEach(function (n) { partial[n] = S.state[n]; });
    S.dirty = {};
    if (S.mediaReplace && partial.media) { partial.mediaReplace = true; S.mediaReplace = false; }
    return Promise.resolve(S.adapter.save(partial)).then(function () { setStatus('saved'); }, function () { setStatus('error'); });
  };
  root.addEventListener && root.addEventListener('beforeunload', function () { if (S.dirty && Object.keys(S.dirty).length) S.flush(); });
  root.addEventListener && root.addEventListener('pagehide', function () { if (S.dirty && Object.keys(S.dirty).length) S.flush(); });

  S.seed = function () {
    const t = Date.now();
    const lang = S.state.settings.lang;
    const tr = lang === 'tr';
    const p = { id: U.uid(), name: tr ? 'İlk projem' : 'My first project', color: 'blue', createdAt: t, updatedAt: t };
    S.state.projects.push(p);
    [[tr ? 'DashNote+ ile tanış' : 'Say hello to DashNote+', 'doing', 'normal'], [tr ? 'Ctrl+K ile komut paletini dene' : 'Try the command palette with Ctrl+K', 'todo', 'high']].forEach(function (x, i) {
      S.state.tasks.push({ id: U.uid(), title: x[0], body: '', projectId: p.id, status: x[1], priority: x[2], due: '', dueTime: '', tags: [], createdAt: t + i, updatedAt: t + i, completedAt: null, deletedAt: null, order: t + i });
    });
    S.state.notes.push({ id: U.uid(), title: tr ? 'Hoş geldin' : 'Welcome', body: tr ? '# Hoş geldin\n\n- [ ] Görev ekle\n- [ ] Yapışkan not oluştur\n\n**Markdown** desteklenir.' : '# Welcome\n\n- [ ] Add a task\n- [ ] Create a sticky note\n\n**Markdown** is supported.', folderId: null, pinned: false, createdAt: t, updatedAt: t, deletedAt: null });
    S.state.stickies.push({ id: U.uid(), text: tr ? 'Hızlı not: Ctrl+Alt+N' : 'Quick note: Ctrl+Alt+N', color: 'yellow', pinned: false, createdAt: t, updatedAt: t, order: t, deletedAt: null });
    COLLS.forEach(function (c) { S.dirty[c] = true; });
    S.dirty.settings = true; S.dirty.meta = true;
  };

  S.init = function (adapter, opts) {
    opts = opts || {};
    S.adapter = adapter; S.noseed = !!opts.noseed;
    return adapter.load().then(function (raw) {
      const fresh = !raw;
      S.state = migrate(raw);
      S.clearHistory();
      if (fresh && !S.noseed && !opts.sticky) { S.seed(); S.flush(); }
      adapter.onExternalChange(function (partial) {
        if (!partial) return;
        let changed = false;
        Object.keys(partial).forEach(function (k) {
          if (k === 'settings') { S.state.settings = migrate({ settings: partial.settings }).settings; changed = true; }
          else if (COLLS.indexOf(k) >= 0) { S.state[k] = migrate({ [k]: partial[k] })[k]; changed = true; }
        });
        if (changed) emit({ external: true });
      });
      return S.state;
    });
  };

  // ---- undo / redo --------------------------------------------------------
  // One step is everything changed in the same tick (a drop, a menu action, a cascade). Typed text is left to the
  // editors' own undo, and window geometry or sync bookkeeping is not something a user "does".
  const UNTRACKED = { body: 1, html: 1, hv: 1, text: 1, title: 1, updatedAt: 1, adoRev: 1, adoState: 1, x: 1, y: 1, w: 1, h: 1, popped: 1 };
  const HISTORY_MAX = 100;
  let undos = [], redos = [], pending = null, muted = 0;

  function copy(v) { return Array.isArray(v) ? v.slice() : v; }
  function snapshot(r) { const o = {}; Object.keys(r).forEach(function (k) { if (!UNTRACKED[k]) o[k] = copy(r[k]); }); return o; }
  /** Call before changing a record (or right after adding one, with isNew). */
  function track(name, r, isNew) {
    if (muted || name === 'media') return;
    if (!pending) { pending = new Map(); setTimeout(commit, 0); }
    const key = name + ':' + r.id;
    if (!pending.has(key)) pending.set(key, { name: name, id: r.id, before: isNew ? null : snapshot(r) });
  }
  function commit() {
    if (!pending) return;
    const step = [];
    pending.forEach(function (p) {
      const r = S.get(p.name, p.id);
      if (!r) return;
      if (!p.before) { step.push({ name: p.name, id: p.id, from: { deletedAt: 'now' }, to: { deletedAt: null } }); return; }
      const after = snapshot(r), from = {}, to = {};
      Object.keys(Object.assign({}, p.before, after)).forEach(function (k) {
        if (JSON.stringify(p.before[k]) !== JSON.stringify(after[k])) { from[k] = p.before[k]; to[k] = after[k]; }
      });
      if (Object.keys(to).length) step.push({ name: p.name, id: p.id, from: from, to: to });
    });
    pending = null;
    if (!step.length) return;
    undos.push(step);
    if (undos.length > HISTORY_MAX) undos.shift();
    redos = [];
  }
  function apply(source, target, side) {
    commit();
    const step = source.pop();
    if (!step) return false;
    const now = Date.now();
    step.forEach(function (c) {
      const r = S.get(c.name, c.id);
      if (!r) return;
      Object.keys(c[side]).forEach(function (k) {
        const v = c[side][k];
        if (v === undefined) delete r[k];
        else r[k] = v === 'now' && k === 'deletedAt' ? now : copy(v);
      });
      r.updatedAt = now;
      scheduleSave(c.name);
    });
    target.push(step);
    emit({ op: 'undo' });
    return true;
  }
  S.undo = function () { return apply(undos, redos, 'from'); };
  S.redo = function () { return apply(redos, undos, 'to'); };
  S.clearHistory = function () { undos = []; redos = []; pending = null; };
  /** Runs changes that did not come from the user (imports, sync) without adding undo steps. */
  S.untracked = function (fn) { muted++; try { return fn(); } finally { muted--; } };

  // ---- CRUD ---------------------------------------------------------------
  function coll(name) { return S.state[name]; }
  // id -> record index per collection; rebuilt when the array is replaced or its length changes.
  const idx = Object.create(null);
  function indexOf(name) {
    const a = coll(name);
    let c = idx[name];
    if (!c || c.arr !== a || c.len !== a.length) {
      const m = new Map();
      for (let i = 0; i < a.length; i++) m.set(a[i].id, a[i]);
      c = idx[name] = { arr: a, len: a.length, map: m };
    }
    return c.map;
  }
  S.get = function (name, id) {
    return indexOf(name).get(id) || null;
  };
  S.live = function (name) { return coll(name).filter(function (x) { return !x.deletedAt; }); };
  S.trashed = function (name) { return coll(name).filter(function (x) { return x.deletedAt; }); };

  // ---- task timing: the timer runs while a task is in progress; worked time is kept as [from, to] spans ----
  function stopClock(t, now) {
    if (t.runningSince && now > t.runningSince) t.spans = (t.spans || []).concat([[t.runningSince, now]]);
    t.runningSince = null;
  }
  /** Milliseconds worked on a task, optionally only the part inside [from, to). */
  S.spent = function (t, now, from, to) {
    now = now || Date.now();
    const spans = (t.spans || []).concat(t.runningSince ? [[t.runningSince, now]] : []);
    return spans.reduce(function (sum, x) {
      return sum + Math.max(0, Math.min(x[1], to === undefined ? x[1] : to) - Math.max(x[0], from === undefined ? x[0] : from));
    }, 0);
  };
  /** Pause or resume the timer of a task that is in progress. */
  S.toggleTimer = function (id) {
    const t = S.get('tasks', id);
    if (!t || t.status !== 'doing') return null;
    const now = Date.now();
    track('tasks', t);
    if (t.runningSince) { stopClock(t, now); return S.update('tasks', id, {}); }
    return S.update('tasks', id, { runningSince: now, startedAt: t.startedAt || now });
  };
  /** Manual start/end. With both known, the duration is simply end - start. */
  S.setTimes = function (id, patch) {
    const t = S.get('tasks', id);
    if (!t) return null;
    const next = Object.assign({ startedAt: t.startedAt, completedAt: t.completedAt }, patch);
    if (t.status !== 'done') next.completedAt = null;
    else if (!next.completedAt) next.completedAt = t.completedAt || Date.now();
    if (next.startedAt && next.completedAt) { next.spans = next.completedAt > next.startedAt ? [[next.startedAt, next.completedAt]] : []; next.runningSince = null; }
    else if (!next.startedAt) { next.spans = []; next.runningSince = null; }
    else if (t.status === 'doing') { next.spans = []; next.runningSince = Math.min(next.startedAt, Date.now()); }
    return S.update('tasks', id, next);
  };

  S.add = function (name, rec, quiet) {
    const t = Date.now();
    const r = Object.assign({ id: U.uid(), createdAt: t, updatedAt: t, deletedAt: null }, rec);
    if (name === 'tasks') {
      if (typeof r.order !== 'number') r.order = t;
      if (r.startedAt === undefined) r.startedAt = r.status === 'doing' ? t : null;
      if (r.runningSince === undefined) r.runningSince = r.status === 'doing' ? r.startedAt : null;
      if (r.completedAt === undefined) r.completedAt = r.status === 'done' ? t : null;
      if (!r.spans) r.spans = [];
    }
    if (name === 'stickies' && typeof r.order !== 'number') r.order = t;
    coll(name).push(r);
    track(name, r, true);
    scheduleSave(name);
    if (!quiet) emit({ coll: name, op: 'add', id: r.id });
    return r;
  };
  S.update = function (name, id, patch, quiet) {
    const r = S.get(name, id);
    if (!r) return null;
    track(name, r);
    const prev = r.status, now = Date.now();
    Object.assign(r, patch, { updatedAt: now });
    if (name === 'tasks' && 'status' in patch) {
      if (patch.status !== 'doing') stopClock(r, now);
      else if (prev !== 'doing') { r.startedAt = r.startedAt || now; r.runningSince = now; }
      r.completedAt = patch.status === 'done' ? (r.completedAt || now) : null;
    }
    scheduleSave(name);
    if (!quiet) emit({ coll: name, op: 'update', id: id });
    return r;
  };
  S.trash = function (name, id) {
    const r = S.get(name, id);
    if (!r) return null;
    track(name, r);
    r.deletedAt = Date.now(); r.updatedAt = r.deletedAt;
    if (name === 'tasks') stopClock(r, r.deletedAt);
    if (name === 'projects') {
      S.live('tasks').filter(function (t) { return t.projectId === id; }).forEach(function (t) { track('tasks', t); stopClock(t, r.deletedAt); t.deletedAt = r.deletedAt; t.deletedWithProject = id; });
      scheduleSave('tasks');
    }
    if (name === 'folders') {
      S.live('notes').filter(function (n) { return n.folderId === id; }).forEach(function (n) { track('notes', n); n.deletedAt = r.deletedAt; n.deletedWithFolder = id; });
      scheduleSave('notes');
    }
    scheduleSave(name);
    emit({ coll: name, op: 'trash', id: id });
    return r;
  };
  S.restore = function (name, id) {
    const r = S.get(name, id);
    if (!r) return null;
    track(name, r);
    r.deletedAt = null; r.updatedAt = Date.now();
    if (name === 'projects') {
      coll('tasks').forEach(function (t) { if (t.deletedWithProject === id) { track('tasks', t); t.deletedAt = null; delete t.deletedWithProject; } });
      scheduleSave('tasks');
    }
    if (name === 'folders') {
      coll('notes').forEach(function (n) { if (n.deletedWithFolder === id) { track('notes', n); n.deletedAt = null; delete n.deletedWithFolder; } });
      scheduleSave('notes');
    }
    // restoring a task into a trashed project: detach it
    if (name === 'tasks' && r.projectId) { const p = S.get('projects', r.projectId); if (!p || p.deletedAt) r.projectId = null; }
    if (name === 'notes' && r.folderId) { const f = S.get('folders', r.folderId); if (!f || f.deletedAt) r.folderId = null; }
    scheduleSave(name);
    emit({ coll: name, op: 'restore', id: id });
    return r;
  };
  S.purge = function (name, id) {
    const a = coll(name), i = a.findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    a.splice(i, 1);
    delete idx[name];
    S.clearHistory();
    scheduleSave(name);
    emit({ coll: name, op: 'purge', id: id });
  };
  S.emptyTrash = function () {
    S.clearHistory();
    COLLS.forEach(function (c) { S.state[c] = S.state[c].filter(function (x) { return !x.deletedAt; }); scheduleSave(c); });
    emit({ op: 'purge' });
  };
  S.setSettings = function (patch) {
    S.state.settings = Object.assign({}, S.state.settings, patch);
    scheduleSave('settings');
    emit({ coll: 'settings', op: 'update' });
  };
  S.patchSettings = function (key, patch) {
    S.state.settings[key] = Object.assign({}, S.state.settings[key], patch);
    scheduleSave('settings');
    emit({ coll: 'settings', op: 'update', quiet: true });
  };
  S.touchMeta = function () { scheduleSave('meta'); };

  // ---- queries ------------------------------------------------------------
  S.projectName = function (id) { const p = id && S.get('projects', id); return p && !p.deletedAt ? p.name : ''; };
  S.allTags = function () {
    const m = {};
    S.live('tasks').forEach(function (t) { t.tags.forEach(function (g) { m[g] = (m[g] || 0) + 1; }); });
    return Object.keys(m).sort().map(function (k) { return { tag: k, count: m[k] }; });
  };

  // ---- export / import ----------------------------------------------------
  S.exportData = function () {
    const s = U.clone(S.state);
    if (s.settings && s.settings.ado) s.settings.ado.pat = '';
    return { app: 'DashNote+', exportedAt: new Date().toISOString(), data: s };
  };
  /** Validates an export (or raw state). Returns migrated state or throws. */
  S.parseImport = function (text) {
    let obj;
    try { obj = JSON.parse(text); } catch (e) { throw new Error('invalid-json'); }
    const d = obj && obj.data ? obj.data : obj;
    if (!d || typeof d !== 'object' || !COLLS.some(function (c) { return Array.isArray(d[c]); })) throw new Error('invalid-format');
    return migrate(d);
  };
  /** mode: 'merge' (add records with unknown ids, newer updatedAt wins) | 'replace' */
  S.importState = function (incoming, mode) {
    S.clearHistory();
    if (mode === 'replace') {
      const keepPat = S.state.settings.ado.pat;
      COLLS.forEach(function (c) { S.state[c] = incoming[c]; scheduleSave(c); });
      S.state.settings = Object.assign({}, incoming.settings);
      S.state.settings.ado = Object.assign({}, incoming.settings.ado, { pat: keepPat });
      scheduleSave('settings');
    } else {
      COLLS.forEach(function (c) {
        const byId = Object.create(null);
        S.state[c].forEach(function (x) { byId[x.id] = x; });
        incoming[c].forEach(function (x) {
          const cur = byId[x.id];
          if (!cur) S.state[c].push(x);
          else if ((x.updatedAt || 0) > (cur.updatedAt || 0)) Object.assign(cur, x);
        });
        scheduleSave(c);
      });
    }
    emit({ op: 'import' });
  };
  S.SKINS = SKINS;
  S.wipeAll = function () {
    S.clearHistory();
    COLLS.forEach(function (c) { S.state[c] = []; scheduleSave(c); });
    emit({ op: 'import' });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
