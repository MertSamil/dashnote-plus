/* Today: overdue triage, today's tasks and the day's scratchpad, in one calm column of flat sections. */
import { DN } from './dn.js';

const U = DN.util, h = U.h, UI = DN.ui;
const S = function () { return DN.store; };
const L = function () { return DN.t.apply(null, arguments); };

const PRIO_RANK = { urgent: 3, high: 2, normal: 1, low: 0 };

const api = DN.today = {};
api.title = function () { return L('today_title'); };

function findDailyNote(today) {
  return S().live('notes').find(function (n) { return n.dailyDate === today; }) || null;
}

function ensureDailyNote(today, body) {
  let n = findDailyNote(today);
  if (!n) {
    const lang = S().state.settings.lang;
    n = S().add('notes', {
      title: L('today_scratch_hdr') + ' · ' + DN.recur.fmtDay(today, lang, today),
      body: body || '',
      dailyDate: today,
      folderId: null,
      pinned: false
    }, true);
  }
  return n;
}

function openQuickCapture() {
  if (globalThis.dashAPI && globalThis.dashAPI.openCapture) globalThis.dashAPI.openCapture();
  else if (DN.overlay && DN.overlay.openCaptureModal) DN.overlay.openCaptureModal();
}

// A flat section: a quiet label row (title, count, actions) over its content; no boxed cards.
function section(label, count, tools, body, extraClass) {
  return h('section', { class: 'today-sec' + (extraClass ? ' ' + extraClass : ''), 'aria-label': label },
    h('div', { class: 'today-sec-head' },
      h('h2', { class: 'today-sec-t' }, label, count != null ? h('span', { class: 'count' }, String(count)) : null),
      tools ? h('div', { class: 'today-sec-tools' }, tools) : null),
    body);
}

// Up/Down move between rows of a Today list, like the task list.
function rowKeys(e) {
  const row = e.currentTarget;
  if (e.target !== row && !e.target.classList.contains('today-task-main') && !e.target.classList.contains('ritual-title')) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const rows = Array.prototype.slice.call(document.querySelectorAll('.today-col .ritual-row, .today-col .today-task-row'));
  const next = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
  if (next) { const f = next.querySelector('.today-task-main, .ritual-title'); if (f) f.focus(); }
}

function ritualCard(st, overdue, today, tomorrow, lang) {
  const moveAll = h('button', {
    class: 'btn sm ghost', type: 'button', id: 'ritual-move-all',
    onclick: function () {
      st.untracked(function () { overdue.forEach(function (t) { st.update('tasks', t.id, { due: today }, true); }); });
      st.emit({ coll: 'tasks', op: 'update' });
    }
  }, L('today_move_all'));
  const list = h('div', { class: 'today-list' }, overdue.map(function (t) {
    return h('div', { class: 'ritual-row', dataset: { id: t.id }, onkeydown: rowKeys },
      h('button', { class: 'ritual-title', type: 'button', onclick: function () { DN.drawer.open(t.id); } },
        h('span', { class: 'today-task-title' }, t.title || L('untitled')),
        h('span', { class: 'ritual-due late' }, U.fmtDue(t, lang))),
      h('div', { class: 'ritual-acts' },
        h('button', { class: 'btn sm', type: 'button', dataset: { act: 'today' }, onclick: function () { st.update('tasks', t.id, { due: today }); } }, L('today_move_today')),
        h('button', { class: 'btn sm ghost', type: 'button', dataset: { act: 'tomorrow' }, onclick: function () { st.update('tasks', t.id, { due: tomorrow }); } }, L('today_move_tomorrow')),
        h('button', { class: 'icon-btn sm', type: 'button', title: L('today_clear_due'), 'aria-label': L('today_clear_due'), onclick: function () { st.update('tasks', t.id, { due: '', dueTime: '' }); } }, UI.icon('x', 13))));
  }));
  return section(L('today_ritual_title'), overdue.length, moveAll, list, 'ritual-sec');
}

function focusCard(st, todayTasks, today) {
  const input = h('input', { class: 'today-add-in', id: 'today-quick-add', type: 'text', maxlength: 300, placeholder: L('today_add_ph'), 'aria-label': L('today_add_ph') });
  const submit = function () {
    const v = input.value.trim();
    if (v && DN.tasks.create(v, { due: today })) { input.value = ''; setTimeout(function () { const i = document.getElementById('today-quick-add'); if (i) i.focus(); }, 0); }
  };
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { input.value = ''; input.blur(); }
  });
  const rows = todayTasks.map(function (t) {
    const src = t.sourceNoteId && st.get('notes', t.sourceNoteId);
    return h('div', { class: 'today-task-row', dataset: { id: t.id }, onkeydown: rowKeys },
      h('button', {
        class: 'check s-' + t.status, type: 'button', role: 'checkbox', 'aria-checked': 'false', 'aria-label': L('mark_done'),
        onclick: function (e) { e.stopPropagation(); DN.tasks.toggleDone(t); }
      }),
      h('button', { class: 'today-task-main', type: 'button', onclick: function () { DN.drawer.open(t.id); } },
        h('span', { class: 'today-task-title' }, t.title || L('untitled')),
        src && !src.deletedAt ? h('span', { class: 'today-task-src' }, UI.icon('note', 12), src.title || L('untitled')) : null),
      t.dueTime ? h('span', { class: 'today-task-time' + (U.dueState(t) === 'overdue' ? ' late' : '') }, t.dueTime) : null);
  });
  const add = h('label', { class: 'today-add' }, UI.icon('plus', 15), input);
  return section(L('today_focus_hdr'), todayTasks.length, null,
    h('div', { class: 'today-list' }, rows,
      todayTasks.length ? null : h('p', { class: 'today-empty' }, L('empty_today_title') + ' · ' + L('empty_today_text')),
      add));
}

