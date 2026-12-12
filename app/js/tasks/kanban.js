/* Tasks: kanban board with drag and drop between status columns. */
import { DN } from '../dn.js';
import { h, UI, S, L, STATUSES, V, api } from './shared.js';
import { ctxFor } from './filter.js';
import { taskMenu, viewItems } from './menus.js';
import { checkChip, dueChip, prioFlag, projectChip, sourceNoteChip, statusButton, tagChips } from './rows.js';

// ---- kanban --------------------------------------------------------------
export function kanbanView(list, route) {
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
  const midParts = [dueChip(t), prioFlag(t)].filter(Boolean);
  const footL = [route.filter !== 'p' ? projectChip(t) : null, checkChip(t), sourceNoteChip(t)].concat(tagChips(t)).filter(Boolean);
  const foot = footL.length ? h('div', { class: 'card-foot' }, h('div', { class: 'card-foot-l' }, footL)) : null;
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
