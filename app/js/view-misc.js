/* Trash and Settings views. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };
  DN.views = DN.views || {};

  // ======================= Trash ============================================
  const TRASH_KINDS = [
    { coll: 'tasks', icon: 'check', label: 'nav_tasks', name: function (r) { return r.title; } },
    { coll: 'notes', icon: 'note', label: 'nav_notes', name: function (r) { return r.title; } },
    { coll: 'stickies', icon: 'sticky', label: 'nav_stickies', name: function (r) { return U.truncate(U.firstLine(r.text), 60); } },
    { coll: 'projects', icon: 'folder', label: 'projects', name: function (r) { return r.name; } },
    { coll: 'folders', icon: 'folder', label: 'folders', name: function (r) { return r.name; } }
  ];

  const trash = DN.views.trash = {};
  trash.title = function () { return L('nav_trash'); };
  function trashed() {
    const items = [];
    TRASH_KINDS.forEach(function (k) {
      S().trashed(k.coll).forEach(function (r) {
        // children trashed together with their project/folder are restored with the parent
        if (r.deletedWithProject || r.deletedWithFolder) return;
        items.push({ k: k, r: r });
      });
    });
    return items.sort(function (a, b) { return b.r.deletedAt - a.r.deletedAt; });
  }
  const restore = function (it) { S().restore(it.k.coll, it.r.id); UI.toast(L('restored')); DN.app.render(); };
  const purge = function (it) {
    UI.confirm({ title: L('delete_forever'), text: L('delete_forever_confirm'), ok: L('delete_forever'), danger: true }).then(function (ok) {
      if (ok) { S().purge(it.k.coll, it.r.id); DN.app.render(); }
    });
  };
  const emptyAll = function () {
    UI.confirm({ title: L('empty_trash'), text: L('empty_trash_confirm', { n: trashed().length }), ok: L('empty_trash'), danger: true }).then(function (ok) {
      if (ok) { S().emptyTrash(); DN.app.render(); }
    });
  };
  trash.areaMenu = function () { return trashed().length ? [{ label: L('empty_trash'), icon: 'trash', danger: true, act: 'empty', onClick: emptyAll }] : null; };
  trash.render = function (main) {
    const items = trashed();

    main.appendChild(h('div', { class: 'view-head' },
      h('div', { class: 'view-title' }, h('h1', null, L('nav_trash')), h('span', { class: 'count-pill' }, String(items.length))),
      h('div', { class: 'view-tools' },
        items.length ? h('button', { class: 'btn danger', id: 'empty-trash', onclick: emptyAll }, UI.icon('trash', 15), L('empty_trash')) : null)));

    if (!items.length) { main.appendChild(UI.empty('trash', L('empty_trash_title'), L('empty_trash_text'))); return; }

    main.appendChild(h('div', { class: 'trash-list' }, items.map(function (it) {
      const nm = it.k.name(it.r) || L('untitled');
      const row = h('div', { class: 'trash-item', dataset: { coll: it.k.coll, id: it.r.id } },
        h('span', { class: 'trash-ico' }, UI.icon(it.k.icon, 16)),
        h('div', { class: 'grow' }, h('div', { class: 'trash-name' }, nm),
          h('div', { class: 'muted small' }, L(it.k.label) + ' · ' + U.fmtShort(it.r.deletedAt, S().state.settings.lang))),
        h('button', { class: 'btn sm', dataset: { act: 'restore' }, onclick: function () { restore(it); } }, L('restore')),
        h('button', { class: 'btn sm danger', dataset: { act: 'purge' }, onclick: function () { purge(it); } }, L('delete_forever')));
      UI.contextMenu(row, function () {
        return [
          { label: L('restore'), icon: 'arrow', act: 'restore', onClick: function () { restore(it); } },
          { sep: true },
          { label: L('delete_forever'), icon: 'trash', danger: true, act: 'purge', onClick: function () { purge(it); } }
        ];
      });
      return row;
    })));
  };

  // ======================= Settings =========================================
  const settings = DN.views.settings = {};
  settings.title = function () { return L('nav_settings'); };

  function errText(e) {
    const m = String(e && e.message || e);
    const k = 'err_' + m.replace(/-/g, '_');
    const s = L(k);
    return s === k ? L('err_generic') : s;
  }

  function section(title, desc, children) {
    return h('section', { class: 'set-card' }, h('h2', null, title), desc ? h('p', { class: 'muted' }, desc) : null, children);
  }
  function row(label, hint, control) {
    return h('div', { class: 'set-row' }, h('div', { class: 'set-label' }, h('div', null, label), hint ? h('div', { class: 'muted small' }, hint) : null), h('div', { class: 'set-ctl' }, control));
  }
  function seg(options, current, onPick, aria) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': aria }, options.map(function (o) {
      return h('button', { class: 'seg-btn' + (o.v === current ? ' on' : ''), 'aria-pressed': o.v === current ? 'true' : 'false', dataset: { v: String(o.v) }, onclick: function () { onPick(o.v); } }, o.label);
    }));
  }
  function toggle(on, onChange, label) {
    const b = h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label, onclick: function () {
      on = !on; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); onChange(on);
    } }, h('span', { class: 'knob' }));
    return b;
  }

  // ---- export / import ----
  function mdExport() {
    const out = ['# DashNote+ export', '', '_' + new Date().toISOString() + '_', ''];
    out.push('## ' + L('nav_tasks'), '');
    S().live('projects').concat([{ id: null, name: L('f_inbox') }]).forEach(function (p) {
      const ts = S().live('tasks').filter(function (t) { return (t.projectId || null) === p.id; });
      if (!ts.length) return;
      out.push('### ' + p.name, '');
      ts.forEach(function (t) { out.push('- [' + (t.status === 'done' ? 'x' : ' ') + '] ' + t.title + (t.due ? ' (' + t.due + ')' : '') + (t.tags.length ? ' ' + t.tags.map(function (g) { return '#' + g; }).join(' ') : '')); });
      out.push('');
    });
    out.push('## ' + L('nav_notes'), '');
    S().live('notes').forEach(function (n) { out.push('### ' + (n.title || L('untitled')), '', n.body || '', ''); });
    out.push('## ' + L('nav_stickies'), '');
    S().live('stickies').forEach(function (s) { out.push('> ' + String(s.text || '').split('\n').join('\n> '), ''); });
    return out.join('\n');
  }
  function doExport(kind) {
    const stamp = U.todayStr();
    if (kind === 'json') U.download('dashnote-' + stamp + '.json', JSON.stringify(S().exportData(), null, 2), 'application/json');
    else U.download('dashnote-' + stamp + '.md', mdExport(), 'text/markdown;charset=utf-8');
    S().state.meta.lastExport = Date.now(); S().touchMeta();
    UI.toast(L('exported'));
  }
  function doImport(file) {
    if (file.size > 50 * 1024 * 1024) { UI.toast(L('err_invalid_format'), { error: true }); return; }
    U.readFile(file).then(function (text) {
      let inc;
      try { inc = S().parseImport(text); } catch (e) { UI.toast(errText(e), { error: true }); return; }
      const counts = L('import_counts', { tasks: inc.tasks.length, notes: inc.notes.length, stickies: inc.stickies.length });
      const m = UI.modal({
        title: L('import'), content: h('div', null,
          h('p', { class: 'modal-text' }, counts),
          h('div', { class: 'modal-actions col' },
            h('button', { class: 'btn primary', id: 'import-merge', onclick: function () { m.close(); S().importState(inc, 'merge'); UI.toast(L('imported')); DN.app.render(); } }, L('import_merge')),
            h('button', { class: 'btn danger', id: 'import-replace', onclick: function () {
              m.close();
              UI.confirm({ title: L('import_replace'), text: L('import_replace_confirm'), ok: L('import_replace'), danger: true }).then(function (ok) {
                if (ok) { S().importState(inc, 'replace'); UI.toast(L('imported')); DN.app.render(); }
              });
            } }, L('import_replace')),
            h('button', { class: 'btn', onclick: function () { m.close(); } }, L('cancel'))))
      });
    }).catch(function () { UI.toast(L('err_invalid_format'), { error: true }); });
  }

  function remindSection(c, say) {
    const set = function (patch) { S().patchSettings('remind', patch); };
    const desk = !!root.dashAPI;
    const def = h('select', { class: 'select', id: 'rem-def', 'aria-label': L('rem_set_def'), onchange: function () { set({ def: this.value === '' ? null : +this.value }); } },
      [null, 0, 10, 30, 60, 1440].map(function (m) { return h('option', { value: m === null ? '' : String(m), selected: m === c.def }, m === null ? L('rem_none') : DN.remind.label(m)); }));
    const time = h('input', { class: 'input time', type: 'time', id: 'rem-time', 'aria-label': L('rem_set_time'), value: c.time, onchange: function () { if (this.value) set({ time: this.value }); } });
    const trayHint = h('span', { id: 'rem-tray-hint' }, L(c.tray ? 'rem_set_tray_on' : 'rem_set_tray_off'));
    const bg = desk ? h('div', { class: 'set-sub' }, h('div', { class: 'set-sublabel' }, L('rem_set_bg')),
      row(L('rem_set_tray'), trayHint, toggle(c.tray, function (on) { set({ tray: on }); trayHint.textContent = L(on ? 'rem_set_tray_on' : 'rem_set_tray_off'); }, L('rem_set_tray'))),
      row(L('rem_set_boot'), L('rem_set_boot_d'), toggle(c.autostart, function (on) { set({ autostart: on }); }, L('rem_set_boot')))) : null;
    const msg = h('div', { class: 'set-msg', id: 'rem-msg', role: 'status' });
    const blocked = function () { return !desk && root.Notification && root.Notification.permission === 'denied'; };
    if (blocked()) say(msg, L('rem_test_blocked'), true);
    const test = h('button', { class: 'btn', id: 'rem-test', onclick: function () {
      if (blocked()) { say(msg, L('rem_test_blocked'), true); return; }
      DN.remind.test();
      say(msg, L(desk ? 'rem_test_sent' : 'rem_test_sent_web'));
    } }, UI.icon('bell', 15), L('rem_test'));
    return section(L('set_remind'), L('set_remind_d'), [
      row(L('rem_set_on'), L('rem_set_on_d'), toggle(c.on, function (on) { set({ on: on }); }, L('rem_set_on'))),
      row(L('rem_set_def'), L('rem_set_def_d'), def),
      row(L('rem_set_time'), L('rem_set_time_d'), time),
      row(L('rem_set_sound'), L('rem_set_sound_d'), toggle(c.sound, function (on) { set({ sound: on }); }, L('rem_set_sound'))),
      bg,
      h('div', { class: 'btn-row' }, test),
      msg
    ]);
  }

  settings.render = function (main) {
    const st = S().state, cfg = st.settings;
    const say = function (el, text, bad) { el.textContent = text; el.className = 'set-msg ' + (bad ? 'bad' : 'ok'); };

    main.appendChild(h('div', { class: 'view-head' }, h('div', { class: 'view-title' }, h('h1', null, L('nav_settings')))));
    const page = h('div', { class: 'settings' });
    main.appendChild(page);

    // General
    page.appendChild(section(L('set_general'), null, [
      row(L('set_theme'), null, seg([{ v: 'system', label: L('theme_system') }, { v: 'light', label: L('theme_light') }, { v: 'dark', label: L('theme_dark') }], cfg.theme, function (v) { S().setSettings({ theme: v }); }, L('set_theme'))),
      row(L('set_language'), null, seg([{ v: 'tr', label: 'Türkçe' }, { v: 'en', label: 'English' }], cfg.lang || 'tr', function (v) { S().setSettings({ lang: v }); }, L('set_language'))),
      row(L('set_motion'), L('set_motion_d'), toggle(cfg.motion !== false, function (on) { S().setSettings({ motion: on }); }, L('set_motion'))),
      window.dashAPI ? row(L('set_scale'), L('set_scale_d'), seg([{ v: 'auto', label: L('scale_auto') }].concat([100, 110, 125, 150, 175].map(function (n) { return { v: n, label: n + '%' }; })), cfg.uiScale || 'auto', function (v) { S().setSettings({ uiScale: v }); }, L('set_scale'))) : null,
      window.dashAPI ? row(L('set_spell'), L('set_spell_d'), toggle(cfg.spell === true, function (on) { S().setSettings({ spell: on }); }, L('set_spell'))) : null
    ]));

    page.appendChild(remindSection(cfg.remind, say));

    // Data
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', id: 'import-file', class: 'sr-only', 'aria-label': L('import'), onchange: function () { if (fileIn.files[0]) doImport(fileIn.files[0]); fileIn.value = ''; } });
    const where = S().adapter && S().adapter.kind === 'electron' ? L('data_where_desktop') : L('data_where_browser');
    page.appendChild(section(L('set_data'), where, [
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', id: 'export-json', onclick: function () { doExport('json'); } }, UI.icon('download', 15), L('export_json')),
        h('button', { class: 'btn', id: 'export-md', onclick: function () { doExport('md'); } }, UI.icon('download', 15), L('export_md_all')),
        h('button', { class: 'btn', id: 'import-btn', onclick: function () { fileIn.click(); } }, UI.icon('upload', 15), L('import')),
        root.dashAPI && root.dashAPI.openDataFolder ? h('button', { class: 'btn', onclick: function () { root.dashAPI.openDataFolder(); } }, UI.icon('folder', 15), L('open_data_folder')) : null,
        fileIn),
      h('p', { class: 'muted small' }, L('export_note') + (st.meta && st.meta.lastExport ? ' · ' + L('last_export') + ': ' + U.fmtDateTime(st.meta.lastExport, cfg.lang) : '')),
      h('div', { class: 'btn-row danger-zone' }, h('button', { class: 'btn danger', id: 'wipe-all', onclick: function () {
        UI.confirm({ title: L('wipe'), text: L('wipe_confirm'), ok: L('wipe'), danger: true }).then(function (ok) { if (ok) { S().wipeAll(); UI.toast(L('wiped')); DN.app.render(); } });
      } }, UI.icon('trash', 15), L('wipe')))
    ]));

    // Shortcuts
    const keys = [['Ctrl+K', 'sc_palette'], ['Ctrl+N', 'sc_new'], ['Ctrl+Shift+N', 'sc_new_sticky'], ['Alt+1 / 2 / 3', 'sc_views'], ['/', 'sc_search'], ['Ctrl+Z / Ctrl+Y', 'sc_undo'], ['Esc', 'sc_close'], ['Ctrl+Alt+N', 'sc_global']];
    page.appendChild(section(L('set_shortcuts'), null, h('div', { class: 'kbd-list' }, keys.map(function (k) {
      return h('div', { class: 'kbd-row' }, h('kbd', null, k[0]), h('span', null, L(k[1])));
    }))));

    page.appendChild(h('p', { class: 'muted small center' }, 'DashNote+ · schema v' + st.schemaVersion));
  };
})(typeof window !== 'undefined' ? window : globalThis);
