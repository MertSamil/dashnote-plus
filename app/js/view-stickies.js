/* Sticky notes: board view + single-card mode (frameless window). */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const api = DN.stickies = {};
  const V = { q: '', focusId: null };

  api.create = function (opts) {
    opts = opts || {};
    const colors = UI.COLORS;
    const n = S().live('stickies').length;
    const s = S().add('stickies', { text: opts.text || '', color: opts.color || colors[n % 6], pinned: false, x: 0, y: 0, w: 260, h: 260, popped: false });
    V.focusId = s.id;
    return s;
  };
  api.remove = function (s) {
    S().trash('stickies', s.id);
    UI.toast(L('sticky_deleted'), { action: { label: L('undo'), fn: function () { S().restore('stickies', s.id); } } });
  };
  function copyRich(src) { return { text: src.text || '', html: src.html || undefined, hv: src.hv || undefined }; }
  api.toNote = function (s) {
    const first = U.plain(U.firstLine(s.text));
    const n =S().add('notes', Object.assign({ title: (first || L('untitled')).slice(0, 120), folderId: null, pinned: false }, { body: s.text || '', html: s.html || undefined, hv: s.hv || undefined }));
    S().trash('stickies', s.id);
    UI.toast(L('sticky_to_note_done'), { action: { label: L('undo'), fn: function () { S().restore('stickies', s.id); S().trash('notes', n.id); } } });
    return n;
  };
  api.duplicate = function (s) {
    const d = S().add('stickies', Object.assign(copyRich(s), { color: s.color, pinned: false, x: 0, y: 0, w: s.w || 260, h: s.h || 260, popped: false }));
    V.focusId = d.id; DN.app.render(); UI.toast(L('duplicated'));
    return d;
  };
  api.fromNote = function (n) {
    const plain = (n.title ? '# ' + n.title + '\n\n' : '') + (n.body || '');
    const s = api.create({ text: plain });
    S().update('stickies', s.id, { html: DN.rte.fromMarkdown(plain), hv: DN.rte.hash(plain) });
    UI.toast(L('note_to_sticky_done'), { action: { label: L('open'), fn: function () { location.hash = '#/stickies'; } } });
    return s;
  };
  api.fromTask = function (t) {
    const title = t.title || L('untitled');
    const text = title + (t.body ? '\n\n' + t.body : '');
    const s = api.create({ text: text });
    S().update('stickies', s.id, { html: h('p', null, h('b', null, title)).outerHTML + DN.rte.htmlFor(t, 'body'), hv: DN.rte.hash(text) });
    UI.toast(L('note_to_sticky_done'), { action: { label: L('open'), fn: function () { location.hash = '#/stickies'; } } });
    return s;
  };
  api.toTask = function (s) {
    const t = DN.tasks.fromSticky(s);
    S().trash('stickies', s.id);
    UI.toast(L('sticky_converted'), { action: { label: L('undo'), fn: function () { S().restore('stickies', s.id); S().trash('tasks', t.id); } } });
    return t;
  };
  api.popOut = function (s) {
    if (root.dashAPI && root.dashAPI.openSticky) { S().update('stickies', s.id, { popped: true }); root.dashAPI.openSticky(s.id); }
    else UI.toast(L('popout_desktop_only'));
  };

  function cardEl(s, opts) {
    opts = opts || {};
    let timer = null, dirty = false;
    const flush = function () { clearTimeout(timer); timer = null; if (dirty) { dirty = false; if (S().get('stickies', s.id)) S().update('stickies', s.id, DN.rte.fields(rte.value(), 'text'), true); } };
    const rte = DN.rte.create({
      html: DN.rte.htmlFor(s, 'text'), tools: 'basic', placeholder: L('sticky_ph'), label: L('sticky_ph'),
      onInput: function () { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 350); },
      onBlur: function () { flush(); }
    });
    const ta = h('div', { class: 'sticky-text' }, rte.el);
    ta.addEventListener('keydown', function (e) { if (e.key === 'Escape') { const a = document.activeElement; if (a && a.blur) a.blur(); } });
    const cur = function () { return S().get('stickies', s.id) || s; };
    const setColor = function (c) { UI.closeMenu(); flush(); S().update('stickies', s.id, { color: c }); el.className = el.className.replace(/\bc-\w+/, 'c-' + c); };
    const remove = function () {
      flush();
      if (!opts.mini) { api.remove(cur()); return; }
      S().trash('stickies', s.id);
      if (root.dashAPI && root.dashAPI.closeSelf) root.dashAPI.closeSelf(); else root.close();
    };
    const togglePin = function () {
      flush(); const on = !cur().pinned; S().update('stickies', s.id, { pinned: on });
      if (!opts.mini) return;
      if (root.dashAPI && root.dashAPI.win) root.dashAPI.win('pin', on);
      el.classList.toggle('pinned', on);
      const b = el.querySelector('[data-act="pin"]'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = on ? L('unpin') : L('pin'); b.setAttribute('aria-label', b.title);
    };
    const popOut = function () { flush(); api.popOut(cur()); };
    const minimize = function () { flush(); if (root.dashAPI && root.dashAPI.win) root.dashAPI.win('minimize'); };
    const closeWindow = function () { flush(); S().update('stickies', s.id, { popped: false }); S().flush(); if (root.dashAPI && root.dashAPI.closeSelf) root.dashAPI.closeSelf(); else root.close(); };
    const moreItems = function () {
      const items = [{ node: UI.colorDots(cur().color, setColor) }, { sep: true }];
      if (!opts.mini) items.push(
        { label: L('to_note'), icon: 'note', onClick: function () { flush(); api.toNote(cur()); } },
        { label: L('to_task'), icon: 'check', onClick: function () { flush(); api.toTask(cur()); } },
        { label: L('duplicate'), icon: 'copy', onClick: function () { flush(); api.duplicate(cur()); } });
      items.push({ label: L('delete'), icon: 'trash', danger: true, act: 'del', onClick: remove });
      return items;
    };
    const menuItems = function () {
      const items = [
        opts.mini ? null : { label: L('popout'), icon: 'external', act: 'pop', onClick: popOut },
        { label: L(cur().pinned ? 'unpin' : 'pin'), icon: 'pin', act: 'pin', onClick: togglePin }
      ].filter(Boolean).concat(moreItems());
      if (opts.mini) items.push({ sep: true }, { label: L('minimize'), icon: 'minus', act: 'min', onClick: minimize }, { label: L('close_sticky'), icon: 'x', act: 'close', onClick: closeWindow });
      return items;
    };
    const el = h('article', { class: 'sticky c-' + s.color + (s.pinned ? ' pinned' : ''), dataset: { id: s.id }, 'aria-label': L('sticky') },
      h('header', { class: 'sticky-head' },
        opts.mini ? null : h('button', { class: 'icon-btn sm', 'aria-label': L('popout'), title: L('popout'), dataset: { act: 'pop' }, onclick: popOut }, UI.icon('external', 15)),
        h('button', { class: 'icon-btn sm' + (s.pinned ? ' on' : ''), 'aria-label': s.pinned ? L('unpin') : L('pin'), 'aria-pressed': s.pinned ? 'true' : 'false', title: s.pinned ? L('unpin') : L('pin'), dataset: { act: 'pin' }, onclick: togglePin }, UI.icon('pin', 15)),
        h('div', { class: 'grow' }),
        h('button', { class: 'icon-btn sm', 'aria-label': L('more'), title: L('more'), 'aria-haspopup': 'menu', dataset: { act: 'more' }, onclick: function (ev) { ev.stopPropagation(); UI.menu(ev.currentTarget, moreItems()); } }, UI.icon('more', 15)),
        opts.mini ? h('button', { class: 'icon-btn sm', 'aria-label': L('minimize'), title: L('minimize'), dataset: { act: 'min' }, onclick: minimize }, UI.icon('minus', 15)) : null,
        opts.mini ? h('button', { class: 'icon-btn sm', 'aria-label': L('close'), title: L('close_sticky'), dataset: { act: 'close' }, onclick: closeWindow }, UI.icon('x', 15)) : null),
      ta,
      h('footer', { class: 'sticky-foot muted small' }, U.fmtShort(s.updatedAt, S().state.settings.lang)));
    UI.contextMenu(el, menuItems);
    el._flush = flush; el._ta = ta; el._rte = rte;
    return el;
  }
  api.cardEl = cardEl;

  const newSticky = function (color) { api.create({ color: color }); DN.app.render(); };
  api.areaMenu = function () {
    return [
      { label: L('new_sticky'), icon: 'plus', act: 'new', onClick: function () { newSticky(); } },
      { header: L('color') },
      { node: UI.colorDots(null, function (c) { UI.closeMenu(); newSticky(c); }) }
    ];
  };

  api.render = function (main, route) {
    let list = S().live('stickies');
    if (V.q.trim()) { const w = U.norm(V.q).split(/\s+/); list = list.filter(function (s) { const hay = U.norm(s.text); return w.every(function (x) { return hay.indexOf(x) >= 0; }); }); }
    list.sort(function (a, b) { return (b.pinned - a.pinned) || (b.order - a.order); });

    const search = h('input', { class: 'input search-in', id: 'sticky-filter', type: 'search', placeholder: L('filter_ph'), 'aria-label': L('filter_ph'), value: V.q });
    search.addEventListener('input', function () { V.q = search.value; const pos = search.selectionStart; DN.app.render(); const n = document.getElementById('sticky-filter'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } });

    main.appendChild(h('div', { class: 'view-head' },
      h('div', { class: 'view-title' }, h('h1', null, L('nav_stickies')), h('span', { class: 'count-pill' }, String(list.length))),
      h('div', { class: 'view-tools' }, search, h('button', { class: 'btn primary', id: 'new-sticky', onclick: function () { api.create(); DN.app.render(); } }, UI.icon('plus', 15), L('new_sticky')))));

    if (!list.length) {
      main.appendChild(V.q.trim() ? UI.empty('search', L('no_results'), L('no_results_hint'))
        : UI.empty('sticky', L('empty_stickies_title'), L('empty_stickies_text'), h('button', { class: 'btn primary', onclick: function () { api.create(); DN.app.render(); } }, UI.icon('plus', 15), L('new_sticky'))));
      return;
    }
    const grid = h('div', { class: 'sticky-grid' }, list.map(function (s) { return cardEl(s); }));
    main.appendChild(grid);
    if (V.focusId) { const f = grid.querySelector('.sticky[data-id="' + V.focusId + '"] .rte-body'); V.focusId = null; if (f) setTimeout(function () { f.focus(); }, 0); }
  };

  /** Single-card mode (index.html?sticky=ID): used by the frameless always-on-top window. */
  api.renderSingle = function (host, id) {
    U.clear(host);
    const s = S().get('stickies', id);
    if (!s || s.deletedAt) { host.appendChild(h('div', { class: 'sticky-gone' }, L('sticky_gone'))); return; }
    const el = cardEl(s, { mini: true });
    host.appendChild(h('div', { class: 'sticky-solo' }, h('div', { class: 'drag-bar' }), el));
  };

  /** Colour changes made elsewhere are applied in place, so the open editor (and its caret) is left alone. */
  api.syncColor = function (host, id) {
    const s = S().get('stickies', id), el = host.querySelector('.sticky');
    if (!s || s.deletedAt || !el) { api.renderSingle(host, id); return; }
    el.className = el.className.replace(/\bc-\w+/, 'c-' + s.color);
  };

  DN.views = DN.views || {};
  DN.views.stickies = api;
})(typeof window !== 'undefined' ? window : globalThis);
