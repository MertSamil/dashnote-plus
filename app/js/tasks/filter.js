/* Tasks: which tasks a route shows, in which order, under which title. */
import { DN } from '../dn.js';
import { U, S, L, PRIO_RANK, V, api } from './shared.js';

// ---- filtering/sorting ---------------------------------------------------
function match(t, words) {
  const hay = U.norm(t.title + ' ' + t.body + ' ' + t.tags.join(' ') + ' ' + S().projectName(t.projectId));
  return words.every(function (w) { return hay.indexOf(w) >= 0; });
}
/** Whether the Today list is showing missed reminders (after "Show" on the missed-reminders toast) and t is one. */
export function missedOn(route, t) {
  const m = route.filter === 'today' && DN.remind && DN.remind.missed;
  return !!m && t.status !== 'done' && m.indexOf(t.id) >= 0;
}
export function filtered(route) {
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
export function sorter(mode) {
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


api.ctxFor = ctxFor;
export function ctxFor(route) {
  const c = {};
  if (route.filter === 'p') c.projectId = route.arg;
  if (route.filter === 'tag') c.tag = route.arg;
  if (route.filter === 'today' || route.filter === 'week') c.due = U.todayStr();
  return c;
}
