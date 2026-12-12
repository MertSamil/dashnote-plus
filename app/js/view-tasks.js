/* Tasks: list + kanban views, quick add, detail drawer. The pieces live in tasks/; this file renders the view. */
import { DN } from './dn.js';
import { h, UI, S, L, SORTS, V, api } from './tasks/shared.js';
import './tasks/actions.js';
import './tasks/repeat-dialog.js';
import { ctxFor, filtered } from './tasks/filter.js';
import { setSort } from './tasks/menus.js';
import { quickAdd } from './tasks/rows.js';
import { listView } from './tasks/list.js';
import { kanbanView } from './tasks/kanban.js';
import './tasks/drawer.js';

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
    h('div', { class: 'view-tools' }, search, sortSel, viewToggle, h('button', { class: 'btn primary', id: 'new-task', title: L('new_task') + ' (Ctrl+N)', 'aria-label': L('new_task'), onclick: function () { api.createBlank(ctxFor(route2)); } }, UI.icon('plus', 15), h('span', { class: 'btn-label' }, L('new_task')))));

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

DN.views = DN.views || {};
DN.views.tasks = api;
