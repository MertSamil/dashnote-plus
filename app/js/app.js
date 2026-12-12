/* App shell: sidebar, hash router, theme/lang sync, shortcuts, save indicator. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };
  const A = DN.app = {};
  const params = new URLSearchParams(location.search);
  const stickyId = params.get('sticky');
  const captureMode = params.get('capture') === '1';
  const hudMode = params.get('hud') === '1';

  let mainEl = null, navEl = null, appEl = null, saveEl = null, banner = null, scrim = null;
  let saveTimer = null, lastRouteKey = null;
  const PROJECT_COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'yellow', 'gray'];

  DN.openExternal = function (url) {
    if (!/^https?:\/\//i.test(String(url))) return;
    if (root.dashAPI && root.dashAPI.openExternal) root.dashAPI.openExternal(url);
    else root.open(url, '_blank', 'noopener,noreferrer');
  };

  // ---- routing ------------------------------------------------------------
  function parseRoute() {
    const parts = (location.hash || '').replace(/^#\/?/, '').split('/').filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    let view = parts[0];
    if (['today', 'tasks', 'notes', 'stickies', 'reports', 'trash', 'settings'].indexOf(view) < 0) return { view: 'tasks', filter: 'all', arg: null };
    return { view: view, filter: parts[1] || 'all', arg: parts[2] || null };
  }
  A.route = parseRoute;
  function href(view, filter, arg) { return '#/' + [view, filter, arg].filter(Boolean).map(encodeURIComponent).join('/'); }

  // ---- theme / language ---------------------------------------------------
  function applySettings() {
    const cfg = S().state.settings;
    const theme = cfg.theme || 'system';
    const dark = theme === 'dark' || (theme === 'system' && root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-skin', cfg.skin || 'classic');
    const motion = cfg.motion === false ? 'off' : 'on';
    document.documentElement.setAttribute('data-motion', motion);
    try { localStorage.setItem('dn.skin', cfg.skin || 'classic'); localStorage.setItem('dn.theme', theme); localStorage.setItem('dn.lang', cfg.lang || 'tr'); localStorage.setItem('dn.motion', motion); } catch (e) { /* ignore */ }
    syncTitlebar();
    if (DN.i18n.lang !== (cfg.lang || 'tr')) { DN.i18n.set(cfg.lang || 'tr'); return true; }
    return false;
  }
  let titlebarKey = '';
  function syncTitlebar() {
    if (stickyId || captureMode || hudMode || !root.dashAPI || !root.dashAPI.win) return;
    const css = root.getComputedStyle(document.documentElement);
    const c = { color: css.getPropertyValue('--titlebar-bg').trim(), symbolColor: css.getPropertyValue('--titlebar-fg').trim() };
    const key = c.color + c.symbolColor;
    if (key === titlebarKey) return;
    titlebarKey = key;
    root.dashAPI.win('titlebar', c);
  }
  A.toggleTheme = function () {
    const cur = document.documentElement.getAttribute('data-theme');
    S().setSettings({ theme: cur === 'dark' ? 'light' : 'dark' });
  };
  A.nextSkin = function () {
    const list = S().SKINS, cur = S().state.settings.skin || 'classic';
    S().setSettings({ skin: list[(list.indexOf(cur) + 1) % list.length] });
  };
  A.toggleLang = function () { S().setSettings({ lang: S().state.settings.lang === 'tr' ? 'en' : 'tr' }); };

  // ---- sidebar ------------------------------------------------------------
  function navItem(opts) {
    const a = h('a', { class: 'nav-item' + (opts.on ? ' on' : ''), href: opts.href, 'aria-current': opts.on ? 'page' : null, dataset: { nav: opts.key || '' } },
      opts.dot ? h('span', { class: 'dot c-' + opts.dot }) : (opts.icon ? UI.icon(opts.icon, 16) : null),
      h('span', { class: 'nav-label' }, opts.label),
      opts.count != null ? h('span', { class: 'count' }, String(opts.count)) : null);
    if (opts.menu) a.appendChild(h('button', { class: 'icon-btn sm nav-more', 'aria-label': L('more'), onclick: function (e) { e.preventDefault(); e.stopPropagation(); UI.menu(e.currentTarget, opts.menu()); } }, UI.icon('more', 14)));
    UI.contextMenu(a, function () { return navContext(opts.key || '', opts.menu); });
    return a;
  }

  function addProject() {
    UI.prompt({ title: L('new_project'), label: L('project_name'), ok: L('add') }).then(function (name) {
      name = (name || '').trim(); if (!name) return;
      const n = S().live('projects').length;
      const p = S().add('projects', { name: name.slice(0, 80), color: PROJECT_COLORS[n % PROJECT_COLORS.length] });
      location.hash = href('tasks', 'p', p.id);
    });
  }
  function addFolder() {
    UI.prompt({ title: L('new_folder'), label: L('folder_name'), ok: L('add') }).then(function (name) {
      name = (name || '').trim(); if (!name) return;
      const f = S().add('folders', { name: name.slice(0, 80) });
      location.hash = href('notes', 'f', f.id);
    });
  }
  function renameItem(coll, item) {
    UI.prompt({ title: L('rename'), label: L(coll === 'projects' ? 'project_name' : 'folder_name'), value: item.name, ok: L('save') }).then(function (name) {
      name = (name || '').trim(); if (name) S().update(coll, item.id, { name: name.slice(0, 80) });
    });
  }
  function deleteItem(coll, item) {
    // Its tasks/notes vanish from every list with it, so the dialog says how many before it happens.
    const n = coll === 'projects' ? S().live('tasks').filter(function (t) { return t.projectId === item.id; }).length
      : S().live('notes').filter(function (x) { return x.folderId === item.id; }).length;
    const text = n ? item.name + ' — ' + L(coll === 'projects' ? 'del_project_items' : 'del_folder_items', { n: n }) : item.name;
    UI.confirm({ title: L(coll === 'projects' ? 'delete_project' : 'delete_folder'), text: text, ok: L('delete'), danger: true }).then(function (ok) {
      if (!ok) return;
      S().trash(coll, item.id);
      const r = parseRoute();
      if ((coll === 'projects' && r.filter === 'p' && r.arg === item.id) || (coll === 'folders' && r.filter === 'f' && r.arg === item.id)) location.hash = href(r.view, 'all');
      UI.toast(L(coll === 'projects' ? 'project_deleted' : 'folder_deleted'), { action: { label: L('undo'), fn: function () { S().restore(coll, item.id); } } });
    });
  }
  function colorMenu(item) {
    return UI.COLORS.map(function (c) { return { label: L('color_' + c) === 'color_' + c ? c : L('color_' + c), checked: item.color === c, onClick: function () { S().update('projects', item.id, { color: c }); } }; });
  }
  function itemMenu(coll, item) {
    const m = [{ label: L('rename'), icon: 'edit', onClick: function () { renameItem(coll, item); } }];
    if (coll === 'projects') m.push({ label: L('color'), icon: 'sparkle', sub: function () { return colorMenu(item); } });
    m.push({ sep: true });
    m.push({ label: L(coll === 'projects' ? 'delete_project' : 'delete_folder'), icon: 'trash', danger: true, onClick: function () { deleteItem(coll, item); } });
    return m;
  }

  // Right-click on a sidebar entry: first what can be added there, then the entry's own actions.
  function openAt(target, then) {
    if (location.hash === target) { then(); return; }
    root.addEventListener('hashchange', then, { once: true });
    location.hash = target;
  }
  function navContext(nav, own) {
    const kind = nav.split(':')[0], arg = nav.slice(kind.length + 1);
    const task = function (hash, filter) {
      return { label: L('new_task'), icon: 'plus', act: 'new', onClick: function () { openAt(hash, function () { DN.tasks.createBlank(DN.tasks.ctxFor({ filter: filter, arg: arg })); }); } };
    };
    const note = function (hash, folderId) {
      return { label: L('new_note'), icon: 'plus', act: 'new', onClick: function () { openAt(hash, function () { DN.notes.create({ folderId: folderId }); A.render(); }); } };
    };
    const view = parseRoute().view;
    let first = null;
    if (nav === 'tasks') first = task(href('tasks', 'all'), 'all');
    else if (nav === 'notes') first = note(href('notes', 'all'), null);
    else if (nav === 'stickies') first = { label: L('new_sticky'), icon: 'plus', act: 'new', onClick: function () { openAt('#/stickies', function () { DN.stickies.create(); A.render(); }); } };
    else if (kind === 'p') first = task(href('tasks', 'p', arg), 'p');
    else if (kind === 'tag') first = task(href('tasks', 'tag', arg), 'tag');
    else if (kind === 'fo') first = note(href('notes', 'f', arg), arg);
    else if (kind === 'f' && view === 'tasks' && arg !== 'done') first = task(href('tasks', arg), arg);
    else if (kind === 'f' && view === 'notes' && arg !== 'pinned') first = note(href('notes', arg), null);
    else if (nav === 'trash') return DN.views.trash.areaMenu();
    const items = first ? [first] : [];
    if (own) items.push.apply(items, [{ sep: true }].concat(own()));
    return items;
  }

  function sectionHead(label, onAdd, addLabel) {
    const el = h('div', { class: 'nav-head' }, h('span', null, label), onAdd ? h('button', { class: 'icon-btn sm', 'aria-label': addLabel, title: addLabel, dataset: { act: 'nav-add' }, onclick: onAdd }, UI.icon('plus', 14)) : null);
    if (onAdd) UI.contextMenu(el, function () { return [{ label: addLabel, icon: 'plus', act: 'new', onClick: onAdd }]; });
    return el;
  }

  function counts() {
    const today = U.todayStr(), week = U.addDays(today, 6);
    // Count exactly what the lists show: tasks of a project in the trash are hidden there, so they are not counted here.
    const projAlive = {}; S().live('projects').forEach(function (p) { projAlive[p.id] = true; });
    const shown = S().live('tasks').filter(function (t) { return !t.projectId || projAlive[t.projectId]; });
    const open = shown.filter(function (t) { return t.status !== 'done'; });
    return {
      all: open.length,
      today: open.filter(function (t) { return t.due && t.due <= today; }).length,
      week: open.filter(function (t) { return t.due && t.due <= week; }).length,
      inbox: open.filter(function (t) { return !t.projectId; }).length,
      done: shown.length - open.length,
      byProject: open.reduce(function (m, t) { m[t.projectId] = (m[t.projectId] || 0) + 1; return m; }, {})
    };
  }

  function renderNav() {
    const r = parseRoute();
    const tc = counts();
    U.clear(navEl);
    const mods = [
      ['today', 'sun', 'nav_today', '#/today', tc.today || null],
      ['tasks', 'check', 'nav_tasks', '#/tasks/all'], ['notes', 'note', 'nav_notes', '#/notes/all'], ['stickies', 'sticky', 'nav_stickies', '#/stickies'], ['reports', 'chart', 'nav_reports', '#/reports']
    ];
    navEl.appendChild(h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, UI.icon('note', 18)), h('span', { class: 'brand-name' }, 'Dashnote', h('span', { class: 'brand-plus' }, '+'))));
    navEl.appendChild(h('button', { class: 'btn search-btn', id: 'open-palette', onclick: function () { DN.palette.show(); } }, UI.icon('search', 15), h('span', { class: 'grow' }, L('search_all')), h('kbd', null, 'Ctrl K')));
    navEl.appendChild(h('nav', { class: 'nav-main', 'aria-label': L('app_name') }, mods.map(function (m) { return navItem({ icon: m[1], label: L(m[2]), href: m[3], count: m[4], on: r.view === m[0], key: m[0] }); })));

    const sec = h('div', { class: 'nav-sec', role: 'group' });
    if (r.view === 'tasks') {
      const c = counts();
      const f = function (key, icon, labelKey, n) { return navItem({ icon: icon, label: L(labelKey), href: href('tasks', key), on: r.filter === key, count: n || null, key: 'f:' + key }); };
      sec.appendChild(f('all', 'list', 'f_all', c.all)); sec.appendChild(f('today', 'calendar', 'f_today', c.today)); sec.appendChild(f('week', 'clock', 'f_week', c.week));
      sec.appendChild(f('inbox', 'inbox', 'f_inbox', c.inbox)); sec.appendChild(f('done', 'done', 'f_done', c.done));
      sec.appendChild(sectionHead(L('nav_projects'), addProject, L('new_project')));
      S().live('projects').slice().sort(function (a, b) { return U.norm(a.name).localeCompare(U.norm(b.name)); }).forEach(function (p) {
        sec.appendChild(navItem({ dot: p.color, label: p.name, href: href('tasks', 'p', p.id), on: r.filter === 'p' && r.arg === p.id, count: c.byProject[p.id] || null, key: 'p:' + p.id, menu: function () { return itemMenu('projects', p); } }));
      });
      const tags = S().allTags();
      if (tags.length) {
        sec.appendChild(sectionHead(L('tags_hdr')));
        tags.slice(0, 20).forEach(function (x) { const t = x.tag; sec.appendChild(navItem({ icon: 'tag', label: '#' + t, href: href('tasks', 'tag', t), count: x.count, on: r.filter === 'tag' && r.arg === t, key: 'tag:' + t })); });
      }
    } else if (r.view === 'notes') {
      const notes = S().live('notes');
      const f = function (key, icon, labelKey, n) { return navItem({ icon: icon, label: L(labelKey), href: href('notes', key), on: r.filter === key, count: n || null, key: 'f:' + key }); };
      sec.appendChild(f('all', 'note', 'n_all', notes.length)); sec.appendChild(f('pinned', 'pin', 'n_pinned', notes.filter(function (n) { return n.pinned; }).length));
      sec.appendChild(f('unfiled', 'inbox', 'n_unfiled', notes.filter(function (n) { return !n.folderId || !S().get('folders', n.folderId) || S().get('folders', n.folderId).deletedAt; }).length));
      sec.appendChild(sectionHead(L('nav_folders'), addFolder, L('new_folder')));
      S().live('folders').slice().sort(function (a, b) { return U.norm(a.name).localeCompare(U.norm(b.name)); }).forEach(function (fo) {
        sec.appendChild(navItem({ icon: 'folder', label: fo.name, href: href('notes', 'f', fo.id), on: r.filter === 'f' && r.arg === fo.id, count: notes.filter(function (n) { return n.folderId === fo.id; }).length || null, key: 'fo:' + fo.id, menu: function () { return itemMenu('folders', fo); } }));
      });
    }
    navEl.appendChild(sec);
    navEl.appendChild(h('div', { class: 'grow' }));
    navEl.appendChild(h('nav', { class: 'nav-foot', 'aria-label': L('nav_settings') },
      navItem({ icon: 'trash', label: L('nav_trash'), href: '#/trash', on: r.view === 'trash', key: 'trash' }),
      navItem({ icon: 'settings', label: L('nav_settings'), href: '#/settings', on: r.view === 'settings', key: 'settings' })));
  }
  A.refreshNav = function () { if (navEl) renderNav(); };

  // ---- render -------------------------------------------------------------
  function typing() {
    const a = document.activeElement;
    return !!(a && mainEl && mainEl.contains(a) && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.isContentEditable));
  }
  A.render = function () {
    if (stickyId) return;
    const r = parseRoute();
    const view = DN.views[r.view];
    const scroll = mainEl.scrollTop;
    // Animate only on a route change; ordinary re-renders (store updates) must not replay the entrance.
    const routeKey = r.view + '/' + r.filter;
    mainEl.classList.toggle('view-enter', lastRouteKey !== null && routeKey !== lastRouteKey);
    lastRouteKey = routeKey;
    U.clear(mainEl);
    try { view.render(mainEl, r); }
    catch (e) { console.error(e); mainEl.appendChild(UI.empty('x', L('err_generic'), String(e && e.message || e))); }
    const t = view.title ? view.title(r) : '';
    document.title = (t ? t + ' · ' : '') + L('app_name');
    mainEl.scrollTop = scroll;
    renderNav();
    appEl.dataset.view = r.view;
    if (DN.drawer && DN.drawer.sync) DN.drawer.sync();
  };

  function showSaveStatus(s) {
    if (!saveEl) return;
    clearTimeout(saveTimer);
    saveEl.dataset.state = s;
    saveEl.textContent = s === 'saving' ? L('saving') : s === 'error' ? L('save_error') : L('saved');
    saveEl.classList.toggle('err', s === 'error');
    if (s === 'saved') saveTimer = setTimeout(function () { saveEl.textContent = ''; }, 2500);
  }

  // ---- shortcuts ----------------------------------------------------------
  function closeTopmost() {
    if (UI.hasModal()) { UI.closeTopModal(); return true; }
    if (DN.palette.open) { DN.palette.close(); return true; }
    if (document.querySelector('.menu')) { UI.closeMenu(); return true; }
    if (DN.drawer && DN.drawer.id) { DN.drawer.close(); return true; }
    if (document.body.classList.contains('nav-open')) { document.body.classList.remove('nav-open'); return true; }
    return false;
  }
  function newSticky() { DN.stickies.create(); location.hash = '#/stickies'; A.render(); }
  function onKey(e) {
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && !e.altKey && k.toLowerCase() === 'k') { e.preventDefault(); DN.palette.show(); return; }
    if (k === 'Escape') { if (closeTopmost()) e.preventDefault(); return; }
    if (DN.palette.open) return;
    const t = e.target, inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (e.altKey && !mod && ['1', '2', '3'].indexOf(k) >= 0) { e.preventDefault(); location.hash = ['#/tasks/all', '#/notes/all', '#/stickies'][+k - 1]; return; }
    if (e.altKey && !mod && k === '0') { e.preventDefault(); location.hash = '#/today'; return; }
    if (mod && e.shiftKey && k === ' ') { e.preventDefault(); if (DN.overlay && DN.overlay.openCaptureModal) DN.overlay.openCaptureModal(); return; }
    if (mod && e.shiftKey && k.toLowerCase() === 'n') { e.preventDefault(); newSticky(); return; }
    if (mod && !e.shiftKey && !e.altKey && k.toLowerCase() === 'n') {
      e.preventDefault();
      const r = parseRoute();
      if (r.view === 'notes') { const n = DN.notes.create({ folderId: r.filter === 'f' ? r.arg : null }); DN.notes.select(n.id); }
      else { if (r.view !== 'tasks') location.hash = '#/tasks/all'; setTimeout(function () { DN.tasks.createBlank(DN.tasks.ctxFor ? DN.tasks.ctxFor(parseRoute()) : {}); }, 50); }
      return;
    }
    if (inField) return;
    const key = k.toLowerCase();
    if (mod && !e.altKey && (key === 'z' || key === 'y')) {
      const redo = key === 'y' || e.shiftKey;
      e.preventDefault();
      if (redo ? S().redo() : S().undo()) UI.toast(L(redo ? 'redone' : 'undone'));
      return;
    }
    if (k === '/') { const f = document.getElementById('task-filter') || document.getElementById('note-filter') || document.getElementById('sticky-filter'); if (f) { e.preventDefault(); f.focus(); } return; }
    if (k === '?') { e.preventDefault(); location.hash = '#/settings'; }
  }

  // ---- boot ---------------------------------------------------------------
  // The view left last time; a project or folder deleted since then falls back to the full list.
  function startHash(last) {
    if (!/^#\/(today|tasks|notes|stickies|reports|trash)(\/[\w.%-]+){0,2}$/.test(last)) return '#/tasks/all';
    const p = last.slice(2).split('/');
    const coll = p[1] === 'p' ? 'projects' : p[1] === 'f' && p[0] === 'notes' ? 'folders' : null;
    const item = coll && S().get(coll, decodeURIComponent(p[2] || ''));
    return coll && (!item || item.deletedAt) ? href(p[0], 'all') : last;
  }
  function buildShell() {
    document.body.appendChild(h('a', { class: 'skip-link', href: '#main' }, L('skip_to_content')));
    navEl = h('aside', { class: 'sidebar', id: 'sidebar' });
    mainEl = h('main', { class: 'main', id: 'main', tabindex: '-1' });
    saveEl = h('span', { class: 'save-ind muted small', role: 'status', 'aria-live': 'polite' });
    banner = h('div', { class: 'banner', role: 'alert', hidden: true }, UI.icon('bell', 16), L('storage_warn'));
    scrim = h('div', { class: 'scrim', onclick: function () { document.body.classList.remove('nav-open'); } });
    const top = h('header', { class: 'topbar' },
      h('button', { class: 'icon-btn', id: 'nav-toggle', 'aria-label': L('toggle_sidebar'), onclick: function () { document.body.classList.toggle('nav-open'); } }, UI.icon('menu', 18)),
      h('span', { class: 'topbar-title' }, h('span', { class: 'brand-mark' }, UI.icon('note', 16)), h('span', { class: 'brand-name' }, 'Dashnote', h('span', { class: 'brand-plus' }, '+'))),
      h('div', { class: 'grow' }),
      h('button', { class: 'icon-btn', 'aria-label': L('search_all'), onclick: function () { DN.palette.show(); } }, UI.icon('search', 18)));
    const drawerHost = h('div', { class: 'drawer-host', id: 'drawer-host' });
    DN.drawer.host = drawerHost;
    // Right-click on empty space: what the open screen offers. Rows and cards have their own menus.
    UI.contextMenu(mainEl, function (e) {
      const view = DN.views[parseRoute().view];
      return !view.areaMenu || e.target.closest('button, select, a, label, input') ? null : view.areaMenu(parseRoute());
    });
    UI.contextMenu(drawerHost, function (e) { return !DN.drawer.id || e.target.closest('button, select, a, label, input') ? null : DN.tasks.menu(DN.drawer.id, true); });
    appEl = h('div', { class: 'app', id: 'app' }, navEl, h('div', { class: 'content' }, top, banner, mainEl, h('div', { class: 'statusbar' }, saveEl)), drawerHost, scrim);
    if (root.dashAPI && root.dashAPI.win) {
      document.body.classList.add('has-titlebar');
      document.body.appendChild(h('header', { class: 'titlebar' },
        h('span', { class: 'tb-icon' }, UI.icon('note', 16)), h('span', { class: 'tb-name' }, 'Dashnote', h('span', { class: 'brand-plus' }, '+')),
        h('button', { class: 'tb-search', onclick: function () { DN.palette.show(); } }, UI.icon('search', 14), h('span', { class: 'tb-search-label' }, L('search_all')), h('kbd', {}, 'Ctrl K'))));
    }
    document.body.appendChild(appEl);
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.nav-item') && !e.target.closest('.nav-more')) document.body.classList.remove('nav-open'); });
  }

  A.start = function () {
    const adapter = DN.makeAdapter();
    const solo = !!stickyId;
    return S().init(adapter, { noseed: params.get('noseed') === '1', sticky: solo }).then(function () {
      applySettings();
      DN.onSaveStatus = showSaveStatus;
      DN.onSaveError = function () { showSaveStatus('error'); UI.toast(L('save_error'), { error: true, ms: 6000 }); };
      if (solo) {
        document.body.classList.add('sticky-mode');
        const host = h('div', { class: 'sticky-host' }); document.body.appendChild(host);
        DN.stickies.renderSingle(host, stickyId);
        S().on(function (ev) {
          if (applySettings()) DN.stickies.renderSingle(host, stickyId);
          else if (ev && ev.external) {
            if (document.hasFocus() && host.contains(document.activeElement)) DN.stickies.syncColor(host, stickyId);
            else DN.stickies.renderSingle(host, stickyId);
          }
        });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { const a = document.activeElement; if (a && a.blur) a.blur(); } });
        return;
      }
      if (captureMode && DN.overlay && DN.overlay.mountCapture) {
        DN.overlay.mountCapture();
        return;
      }
      if (hudMode && DN.overlay && DN.overlay.mountHud) {
        DN.overlay.mountHud();
        return;
      }
      buildShell();
      setTimeout(function () { try { S().gcMedia(); } catch (e) { /* best effort */ } }, 8000);
      banner.hidden = adapter.persistent !== false;
      S().on(function (ev) {
        const langChanged = applySettings();
        if (ev && ev.external && typing() && !langChanged) { renderNav(); return; }
        if (ev && ev.quiet && !langChanged) { renderNav(); return; }
        if (ev && ev.coll === 'settings' && !langChanged && !ev.themeOnly) { A.render(); return; }
        A.render();
        if (langChanged) { document.getElementById('open-palette'); }
      });
      root.addEventListener('hashchange', function () { if (DN.drawer && DN.drawer.id) DN.drawer.close(); A.render(); });
      root.addEventListener('storage', function () { /* adapter handles cross-tab sync */ });
      if (root.matchMedia) { const mq = root.matchMedia('(prefers-color-scheme: dark)'); const fn = function () { applySettings(); }; if (mq.addEventListener) mq.addEventListener('change', fn); }
      document.addEventListener('keydown', onKey);
      // Click on empty space closes the detail drawer (clicks on tasks switch it; overlays/menus are left alone).
      document.addEventListener('mousedown', function (e) {
        if (!DN.drawer || !DN.drawer.id || e.button !== 0) return;
        const t = e.target;
        if (!t || !t.closest || !document.body.contains(t)) return;
        if (t.closest('.drawer-host, .task, .overlay, .menu, .toasts, .pal, .nav-toggle, #new-task, .topbar')) return;
        DN.drawer.close();
      }, true);
      S().clockStart();
      setInterval(function () { S().clockTick(); }, 60000);
      if (root.dashAPI && root.dashAPI.onPower) root.dashAPI.onPower(function (p) { S().clockAway(p.away, p.at); S().flush(); });
      root.addEventListener('beforeunload', function () { try { S().clockTick(); S().flush(); } catch (e) { /* ignore */ } });
      if (!location.hash) { let last = ''; try { last = localStorage.getItem('dn.route') || ''; } catch (e) { /* ignore */ } location.hash = startHash(last); }
      root.addEventListener('hashchange', function () { try { if (location.hash && location.hash.indexOf('#/settings') !== 0) localStorage.setItem('dn.route', location.hash); } catch (e) { /* ignore */ } });
      A.render();
      if (DN.remind) DN.remind.start();
      if (DN.inbox && S().state.settings.inbox && S().state.settings.inbox.enabled) {
        setTimeout(function () { DN.inbox.syncNow({ quiet: true }); }, 1500);
      }
      if (root.dashAPI && root.dashAPI.onNewSticky) root.dashAPI.onNewSticky(newSticky);
      // Tray menu: "Quick add task" lands in the task list's quick-add line; "Mute" is the reminders' one-hour mute.
      if (root.dashAPI && root.dashAPI.onTrayAction) root.dashAPI.onTrayAction(function (a) {
        if (a === 'mute') { DN.remind.toggleMute(); return; }
        if (a !== 'quick') return;
        if (parseRoute().view !== 'tasks') location.hash = '#/tasks/all';
        setTimeout(function () { const q = document.getElementById('quick-add'); if (q) q.focus(); }, 50);
      });
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    A.start().catch(function (e) {
      console.error(e);
      document.body.appendChild(h('div', { class: 'fatal' }, h('h1', null, 'DashNote+'), h('p', null, String(e && e.message || e))));
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
