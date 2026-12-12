/* Central store: state, CRUD, persistence (debounced partial saves), change events, import/export. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util;
  const COLLS = ['projects', 'tasks', 'folders', 'notes', 'stickies', 'media'];
  const SCHEMA = 2;

  const DEFAULT_SETTINGS = {
    theme: 'system', lang: null, tasksView: 'list', motion: true, uiScale: 'auto', spell: false,
    remind: { on: true, def: null, time: '09:00', sound: true, tray: true, autostart: false, muteUntil: 0 },
    capture: { shortcut: 'Alt+Space' }
  };
  // Fields of features that were removed (time tracking, Azure DevOps, ICS, time blocks). Dropped on load so old
  // data files shrink and secrets such as the DevOps token do not linger on disk.
  const LEGACY_TASK_KEYS = ['spans', 'runningSince', 'startedAt', 'timeBlock', 'durationMin', 'adoId', 'adoRev', 'adoState', 'adoProject'];

  const S = DN.store = {
    state: null, adapter: null, listeners: [], dirty: {}, saveTimer: null, status: 'saved',
    noseed: false
  };

  function detectLang() {
    const l = (navigator.language || 'en').toLowerCase();
    return l.indexOf('tr') === 0 ? 'tr' : 'en';
  }

  const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

  /** Reminder settings: def is the minutes-before given to new timed tasks (null: none); muteUntil is ms. */
  function remindRules(c) {
    const d = DEFAULT_SETTINGS.remind;
    c = c || {};
    const bool = function (k) { return typeof c[k] === 'boolean' ? c[k] : d[k]; };
    return {
      on: bool('on'), sound: bool('sound'), tray: bool('tray'), autostart: bool('autostart'),
      def: typeof c.def === 'number' && c.def >= 0 ? Math.floor(c.def) : null,
      time: HHMM.test(c.time) ? c.time : d.time,
      muteUntil: typeof c.muteUntil === 'number' ? c.muteUntil : 0
    };
  }

  function sanitizeFiles(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    const seen = new Set();
    arr.forEach(function (f) {
      if (!f || typeof f !== 'object') return;
      const p = String(f.path || '').trim();
      if (!p || p.length > 1024 || p.indexOf('\0') >= 0 || /^[a-z]+:\/\//i.test(p)) return;
      if (seen.has(p)) return;
      seen.add(p);
      const fallback = p.split(/[\\/]/).filter(Boolean).pop() || p;
      out.push({
        path: p,
        name: String(f.name || fallback).slice(0, 260),
        kind: f.kind === 'folder' ? 'folder' : 'file'
      });
    });
    return out;
  }

  function migrate(s) {
    s = s && typeof s === 'object' ? s : {};
    const out = { schemaVersion: SCHEMA, meta: s.meta || { created: Date.now() } };
    COLLS.forEach(function (c) { out[c] = Array.isArray(s[c]) ? s[c].filter(function (x) { return x && typeof x === 'object' && x.id; }) : []; });
    const st = s.settings && typeof s.settings === 'object' ? s.settings : {};
    // Only known keys survive: settings of removed features are dropped here.
    out.settings = {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) { out.settings[k] = k in st ? st[k] : DEFAULT_SETTINGS[k]; });
    out.settings.remind = remindRules(st.remind);
    out.settings.capture = Object.assign({}, DEFAULT_SETTINGS.capture, st.capture && typeof st.capture === 'object' ? st.capture : {});
    if (['tr', 'en'].indexOf(out.settings.lang) < 0) out.settings.lang = detectLang();
    if (['system', 'dark', 'light'].indexOf(out.settings.theme) < 0) out.settings.theme = 'system';
    if (['list', 'kanban'].indexOf(out.settings.tasksView) < 0) out.settings.tasksView = 'list';
    if (typeof out.settings.motion !== 'boolean') out.settings.motion = true;
    if (typeof out.settings.spell !== 'boolean') out.settings.spell = false;
    if (out.settings.uiScale !== 'auto' && !(typeof out.settings.uiScale === 'number' && out.settings.uiScale >= 50 && out.settings.uiScale <= 300)) out.settings.uiScale = 'auto';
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
      t.completedAt = typeof t.completedAt === 'number' ? t.completedAt : null;
      LEGACY_TASK_KEYS.forEach(function (k) { delete t[k]; });
      t.repeat = DN.recur.norm(t.repeat, t.due);
      t.remind = DN.recur.normRemind(t.remind);
      t.snoozeUntil = typeof t.snoozeUntil === 'number' ? t.snoozeUntil : null;
      t.remindedAt = typeof t.remindedAt === 'string' ? t.remindedAt : null;
      if (typeof t.seriesOf !== 'string') delete t.seriesOf;
      if (typeof t.occurrence !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.occurrence)) delete t.occurrence;
      t.sourceNoteId = typeof t.sourceNoteId === 'string' && t.sourceNoteId ? t.sourceNoteId : null;
      t.sourceBlockId = typeof t.sourceBlockId === 'string' && t.sourceBlockId ? t.sourceBlockId : null;
      t.files = sanitizeFiles(t.files);
    });
    out.notes.forEach(function (n) {
      n.title = typeof n.title === 'string' ? n.title : '';
      n.body = typeof n.body === 'string' ? n.body : '';
      n.createdAt = n.createdAt || Date.now();
      n.updatedAt = n.updatedAt || n.createdAt;
      n.pinned = !!n.pinned;
      n.dailyDate = typeof n.dailyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.dailyDate) ? n.dailyDate : '';
      n.files = sanitizeFiles(n.files);
    });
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
  const UNTRACKED = { body: 1, html: 1, hv: 1, text: 1, title: 1, updatedAt: 1, x: 1, y: 1, w: 1, h: 1, popped: 1, remindedAt: 1, snoozeUntil: 1 };
  const HISTORY_MAX = 100;
  let undos = [], redos = [], pending = null, muted = 0;

  function copy(v) { return Array.isArray(v) ? v.slice() : v; }
  function snapshot(r, keep) { const o = {}; Object.keys(r).forEach(function (k) { if (!UNTRACKED[k] || (keep && keep.indexOf(k) >= 0)) o[k] = copy(r[k]); }); return o; }
  /** Call before changing a record (or right after adding one, with isNew). keep: untracked keys this step must still restore. */
  function track(name, r, isNew, keep) {
    if (muted || name === 'media') return;
    if (!pending) { pending = new Map(); setTimeout(commit, 0); }
    const key = name + ':' + r.id, p = pending.get(key);
    if (!p) { pending.set(key, { name: name, id: r.id, before: isNew ? null : snapshot(r, keep), keep: keep }); return; }
    if (!keep || !p.before) return;
    keep.forEach(function (k) { if (!(k in p.before)) p.before[k] = copy(r[k]); });
    p.keep = (p.keep || []).concat(keep);
  }
  function commit() {
    if (!pending) return;
    const step = [];
    pending.forEach(function (p) {
      const r = S.get(p.name, p.id);
      if (!r) return;
      if (!p.before) { step.push({ name: p.name, id: p.id, from: { deletedAt: 'now' }, to: { deletedAt: null } }); return; }
      const after = snapshot(r, p.keep), from = {}, to = {};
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

  S.add = function (name, rec, quiet) {
    const t = Date.now();
    const r = Object.assign({ id: U.uid(), createdAt: t, updatedAt: t, deletedAt: null }, rec);
    if (name === 'tasks') {
      if (typeof r.order !== 'number') r.order = t;
      if (['todo', 'doing', 'done'].indexOf(r.status) < 0) r.status = 'todo';
      if (['low', 'normal', 'high', 'urgent'].indexOf(r.priority) < 0) r.priority = 'normal';
      if (!Array.isArray(r.tags)) r.tags = [];
      if (typeof r.due !== 'string') r.due = '';
      if (typeof r.dueTime !== 'string') r.dueTime = '';
      if (r.completedAt === undefined) r.completedAt = r.status === 'done' ? t : null;
      if (r.sourceNoteId === undefined) r.sourceNoteId = null;
      if (r.sourceBlockId === undefined) r.sourceBlockId = null;
      r.files = sanitizeFiles(r.files);
    }
    if (name === 'notes') {
      if (typeof r.dailyDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.dailyDate)) r.dailyDate = '';
      r.files = sanitizeFiles(r.files);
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
    const now = Date.now();
    Object.assign(r, patch, { updatedAt: now });
    // A new date, time or reminder replaces any snooze of the old one.
    if (name === 'tasks' && !('snoozeUntil' in patch) && ('due' in patch || 'dueTime' in patch || 'remind' in patch)) r.snoozeUntil = null;
    if (name === 'tasks' && 'status' in patch) r.completedAt = patch.status === 'done' ? (r.completedAt || now) : null;
    scheduleSave(name);
    if (!quiet) emit({ coll: name, op: 'update', id: id });
    return r;
  };
  S.trash = function (name, id) {
    const r = S.get(name, id);
    if (!r) return null;
    track(name, r);
    r.deletedAt = Date.now(); r.updatedAt = r.deletedAt;
    if (name === 'projects') {
      S.live('tasks').filter(function (t) { return t.projectId === id; }).forEach(function (t) { track('tasks', t); t.deletedAt = r.deletedAt; t.deletedWithProject = id; });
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
  /** Takes a record out for good; undo steps that mention it go too, so the rest of the history still works. */
  function remove(name, id) {
    const a = coll(name), i = a.findIndex(function (x) { return x.id === id; });
    if (i < 0) return false;
    a.splice(i, 1);
    delete idx[name];
    const mentions = function (step) { return step.some(function (c) { return c.name === name && c.id === id; }); };
    undos = undos.filter(function (s) { return !mentions(s); });
    redos = redos.filter(function (s) { return !mentions(s); });
    scheduleSave(name);
    emit({ coll: name, op: 'purge', id: id });
    return true;
  }
  S.purge = function (name, id) { if (remove(name, id)) S.clearHistory(); };
  S.emptyTrash = function () {
    S.clearHistory();
    COLLS.forEach(function (c) { S.state[c] = S.state[c].filter(function (x) { return !x.deletedAt; }); scheduleSave(c); });
    emit({ op: 'purge' });
  };
  // ---- repeating tasks: one record per series; each finished date leaves a done copy behind ----
  const CHECKED = /^([ \t>]*[-*+][ \t]+)\[[xX]\]/gm;
  /** The checklist of a task with every tick cleared, as a patch. */
  function clearChecks(t) {
    const body = (t.body || '').replace(CHECKED, '$1[ ]'), out = { body: body };
    if (t.html) { out.html = t.html.replace(/\s+data-done="1"/g, ''); out.hv = DN.rte ? DN.rte.hash(body) : ''; }
    return out;
  }
  /** Moves a series to its next date: checklist cleared, reminder state reset, an absolute reminder moved along. */
  function advance(t, next) {
    return Object.assign(clearChecks(t), { due: next, remind: DN.recur.shiftRemind(t.remind, t.due, next), snoozeUntil: null, remindedAt: null });
  }
  const SERIES_KEYS = ['due', 'status', 'completedAt', 'body', 'html', 'hv', 'remind', 'snoozeUntil', 'remindedAt'];
  // Untracked keys a new date resets; Ctrl+Z on a complete or skip must bring them back.
  const SERIES_KEEP = ['body', 'html', 'hv', 'snoozeUntil', 'remindedAt'];
  /**
   * Finishes the current date of a repeating task. Returns {copy, next, undo} (copy: the done record left behind), or
   * null when the series has ended, in which case the caller completes the task the ordinary way.
   */
  S.completeOccurrence = function (id, today) {
    const t = S.get('tasks', id);
    if (!t || !t.repeat) return null;
    today = today || U.todayStr();
    const occ = t.due || today, next = DN.recur.next(t.repeat, occ, today);
    if (!next) return null;
    const now = Date.now(), was = {};
    track('tasks', t, false, SERIES_KEEP);
    SERIES_KEYS.forEach(function (k) { was[k] = copy(t[k]); });
    const done = S.add('tasks', {
      title: t.title, body: t.body, html: t.html, hv: t.hv, projectId: t.projectId, priority: t.priority, tags: t.tags.slice(),
      due: occ, dueTime: t.dueTime, status: 'done', completedAt: now,
      order: t.order, repeat: null, remind: null, snoozeUntil: null, remindedAt: null, seriesOf: t.id, occurrence: occ
    }, true);
    S.update('tasks', id, Object.assign(advance(t, next), { status: 'todo', completedAt: null }));
    return {
      copy: done, next: next,
      undo: function () {
        commit(); // the completion step is dropped with the copy below; earlier steps stay
        S.untracked(function () { S.update('tasks', id, was); });
        remove('tasks', done.id);
      }
    };
  };
  /** Moves a repeating task to its next date without counting this one as done. Returns the new date, or '' at the end. */
  S.skipOccurrence = function (id, today) {
    const t = S.get('tasks', id);
    if (!t || !t.repeat) return '';
    today = today || U.todayStr();
    const next = DN.recur.next(t.repeat, t.due || today, today, true);
    if (next) { track('tasks', t, false, SERIES_KEEP); S.update('tasks', id, advance(t, next)); }
    return next;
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
      COLLS.forEach(function (c) { S.state[c] = incoming[c]; scheduleSave(c); });
      S.state.settings = Object.assign({}, incoming.settings);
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
  S.wipeAll = function () {
    S.clearHistory();
    COLLS.forEach(function (c) { S.state[c] = []; scheduleSave(c); });
    emit({ op: 'import' });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
