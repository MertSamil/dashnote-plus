/* Tasks: create, complete, skip, duplicate and remove (DN.tasks.*). */
import { DN } from '../dn.js';
import { U, UI, S, L, api } from './shared.js';

// ---- actions -------------------------------------------------------------
// The fields a quick-add line becomes; the live preview uses it too, so it shows exactly what Enter adds.
export function quickFields(q, ctx) {
  return {
    title: q.title.slice(0, 300), body: '', projectId: q.projectId || ctx.projectId || null, status: ctx.status || 'todo',
    priority: q.priority || 'normal', due: q.due || ctx.due || '', dueTime: q.dueTime || '', tags: q.tags.concat(ctx.tag && q.tags.indexOf(ctx.tag) < 0 ? [ctx.tag] : []),
    repeat: q.repeat || null, remind: q.dueTime ? defaultRemind() : null,
    sourceNoteId: ctx.sourceNoteId || null,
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
  const task = S().add('tasks', { title: '', body: '', projectId: ctx.projectId || null, status: ctx.status || 'todo', priority: 'normal', due: ctx.due || '', dueTime: '', tags: ctx.tag ? [ctx.tag] : [], sourceNoteId: ctx.sourceNoteId || null });
  DN.drawer.fresh = task.id;
  DN.drawer.open(task.id);
  return task;
};
api.setStatus = function (task, status) {
  if (!task || task.status === status) return;
  if (status === 'done' && finishOccurrence(task)) return;
  S().update('tasks', task.id, { status: status });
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