// The scratchpad is the day's note: typing here edits it, and the note appears under Notes like any other.
function scratchCard(st, today) {
  const dailyNote = findDailyNote(today);
  const pad = h('textarea', { class: 'scratchpad-ta', id: 'today-scratchpad', rows: 4, placeholder: L('today_scratch_ph'), 'aria-label': L('today_scratch_hdr') });
  pad.value = dailyNote ? (dailyNote.body || '') : '';
  let timer = null;
  const flush = function () {
    clearTimeout(timer); timer = null;
    const val = pad.value, existing = findDailyNote(today);
    if (!existing) { if (val.trim()) ensureDailyNote(today, val); return; }
    if (existing.body !== val) st.update('notes', existing.id, { body: val, html: DN.rte.fromMarkdown(val), hv: DN.rte.hash(val) }, true);
  };
  // Grows with its text instead of scrolling inside a small box.
  const fit = function () { pad.style.height = 'auto'; pad.style.height = pad.scrollHeight + 2 + 'px'; };
  pad.addEventListener('input', function () { fit(); clearTimeout(timer); timer = setTimeout(flush, 350); });
  requestAnimationFrame(fit);
  pad.addEventListener('blur', flush);

  const lineToTask = function () {
    flush();
    const a = pad.selectionStart || 0, b = pad.selectionEnd || 0;
    let picked = b > a ? pad.value.slice(a, b).trim() : '';
    if (!picked) { const lines = pad.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean); picked = lines[lines.length - 1] || ''; }
    if (!picked) return;
    const note = ensureDailyNote(today, pad.value);
    DN.tasks.create(picked.replace(/^[-*+]\s+\[[ xX]\]\s+/, '').replace(/^[-*+]\s+/, ''), { due: today, sourceNoteId: note.id });
  };
  const openNote = function () {
    flush();
    const note = ensureDailyNote(today, pad.value);
    location.hash = '#/notes/all';
    DN.notes.select(note.id);
  };
  return section(L('today_scratch_hdr'), null,
    [h('button', { class: 'btn sm ghost', type: 'button', id: 'today-scratch-task', title: L('today_line_to_task_tip'), onclick: lineToTask }, UI.icon('plus', 13), L('today_line_to_task')),
      h('button', { class: 'btn sm ghost', type: 'button', id: 'today-scratch-open', onclick: openNote }, L('today_open_notes'))],
    h('div', { class: 'scratchpad' }, pad), 'scratch-sec');
}

api.render = function (main) {
  const st = S(), today = U.todayStr(), tomorrow = U.addDays(today, 1), lang = st.state.settings.lang;
  const open = st.live('tasks').filter(function (t) {
    if (t.status === 'done') return false;
    const p = t.projectId && st.get('projects', t.projectId);
    return !t.projectId || (p && !p.deletedAt);
  });
  // Triage covers earlier days only; a task due earlier today stays in today's list, its time shown in red.
  const overdue = open.filter(function (t) { return t.due && t.due < today; })
    .sort(function (a, b) { return String(a.due).localeCompare(String(b.due)) || (PRIO_RANK[b.priority] - PRIO_RANK[a.priority]); });
  // Timed tasks first, in time order; then by priority.
  const todayTasks = open.filter(function (t) { return t.due === today; })
    .sort(function (a, b) {
      if (a.dueTime !== b.dueTime) { if (!a.dueTime) return 1; if (!b.dueTime) return -1; return a.dueTime.localeCompare(b.dueTime); }
      return (PRIO_RANK[b.priority] - PRIO_RANK[a.priority]) || (b.order - a.order);
    });

  const dayLabel = new Date().toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  main.appendChild(h('div', { class: 'view-head' },
    h('div', { class: 'view-title' }, h('h1', null, L('today_title')), h('span', { class: 'today-date muted' }, dayLabel)),
    h('div', { class: 'view-tools' },
      h('button', { class: 'btn sm ghost', id: 'today-open-capture', type: 'button', title: L('cap_title') + ' (Alt+Space)', onclick: openQuickCapture }, UI.icon('zap', 14), L('cap_title')))));

  main.appendChild(h('div', { class: 'today-col' },
    overdue.length ? ritualCard(st, overdue, today, tomorrow, lang) : null,
    focusCard(st, todayTasks, today),
    scratchCard(st, today)));
};

DN.views = DN.views || {};
DN.views.today = api;
