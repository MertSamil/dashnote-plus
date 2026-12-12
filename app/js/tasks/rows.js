/* Tasks: the small pieces of a task row or card (chips, status button) and the quick-add bar. */
import { DN } from '../dn.js';
import { U, h, UI, S, L, api } from './shared.js';
import { quickFields } from './actions.js';
import { taskMenu } from './menus.js';

// ---- pieces --------------------------------------------------------------
export function dueChip(t) {
  if (t.occurrence && t.completedAt) return occNote(t);
  if (!t.due) return null;
  const ds = U.dueState(t), lang = S().state.settings.lang;
  return h('span', { class: 'chip due ' + (ds || ''), title: L('due') + ': ' + U.fmtDue(t, lang, true) + (ds === 'overdue' ? ' · ' + L('s_overdue') : '') },
    UI.icon(ds === 'overdue' ? 'alert' : 'calendar', 12), U.fmtDue(t, lang), ds === 'overdue' ? h('span', { class: 'sr-only' }, ' · ' + L('s_overdue')) : null,
    t.repeat ? h('span', { class: 'chip-ico', role: 'img', 'aria-label': L('has_repeat'), title: DN.recur.summary(t.repeat, lang, t.due) }, UI.icon('repeat', 12)) : null,
    t.remind !== null && t.remind !== undefined ? h('span', { class: 'chip-ico', role: 'img', 'aria-label': L('has_remind'), title: L('has_remind') }, UI.icon('bell', 12)) : null);
}
// A done copy of a repeating task: "Bugün · 11 Ara için" (when it was finished, and which date it was for).
export function occNote(t) {
  const lang = S().state.settings.lang;
  return h('span', { class: 'occ-note' }, U.fmtDue({ due: U.dateStr(new Date(t.completedAt)) }, lang) + ' · ' + L('rep_for', { d: DN.recur.fmtShort(t.occurrence, lang) }));
}
export function statusMeta(t) {
  if (t.status !== 'doing') return null;
  return h('span', { class: 'meta-status s-' + t.status }, h('span', { class: 'gdot s-' + t.status }), L('s_' + t.status));
}
export function prioFlag(t, any) {
  if (!t.priority || (!any && t.priority !== 'high' && t.priority !== 'urgent')) return null;
  return h('span', { class: 'prio p-' + t.priority, title: L('priority') }, UI.icon('flag', 12), h('span', { class: 'prio-t' }, L('p_' + t.priority)));
}
export function projectChip(t) {
  const p = t.projectId && S().get('projects', t.projectId);
  if (!p || p.deletedAt) return null;
  return h('span', { class: 'chip proj c-' + p.color }, h('i', { class: 'psq c-' + p.color }), p.name);
}
export function tagChips(t) { return (t.tags || []).slice(0, 3).map(function (g) { return h('span', { class: 'chip tag' }, '#' + g); }); }
// "2/5" from the description's checklist, so progress shows without opening the task.
export function checkChip(t) {
  const c = U.checklist(t.body);
  if (!c) return null;
  return h('span', { class: 'chip checks' + (c.done === c.total ? ' all' : ''), title: L('checklist_progress', { done: c.done, total: c.total }) }, UI.icon('done', 12), c.done + '/' + c.total);
}
export function sourceNoteChip(t) {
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

export function statusButton(t) {
  return h('button', {
    class: 'check s-' + t.status, role: 'checkbox', 'aria-checked': t.status === 'done' ? 'true' : 'false', 'aria-label': t.status === 'done' ? L('mark_open') : L('mark_done'),
    title: t.status === 'done' ? L('mark_open') : L('mark_done'),
    onclick: function (e) { e.stopPropagation(); api.toggleDone(t); }
  }, t.status === 'done' ? UI.icon('check', 12) : null);
}

export function taskRow(t, showProject) {
  const meta = metaRow([dueChip(t), statusMeta(t), prioFlag(t), showProject ? projectChip(t) : null, checkChip(t), sourceNoteChip(t)].concat(tagChips(t)));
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
export function metaRow(parts) {
  parts = parts.filter(Boolean);
  return parts.length ? h('div', { class: 'row-meta' }, parts) : null;
}

export function quickAdd(ctx) {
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
