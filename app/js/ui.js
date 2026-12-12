/* UI primitives: icons, toast, modal, confirm, popup menu. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h;
  const UI = DN.ui = {};

  const ICONS = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    chart: '<path d="M4 4v16h16M8 16v-4M13 16V8M18 16v-6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    kanban: '<rect x="3" y="3" width="5" height="16" rx="1"/><rect x="10" y="3" width="5" height="10" rx="1"/><rect x="17" y="3" width="4" height="13" rx="1"/>',
    note: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/>',
    sticky: '<path d="M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9l7-7V5a2 2 0 0 0-2-2z"/><path d="M14 21v-6h7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    pin: '<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    minus: '<path d="M5 12h14"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    flag: '<path d="M4 22V4m0 0h13l-2 4 2 4H4"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6.7 3L3 13"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    refresh: '<path d="M21 12a9 9 0 0 0-15-6.7L3 8M3 3v5h5M3 12a9 9 0 0 0 15 6.7L21 16M21 21v-5h-5"/>',
    keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 15h10"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    repeat: '<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>',
    skip: '<path d="m13 17 5-5-5-5M6 17l5-5-5-5"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
    done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    paperclip: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
    backlink: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4"/>',
    pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    smartphone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>'
  };
  // Icons are parsed once per (name, size) and cloned afterwards: lists create thousands of them.
  const iconCache = Object.create(null);
  UI.icon = function (name, size) {
    const key = name + '|' + (size || 18);
    let s = iconCache[key];
    if (!s) {
      s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 24 24');
      s.setAttribute('width', size || 18); s.setAttribute('height', size || 18);
      s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
      s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
      s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ico');
      // eslint-disable-next-line no-unsanitized/property -- ICONS is a constant table of static SVG strings in this file; no user input
      s.innerHTML = Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : '';
      iconCache[key] = s;
    }
    return s.cloneNode(true);
  };

  // ---- progressive lists ---------------------------------------------------
  // Long lists render the first `step` items now and append more as the user scrolls near the end.
  // The shown count is remembered per `key`, so a re-render of the same list keeps rows and scroll position.
  const shown = new Map();
  function scrollParent(el) {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a).overflowY;
      if (o === 'auto' || o === 'scroll') return a;
    }
    return null;
  }
  UI.progressive = function (host, items, make, key, step) {
    step = step || 120;
    let n = Math.min(items.length, Math.max(step, shown.get(key) || 0));
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) frag.appendChild(make(items[i]));
    host.appendChild(frag);
    if (n >= items.length) return host;
    const sentinel = h('div', { class: 'more-sentinel', 'aria-hidden': 'true' });
    host.appendChild(sentinel);
    const more = function () {
      const end = Math.min(items.length, n + step);
      const f = document.createDocumentFragment();
      for (let i = n; i < end; i++) f.appendChild(make(items[i]));
      sentinel.parentNode.insertBefore(f, sentinel); // host may have been a fragment
      n = end;
      if (shown.size > 64) shown.clear();
      shown.set(key, n);
      return n >= items.length;
    };
    if (typeof IntersectionObserver === 'undefined') { while (!more()); sentinel.remove(); return host; }
    // Observe after the current render has attached the host, relative to the real scroll container.
    queueMicrotask(function () {
      if (!sentinel.isConnected) return;
      const io = new IntersectionObserver(function (entries) {
        if (!sentinel.isConnected) { io.disconnect(); return; }
        if (!entries.some(function (e) { return e.isIntersecting; })) return;
        if (more()) { io.disconnect(); sentinel.remove(); }
        else { io.unobserve(sentinel); io.observe(sentinel); } // re-check: the sentinel may still be in range
      }, { root: scrollParent(sentinel), rootMargin: '800px 0px' });
      io.observe(sentinel);
    });
    return host;
  };

  const t = function () { return DN.t.apply(null, arguments); };

  // ---- toast ---------------------------------------------------------------
  let toastHost = null;
  UI.toast = function (msg, opts) {
    opts = opts || {};
    if (!toastHost) { toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastHost); }
    const el = h('div', { class: 'toast' + (opts.error ? ' err' : '') }, opts.icon ? h('span', { class: 'toast-ic' }, UI.icon(opts.icon, 16)) : null, h('span', null, msg));
    let timer;
    const close = function () { clearTimeout(timer); el.remove(); };
    if (opts.action) el.appendChild(h('button', { class: 'toast-act', onclick: function () { close(); opts.action.fn(); } }, opts.action.label));
    toastHost.appendChild(el);
    while (toastHost.children.length > 4) toastHost.firstChild.remove();
    timer = setTimeout(close, opts.ms || (opts.action ? 6000 : 3000));
    return close;
  };

  // ---- modal ---------------------------------------------------------------
  const modalStack = [];
  UI.modal = function (opts) {
    const prevFocus = document.activeElement;
    const body = h('div', { class: 'modal-body' });
    const close = function (val) {
      const i = modalStack.indexOf(api); if (i >= 0) modalStack.splice(i, 1);
      overlay.remove();
      if (prevFocus && prevFocus.focus && document.body.contains(prevFocus)) prevFocus.focus();
      opts.onClose && opts.onClose(val);
    };
    const box = h('div', { class: 'modal' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || '' },
      opts.title ? h('div', { class: 'modal-head' }, h('h2', null, opts.title), h('button', { class: 'icon-btn', 'aria-label': t('close'), onclick: function () { close(); } }, UI.icon('x'))) : null,
      body);
    const overlay = h('div', { class: 'overlay', onmousedown: function (e) { if (e.target === overlay) close(); } }, box);
    const api = { el: box, body: body, close: close };
    modalStack.push(api);
    document.body.appendChild(overlay);
    if (opts.content) body.appendChild(opts.content);
    setTimeout(function () {
      const f = box.querySelector('[autofocus],input,textarea,button.primary') || box;
      f.focus && f.focus();
    }, 0);
    return api;
  };
  UI.closeTopModal = function () { const m = modalStack[modalStack.length - 1]; if (m) { m.close(); return true; } return false; };
  UI.hasModal = function () { return modalStack.length > 0; };

  UI.confirm = function (opts) {
    return new Promise(function (res) {
      let done = false;
      const fin = function (v) { if (done) return; done = true; m.close(v); res(v); };
      const m = UI.modal({
        title: opts.title,
        onClose: function () { if (!done) { done = true; res(false); } },
        content: h('div', null,
          h('p', { class: 'modal-text' }, opts.text || ''),
          h('div', { class: 'modal-actions' },
            h('button', { class: 'btn', onclick: function () { fin(false); } }, t('cancel')),
            h('button', { class: 'btn ' + (opts.danger ? 'danger' : 'primary'), autofocus: true, onclick: function () { fin(true); } }, opts.ok || t('ok'))))
      });
    });
  };

  UI.prompt = function (opts) {
    return new Promise(function (res) {
      let done = false;
      const input = h('input', { class: 'input', type: opts.type || 'text', value: opts.value || '', placeholder: opts.placeholder || '', autofocus: true, maxlength: opts.maxlength || 120 });
      const fin = function (v) { if (done) return; done = true; m.close(); res(v); };
      const submit = function () { const v = input.value.trim(); if (v) fin(v); else input.focus(); };
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      const m = UI.modal({
        title: opts.title,
        onClose: function () { if (!done) { done = true; res(null); } },
        content: h('div', null, input,
          h('div', { class: 'modal-actions' },
            h('button', { class: 'btn', onclick: function () { fin(null); } }, t('cancel')),
            h('button', { class: 'btn primary', onclick: submit }, opts.ok || t('save'))))
      });
    });
  };

  // ---- popup menu ----------------------------------------------------------
  let openMenu = null;
  const LEAVE = ['blur', 'resize', 'hashchange'];
  UI.closeMenu = function () {
    if (!openMenu) return;
    openMenu.remove(); openMenu = null;
    document.removeEventListener('mousedown', outside, true); document.removeEventListener('wheel', outside, true);
    LEAVE.forEach(function (n) { window.removeEventListener(n, UI.closeMenu); });
  };
  function outside(e) { if (openMenu && !openMenu.contains(e.target)) UI.closeMenu(); }
  /** items: [{label, icon, onClick, danger, checked, sep, header, node, act, sub}]; sub() returns the next level. */
  UI.menu = function (anchor, items, opts) {
    UI.closeMenu();
    opts = opts || {};
    const menu = h('div', { class: 'menu', role: 'menu', style: opts.minWidth ? { minWidth: opts.minWidth + 'px' } : {} });
    items.forEach(function (it) {
      if (it.node) { menu.appendChild(it.node); return; }
      if (it.sep) { menu.appendChild(h('div', { class: 'menu-sep' })); return; }
      if (it.header) { menu.appendChild(h('div', { class: 'menu-head' }, it.header)); return; }
      const radio = 'selected' in it;
      menu.appendChild(h('button', { class: 'menu-item' + (it.danger ? ' danger' : ''), role: radio ? 'menuitemradio' : 'menuitem', 'aria-checked': radio ? String(!!it.selected) : null, disabled: !!it.disabled, dataset: it.act ? { act: it.act } : {}, onclick: function () { UI.closeMenu(); if (it.sub) UI.menu(anchor, it.sub(), opts); else if (it.onClick) it.onClick(); } },
        it.swatch ? h('span', { class: 'ico-sp swatch', style: { background: it.swatch } }) : radio ? (it.selected ? UI.icon('check', 16) : h('span', { class: 'ico-sp' })) : it.icon ? UI.icon(it.icon, 16) : h('span', { class: 'ico-sp' }),
        h('span', { class: 'grow' }, it.label),
        it.note ? h('span', { class: 'menu-note' }, it.note) : null,
        it.checked ? UI.icon('check', 14) : null,
        it.sub ? h('span', { class: 'muted', 'aria-hidden': 'true' }, '›') : null,
        it.hint ? h('kbd', null, it.hint) : null));
    });
    document.body.appendChild(menu);
    const r = (anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor);
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    let x = opts.alignRight ? r.right - mw : r.left, y = r.bottom + 4;
    if (x + mw > innerWidth - 8) x = innerWidth - mw - 8;
    if (x < 8) x = 8;
    if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 4);
    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    openMenu = menu;
    setTimeout(function () {
      if (openMenu !== menu) return;
      document.addEventListener('mousedown', outside, true); document.addEventListener('wheel', outside, true);
      LEAVE.forEach(function (n) { window.addEventListener(n, UI.closeMenu); });
    }, 0);
    menu.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    menu.addEventListener('keydown', function (e) {
      const btns = Array.prototype.slice.call(menu.querySelectorAll('.menu-item:not(:disabled)'));
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (btns[i + 1] || btns[0]).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (btns[i - 1] || btns[btns.length - 1]).focus(); }
      else if (e.key === 'Escape') { e.stopPropagation(); UI.closeMenu(); anchor.focus && anchor.focus(); }
    });
    const first = menu.querySelector('.menu-item[aria-checked="true"]:not(:disabled)') || menu.querySelector('.menu-item:not(:disabled)'); first && first.focus();
    return menu;
  };

  // ---- right-click menus ---------------------------------------------------
  // Text fields and selected text keep the system menu (cut, copy, paste, spelling).
  function wantsSystemMenu(e) {
    const t = e.target;
    if (t.closest && t.closest('textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"])')) return true;
    const s = document.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return false;
    return Array.prototype.some.call(s.getRangeAt(0).getClientRects(), function (r) { return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
  }
  /**
   * Open a menu where the user right-clicked on `el` (or pressed the Menu key on it).
   * build(e) returns the items, or null to leave the click to whatever is around `el`.
   * The innermost element wins. opts.editable: `el` is a text field and still gets this menu.
   */
  UI.contextMenu = function (el, build, opts) {
    el.addEventListener('contextmenu', function (e) {
      if (e.defaultPrevented || (!(opts && opts.editable) && wantsSystemMenu(e))) return;
      const items = build(e);
      if (!items || !items.length) return;
      e.preventDefault();
      let x = e.clientX, y = e.clientY;
      if (!x && !y) { const r = e.target.getBoundingClientRect(); x = r.left + 12; y = r.top + 12; }
      const back = document.activeElement;
      UI.menu({ left: x, right: x, top: y + 4, bottom: y - 3, focus: function () { if (back && back.focus) back.focus(); } }, items);
    });
  };

  UI.COLORS = ['yellow', 'green', 'blue', 'pink', 'purple', 'orange', 'gray'];
  UI.PROJECT_COLORS = ['blue', 'green', 'purple', 'pink', 'orange', 'yellow', 'gray'];

  UI.copy = function (text) {
    const t = function (k) { return DN.t ? DN.t(k) : k; };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { UI.toast(t('copied')); }, function () { UI.toast(t('err_generic'), { error: true }); });
  };

  UI.colorDots = function (current, onPick, list) {
    return h('div', { class: 'dots' }, (list || UI.COLORS).map(function (c) {
      return h('button', { class: 'dot c-' + c + (c === current ? ' on' : ''), 'aria-label': c, title: c, onclick: function (e) { e.stopPropagation(); onPick(c); } });
    }));
  };

  UI.empty = function (icon, title, text, action) {
    return h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, UI.icon(icon, 28)), h('h3', null, title), text ? h('p', null, text) : null, action || null);
  };

  /** Reusable local file / folder attachment cards (non-copying links). */
  UI.fileCards = function (files, onChange) {
    const L = function (k, v) { return DN.t ? DN.t(k, v) : k; };
    const list = Array.isArray(files) ? files : [];
    const pick = function (folder) {
      if (!root.dashAPI || !root.dashAPI.pickFiles) {
        UI.toast(L('files_desktop_only'));
        return;
      }
      root.dashAPI.pickFiles({ folder: !!folder }).then(function (res) {
        if (!res || res.canceled || !Array.isArray(res.files) || !res.files.length) return;
        const map = new Map();
        list.concat(res.files).forEach(function (f) {
          if (f && f.path && !map.has(f.path)) map.set(f.path, f);
        });
        onChange(Array.from(map.values()));
      }).catch(function () { UI.toast(L('files_desktop_only'), { error: true }); });
    };
    const open = function (p, reveal) {
      if (!root.dashAPI || !root.dashAPI.openPath) {
        UI.toast(L('files_desktop_only'));
        return;
      }
      root.dashAPI.openPath({ path: p, reveal: !!reveal }).then(function (ok) {
        if (ok === false) UI.toast(L('files_missing'), { error: true });
      }).catch(function () { UI.toast(L('files_missing'), { error: true }); });
    };
    const parentOf = function (p) {
      const parts = String(p || '').split(/[\\/]/).filter(Boolean);
      return parts.length > 1 ? parts.slice(-2, -1)[0] : '';
    };
    return h('div', { class: 'file-cards-wrap' },
      h('div', { class: 'file-cards-head' },
        h('span', { class: 'file-cards-lbl' }, UI.icon('paperclip', 13), h('span', null, L('files_hdr'))),
        h('div', { class: 'file-cards-acts' },
          h('button', { class: 'btn sm ghost', type: 'button', onclick: function () { pick(false); } }, L('files_add_file')),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: function () { pick(true); } }, L('files_add_folder')))),
      list.length ? h('div', { class: 'file-cards' }, list.map(function (f) {
        const sub = parentOf(f.path);
        return h('div', { class: 'file-card', title: f.path },
          h('button', { class: 'file-card-open', type: 'button', onclick: function () { open(f.path, false); } },
            UI.icon(f.kind === 'folder' ? 'folder' : 'file', 14),
            h('span', { class: 'file-card-name' }, f.name || f.path),
            sub ? h('span', { class: 'file-card-meta' }, sub) : null),
          h('button', { class: 'icon-btn sm', type: 'button', title: L('files_reveal'), 'aria-label': L('files_reveal'), onclick: function () { open(f.path, true); } }, UI.icon('external', 12)),
          h('button', { class: 'icon-btn sm', type: 'button', title: L('remove'), 'aria-label': L('remove'), onclick: function () {
            onChange(list.filter(function (x) { return x.path !== f.path; }));
          } }, UI.icon('x', 12)));
      })) : h('div', { class: 'file-cards-empty' }, L('files_empty')));
  };
})(typeof window !== 'undefined' ? window : globalThis);
