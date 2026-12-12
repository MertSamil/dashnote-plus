/* Ctrl+K command palette: actions + instant search across tasks, notes and stickies. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };
  const P = DN.palette = { open: false };
  let overlay = null;

  function actions() {
    const go = function (hash) { return function () { location.hash = hash; }; };
    return [
      { label: L('pal_new_task'), icon: 'plus', run: function () { go('#/tasks/all')(); setTimeout(function () { const q = document.querySelector('.quick-input'); q && q.focus(); }, 60); } },
      { label: L('pal_new_note'), icon: 'note', run: function () { const n = DN.notes.create({}); DN.notes.select(n.id); location.hash = '#/notes/all'; DN.app.render(); } },
      { label: L('pal_new_sticky'), icon: 'sticky', run: function () { DN.stickies.create(); location.hash = '#/stickies'; DN.app.render(); } },
      { label: L('pal_go_today'), icon: 'sun', run: go('#/today') },
      { label: L('pal_go_tasks'), icon: 'check', run: go('#/tasks/all') },
      { label: L('pal_go_notes'), icon: 'note', run: go('#/notes/all') },
      { label: L('pal_go_stickies'), icon: 'sticky', run: go('#/stickies') },
      { label: L('pal_go_reports'), icon: 'chart', run: go('#/reports') },
      { label: L('pal_go_trash'), icon: 'trash', run: go('#/trash') },
      { label: L('pal_go_settings'), icon: 'settings', run: go('#/settings') },
      { label: L('pal_open_capture'), icon: 'zap', run: function () { if (root.dashAPI && root.dashAPI.openCapture) root.dashAPI.openCapture(); else if (DN.overlay) DN.overlay.openCaptureModal(); } },
      { label: L('pal_open_hud'), icon: 'play', run: function () { if (root.dashAPI && root.dashAPI.openHud) root.dashAPI.openHud(); else if (DN.overlay) DN.overlay.openHudModal(); } },
      { label: L('pal_theme'), icon: 'moon', run: function () { DN.app.toggleTheme(); } },
      { label: L('pal_skin'), icon: 'sparkle', run: function () { DN.views.settings.pickSkin(); } },
      { label: L('pal_lang'), icon: 'sparkle', run: function () { DN.app.toggleLang(); } },
      { label: L('pal_export'), icon: 'download', run: function () { const d = S().exportData(); U.download('dashnote-' + U.todayStr() + '.json', JSON.stringify(d, null, 2), 'application/json'); UI.toast(L('exported')); } }
    ].map(function (a) { a.group = L('pal_group_actions'); return a; });
  }

  function results(q) {
    const words = U.norm(q).split(/\s+/).filter(Boolean);
    const match = function (s) { const hay = U.norm(s); return words.every(function (w) { return hay.indexOf(w) >= 0; }); };
    const out = [];
    if (!words.length) return actions();
    actions().forEach(function (a) { if (match(a.label)) out.push(a); });
    S().live('tasks').filter(function (t) { return match(t.title + ' ' + (t.body || '') + ' ' + (t.tags || []).join(' ')); }).slice(0, 8).forEach(function (t) {
      out.push({ group: L('pal_group_tasks'), label: t.title, sub: S().projectName(t.projectId), icon: t.status === 'done' ? 'check' : 'list', run: function () { location.hash = '#/tasks/all'; setTimeout(function () { DN.drawer.open(t.id); }, 30); } });
    });
    S().live('notes').filter(function (n) { return match(n.title + ' ' + U.plain(n.body) + ' ' + (n.body || '')); /* raw body too, so link addresses stay searchable */ }).slice(0, 8).forEach(function (n) {
      out.push({ group: L('pal_group_notes'), label: n.title || L('untitled'), sub: U.truncate(U.firstLine(U.plain(n.body)), 60), icon: 'note', run: function () { location.hash = '#/notes/all'; DN.notes.select(n.id); } });
    });
    S().live('stickies').filter(function (s) { return match(s.text); }).slice(0, 6).forEach(function (s) {
      out.push({ group: L('pal_group_stickies'), label: U.truncate(U.firstLine(s.text) || L('sticky'), 70), icon: 'sticky', run: function () { location.hash = '#/stickies'; DN.app.render(); } });
    });
    return out;
  }

  P.close = function () {
    if (!overlay) return;
    overlay.remove(); overlay = null; P.open = false;
    if (P.prevFocus && P.prevFocus.focus) { try { P.prevFocus.focus(); } catch (e) { /* ignore */ } }
  };

  P.show = function () {
    if (overlay) { P.close(); return; }
    P.open = true; P.prevFocus = document.activeElement;
    let items = [], idx = 0;
    const input = h('input', { class: 'input pal-input', id: 'pal-input', type: 'text', placeholder: L('palette_ph'), 'aria-label': L('palette_ph'), autocomplete: 'off', spellcheck: 'false', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-list' });
    const list = h('div', { class: 'pal-list', id: 'pal-list', role: 'listbox' });
    const run = function (it) { P.close(); if (it) it.run(); };
    function draw() {
      U.clear(list);
      if (!items.length) { list.appendChild(h('div', { class: 'pal-empty muted' }, L('palette_empty'))); return; }
      let last = null;
      items.forEach(function (it, i) {
        if (it.group !== last) { last = it.group; list.appendChild(h('div', { class: 'pal-group' }, it.group)); }
        list.appendChild(h('div', { class: 'pal-item' + (i === idx ? ' on' : ''), role: 'option', 'aria-selected': i === idx ? 'true' : 'false', dataset: { i: String(i) },
          onmousemove: function () { if (idx !== i) { idx = i; draw(); } }, onclick: function () { run(it); } },
        UI.icon(it.icon || 'search', 16), h('span', { class: 'pal-label' }, it.label), it.sub ? h('span', { class: 'pal-sub muted small' }, it.sub) : null));
      });
      const on = list.querySelector('.pal-item.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    }
    function update() { items = results(input.value); idx = 0; draw(); }
    input.addEventListener('input', update);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { idx = (idx + 1) % items.length; draw(); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { idx = (idx - 1 + items.length) % items.length; draw(); } }
      else if (e.key === 'Enter') { e.preventDefault(); run(items[idx]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); P.close(); }
      else if (e.key === 'Tab') { e.preventDefault(); }
    });
    overlay = h('div', { class: 'overlay pal-overlay', onmousedown: function (e) { if (e.target === overlay) P.close(); } },
      h('div', { class: 'pal', role: 'dialog', 'aria-modal': 'true', 'aria-label': L('palette_ph') }, h('div', { class: 'pal-top' }, UI.icon('search', 18), input), list));
    document.body.appendChild(overlay);
    update(); input.focus();
  };

  P.results = results; // exposed for tests
})(typeof window !== 'undefined' ? window : globalThis);
