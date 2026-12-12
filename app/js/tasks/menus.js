/* Tasks: right-click menus for a task and for the task area. */
import { DN } from '../dn.js';
import { U, UI, S, L, PRIOS, STATUSES, SORTS, V, api } from './shared.js';
import { ctxFor } from './filter.js';

// ---- right-click menus ---------------------------------------------------
export function taskMenu(id, isOpen) {
  const cur = function () { return S().get('tasks', id); };
  const t = cur();
  if (!t || t.deletedAt) return null;
  const set = function (patch) { return function () { S().update('tasks', id, patch); }; };
  const due = function (label, value) { return { label: L(label), checked: !!value && t.due === value, onClick: set(value ? { due: value } : { due: '', dueTime: '' }) }; };
  const today = U.todayStr(), lang = S().state.settings.lang;
  const rep = t.repeat && t.status !== 'done', skipTo = rep ? DN.recur.next(t.repeat, t.due || today, today, true) : '';
  const items = [
    isOpen ? null : { label: L('open'), icon: 'edit', act: 'open', onClick: function () { DN.drawer.open(id); } },
    { label: L(t.status === 'done' ? 'mark_open' : 'mark_done'), icon: 'check', act: 'done', onClick: function () { api.toggleDone(cur()); } },
    skipTo ? { label: L('rep_skip'), icon: 'skip', act: 'skip', note: L('rep_skip_to', { d: lang === 'tr' ? DN.recur.trDateTo(skipTo) : DN.recur.fmtShort(skipTo, lang) }), onClick: function () { api.skip(cur()); } } : null,
    rep ? { label: L('rep_remove'), icon: 'x', act: 'norepeat', onClick: set({ repeat: null }) } : null,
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
    { sep: true },
    { label: L('delete'), icon: 'trash', danger: true, act: 'del', onClick: function () { api.remove(cur()); } }
  ];
  return items.filter(Boolean);
}
api.menu = taskMenu;
export function viewItems() {
  const mode = S().state.settings.tasksView === 'kanban' ? 'kanban' : 'list';
  const items = ['list', 'kanban'].map(function (m) { return { label: L('v_' + m), checked: mode === m, act: 'v-' + m, onClick: function () { S().setSettings({ tasksView: m }); } }; });
  if (mode === 'list') items.push({ label: L('sort'), icon: 'list', act: 'sort', sub: function () {
    return SORTS.map(function (s) { return { label: L('sort_' + s), checked: V.sort === s, act: 'sort-' + s, onClick: function () { setSort(s); } }; });
  } });
  return items;
}
export function setSort(s) { V.sort = s; U.ui('tasks', { sort: s }); DN.app.render(); }
api.areaMenu = function (route) {
  return [{ label: L('new_task'), icon: 'plus', act: 'new', onClick: function () { api.createBlank(ctxFor(route)); } }, { sep: true }].concat(viewItems());
};
