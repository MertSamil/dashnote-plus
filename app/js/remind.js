/* Reminders: fires due task reminders as system notifications, handles snooze / complete / click, and announces the
   ones that came due while the app was closed with a single toast. Runs in the main window only. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const R = DN.recur;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const M = DN.remind = { missed: null };
  const TICK = 30000, GRACE = 10 * 60000, SEEN = 'dn.remindSeen', MISSED = 'missed', TEST = 'test';
  let started = false, lastMissed = [], traySent = '', trayTimer = 0;
  const queue = [];

  function prefs() { return Object.assign({ on: true, time: '09:00', sound: true, muteUntil: 0 }, (S().state.settings || {}).remind); }
  function lang() { return (DN.i18n && DN.i18n.lang) || 'en'; }
  function dateOf(ms) { return R.stamp(ms).slice(0, 10); }

  /** When a task's reminder fires: its snooze if one is set, else its reminder time (ms or null). */
  M.fireAt = function (t, defTime) { return t.snoozeUntil || R.remindAt(t, defTime); };

  /** Open tasks whose reminder came due by `now` and has not fired yet, each with the moment it came due. */
  M.pending = function (tasks, now, defTime) {
    const out = [];
    tasks.forEach(function (t) {
      if (t.status === 'done' || t.deletedAt) return;
      const at = M.fireAt(t, defTime);
      if (at === null || at > now) return;
      if (t.remindedAt && R.stamp(at) <= t.remindedAt) return;
      out.push({ task: t, at: at });
    });
    return out;
  };

  /** "in 30 min", "2 h ago", "now" in the current language. */
  function rel(ms) {
    const m = Math.round(ms / 60000), a = Math.abs(m), k = m > 0 ? 'in' : 'ago';
    if (!m) return L('rem_now');
    if (a < 60) return L('rem_' + k + '_min', { n: a });
    return a % 60 ? L('rem_' + k + '_hm', { h: Math.floor(a / 60), m: a % 60 }) : L('rem_' + k + '_hour', { n: a / 60 });
  }

  /** Notification text: "15:00'te, 30 dk sonra · İş", "Yarın 09:30", "Cuma 18 Ara · İş". */
  M.body = function (t, now, project) {
    const lg = lang(), today = dateOf(now);
    let s;
    if (!t.due) s = L('rem_plain');
    else if (!t.dueTime) s = R.fmtDay(t.due, lg, today);
    else if (t.due === today) s = (lg === 'tr' ? R.trAt(t.dueTime) : L('rem_at_time', { t: t.dueTime })) + ', ' + rel(R.dueAt(t) - (now - now % 60000));
    else s = R.fmtDay(t.due, lg, today) + ' ' + t.dueTime;
    return project ? s + ' · ' + project : s;
  };

  /** Snooze choices, in the order the notification lists them: 10 minutes, 1 hour, tomorrow at the default time. */
  M.snoozeTo = function (choice, now, time) {
    if (choice === 1) return now + 3600000;
    if (choice !== 2) return now + 600000;
    const d = new Date(now), p = (time || '09:00').split(':');
    d.setDate(d.getDate() + 1);
    d.setHours(+p[0], +p[1], 0, 0);
    return d.getTime();
  };
  /** A reminder choice in words: "On time", "10 min before", "1 hour before", "1 day before". */
  M.label = function (m) { return m === 0 ? L('rem_ontime') : m === 60 ? L('rem_hour') : m === 1440 ? L('rem_day') : L('rem_min', { n: m }); };
  function snoozeLabels(p) { return [L('rem_snooze_10'), L('rem_snooze_60'), L('rem_snooze_tmr', { t: p.time })]; }

  function projectName(t) {
    const p = t.projectId && S().get('projects', t.projectId);
    return p && !p.deletedAt ? p.name : '';
  }

  // ---- delivery -------------------------------------------------------------------------------------------------------
  function toastFallback(x) {
    DN.ui.toast(x.title + ' · ' + x.body, { icon: 'bell', ms: 15000, action: { label: L('rem_open'), fn: function () { M.act({ id: x.id, action: 'click' }); } } });
  }
  // Browser build: the page's own Notification, permission asked at the first reminder, no action buttons.
  function browserNotify(x) {
    const N = root.Notification;
    const show = function () {
      const n = new N(x.title, { body: x.body, silent: x.silent, tag: x.id });
      n.onclick = function () { try { root.focus(); } catch (e) { /* ignore */ } n.close(); M.act({ id: x.id, action: 'click' }); };
    };
    if (!N) return toastFallback(x);
    if (N.permission === 'granted') return show();
    if (N.permission !== 'default') return toastFallback(x);
    Promise.resolve(N.requestPermission()).then(function (r) { if (r === 'granted') show(); else toastFallback(x); }, function () { toastFallback(x); });
  }
  /** Shows one notification; `x` = { id, title, body, silent } plus, in the desktop app, the action labels. */
  function deliver(x, p) {
    const api = root.dashAPI;
    if (api && api.notify) {
      if (x.id !== MISSED && x.id !== TEST) { x.snooze = L('rem_snooze'); x.choices = snoozeLabels(p); x.complete = L('rem_complete'); }
      // false: the system could not show it (unsupported, or blocked); the in-app toast takes over.
      Promise.resolve(api.notify(x)).then(function (ok) { if (ok === false) toastFallback(x); }, function () { toastFallback(x); });
      return;
    }
    browserNotify(x);
  }
  M.notify = function (t) {
    const p = prefs();
    deliver({ id: t.id, title: t.title || L('untitled'), body: M.body(t, Date.now(), projectName(t)), silent: !p.sound }, p);
  };

  /** Settings › Reminders › "Send a test notification". */
  M.test = function () {
    const p = prefs();
    deliver({ id: TEST, title: 'DashNote+', body: L('rem_test_body'), silent: !p.sound }, p);
  };

  /** One notice for every reminder missed while the app was closed: an in-app toast, or a system one while hidden. */
  function announce(ids) {
    lastMissed = ids;
    const msg = L('rem_missed', { n: ids.length });
    const toast = function () { DN.ui.toast(msg, { icon: 'bell', ms: 15000, action: { label: L('rem_show'), fn: function () { M.show(lastMissed); } } }); };
    if (!document.hidden) return toast();
    if (root.dashAPI && root.dashAPI.notify) return deliver({ id: MISSED, title: 'DashNote+', body: msg, silent: !prefs().sound });
    document.addEventListener('visibilitychange', function once() {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', once);
      toast();
    });
  }

  /** Today's list with the missed tasks in their own group on top. */
  M.show = function (ids) {
    M.missed = ids.slice();
    if (location.hash === '#/tasks/today') DN.app.render(); else location.hash = '#/tasks/today';
  };

  // ---- tray (desktop app): today's count with the next timed task, and the one-hour mute ----------------------------------
  /** The tray's status line from the tasks the lists show: "Bugün 3 görev · sıradaki 14:30", "Bugün 3 görev", "Bugün görev yok". */
  M.trayStatus = function (tasks, now) {
    const today = dateOf(now), hm = R.stamp(now).slice(11, 16);
    let n = 0, next = '';
    tasks.forEach(function (t) {
      if (t.status === 'done' || t.deletedAt || !t.due || t.due > today) return;
      n++;
      if (t.due === today && t.dueTime && t.dueTime > hm && (!next || t.dueTime < next)) next = t.dueTime;
    });
    if (!n) return L('tray_none');
    return next ? L('tray_status_next', { n: n, t: next }) : L('tray_status', { n: n });
  };
  // The menu lives in the main process; it gets the labels in the app's language and the status, only when they change.
  function syncTray() {
    const api = root.dashAPI;
    if (!api || !api.trayState) return;
    const now = Date.now();
    const shown = S().live('tasks').filter(function (t) { const p = t.projectId && S().get('projects', t.projectId); return !t.projectId || (p && !p.deletedAt); });
    const st = {
      labels: { open: L('tray_open'), quick: L('tray_quick'), capture: L('tray_capture'), hud: L('tray_hud'), sticky: L('tray_sticky'), mute: L('tray_mute'), quit: L('tray_quit') },
      status: M.trayStatus(shown, now),
      muted: prefs().muteUntil > now
    };
    const json = JSON.stringify(st);
    if (json === traySent) return;
    traySent = json;
    Promise.resolve(api.trayState(st)).catch(function () { traySent = ''; });
  }
  /** Tray › "Mute notifications for 1 hour": muted for an hour from now, or unmuted if it already is. */
  M.toggleMute = function () {
    const now = Date.now();
    S().patchSettings('remind', { muteUntil: prefs().muteUntil > now ? 0 : now + 3600000 });
    syncTray();
  };

  // ---- the clock ------------------------------------------------------------------------------------------------------
  function seenAt(now) {
    let seen = now;
    try { seen = +localStorage.getItem(SEEN) || now; localStorage.setItem(SEEN, String(now)); } catch (e) { /* private mode */ }
    return seen;
  }
  M.tick = function () {
    const now = Date.now(), p = prefs(), seen = seenAt(now);
    syncTray(); // the next task and the end of a mute move with the clock
    // Off or muted: reminders that fall due are still marked, so they do not all fire when it ends.
    const quiet = !p.on || p.muteUntil > now, fresh = [], missed = [];
    M.pending(S().live('tasks'), now, p.time).forEach(function (x) {
      if (!quiet && now - x.at <= GRACE) fresh.push(x.task);
      else if (!quiet && x.at > seen) missed.push(x.task.id);
      S().update('tasks', x.task.id, { remindedAt: R.stamp(x.at), snoozeUntil: null }, true);
    });
    fresh.forEach(M.notify);
    if (missed.length) announce(missed);
  };

  /** What a notification (or its button) asked for: { id, action: 'click' | 'snooze' | 'complete', choice }. */
  M.act = function (a) {
    if (!a || typeof a.id !== 'string') return;
    if (!started) { queue.push(a); return; }
    if (a.id === MISSED) { M.show(lastMissed); return; }
    const t = S().get('tasks', a.id);
    if (!t || t.deletedAt) return;
    if (a.action === 'complete') { if (t.status !== 'done') DN.tasks.toggleDone(t); return; }
    if (a.action === 'snooze') { S().update('tasks', t.id, { snoozeUntil: M.snoozeTo(a.choice, Date.now(), prefs().time) }); return; }
    const open = function () { DN.drawer.open(t.id); };
    if (DN.app.route().view === 'tasks') { open(); return; }
    root.addEventListener('hashchange', open, { once: true });
    location.hash = '#/tasks/all';
  };

  M.start = function () {
    if (started) return;
    started = true;
    root.addEventListener('hashchange', function () {
      const r = DN.app.route();
      if (M.missed && !(r.view === 'tasks' && r.filter === 'today')) M.missed = null;
    });
    S().on(function () { clearTimeout(trayTimer); trayTimer = setTimeout(syncTray, 300); });
    M.tick();
    setInterval(M.tick, TICK);
    queue.splice(0).forEach(M.act);
  };

  if (root.dashAPI && root.dashAPI.onNotifyAction) root.dashAPI.onNotifyAction(M.act);
})(typeof window !== 'undefined' ? window : globalThis);
