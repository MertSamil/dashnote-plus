/* Tasks: list + kanban views, quick add, detail drawer. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const PRIO_RANK = { urgent: 3, high: 2, normal: 1, low: 0 };
  const PRIOS = ['low', 'normal', 'high', 'urgent'];
  const STATUSES = ['todo', 'doing', 'done'];

  const SORTS = ['manual', 'due', 'priority', 'created'];
  const V = { q: '', sort: SORTS.indexOf(U.ui('tasks').sort) >= 0 ? U.ui('tasks').sort : 'manual', doneOpen: false, composing: null };
  const api = DN.tasks = {};

  // ---- actions -------------------------------------------------------------
  // The fields a quick-add line becomes; the live preview uses it too, so it shows exactly what Enter adds.
  function quickFields(q, ctx) {
    return {
      title: q.title.slice(0, 300), body: '', projectId: q.projectId || ctx.projectId || null, status: ctx.status || 'todo',
      priority: q.priority || 'normal', due: q.due || ctx.due || '', dueTime: q.dueTime || '', tags: q.tags.concat(ctx.tag && q.tags.indexOf(ctx.tag) < 0 ? [ctx.tag] : []),
      repeat: q.repeat || null, remind: q.dueTime ? defaultRemind() : null,
      sourceNoteId: ctx.sourceNoteId || null, timeBlock: ctx.timeBlock || '', durationMin: ctx.durationMin || 30,
      files: Array.isArray(ctx.files) ? ctx.files : []
    };
  }
  // Settings › Reminders › "default for new tasks" applies to tasks that have a time.
  function defaultRemind() { const r = S().state.settings.remind; return r && typeof r.def === 'number' ? r.def : null; }
  api.create = function (text, ctx) {
    const st = S();
    const f = quickFields(U.parseQuick(text, st.live('projects')), ctx || {});
    return f.title ? st.add('tasks', f) : null;
  };
  /** "New task": create an empty task and open the detail drawer on its title (discarded if left blank). */
  api.createBlank = function (ctx) {
    ctx = ctx || {};
    const task = S().add('tasks', { title: '', body: '', projectId: ctx.projectId || null, status: ctx.status || 'todo', priority: 'normal', due: ctx.due || '', dueTime: '', tags: ctx.tag ? [ctx.tag] : [], sourceNoteId: ctx.sourceNoteId || null, timeBlock: ctx.timeBlock || '', durationMin: ctx.durationMin || 30 });
    DN.drawer.fresh = task.id;
    DN.drawer.open(task.id);
    return task;
  };
  api.setStatus = function (task, status) {
    if (!task || task.status === status) return;
    if (status === 'done' && finishOccurrence(task)) return;
    const upd = S().update('tasks', task.id, { status: status });
    DN.ado.pushStatus(upd).then(function (r) { if (r && r.ok === false) UI.toast(L('ado_push_failed', { err: r.error }), { error: true }); });
  };
  // A repeating task leaves a done copy behind and moves to its next date; false once its series has ended.
  function finishOccurrence(task) {
    if (!task.repeat || task.status === 'done') return false;
    const res = S().completeOccurrence(task.id);
    if (!res) return false;
    UI.toast(L('rep_done_toast', { d: DN.recur.fmtDay(res.next, S().state.settings.lang, U.todayStr()) }), { action: { label: L('undo'), fn: res.undo } });
    return true;
  }
  // Ticking a task off makes it leave Today/Week at once, so say so and offer the way back.
  api.toggleDone = function (task) {
    const was = task.status;
    if (finishOccurrence(task)) return;
    api.setStatus(task, was === 'done' ? 'todo' : 'done');
    if (was !== 'done') UI.toast(L('task_completed'), { action: { label: L('undo'), fn: function () { api.setStatus(S().get('tasks', task.id), was); } } });
  };
  api.remove = function (task) {
    S().trash('tasks', task.id);
    if (DN.drawer.id === task.id) DN.drawer.close();
    UI.toast(L(task.repeat ? 'rep_deleted' : 'task_deleted'), { action: { label: L('undo'), fn: function () { S().restore('tasks', task.id); } } });
  };
  // Skipping is not doing: the date moves on, nothing lands in Done.
  api.skip = function (task) {
    const was = { due: task.due, remind: task.remind, snoozeUntil: task.snoozeUntil, remindedAt: task.remindedAt, body: task.body, html: task.html, hv: task.hv };
    const n = S().skipOccurrence(task.id);
    if (n) UI.toast(L('rep_skipped', { d: DN.recur.fmtDay(n, S().state.settings.lang, U.todayStr()) }), { action: { label: L('undo'), fn: function () { S().update('tasks', task.id, was); } } });
  };
  api.duplicate = function (t) {
    S().add('tasks', { title: ((t.title || L('untitled')) + ' ' + L('copy_suffix')).slice(0, 300), body: t.body || '', html: t.html || undefined, hv: t.hv || undefined, projectId: t.projectId || null, status: 'todo', priority: t.priority, due: t.due || '', dueTime: t.dueTime || '', tags: t.tags.slice() });
    UI.toast(L('duplicated'));
  };
  api.fromSticky = function (stk) {
    const first = U.plain(U.firstLine(stk.text));
    const rest = String(stk.text || '').split('\n').slice(1).join('\n').trim();
    // Work from the rich HTML (the Markdown mirror cannot carry images), minus the line that became the title.
    const box = new DOMParser().parseFromString(DN.rte.htmlFor(stk, 'text'), 'text/html').body; // inert document
    const head = box.firstElementChild;
    if (head && !head.querySelector('img') && U.plain(head.textContent) === first) head.remove();
    const task = S().add('tasks', { title: (first || L('untitled')).slice(0, 300), body: rest, html: box.innerHTML, hv: DN.rte.hash(rest), projectId: null, status: 'todo', priority: 'normal', due: '', dueTime: '', tags: [] });
    return task;
  };

  // ---- custom repeat dialog -------------------------------------------------
  /** "Custom repeat": every N days/weeks/months/years, week days or month mode, an end date and what the next date counts from. */
  api.repeatDialog = function (task, onSave, back) {
    const R = DN.recur, lang = S().state.settings.lang, x = R.words(lang), today = U.todayStr();
    const due = task.due || today;
    const r0 = R.norm(task.repeat, due) || R.norm({ every: 1, unit: 'week' }, due);
    const s = { every: r0.every, unit: r0.unit, days: r0.days ? r0.days.slice() : R.norm({ unit: 'week' }, due).days, monthMode: r0.monthMode || 'date', until: r0.until, basis: r0.basis };
    // Anchors (month day, nth weekday, year date) come from the task's date, as the choices' labels do.
    const rule = function () { return R.norm({ every: s.every, unit: s.unit, days: s.days, monthMode: s.monthMode, until: s.until, basis: s.basis }, due); };
    const valid = function () { return !(s.unit === 'week' && !s.days.length) && !(s.until && s.until < due); };

    const num = h('span', { class: 'rep-n', 'aria-live': 'polite' });
    const step = function (d, icon, label) { return h('button', { class: 'step-btn', type: 'button', 'aria-label': L(label), onclick: function () { s.every = Math.min(99, Math.max(1, s.every + d)); paint(); } }, UI.icon(icon, 14)); };
    const dec = step(-1, 'minus', 'rep_less'), inc = step(1, 'plus', 'rep_more');
    const seg = function (opts, get, set, label) {
      return h('div', { class: 'seg wide', role: 'group', 'aria-label': label }, opts.map(function (o) {
        return h('button', { class: 'seg-btn', type: 'button', 'data-v': o[0], autofocus: o[0] === get() && label === L('rep_every') ? true : null, onclick: function () { set(o[0]); paint(); } }, o[1]);
      }));
    };
    const unitSeg = seg(R.UNITS.map(function (u) { return [u, x.unit[u]]; }), function () { return s.unit; }, function (v) { s.unit = v; }, L('rep_every'));
    const mc = R.monthChoices(due, lang);
    const monthSeg = seg([['date', mc.date], ['nth', mc.nth]], function () { return s.monthMode; }, function (v) { s.monthMode = v; }, L('rep_monthday'));
    // Monday first, as Turkish calendars are; values stay JS weekdays (0 = Sunday).
    const dayBtns = [1, 2, 3, 4, 5, 6, 0].map(function (n) {
      return h('button', { class: 'day-btn', type: 'button', 'data-day': n, 'aria-label': x.days[n], onclick: function () {
        const i = s.days.indexOf(n);
        if (i >= 0) s.days.splice(i, 1); else s.days.push(n);
        paint();
      } }, x.short[n]);
    });
    const weekSec = h('div', { class: 'rep-sec' }, h('div', { class: 'rep-lbl', id: 'rep-days-l' }, L('rep_days')), h('div', { class: 'rep-days', role: 'group', 'aria-labelledby': 'rep-days-l' }, dayBtns));
    const monthSec = h('div', { class: 'rep-sec' }, h('div', { class: 'rep-lbl' }, L('rep_monthday')), monthSeg);

    const radio = function (name, v, title, sub, extra) {
      const inp = h('input', { type: 'radio', name: name, value: v, onchange: function () { pick(name, v); } });
      return h('label', { class: 'opt' }, inp, h('span', { class: 'grow' }, h('span', { class: 'opt-t' }, title), sub ? h('span', { class: 'opt-s' }, sub) : null), extra || null);
    };
    const untilDefault = function () { return s.until || U.addDays(due, 90); };
    const untilIn = h('input', { type: 'date', class: 'input rep-until', min: due, 'aria-label': L('rep_until'), onclick: function () { if (!s.until) pick('rep-end', 'date'); }, onchange: function () { if (untilIn.value) { s.until = untilIn.value; paint(); } } });
    const pick = function (name, v) {
      if (name === 'rep-end') { s.until = v === 'date' ? untilIn.value || untilDefault() : ''; untilIn.value = s.until || untilDefault(); }
      else s.basis = v;
      paint();
    };
    const ends = h('fieldset', { class: 'rep-sec' }, h('legend', { class: 'rep-lbl' }, L('rep_ends')), radio('rep-end', 'never', L('rep_never')), radio('rep-end', 'date', L('rep_on_date'), null, untilIn));
    const basis = h('fieldset', { class: 'rep-sec' }, h('legend', { class: 'rep-lbl' }, L('rep_basis')),
      radio('rep-basis', 'due', L('rep_by_due'), L('rep_by_due_sub')), radio('rep-basis', 'done', L('rep_by_done'), L('rep_by_done_sub')));
    const sumT = h('div', { class: 'rep-sum-t' }), sumN = h('div', { class: 'rep-sum-n' });
    const sum = h('div', { class: 'rep-sum', 'aria-live': 'polite' }, UI.icon('repeat', 16), h('div', null, sumT, sumN));
    const save = h('button', { class: 'btn primary', type: 'button', onclick: function () { if (!valid()) return; const r = rule(); m.close(); onSave(r); } }, L('save'));

    const paint = function () {
      num.textContent = s.every;
      dec.disabled = s.every <= 1; inc.disabled = s.every >= 99;
      [unitSeg, monthSeg].forEach(function (g) {
        const v = g === unitSeg ? s.unit : s.monthMode;
        g.querySelectorAll('.seg-btn').forEach(function (b) { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      });
      dayBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(s.days.indexOf(+b.dataset.day) >= 0)); });
      weekSec.hidden = s.unit !== 'week'; monthSec.hidden = s.unit !== 'month';
      ends.querySelector('[value="' + (s.until ? 'date' : 'never') + '"]').checked = true;
      if (!untilIn.value) untilIn.value = untilDefault();
      basis.querySelector('[value="' + s.basis + '"]').checked = true;
      save.disabled = !valid();
      if (s.unit === 'week' && !s.days.length) { sumT.textContent = L('rep_pick_day'); sumN.textContent = ''; return; }
      const r = rule();
      sumT.textContent = R.summary(r, lang, due);
      // The date after the task's own, as the drawer's hint says; an undated task first gets its first date from today.
      const n = R.next(r, task.due || R.firstOnOrAfter(r, today), today);
      sumN.textContent = r.basis === 'done' ? L('rep_done_next') : n ? L('rep_next', { d: R.fmtDay(n, lang, today) }) : L('rep_last');
    };

    const m = UI.modal({
      title: L('rep_custom_title'),
      onClose: function () { if (back && document.body.contains(back)) back.focus(); },
      content: h('div', { class: 'rep-dlg' },
        h('div', { class: 'rep-row' }, h('span', { class: 'rep-lbl' }, L('rep_every')), dec, num, inc, unitSeg),
        weekSec, monthSec, ends, basis, sum,
        h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: function () { m.close(); } }, L('cancel')), save))
    });
    m.el.classList.add('rep-modal');
    paint();
    return m;
  };

  // ---- filtering/sorting ---------------------------------------------------
  function match(t, words) {
    const hay = U.norm(t.title + ' ' + t.body + ' ' + t.tags.join(' ') + ' ' + S().projectName(t.projectId));
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }
  /** Whether the Today list is showing missed reminders (after "Show" on the missed-reminders toast) and t is one. */
  function missedOn(route, t) {
    const m = route.filter === 'today' && DN.remind && DN.remind.missed;
    return !!m && t.status !== 'done' && m.indexOf(t.id) >= 0;
  }
  function filtered(route) {
    const today = U.todayStr();
    let list = S().live('tasks');
    list = list.filter(function (t) { const p = t.projectId && S().get('projects', t.projectId); return !t.projectId || (p && !p.deletedAt); });
    switch (route.filter) {
      case 'today': list = list.filter(function (t) { return t.status !== 'done' && ((t.due && t.due <= today) || missedOn(route, t)); }); break;
      case 'week': list = list.filter(function (t) { return t.status !== 'done' && t.due && t.due <= U.addDays(today, 6); }); break; // 7 days with today, as the nav count
      case 'done': list = list.filter(function (t) { return t.status === 'done'; }); break;
      case 'inbox': list = list.filter(function (t) { return !t.projectId; }); break;
      case 'p': list = list.filter(function (t) { return t.projectId === route.arg; }); break;
      case 'tag': list = list.filter(function (t) { return t.tags.indexOf(route.arg) >= 0; }); break;
    }
    if (V.q.trim()) { const words = U.norm(V.q.trim()).split(/\s+/); list = list.filter(function (t) { return match(t, words); }); }
    return list;
  }
  function sorter(mode) {
    const byOrder = function (a, b) { return b.order - a.order; };
    if (mode === 'due') return function (a, b) { if (!a.due !== !b.due) return a.due ? -1 : 1; return (a.due + (a.dueTime || '')).localeCompare(b.due + (b.dueTime || '')) || byOrder(a, b); };
    if (mode === 'priority') return function (a, b) { return (PRIO_RANK[b.priority] - PRIO_RANK[a.priority]) || byOrder(a, b); };
    if (mode === 'created') return function (a, b) { return b.createdAt - a.createdAt; };
    return byOrder;
  }
  api.title = function (route) {
    switch (route.filter) {
      case 'today': return L('f_today'); case 'week': return L('f_week'); case 'done': return L('f_done');
      case 'inbox': return L('f_inbox');
      case 'p': return S().projectName(route.arg) || L('nav_tasks');
      case 'tag': return '#' + route.arg;
      default: return L('nav_tasks');
    }
  };

  // ---- right-click menus ---------------------------------------------------
  function taskMenu(id, isOpen) {
    const cur = function () { return S().get('tasks', id); };
    const t = cur();
    if (!t || t.deletedAt) return null;
    const set = function (patch) { return function () { S().update('tasks', id, patch); }; };
    const due = function (label, value) { return { label: L(label), checked: !!value && t.due === value, onClick: set(value ? { due: value } : { due: '', dueTime: '' }) }; };
    const today = U.todayStr(), cfg = S().state.settings.ado, lang = S().state.settings.lang;
    const rep = t.repeat && t.status !== 'done', skipTo = rep ? DN.recur.next(t.repeat, t.due || today, today, true) : '';
    const items = [
      isOpen ? null : { label: L('open'), icon: 'edit', act: 'open', onClick: function () { DN.drawer.open(id); } },
      { label: L(t.status === 'done' ? 'mark_open' : 'mark_done'), icon: 'check', act: 'done', onClick: function () { api.toggleDone(cur()); } },
      skipTo ? { label: L('rep_skip'), icon: 'skip', act: 'skip', note: L('rep_skip_to', { d: lang === 'tr' ? DN.recur.trDateTo(skipTo) : DN.recur.fmtShort(skipTo, lang) }), onClick: function () { api.skip(cur()); } } : null,
      rep ? { label: L('rep_remove'), icon: 'x', act: 'norepeat', onClick: set({ repeat: null }) } : null,
      t.status === 'doing' ? { label: L(t.runningSince ? 'timer_pause' : 'timer_resume'), icon: 'clock', act: 'timer', onClick: function () { S().toggleTimer(id); } } : null,
      { sep: true },
      { label: L('status'), icon: 'kanban', act: 'status', sub: function () { return STATUSES.map(function (s) { return { label: L('s_' + s), checked: t.status === s, act: 's-' + s, onClick: function () { api.setStatus(cur(), s); } }; }); } },
      { label: L('priority'), icon: 'flag', act: 'priority', sub: function () { return PRIOS.map(function (p) { return { label: L('p_' + p), checked: t.priority === p, act: 'p-' + p, onClick: set({ priority: p }) }; }); } },
      { label: L('due'), icon: 'calendar', act: 'due', sub: function () { return [due('d_today', today), due('d_tomorrow', U.addDays(today, 1)), due('d_nextweek', U.addDays(today, 7)), due('d_clear', '')]; } },
      { label: L('project'), icon: 'folder', act: 'project', sub: function () {
        return [{ label: L('no_project'), checked: !t.projectId, onClick: set({ projectId: null }) }].concat(S().live('projects').map(function (p) { return { label: p.name, checked: t.projectId === p.id, onClick: set({ projectId: p.id }) }; }));
      } },
      { sep: true },
      { label: L('to_sticky'), icon: 'sticky', act: 'sticky', onClick: function () { DN.stickies.fromTask(cur()); } },
      { label: L('copy_title'), icon: 'copy', act: 'copy', onClick: function () { UI.copy(cur().title); } },
      { label: L('duplicate'), icon: 'copy', act: 'dup', onClick: function () { api.duplicate(cur()); } },
      t.adoId && cfg.org ? { label: L('open_in_ado'), icon: 'external', onClick: function () { try { DN.openExternal(DN.ado.itemUrl(cfg, t.adoId, t.adoProject)); } catch (e) { UI.toast(L('err_generic'), { error: true }); } } } : null,
      { sep: true },
      { label: L('delete'), icon: 'trash', danger: true, act: 'del', onClick: function () { api.remove(cur()); } }
    ];
    return items.filter(Boolean);
  }
  api.menu = taskMenu;
  function viewItems() {
    const mode = S().state.settings.tasksView === 'kanban' ? 'kanban' : 'list';
    const items = ['list', 'kanban'].map(function (m) { return { label: L('v_' + m), checked: mode === m, act: 'v-' + m, onClick: function () { S().setSettings({ tasksView: m }); } }; });
    if (mode === 'list') items.push({ label: L('sort'), icon: 'list', act: 'sort', sub: function () {
      return SORTS.map(function (s) { return { label: L('sort_' + s), checked: V.sort === s, act: 'sort-' + s, onClick: function () { setSort(s); } }; });
    } });
    return items;
  }
  function setSort(s) { V.sort = s; U.ui('tasks', { sort: s }); DN.app.render(); }
  api.areaMenu = function (route) {
    return [{ label: L('new_task'), icon: 'plus', act: 'new', onClick: function () { api.createBlank(ctxFor(route)); } }, { sep: true }].concat(viewItems());
  };

  // ---- pieces --------------------------------------------------------------
  function dueChip(t) {
    if (t.occurrence && t.completedAt) return occNote(t);
    if (!t.due) return null;
    const ds = U.dueState(t), lang = S().state.settings.lang;
    return h('span', { class: 'chip due ' + (ds || ''), title: L('due') + ': ' + U.fmtDue(t, lang, true) + (ds === 'overdue' ? ' · ' + L('s_overdue') : '') },
      UI.icon(ds === 'overdue' ? 'alert' : 'calendar', 12), U.fmtDue(t, lang), ds === 'overdue' ? h('span', { class: 'sr-only' }, ' · ' + L('s_overdue')) : null,
      t.repeat ? h('span', { class: 'chip-ico', role: 'img', 'aria-label': L('has_repeat'), title: DN.recur.summary(t.repeat, lang, t.due) }, UI.icon('repeat', 12)) : null,
      t.remind !== null && t.remind !== undefined ? h('span', { class: 'chip-ico', role: 'img', 'aria-label': L('has_remind'), title: L('has_remind') }, UI.icon('bell', 12)) : null);
  }
  // A done copy of a repeating task: "Bugün · 11 Ara için" (when it was finished, and which date it was for).
  function occNote(t) {
    const lang = S().state.settings.lang;
    return h('span', { class: 'occ-note' }, U.fmtDue({ due: U.dateStr(new Date(t.completedAt)) }, lang) + ' · ' + L('rep_for', { d: DN.recur.fmtShort(t.occurrence, lang) }));
  }
  function statusMeta(t) {
    if (t.status !== 'doing') return null;
    return h('span', { class: 'meta-status s-' + t.status }, h('span', { class: 'gdot s-' + t.status }), L('s_' + t.status));
  }
  function prioFlag(t, any) {
    if (!t.priority || (!any && t.priority !== 'high' && t.priority !== 'urgent')) return null;
    return h('span', { class: 'prio p-' + t.priority, title: L('priority') }, UI.icon('flag', 12), h('span', { class: 'prio-t' }, L('p_' + t.priority)));
  }
  function projectChip(t) {
    const p = t.projectId && S().get('projects', t.projectId);
    if (!p || p.deletedAt) return null;
    return h('span', { class: 'chip proj c-' + p.color }, h('i', { class: 'psq c-' + p.color }), p.name);
  }
  function adoChip(t) {
    if (!t.adoId) return null;
    return h('span', { class: 'chip ado', title: 'Azure DevOps' }, '#' + t.adoId);
  }
  function tagChips(t) { return (t.tags || []).slice(0, 3).map(function (g) { return h('span', { class: 'chip tag' }, '#' + g); }); }
  // "2/5" from the description's checklist, so progress shows without opening the task.
  function checkChip(t) {
    const c = U.checklist(t.body);
    if (!c) return null;
    return h('span', { class: 'chip checks' + (c.done === c.total ? ' all' : ''), title: L('checklist_progress', { done: c.done, total: c.total }) }, UI.icon('done', 12), c.done + '/' + c.total);
  }
  function timeBlockChip(t) {
    if (!t.timeBlock) return null;
    return h('span', { class: 'chip tblock', title: L('today_time_block') }, UI.icon('clock', 12), t.timeBlock + ' · ' + (t.durationMin || 30) + 'dk');
  }
  function sourceNoteChip(t) {
    if (!t.sourceNoteId) return null;
    const n = S().get('notes', t.sourceNoteId);
    if (!n || n.deletedAt) return null;
    return h('button', {
      class: 'meta-link', type: 'button', title: L('note_jump_source'),
      onclick: function (e) {
        e.stopPropagation();
        if (DN.drawer.id) DN.drawer.close();
        if (DN.notes && DN.notes.select) { location.hash = '#/notes/all'; DN.notes.select(n.id); }
      }
    }, UI.icon('backlink', 11), n.title || L('untitled'));
  }

  function statusButton(t) {
    return h('button', {
      class: 'check s-' + t.status, role: 'checkbox', 'aria-checked': t.status === 'done' ? 'true' : 'false', 'aria-label': t.status === 'done' ? L('mark_open') : L('mark_done'),
      title: t.status === 'done' ? L('mark_open') : L('mark_done'),
      onclick: function (e) { e.stopPropagation(); api.toggleDone(t); }
    }, t.status === 'done' ? UI.icon('check', 12) : null);
  }

  function taskRow(t, showProject) {
    const meta = metaRow([dueChip(t), timeBlockChip(t), statusMeta(t), prioFlag(t), showProject ? projectChip(t) : null, adoChip(t), checkChip(t), sourceNoteChip(t)].concat(tagChips(t)));
    const row = h('div', {
      class: 'row task' + (t.status === 'done' ? ' done' : '') + (DN.drawer.id === t.id ? ' sel' : ''), tabindex: 0, role: 'button', dataset: { id: t.id },
      onclick: function () { DN.drawer.open(t.id); },
      onkeydown: function (e) {
        if (e.target !== row) return;
        if (e.key === 'Enter') { e.preventDefault(); DN.drawer.open(t.id); }
        else if (e.key === ' ') { e.preventDefault(); api.toggleDone(t); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const n = row.nextElementSibling || row.previousElementSibling; api.remove(t); setTimeout(function () { n && n.focus && n.focus(); }, 30); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); let n = row.nextElementSibling; while (n && !n.classList.contains('task')) n = n.nextElementSibling; n && n.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); let n = row.previousElementSibling; while (n && !n.classList.contains('task')) n = n.previousElementSibling; n && n.focus(); }
      }
    },
      statusButton(t),
      h('div', { class: 'row-main' }, h('span', { class: 'row-title' }, t.title || L('untitled')), meta),
      h('button', { class: 'icon-btn row-del', 'aria-label': L('delete'), title: L('delete'), tabindex: -1, onclick: function (e) { e.stopPropagation(); api.remove(t); } }, UI.icon('trash', 15)));
    UI.contextMenu(row, function () { return taskMenu(t.id); });
    return row;
  }

  // No empty meta line under a bare title (on phones it would take a line of its own).
  function metaRow(parts) {
    parts = parts.filter(Boolean);
    return parts.length ? h('div', { class: 'row-meta' }, parts) : null;
  }

  function quickAdd(ctx) {
    const input = h('input', { class: 'quick-input', id: 'quick-add', type: 'text', maxlength: 300, placeholder: L('quick_ph'), 'aria-label': L('quick_ph'), autocomplete: 'off' });
    const hint = h('div', { class: 'quick-hint', 'aria-live': 'polite' }, L('quick_hint'));
    // Shows what the typed shorthand turns into before Enter, in place of the hint.
    const preview = function () {
      const q = input.value.trim() ? U.parseQuick(input.value, S().live('projects')) : null;
      const found = q && (q.tags.length || q.projectId || q.priority || q.due || q.repeat);
      U.clear(hint);
      hint.className = found ? 'quick-preview' : 'quick-hint';
      if (!found) { hint.textContent = L('quick_hint'); return; }
      const t = quickFields(q, ctx);
      [h('span', null, L('qp_will')), h('span', { class: 'qp-title' }, t.title || L('untitled')), prioFlag(t, !!q.priority)]
        // The repeat gets its own accent chip here ("Her ayın 20'si"), so the date chip stays plain.
        .concat(tagChips(t), dueChip(Object.assign({}, t, { repeat: null, remind: null })),
          t.repeat ? h('span', { class: 'chip acc' }, UI.icon('repeat', 12), DN.recur.chip(t.repeat, S().state.settings.lang, t.due)) : null, projectChip(t))
        .filter(Boolean).forEach(function (n) { hint.appendChild(n); });
    };
    const submit = function () {
      const v = input.value;
      if (!v.trim()) return;
      const task = api.create(v, ctx);
      if (task) { input.value = ''; input.focus(); preview(); }
    };
    input.addEventListener('input', preview);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } else if (e.key === 'Escape') input.blur(); });
    return h('div', { class: 'quick' }, h('div', { class: 'quick-bar' }, UI.icon('plus', 18), input, h('button', { class: 'btn primary sm', onclick: submit }, L('add'))), hint);
  }

  api.ctxFor = ctxFor;
  function ctxFor(route) {
    const c = {};
    if (route.filter === 'p') c.projectId = route.arg;
    if (route.filter === 'tag') c.tag = route.arg;
    if (route.filter === 'today' || route.filter === 'week') c.due = U.todayStr();
    return c;
  }

  // ---- list view -----------------------------------------------------------
  function listView(list, route) {
    const wrap = h('div', { class: 'list-view' });
    const sort = sorter(V.sort);
    const today = U.todayStr();
    const missed = function (t) { return missedOn(route, t); };
    const bucketOf = function (t) {
      if (t.status === 'done') return 'done';
      if (missed(t)) return 'missed';
      if (U.dueState(t) === 'overdue') return 'overdue';
      if (t.due === today) return 'today';
      if (t.due && t.due > today) return 'later';
      return 'nodate';
    };
    const labels = { missed: 'rem_missed_group', overdue: 's_overdue', today: 'd_today', later: 'g_later', nodate: 'g_nodate', done: 's_done' };
    const groups = route.filter === 'done' ? ['done'] : (list.some(missed) ? ['missed'] : []).concat(['overdue', 'today', 'later', 'nodate', 'done']);
    const showProject = route.filter !== 'p';
    groups.forEach(function (g) {
      const items = list.filter(function (t) { return bucketOf(t) === g; }).sort(sort);
      if (!items.length) return;
      const collapsed = g === 'done' && route.filter !== 'done' && !V.doneOpen && !V.q.trim();
      const head = h('button', {
        class: 'group-head' + (g === 'overdue' || g === 'missed' ? ' ' + g : ''), 'aria-expanded': collapsed ? 'false' : 'true',
        onclick: function () { if (g === 'done' && route.filter !== 'done') { V.doneOpen = !V.doneOpen; DN.app.render(); } }
      }, g === 'overdue' ? UI.icon('alert', 13) : g === 'missed' ? UI.icon('bell', 13) : null,
        h('span', null, L(labels[g])), h('span', { class: 'count' }, String(items.length)),
        g === 'done' && route.filter !== 'done' ? h('span', { class: 'chev' + (collapsed ? '' : ' open') }, UI.icon('arrow', 12)) : null);
      UI.contextMenu(head, function () {
        if (g === 'overdue' || g === 'missed') return null;
        if (g !== 'done') return [{ label: L('new_task'), icon: 'plus', act: 'new', onClick: function () { api.createBlank(Object.assign(ctxFor(route), g === 'today' ? { due: today } : {})); } }];
        if (route.filter === 'done') return null;
        return [{ label: L(collapsed ? 'show_done' : 'hide_done'), icon: 'check', act: 'toggle-done', onClick: function () { V.doneOpen = collapsed; DN.app.render(); } }];
      });
      const rows = collapsed ? null : UI.progressive(h('div', { class: 'rows' }), items, function (t) { return taskRow(t, showProject); }, 'tl|' + location.hash + '|' + V.sort + '|' + V.q + '|' + g);
      wrap.appendChild(h('section', { class: 'group' }, head, rows));
    });
    return wrap;
  }

  // ---- kanban --------------------------------------------------------------
  function kanbanView(list, route) {
    const board = h('div', { class: 'kanban' });
    const byOrder = function (a, b) { return b.order - a.order; };
    STATUSES.forEach(function (st) {
      const items = list.filter(function (t) { return t.status === st; }).sort(byOrder);
      const body = h('div', { class: 'col-body', dataset: { status: st } });
      const addInline = function (status) {
        if (body.querySelector('.inline-add')) { body.querySelector('.inline-add input').focus(); return; }
        const inp = h('input', { class: 'input', type: 'text', maxlength: 300, placeholder: L('quick_ph_short') });
        const box = h('div', { class: 'inline-add' }, inp);
        const done = function () { box.remove(); };
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && inp.value.trim() && !e.isComposing) { const c = ctxFor(route); c.status = status; api.create(inp.value, c); }
          else if (e.key === 'Escape') done();
        });
        inp.addEventListener('blur', function () { if (!inp.value.trim()) done(); });
        body.appendChild(box);
        inp.focus();
      };
      const col = h('section', { class: 'col s-' + st, 'aria-label': L('s_' + st) },
        h('header', { class: 'col-head' }, h('span', { class: 'gdot s-' + st }), h('span', null, L('s_' + st)), h('span', { class: 'count' }, String(items.length)),
          h('button', { class: 'icon-btn sm col-plus', 'aria-label': L('add'), title: L('add'), onclick: function () { addInline(st); } }, UI.icon('plus', 15))),
        body,
        h('button', { class: 'col-add', type: 'button', onclick: function () { addInline(st); } }, UI.icon('plus', 14), L('add_task')));
      UI.progressive(body, items, function (t) { return card(t, route); }, 'kb|' + location.hash + '|' + V.q + '|' + st);
      if (!items.length) body.appendChild(h('div', { class: 'col-empty' }, L('drop_here')));
      wireDrop(body, st);
      UI.contextMenu(col, function () { return [{ label: L('new_task'), icon: 'plus', act: 'new', onClick: function () { addInline(st); } }, { sep: true }].concat(viewItems()); });
      board.appendChild(col);
    });
    return board;
  }
  function card(t, route) {
    const midParts = [dueChip(t), timeBlockChip(t), prioFlag(t)].filter(Boolean);
    const footL = [route.filter !== 'p' ? projectChip(t) : null, checkChip(t), sourceNoteChip(t)].concat(tagChips(t)).filter(Boolean);
    const footR = [adoChip(t)].filter(Boolean);
    const foot = (footL.length || footR.length) ? h('div', { class: 'card-foot' },
      h('div', { class: 'card-foot-l' }, footL),
      footR.length ? h('div', { class: 'card-foot-r' }, footR) : null) : null;
    const el = h('article', {
      class: 'card task' + (t.status === 'done' ? ' done' : '') + (DN.drawer.id === t.id ? ' sel' : ''), draggable: 'true', tabindex: 0, dataset: { id: t.id }, role: 'button',
      onclick: function () { DN.drawer.open(t.id); },
      onkeydown: function (e) { if (e.target !== el) return; if (e.key === 'Enter') { e.preventDefault(); DN.drawer.open(t.id); } else if (e.key === ' ') { e.preventDefault(); api.toggleDone(t); } },
      ondragstart: function (e) { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; setTimeout(function () { el.classList.add('dragging'); }, 0); },
      ondragend: function () { el.classList.remove('dragging'); document.querySelectorAll('.drop-line').forEach(function (x) { x.remove(); }); document.querySelectorAll('.col-body.over').forEach(function (x) { x.classList.remove('over'); }); }
    },
      h('div', { class: 'card-top' }, statusButton(t), h('span', { class: 'row-title' }, t.title || L('untitled'))),
      midParts.length ? h('div', { class: 'card-meta' }, midParts) : null,
      foot);
    UI.contextMenu(el, function () { return taskMenu(t.id); });
    return el;
  }
  function wireDrop(body, status) {
    const cardsOf = function () { return Array.prototype.slice.call(body.querySelectorAll('.card:not(.dragging)')); };
    const indexAt = function (y) {
      const cs = cardsOf();
      for (let i = 0; i < cs.length; i++) { const r = cs[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; }
      return cs.length;
    };
    body.addEventListener('dragover', function (e) {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      body.classList.add('over');
      const i = indexAt(e.clientY), cs = cardsOf();
      let line = body.querySelector('.drop-line');
      if (!line) line = h('div', { class: 'drop-line' });
      if (i >= cs.length) body.appendChild(line); else body.insertBefore(line, cs[i]);
    });
    body.addEventListener('dragleave', function (e) { if (!body.contains(e.relatedTarget)) { body.classList.remove('over'); const l = body.querySelector('.drop-line'); l && l.remove(); } });
    body.addEventListener('drop', function (e) {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/plain');
      const t = S().get('tasks', id);
      const i = indexAt(e.clientY);
      body.classList.remove('over');
      const l = body.querySelector('.drop-line'); l && l.remove();
      if (!t) return;
      const col = cardsOf().map(function (c) { return S().get('tasks', c.dataset.id); }).filter(Boolean);
      const prev = col[i - 1], next = col[i];
      let order;
      if (!prev && !next) order = Date.now();
      else if (!prev) order = next.order + 1000;
      else if (!next) order = prev.order - 1000;
      else order = (prev.order + next.order) / 2;
      S().update('tasks', t.id, { order: order }, true);
      if (t.status !== status) api.setStatus(t, status); else S().emit({ coll: 'tasks', op: 'update' });
    });
  }
  api.moveTo = function (id, status, index) { /* test hook for programmatic moves */
    const t = S().get('tasks', id); if (!t) return;
    api.setStatus(t, status);
  };

  // ---- main render ---------------------------------------------------------
  api.render = function (main, route) {
    const settings = S().state.settings;
    const mode = settings.tasksView === 'kanban' ? 'kanban' : 'list';
    const all = S().live('tasks');

    const search = h('input', { class: 'input search-in', id: 'task-filter', type: 'search', placeholder: L('filter_ph'), 'aria-label': L('filter_ph'), value: V.q });
    // Typing in the filter repaints only the list below, not the whole app, so it stays instant on long lists.
    search.addEventListener('input', function () { V.q = search.value; paint(); });
    search.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (search.value) { search.value = ''; V.q = ''; paint(); } search.blur(); } });

    const viewToggle = h('div', { class: 'seg', role: 'group', 'aria-label': L('view') },
      ['list', 'kanban'].map(function (m) {
        return h('button', { class: 'seg-btn' + (mode === m ? ' on' : ''), 'aria-pressed': mode === m ? 'true' : 'false', title: L('v_' + m), 'data-view': m, onclick: function () { if (m === 'kanban' && DN.drawer.id) DN.drawer.close(); S().setSettings({ tasksView: m }); } },
          UI.icon(m === 'list' ? 'list' : 'kanban', 15), h('span', { class: 'seg-label' }, L('v_' + m)));
      }));
    const sortSel = mode === 'list' ? h('select', { class: 'select', 'aria-label': L('sort'), onchange: function (e) { setSort(e.target.value); } },
      SORTS.map(function (s) { return h('option', { value: s, selected: V.sort === s }, L('sort') + ': ' + L('sort_' + s)); })) : null;

    const route2 = route;
    const pill = h('span', { class: 'count-pill' });
    const head = h('div', { class: 'view-head' },
      h('div', { class: 'view-title' }, h('h1', null, api.title(route)), pill),
      h('div', { class: 'view-tools' }, search, sortSel, viewToggle, h('button', { class: 'btn primary', id: 'new-task', onclick: function () { api.createBlank(ctxFor(route2)); } }, UI.icon('plus', 15), L('new_task'))));

    main.appendChild(head);
    main.appendChild(quickAdd(ctxFor(route2)));

    let body = null;
    function paint() {
      const list = filtered(route);
      pill.textContent = String(list.filter(function (t) { return t.status !== 'done'; }).length);
      let next;
      if (!list.length) {
        if (V.q.trim()) next = UI.empty('search', L('no_results'), L('no_results_hint'));
        else if (!all.length) next = UI.empty('check', L('empty_tasks_title'), L('empty_tasks_text'));
        else if (route.filter === 'today') next = UI.empty('sun', L('empty_today_title'), L('empty_today_text'));
        else if (route.filter === 'done') next = UI.empty('check', L('empty_done_title'), L('empty_done_text'));
        else next = UI.empty('inbox', L('empty_list_title'), L('empty_list_text'));
      } else next = mode === 'kanban' ? kanbanView(list, route) : listView(list, route);
      if (body && body.parentNode === main) main.replaceChild(next, body); else main.appendChild(next);
      body = next;
    }
    paint();
  };

  // ======================= drawer =============================================
  const D = DN.drawer = { id: null, el: null, host: null };

  D.close = function () {
    if (D.flush) D.flush();
    const closing = D.id, t = closing && S().get('tasks', closing);
    if (closing && D.fresh === closing && t && !(t.title || '').trim() && !(t.body || '').trim() && !t.html) S().purge('tasks', closing);
    D.fresh = null;
    D.id = null; D.flush = null;
    if (D.host) { D.host.classList.remove('open'); U.clear(D.host); }
    document.body.classList.remove('drawer-open');
    DN.app && DN.app.render && DN.app.render();
  };

  D.open = function (id) {
    const task = S().get('tasks', id);
    if (!task || task.deletedAt) return;
    if (D.id === id && D.host.classList.contains('open')) { D.focusTitle(); return; }
    if (D.flush) D.flush();
    if (D.id && D.fresh && D.fresh !== id) { const f = S().get('tasks', D.fresh); if (f && !(f.title || '').trim() && !(f.body || '').trim() && !f.html) S().purge('tasks', D.fresh); D.fresh = null; }
    D.id = id;
    D.build(task);
    D.host.classList.add('open');
    document.body.classList.add('drawer-open');
    DN.app.render();
    D.focusTitle();
  };
  D.focusTitle = function () { const t = D.host.querySelector('.d-title'); t && t.focus(); };

  D.build = function (task) {
    const st = S();
    const host = D.host; U.clear(host);
    const pending = {};
    let timer = null;
    const flush = function () {
      clearTimeout(timer); timer = null;
      if (!Object.keys(pending).length) return;
      const patch = Object.assign({}, pending); Object.keys(pending).forEach(function (k) { delete pending[k]; });
      if (patch.__rte) { delete patch.__rte; Object.assign(patch, DN.rte.fields(rte.value(), 'body')); }
      if (st.get('tasks', task.id)) st.update('tasks', task.id, patch);
    };
    D.flush = flush;
    const queue = function (patch) { Object.assign(pending, patch); clearTimeout(timer); timer = setTimeout(flush, 350); };
    const cur = function () { return st.get('tasks', task.id) || task; };

    // title
    const title = h('textarea', { class: 'd-title', rows: 1, maxlength: 300, 'aria-label': L('title'), placeholder: L('title') }, '');
    title.value = task.title;
    const fit = function () { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
    title.addEventListener('input', function () { fit(); title.classList.toggle('invalid', !title.value.trim()); if (title.value.trim()) queue({ title: title.value.replace(/\n/g, ' ').trim() }); });
    title.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); rte.focus(); } });
    title.addEventListener('blur', function () { if (!title.value.trim()) { delete pending.title; title.value = cur().title; title.classList.remove('invalid'); fit(); } });

    // status (clickable property value -> menu)
    const statusBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-status', 'aria-haspopup': 'menu' });
    const paintStatus = function () {
      const t = cur();
      U.clear(statusBtn);
      statusBtn.appendChild(h('span', { class: 'gdot s-' + t.status }));
      statusBtn.appendChild(h('span', { class: 'grow' }, L('s_' + t.status)));
    };
    statusBtn.addEventListener('click', function () {
      flush();
      const t = cur();
      UI.menu(statusBtn, STATUSES.map(function (s) {
        return { label: L('s_' + s), selected: t.status === s, act: 's-' + s, onClick: function () { api.setStatus(cur(), s); paintStatus(); D.paintTime(); } };
      }), { minWidth: 180 });
    });
    paintStatus();

    // priority (clickable property value -> menu)
    const prioBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-prio', 'aria-haspopup': 'menu' });
    const paintPrio = function () {
      const t = cur(), p = t.priority || 'normal';
      U.clear(prioBtn);
      prioBtn.className = 'prop-btn' + (p === 'normal' ? ' empty-val' : '');
      prioBtn.appendChild(h('span', { class: 'prio p-' + p, style: p === 'normal' ? { display: 'inline-flex' } : null }, UI.icon('flag', 13)));
      prioBtn.appendChild(h('span', { class: 'grow' }, L('p_' + p)));
    };
    prioBtn.addEventListener('click', function () {
      flush();
      const t = cur();
      UI.menu(prioBtn, PRIOS.map(function (p) {
        return { label: L('p_' + p), selected: t.priority === p, act: 'p-' + p, onClick: function () { st.update('tasks', task.id, { priority: p }); paintPrio(); } };
      }), { minWidth: 180 });
    });
    paintPrio();

    // due (clickable property value -> compact inline date/time picker)
    const dueBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-due', 'aria-expanded': 'false' });
    const dueIn = h('input', { class: 'input', type: 'date', 'aria-label': L('due'), value: task.due || '' });
    const timeIn = h('input', { class: 'input time', type: 'time', 'aria-label': L('due_time'), value: task.dueTime || '', disabled: !task.due });
    const paintDue = function () {
      const t = cur(), ds = U.dueState(t);
      U.clear(dueBtn);
      dueBtn.className = 'prop-btn' + (!t.due ? ' empty-val' : ds === 'overdue' ? ' overdue' : '');
      dueBtn.appendChild(UI.icon(ds === 'overdue' ? 'alert' : 'calendar', 14));
      dueBtn.appendChild(h('span', { class: 'grow' }, t.due ? U.fmtDue(t, st.state.settings.lang) : L('no_due')));
      dueIn.value = t.due || '';
      timeIn.value = t.dueTime || '';
      timeIn.disabled = !t.due;
    };
    const setDue = function (d) {
      dueIn.value = d; timeIn.disabled = !d; if (!d) timeIn.value = ''; flush();
      const t = cur(), patch = { due: d, dueTime: d ? timeIn.value : '', snoozeUntil: null, remindedAt: null };
      const key = t.repeat && d ? DN.recur.presetKey(t.repeat, t.due) : 'none';
      if (key === 'week' || key === 'month' || key === 'year') patch.repeat = DN.recur.presets(d, st.state.settings.lang).filter(function (p) { return p.key === key; })[0].rule;
      if (patch.repeat) patch.repeat = DN.recur.norm(patch.repeat, d);
      st.update('tasks', task.id, patch);
      paintDue();
      if (D.paintRepeat) D.paintRepeat();
    };
    dueIn.addEventListener('change', function () { setDue(dueIn.value); });
    timeIn.addEventListener('change', function () { flush(); st.update('tasks', task.id, { dueTime: timeIn.value, snoozeUntil: null, remindedAt: null }); paintDue(); if (D.paintRepeat) D.paintRepeat(); });
    const quick = function (label, fn) { return h('button', { class: 'chip-btn', type: 'button', onclick: function () { setDue(fn()); } }, label); };
    const duePop = h('div', { class: 'prop-due-pop', hidden: true },
      h('div', { class: 'row-inline' }, dueIn, timeIn),
      h('div', { class: 'chips' }, quick(L('d_today'), function () { return U.todayStr(); }), quick(L('d_tomorrow'), function () { return U.addDays(U.todayStr(), 1); }),
        quick(L('d_nextweek'), function () { return U.addDays(U.todayStr(), 7); }), quick(L('d_clear'), function () { return ''; })));
    dueBtn.addEventListener('click', function () {
      const open = duePop.hidden;
      duePop.hidden = !open;
      dueBtn.setAttribute('aria-expanded', String(open));
      if (open) dueIn.focus();
    });
    paintDue();

    // repeat + reminder
    const R = DN.recur, lang = st.state.settings.lang;
    const today = function () { return U.todayStr(); };
    const remTime = function () { return (st.state.settings.remind || {}).time || '09:00'; };
    const selBtn = function (id, onclick) { return h('button', { class: 'prop-btn', type: 'button', id: id, 'aria-haspopup': 'menu', onclick: onclick }); };
    const fillBtn = function (btn, icon, label, isEmpty) {
      U.clear(btn);
      btn.classList.toggle('empty-val', !!isEmpty);
      btn.appendChild(UI.icon(icon, 14));
      btn.appendChild(h('span', { class: 'grow' }, label));
    };
    const repHint = h('div', { class: 'prop-sub', id: 'd-repeat-hint' }), remHint = h('div', { class: 'prop-sub', id: 'd-remind-hint' });
    // "Her hafta · Cuma" -> label "Her hafta", note "Cuma"; "Hafta içi her gün (Pzt–Cum)" -> "Hafta içi her gün", "Pzt–Cum".
    const split = function (s) { const m = /^(.*?)(?: · | \()(.*?)\)?$/.exec(s); return m ? [m[1], m[2]] : [s, null]; };
    const repLabel = function (t) {
      const key = R.presetKey(t.repeat, t.due);
      if (key === 'none') return L('rep_none');
      const p = R.presets(t.due || today(), lang).filter(function (x) { return x.key === key; })[0];
      return p ? p.label.replace(/ \(.*\)$/, '') : R.summary(t.repeat, lang, t.due);
    };
    const paintRep = function () {
      const t = cur();
      fillBtn(repBtn, 'repeat', repLabel(t), !t.repeat);
      const n = t.repeat ? R.next(t.repeat, t.due || today(), today()) : '';
      repHint.textContent = !t.repeat ? '' : n ? L('rep_next', { d: R.fmtDay(n, lang, today()) }) : L('rep_last');
      repHint.hidden = !repHint.textContent;
    };
    const setRepeat = function (rule) {
      flush();
      const t = cur(), patch = {};
      let due = t.due;
      // A repeat on an undated task starts on its first date from today ("Hafta içi" picked on a Saturday: Monday).
      if (rule && !due) { due = R.firstOnOrAfter(R.norm(rule, today()), today()); patch.due = due; dueIn.value = due; timeIn.disabled = false; }
      patch.repeat = rule ? R.norm(rule, due) : null;
      st.update('tasks', task.id, patch);
      paintDue(); paintRep(); paintRem();
    };
    const repBtn = selBtn('d-repeat', function () {
      flush();
      const t = cur(), key = R.presetKey(t.repeat, t.due);
      const items = [{ label: L('rep_none'), selected: key === 'none', onClick: function () { setRepeat(null); } }];
      R.presets(t.due || today(), lang).forEach(function (p) {
        const parts = split(p.label);
        items.push({ label: parts[0], note: parts[1], selected: key === p.key, onClick: function () { setRepeat(p.rule); } });
      });
      items.push({ sep: true }, { label: L('rep_custom'), note: L('rep_custom_sub'), selected: key === 'custom', onClick: function () { api.repeatDialog(cur(), setRepeat, repBtn); } });
      UI.menu(repBtn, items, { minWidth: 260 });
    });

    const REM = [0, 10, 30, 60, 1440];
    const remName = DN.remind.label;
    // "14:30" on the task's own day, "Bugün 15:00" on another
    const remWhen = function (ms, due, always) { const s = R.stamp(ms), d = s.slice(0, 10); return (always || d !== due ? R.fmtDay(d, lang, today()) + ' ' : '') + s.slice(11); };
    const paintRem = function () {
      const t = cur(), v = t.remind, ms = R.remindAt(t, remTime()), abs = typeof v === 'string';
      const none = v === null || v === undefined;
      const label = none ? L('rem_none') : abs ? remWhen(ms, '', true) : remName(v) + (v === 0 ? ' (' + (t.dueTime || remTime()) + ')' : '');
      fillBtn(remBtn, 'bell', label, none);
      const passive = !t.due && !abs;
      remBtn.classList.toggle('passive', passive);
      remHint.textContent = passive && !none ? L('rem_need_date') : ms === null ? '' : L('rem_at', { d: remWhen(ms, '', true) });
      remHint.hidden = !remHint.textContent;
    };
    const setRemind = function (v) { flush(); st.update('tasks', task.id, { remind: v, snoozeUntil: null, remindedAt: null }); paintRem(); };
    const remBtn = selBtn('d-remind', function () {
      flush();
      const t = cur(), v = t.remind, dated = !!t.due;
      const opts = typeof v === 'number' && REM.indexOf(v) < 0 ? REM.concat([v]).sort(function (a, b) { return a - b; }) : REM;
      const items = [{ label: L('rem_none'), selected: v === null || v === undefined, onClick: function () { setRemind(null); } }];
      opts.forEach(function (m) {
        items.push({ label: remName(m), note: dated ? remWhen(R.remindAt({ due: t.due, dueTime: t.dueTime, remind: m }, remTime()), t.due) : null, selected: v === m, disabled: !dated, onClick: function () { setRemind(m); } });
      });
      items.push({ sep: true }, { label: L('rem_custom'), selected: typeof v === 'string', onClick: function () {
        const at = R.remindAt(cur(), remTime());
        UI.prompt({ title: L('rem_custom_title'), type: 'datetime-local', value: at ? R.stamp(at) : today() + 'T' + remTime() }).then(function (val) {
          if (val && R.normRemind(val)) setRemind(val);
        });
      } });
      UI.menu(remBtn, items, { minWidth: 260 });
    });
    paintRep(); paintRem();
    D.paintRepeat = function () { paintStatus(); paintPrio(); paintDue(); paintRep(); paintRem(); paintProj(); };

    // project (clickable property value -> menu)
    const projBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-project', 'aria-haspopup': 'menu' });
    const paintProj = function () {
      const t = cur(), p = t.projectId && st.get('projects', t.projectId);
      const alive = p && !p.deletedAt ? p : null;
      U.clear(projBtn);
      projBtn.classList.toggle('empty-val', !alive);
      if (alive) projBtn.appendChild(h('i', { class: 'psq c-' + alive.color }));
      else projBtn.appendChild(UI.icon('folder', 14));
      projBtn.appendChild(h('span', { class: 'grow' }, alive ? alive.name : L('no_project')));
    };
    projBtn.addEventListener('click', function () {
      flush();
      const t = cur();
      const items = [{ label: L('no_project'), selected: !t.projectId, onClick: function () { st.update('tasks', task.id, { projectId: null }); paintProj(); } }]
        .concat(st.live('projects').map(function (p) {
          return { label: p.name, selected: t.projectId === p.id, onClick: function () { st.update('tasks', task.id, { projectId: p.id }); paintProj(); } };
        }));
      UI.menu(projBtn, items, { minWidth: 200 });
    });
    paintProj();

    // tags
    const tagBox = h('div', { class: 'tagbox' });
    const tagIn = h('input', { class: 'tag-input', type: 'text', maxlength: 40, placeholder: L('add_tag'), 'aria-label': L('add_tag'), list: 'tag-suggest' });
    const paintTags = function () {
      U.clear(tagBox);
      cur().tags.forEach(function (g) {
        tagBox.appendChild(h('span', { class: 'chip tag rem' }, '#' + g, h('button', { class: 'chip-x', 'aria-label': L('remove') + ' ' + g, onclick: function () { flush(); st.update('tasks', task.id, { tags: cur().tags.filter(function (x) { return x !== g; }) }, true); paintTags(); st.emit({ coll: 'tasks', op: 'update' }); } }, UI.icon('x', 11))));
      });
      tagBox.appendChild(tagIn);
    };
    const addTag = function () {
      const v = tagIn.value.replace(/^#+/, '').replace(/[,\s]+/g, '-').replace(/^-+|-+$/g, '').trim();
      tagIn.value = '';
      if (!v) return;
      flush();
      const tags = cur().tags;
      if (!tags.some(function (x) { return x.toLowerCase() === v.toLowerCase(); })) { st.update('tasks', task.id, { tags: tags.concat([v]) }, true); st.emit({ coll: 'tasks', op: 'update' }); }
      paintTags(); tagIn.focus();
    };
    tagIn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); }
      else if (e.key === 'Backspace' && !tagIn.value && cur().tags.length) { const t2 = cur().tags.slice(0, -1); st.update('tasks', task.id, { tags: t2 }, true); st.emit({ coll: 'tasks', op: 'update' }); paintTags(); tagIn.focus(); }
    });
    tagIn.addEventListener('blur', function () { if (tagIn.value.trim()) addTag(); });
    paintTags();
    const datalist = h('datalist', { id: 'tag-suggest' }, st.allTags().map(function (x) { return h('option', { value: x.tag }); }));

    // description
    const rte = DN.rte.create({
      html: DN.rte.htmlFor(task, 'body'), tools: 'basic', placeholder: L('desc_ph'), label: L('description'), minHeight: '140px',
      onInput: function () { queue({ __rte: true }); }
    });

    // timing
    const timeBox = h('div', { class: 'time-box' });
    const toLocal = function (ts) { if (!ts) return ''; const d = new Date(ts); return U.dateStr(d) + 'T' + d.toTimeString().slice(0, 5); };
    const paintTime = function () {
      const t = cur(), lang2 = st.state.settings.lang;
      const input = function (id, key, label, disabled) {
        const el = h('input', { class: 'input', type: 'datetime-local', id: id, value: toLocal(t[key]), disabled: disabled });
        el.addEventListener('change', function () { flush(); const patch = {}; patch[key] = el.value ? new Date(el.value).getTime() : null; st.setTimes(task.id, patch); paintTime(); });
        return h('label', { class: 'time-in' }, h('span', { class: 'muted small' }, label), el);
      };
      const spent = h('b', { id: 'd-spent' }, U.fmtDur(st.spent(t), lang2));
      U.clear(timeBox);
      timeBox.appendChild(h('div', { class: 'time-grid' }, input('d-start', 'startedAt', L('started'), false), input('d-end', 'completedAt', L('ended'), t.status !== 'done')));
      timeBox.appendChild(h('div', { class: 'row-inline time-sum' }, h('span', null, L('time_spent') + ': ', spent),
        t.runningSince ? h('span', { class: 'chip running' }, L('timer_running')) : null,
        t.status === 'doing' ? h('button', { class: 'btn sm', id: 'd-timer', onclick: function () { flush(); st.toggleTimer(task.id); paintTime(); } }, L(t.runningSince ? 'timer_pause' : 'timer_resume')) : null,
        !t.startedAt && t.status === 'todo' ? h('span', { class: 'muted small' }, L('timer_hint')) : null));
      const tc = st.state.settings.time || {};
      const rules = t.runningSince ? [tc.workOnly ? L('timer_work', { from: tc.from, to: tc.to }) : null, tc.appOnly ? L('timer_app') : null].filter(Boolean) : [];
      if (rules.length) timeBox.appendChild(h('p', { class: 'muted small', id: 'd-timer-rules' }, rules.join(' ')));
    };
    paintTime();
    const tick = setInterval(function () {
      if (!timeBox.isConnected) { clearInterval(tick); return; }
      const el = timeBox.querySelector('#d-spent');
      if (el && cur().runningSince) el.textContent = U.fmtDur(st.spent(cur()), st.state.settings.lang);
    }, 15000);
    D.paintTime = function () { if (!timeBox.contains(document.activeElement)) paintTime(); };

    // timeBlock & duration (Daily Desk planning)
    const tbIn = h('input', { class: 'input time', id: 'd-timeblock', type: 'time', value: task.timeBlock || '', 'aria-label': L('today_time_block') });
    const durSel = h('select', { class: 'select', id: 'd-duration', 'aria-label': L('today_duration') },
      [15, 30, 45, 60, 90, 120].map(function (m) {
        return h('option', { value: String(m), selected: (task.durationMin || 30) === m }, L('today_dur_min', { n: m }));
      }));
    tbIn.addEventListener('change', function () {
      flush();
      const patch = { timeBlock: tbIn.value || '' };
      if (patch.timeBlock && !cur().due) patch.due = U.todayStr();
      st.update('tasks', task.id, patch);
      paintDue();
    });
    durSel.addEventListener('change', function () {
      flush();
      st.update('tasks', task.id, { durationMin: parseInt(durSel.value, 10) || 30 });
    });

    const prop = function (label, node, id) {
      const lbl = h('span', { class: 'prop-k', id: id || null }, label);
      return h('div', { class: 'prop-row' }, lbl, h('div', { class: 'prop-v' }, node));
    };

    // source note link (Module 1)
    const srcNote = task.sourceNoteId && st.get('notes', task.sourceNoteId);
    const srcRow = (srcNote && !srcNote.deletedAt) ? prop(L('note_source_lbl'),
      h('button', {
        class: 'prop-btn', type: 'button', id: 'd-source-note',
        onclick: function () { flush(); D.close(); location.hash = '#/notes/all'; DN.notes && DN.notes.select(srcNote.id); }
      }, UI.icon('backlink', 14), h('span', { class: 'grow' }, srcNote.title || L('untitled')))) : null;

    // local file cards (Module 4)
    const dFiles = h('div', { class: 'd-files-sec' });
    const paintFiles = function () {
      U.clear(dFiles);
      dFiles.appendChild(UI.fileCards(cur().files, function (files) {
        flush();
        st.update('tasks', task.id, { files: files });
        paintFiles();
      }));
    };
    paintFiles();

    // ado
    const cfg = st.state.settings.ado;
    repBtn.setAttribute('aria-describedby', repHint.id); repBtn.setAttribute('aria-labelledby', 'd-repeat-label ' + repBtn.id);
    remBtn.setAttribute('aria-describedby', remHint.id); remBtn.setAttribute('aria-labelledby', 'd-remind-label ' + remBtn.id);
    const adoRow = task.adoId ? prop('Azure DevOps',
      h('div', { class: 'row-inline' }, h('span', { class: 'chip ado' }, '#' + task.adoId + (task.adoState ? ' · ' + task.adoState : '')),
        cfg.org ? h('button', { class: 'btn sm', onclick: function () { try { DN.openExternal(DN.ado.itemUrl(cfg, task.adoId, task.adoProject)); } catch (e) { UI.toast(L('err_generic'), { error: true }); } } }, UI.icon('external', 14), L('open_in_ado')) : null)) : null;

    const panel = h('aside', { class: 'drawer', role: 'complementary', 'aria-label': L('task_details') },
      h('div', { class: 'drawer-head' },
        h('span', { class: 'muted' }, L('task_details')),
        h('div', { class: 'grow' }),
        h('button', { class: 'icon-btn', 'aria-label': L('to_sticky'), title: L('to_sticky'), id: 'd-sticky', onclick: function () { flush(); DN.stickies.fromTask(cur()); } }, UI.icon('sticky', 16)),
        h('button', { class: 'icon-btn', 'aria-label': L('delete'), title: L('delete'), id: 'd-delete', onclick: function () { flush(); api.remove(cur()); } }, UI.icon('trash', 16)),
        h('button', { class: 'icon-btn', 'aria-label': L('close'), title: L('close') + ' (Esc)', id: 'd-close', onclick: function () { D.close(); } }, UI.icon('x', 17))),
      h('div', { class: 'drawer-body' },
        title,
        h('div', { class: 'prop-list' },
          prop(L('status'), statusBtn),
          prop(L('priority'), prioBtn),
          prop(L('due'), [dueBtn, duePop]),
          prop(L('today_time_block'), h('div', { class: 'row-inline' }, tbIn, durSel)),
          prop(L('repeat'), [repBtn, repHint], 'd-repeat-label'),
          prop(L('remind'), [remBtn, remHint], 'd-remind-label'),
          prop(L('project'), projBtn),
          prop(L('tags'), [tagBox, datalist]),
          srcRow,
          adoRow),
        h('div', { class: 'd-desc-sec' }, h('span', { class: 'd-sec-lbl' }, L('description')), rte.el),
        dFiles,
        h('div', { class: 'field' }, h('label', null, L('timing')), timeBox)),
      h('div', { class: 'drawer-foot' }, L('created') + ': ' + U.fmtDateTime(task.createdAt, st.state.settings.lang) + ' · ' + L('autosave_note')));
    host.appendChild(panel);
    setTimeout(fit, 0);
  };

  /** Called by the app on store changes so the drawer reflects external edits or deletion. */
  D.sync = function () {
    if (!D.id) return;
    const t = S().get('tasks', D.id);
    if (!t || t.deletedAt) { D.close(); return; }
    if (D.paintTime) D.paintTime();
    if (D.paintRepeat && !document.querySelector('.menu')) D.paintRepeat();
  };

  DN.views = DN.views || {};
  DN.views.tasks = api;
})(typeof window !== 'undefined' ? window : globalThis);
