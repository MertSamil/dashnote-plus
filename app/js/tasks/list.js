/* Tasks: list view. */
import { DN } from '../dn.js';
import { U, h, UI, L, V, api } from './shared.js';
import { ctxFor, missedOn, sorter } from './filter.js';
import { taskRow } from './rows.js';

// ---- list view -----------------------------------------------------------
export function listView(list, route) {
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
