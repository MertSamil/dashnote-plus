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
    if (m.indexOf('ado-http:') === 0 || m.indexOf('ics-http:') === 0) return L('err_' + m.split(':')[0].replace('-', '_') + '_n', { n: m.split(':')[1] });
    const k = 'err_' + m.replace(/-/g, '_');
    const s = L(k);
    return s === k ? L('err_network') + ' (' + U.truncate(m, 80) + ')' : s;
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
  // [page bg, panel, sidebar, accent, text] per skin for the mini previews (light, dark).
  const SKIN_PREVIEW = {
    classic: [['#f2f2ef', '#ffffff', '#f2f2ef', '#2a57c0', '#17181a'], ['#0f1012', '#17181b', '#0f1012', '#86a8f5', '#ececee']],
    paper: [['#faf6e9', '#fffdf4', '#f1e9cd', '#2c5aa8', '#2b2a24'], ['#1c1b17', '#25241e', '#16150f', '#8fb4f0', '#ece7d6']],
    violet: [['#faf8fd', '#ffffff', '#5c2d91', '#7719aa', '#221a2b'], ['#17131c', '#211b29', '#2b1842', '#c58cf0', '#ede6f5']],
    graphite: [['#eef0f2', '#ffffff', '#e0e3e7', '#3f6791', '#1d2127'], ['#1b1d20', '#24272b', '#141619', '#7fb0dc', '#e3e6ea']],
    sepia: [['#f4ecd8', '#fbf5e6', '#ebe0c5', '#8a5226', '#40311f'], ['#221b13', '#2b2319', '#1b150e', '#d7a566', '#e6d8bc']],
    contrast: [['#ffffff', '#ffffff', '#ffffff', '#0b3d9c', '#000000'], ['#000000', '#000000', '#000000', '#ffd60a', '#ffffff']],
    aurora: [['#f3f4fc', '#ffffffd9', '#e8eafc', '#5558e8', '#14162b'], ['#111226', '#1c1d34', '#17182f', '#8e95ff', '#eceeff']],
    ink: [['#faf9f6', '#ffffff', '#faf9f6', '#111111', '#111111'], ['#0e0e0e', '#161616', '#0e0e0e', '#f1efe9', '#f1efe9']],
    forest: [['#f2f0e8', '#fbfaf5', '#244a34', '#2f7d4f', '#1d2a20'], ['#101611', '#172019', '#0c120d', '#5fcf8a', '#e4ece3']],
    liquid: [['linear-gradient(160deg,#eaf7fc,#d3ecf6)', '#ffffffb8', '#ffffff80', '#0a7aa6', '#0a2233'], ['linear-gradient(160deg,#0a2231,#061722)', '#16384ecc', '#0c2a3d', '#5fd4f4', '#e8f7ff']]
  };
  function skinPicker(current) {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return h('div', { class: 'skin-grid', role: 'group', 'aria-label': L('set_skin') }, S().SKINS.map(function (id) {
      const c = SKIN_PREVIEW[id][dark ? 1 : 0];
      const prev = h('span', { class: 'skin-prev', style: { background: c[0] } },
        h('span', { class: 'sp-side', style: { background: c[2] } }),
        h('span', { class: 'sp-main' },
          h('span', { class: 'sp-bar', style: { background: c[3] } }),
          h('span', { class: 'sp-card', style: { background: c[1] } }, h('span', { class: 'sp-line', style: { background: c[4] } })),
          h('span', { class: 'sp-card', style: { background: c[1] } }, h('span', { class: 'sp-line short', style: { background: c[4] } }))));
      return h('button', { class: 'skin-card' + (id === current ? ' on' : ''), 'aria-pressed': id === current ? 'true' : 'false', dataset: { skin: id }, onclick: function () { S().setSettings({ skin: id }); } },
        prev, h('span', { class: 'skin-name' }, L('skin_' + id)), h('span', { class: 'skin-desc' }, L('skin_' + id + '_d')));
    }));
  }
  /** Theme picker in a dialog (command palette); same cards as Settings. */
  settings.pickSkin = function () {
    if (UI.hasModal()) return;
    const m = UI.modal({ title: L('pal_theme_title'), wide: true });
    const draw = function () { m.body.textContent = ''; m.body.appendChild(skinPicker(S().state.settings.skin || 'classic')); };
    draw();
    m.body.addEventListener('click', function () { setTimeout(draw, 0); });
  };
  function toggle(on, onChange, label) {
    const b = h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label, onclick: function () {
      on = !on; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); onChange(on);
    } }, h('span', { class: 'knob' }));
    return b;
  }
  /** Text input bound to a settings sub-object; saves quietly while typing. */
  function field(key, prop, opts) {
    opts = opts || {};
    const cur = S().state.settings[key][prop];
    const inp = h(opts.area ? 'textarea' : 'input', { class: 'input' + (opts.area ? ' area' : ''), type: opts.type || 'text', value: cur == null ? '' : cur, placeholder: opts.ph || '', autocomplete: 'off', spellcheck: 'false', 'aria-label': opts.label || prop, dataset: { f: key + '.' + prop } });
    if (opts.area) inp.value = cur || '';
    inp.addEventListener('input', function () { const p = {}; p[prop] = inp.value; S().patchSettings(key, p); });
    return inp;
  }
  function busy(btn, fn) {
    btn.disabled = true; btn.classList.add('busy');
    return Promise.resolve().then(fn).then(function (v) { btn.disabled = false; btn.classList.remove('busy'); return v; }, function (e) { btn.disabled = false; btn.classList.remove('busy'); throw e; });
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

  function cloudSection(say) {
    const api = typeof window !== 'undefined' && window.dashAPI && window.dashAPI.cloud;
    const cfg = S().state.settings;
    if (!api) return section(L('set_cloud'), L('set_cloud_desc'), h('p', { class: 'muted small' }, L('cloud_browser_only')));
    const msg = h('div', { class: 'set-msg', id: 'cloud-msg', role: 'status' });
    const body = h('div', { class: 'set-sub', id: 'cloud-body' });
    let prov = 'google', st = null, backups = null;
    const fail = function (e) { say(msg, errText(String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')), true); };
    const refresh = function () { return api.status().then(function (s) { st = s; if (s.provider) prov = s.provider; draw(); }, fail); };
    const run = function (btn, text, fn, ok) {
      say(msg, text); busy(btn, fn).then(function (r) { if (ok) say(msg, ok); return refresh(); }, function (e) { fail(e); return refresh().then(function () { fail(e); }); });
    };
    function draw() {
      body.textContent = '';
      if (!st.encryption) { body.appendChild(h('p', { class: 'set-msg bad' }, L('err_cloud_no_encryption'))); return; }
      const idIn = h('input', { class: 'input', type: 'text', placeholder: st.hasClient ? '••••••••' : '', autocomplete: 'off', spellcheck: 'false', 'aria-label': L('cloud_client_id'), id: 'cloud-id' });
      const secIn = h('input', { class: 'input', type: 'password', placeholder: st.hasClient ? '••••••••' : '', autocomplete: 'off', 'aria-label': L('cloud_client_secret'), id: 'cloud-secret' });
      const saveBtn = h('button', { class: 'btn', id: 'cloud-save', onclick: function () { run(saveBtn, '', function () { return api.setClient(prov, idIn.value, secIn.value); }, L('cloud_saved')); } }, L('cloud_save_client'));
      body.appendChild(row(L('cloud_provider'), null, seg([{ v: 'google', label: L('cloud_google') }, { v: 'microsoft', label: L('cloud_microsoft') }], prov, function (v) { if (!st.connected) { prov = v; draw(); } }, L('cloud_provider'))));
      if (!st.connected) {
        body.appendChild(row(L('cloud_client_id'), L('cloud_client_id_hint'), idIn));
        if (prov === 'google') body.appendChild(row(L('cloud_client_secret'), L('cloud_client_secret_hint'), secIn));
        const conBtn = h('button', { class: 'btn primary', id: 'cloud-connect', disabled: !(st.hasClient && st.provider === prov), onclick: function () { run(conBtn, L('cloud_waiting'), function () { return api.connect(prov); }, L('cloud_connected')); } }, L('cloud_connect'));
        body.appendChild(h('div', { class: 'btn-row' }, saveBtn, conBtn));
      } else {
        const bkBtn = h('button', { class: 'btn primary', id: 'cloud-backup', onclick: function () { run(bkBtn, L('syncing'), function () { return api.backupNow(); }, L('cloud_backed_up')); } }, UI.icon('refresh', 15), L('cloud_backup_now'));
        const dcBtn = h('button', { class: 'btn', id: 'cloud-disconnect', onclick: function () { run(dcBtn, '', function () { return api.disconnect(); }); backups = null; } }, L('cloud_disconnect'));
        body.appendChild(row(L('cloud_auto'), L('cloud_auto_hint'), toggle(!!st.auto, function (on) { api.setAuto(on).then(function (s) { st = s; }, fail); }, L('cloud_auto'))));
        body.appendChild(h('div', { class: 'btn-row' }, bkBtn, dcBtn));
        body.appendChild(h('p', { class: 'muted small' }, L('cloud_last') + ': ' + (st.lastBackup ? U.fmtDateTime(st.lastBackup, cfg.lang) : L('cloud_never'))));
        const sel = h('select', { class: 'input', id: 'cloud-pick', 'aria-label': L('cloud_restore_pick') }, (backups || []).map(function (b) { return h('option', { value: b.name }, b.name + ' · ' + U.fmtDateTime(b.modified, cfg.lang)); }));
        const listBtn = h('button', { class: 'btn', id: 'cloud-list', onclick: function () { busy(listBtn, function () { return api.list(); }).then(function (l) { backups = l; draw(); if (!l.length) say(msg, L('cloud_none')); }, fail); } }, L('cloud_load_list'));
        const rsBtn = h('button', { class: 'btn danger', id: 'cloud-restore', disabled: !(backups && backups.length), onclick: function () {
          UI.confirm({ title: L('cloud_restore'), text: L('cloud_restore_confirm'), ok: L('cloud_restore'), danger: true }).then(function (ok) { if (ok) { busy(rsBtn, function () { return api.restore(sel.value); }).then(function () { say(msg, L('cloud_restored')); }, fail); } });
        } }, L('cloud_restore'));
        body.appendChild(row(L('cloud_restore_pick'), null, h('div', { class: 'btn-row' }, listBtn, sel, rsBtn)));
      }
      if (st.lastError) say(msg, errText(st.lastError), true);
      body.appendChild(msg);
      body.appendChild(h('p', { class: 'muted small' }, L('cloud_note')));
    }
    refresh();
    return section(L('set_cloud'), L('set_cloud_desc'), body);
  }

  function timeSection(c) {
    const set = function (patch) { S().patchSettings('time', patch); };
    const names = L('dow_short').split(','); // Sunday first, like Date.getDay()
    const days = h('div', { class: 'seg', role: 'group', 'aria-label': L('set_days') }, [1, 2, 3, 4, 5, 6, 0].map(function (n) {
      let on = c.days.indexOf(n) >= 0;
      const b = h('button', { class: 'seg-btn' + (on ? ' on' : ''), 'aria-pressed': String(on), dataset: { v: String(n) }, onclick: function () {
        on = !on; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        const rest = S().state.settings.time.days.filter(function (d) { return d !== n; });
        set({ days: on ? rest.concat(n) : rest });
      } }, names[n]);
      return b;
    }));
    const clock = function (key, label) {
      return h('input', { class: 'input time', type: 'time', id: 'work-' + key, 'aria-label': label, value: c[key], onchange: function () {
        const patch = {}; patch[key] = this.value;
        if (this.value) set(patch);
      } });
    };
    const hours = h('div', { class: 'set-sub' + (c.workOnly ? '' : ' hidden'), id: 'work-hours' },
      row(L('set_days'), null, days),
      row(L('set_hours'), null, h('div', { class: 'btn-row' }, clock('from', L('hours_from')), h('span', { class: 'muted' }, '–'), clock('to', L('hours_to')))));
    return section(L('set_time'), L('set_time_d'), [
      row(L('set_work'), null, toggle(c.workOnly, function (on) { set({ workOnly: on }); hours.classList.toggle('hidden', !on); }, L('set_work'))),
      hours,
      row(L('set_apponly'), L('set_apponly_d'), toggle(c.appOnly, function (on) { set({ appOnly: on }); }, L('set_apponly')))
    ]);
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
    return section([L('set_remind'), h('span', { class: 'chip acc badge' }, L('badge_new'))], L('set_remind_d'), [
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
    const a = cfg.ado, ics = cfg.ics;
    const adoMsg = h('div', { class: 'set-msg', id: 'ado-msg', role: 'status' });
    const icsMsg = h('div', { class: 'set-msg', id: 'ics-msg', role: 'status' });
    const say = function (el, text, bad) { el.textContent = text; el.className = 'set-msg ' + (bad ? 'bad' : 'ok'); };

    main.appendChild(h('div', { class: 'view-head' }, h('div', { class: 'view-title' }, h('h1', null, L('nav_settings')))));
    const page = h('div', { class: 'settings' });
    main.appendChild(page);

    // General
    page.appendChild(section(L('set_general'), null, [
      h('div', { class: 'set-block' }, h('div', { class: 'set-label' }, L('set_skin')), skinPicker(cfg.skin || 'classic')),
      row(L('set_theme'), null, seg([{ v: 'system', label: L('theme_system') }, { v: 'light', label: L('theme_light') }, { v: 'dark', label: L('theme_dark') }], cfg.theme, function (v) { S().setSettings({ theme: v }); }, L('set_theme'))),
      row(L('set_language'), null, seg([{ v: 'tr', label: 'Türkçe' }, { v: 'en', label: 'English' }], cfg.lang || 'tr', function (v) { S().setSettings({ lang: v }); }, L('set_language'))),
      row(L('set_motion'), L('set_motion_d'), toggle(cfg.motion !== false, function (on) { S().setSettings({ motion: on }); }, L('set_motion'))),
      window.dashAPI ? row(L('set_scale'), L('set_scale_d'), seg([{ v: 'auto', label: L('scale_auto') }].concat([100, 110, 125, 150, 175].map(function (n) { return { v: n, label: n + '%' }; })), cfg.uiScale || 'auto', function (v) { S().setSettings({ uiScale: v }); }, L('set_scale'))) : null,
      window.dashAPI ? row(L('set_spell'), L('set_spell_d'), toggle(cfg.spell === true, function (on) { S().setSettings({ spell: on }); }, L('set_spell'))) : null
    ]));

    page.appendChild(remindSection(cfg.remind, say));
    page.appendChild(timeSection(cfg.time));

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

    // Cloud backup (desktop app only; tokens live in the main process)
    page.appendChild(cloudSection(say));

    // Mobile Inbox Bridge (inbox.md)
    const inb = cfg.inbox || {};
    const inbMsg = h('div', { class: 'set-msg', id: 'inbox-msg', role: 'status' });
    const inbPath = h('code', { class: 'inbox-path muted small', id: 'inbox-path' }, inb.localPath || L('inbox_path_none'));
    const inbSyncBtn = h('button', {
      class: 'btn primary', id: 'inbox-sync', type: 'button',
      onclick: function () {
        say(inbMsg, L('syncing'));
        busy(inbSyncBtn, function () { return DN.inbox.syncNow(); })
          .then(function (r) {
            say(document.getElementById('inbox-msg') || inbMsg, r.added ? L('inbox_imported', { n: r.added }) : L('inbox_none'));
          }, function (e) { say(document.getElementById('inbox-msg') || inbMsg, errText(e), true); });
      }
    }, UI.icon('refresh', 15), L('inbox_sync_now'));
    const inbPaste = h('textarea', { class: 'input area', id: 'inbox-paste', placeholder: L('inbox_paste_ph'), 'aria-label': L('inbox_paste_hdr') });
    const inbPasteBtn = h('button', {
      class: 'btn', id: 'inbox-import-paste', type: 'button',
      onclick: function () {
        if (!inbPaste.value.trim()) return;
        const text = inbPaste.value;
        inbPaste.value = '';
        const res = DN.inbox.importText(text);
        say(document.getElementById('inbox-msg') || inbMsg, res.added ? L('inbox_imported', { n: res.added }) : L('inbox_none'));
      }
    }, L('inbox_paste_btn'));
    page.appendChild(section(L('inbox_hdr'), L('inbox_desc'), [
      row(L('inbox_enable'), null, toggle(!!inb.enabled, function (v) { S().patchSettings('inbox', { enabled: v }); }, L('inbox_enable'))),
      window.dashAPI && window.dashAPI.pickInboxFile ? row(L('inbox_pick'), inbPath, h('div', { class: 'btn-row' },
        h('button', {
          class: 'btn', id: 'inbox-pick', type: 'button',
          onclick: function () {
            window.dashAPI.pickInboxFile().then(function (p) {
              if (!p) return;
              S().patchSettings('inbox', { localPath: p, enabled: true });
              inbPath.textContent = p;
            });
          }
        }, UI.icon('folder', 15), L('inbox_pick')),
        inb.localPath ? h('button', {
          class: 'btn ghost', id: 'inbox-clear-path', type: 'button',
          onclick: function () { S().patchSettings('inbox', { localPath: '' }); inbPath.textContent = L('inbox_path_none'); }
        }, L('inbox_clear_path')) : null)) : null,
      window.dashAPI && window.dashAPI.cloud ? row(L('inbox_use_cloud'), null, toggle(!!inb.useCloud, function (v) { S().patchSettings('inbox', { useCloud: v }); }, L('inbox_use_cloud'))) : null,
      row(L('inbox_mark_done'), null, toggle(inb.clearAfterImport !== false, function (v) { S().patchSettings('inbox', { clearAfterImport: v }); }, L('inbox_mark_done'))),
      window.dashAPI ? h('div', { class: 'btn-row' }, inbSyncBtn) : null,
      row(L('inbox_paste_hdr'), null, inbPaste),
      h('div', { class: 'btn-row' }, inbPasteBtn),
      inbMsg,
      inb.lastSync ? h('p', { class: 'muted small' }, L('last_sync') + ': ' + U.fmtDateTime(inb.lastSync, cfg.lang)) : null
    ]));

    // Azure DevOps
    const testBtn = h('button', { class: 'btn', id: 'ado-test', onclick: function () {
      say(adoMsg, L('testing'));
      busy(testBtn, function () { return DN.ado.testConnection(S().state.settings.ado); })
        .then(function () { say(adoMsg, L('ado_connected')); }, function (e) { say(adoMsg, errText(e), true); });
    } }, L('test_connection'));
    const syncBtn = h('button', { class: 'btn primary', id: 'ado-sync', onclick: function () {
      say(adoMsg, L('syncing'));
      busy(syncBtn, function () { return DN.ado.sync(); })
        .then(function (r) { say(adoMsg, L('sync_done', { added: r.added, updated: r.updated })); DN.app.render(); }, function (e) { say(adoMsg, errText(e), true); });
    } }, UI.icon('refresh', 15), L('sync_now'));
    const adoBody = h('div', { class: 'set-sub' + (a.enabled ? '' : ' hidden'), id: 'ado-body' },
      row(L('ado_org'), L('ado_org_hint'), field('ado', 'org', { ph: 'my-org', label: L('ado_org') })),
      row(L('ado_project'), L('optional'), field('ado', 'project', { ph: 'My Project', label: L('ado_project') })),
      row(L('ado_pat'), L('ado_pat_hint'), field('ado', 'pat', { type: 'password', ph: '••••••••', label: L('ado_pat') })),
      row(L('ado_wiql'), L('ado_wiql_hint'), field('ado', 'wiql', { area: true, ph: DN.ado.DEFAULT_WIQL, label: L('ado_wiql') })),
      row(L('ado_push'), L('ado_push_hint'), toggle(!!a.pushStatus, function (v) { S().patchSettings('ado', { pushStatus: v }); }, L('ado_push'))),
      row(L('ado_states'), null, h('div', { class: 'state-grid' }, field('ado', 'stateTodo', { label: L('s_todo') }), field('ado', 'stateDoing', { label: L('s_doing') }), field('ado', 'stateDone', { label: L('s_done') }))),
      h('div', { class: 'btn-row' }, testBtn, syncBtn),
      adoMsg,
      a.lastSync ? h('p', { class: 'muted small' }, L('last_sync') + ': ' + U.fmtDateTime(a.lastSync, cfg.lang)) : null,
      h('p', { class: 'muted small' }, L('ado_pat_storage')));
    page.appendChild(section(L('set_ado'), L('set_ado_desc'), [
      row(L('enable'), null, toggle(!!a.enabled, function (v) { S().patchSettings('ado', { enabled: v }); adoBody.classList.toggle('hidden', !v); DN.app.refreshNav && DN.app.refreshNav(); }, L('set_ado'))),
      adoBody]));

    // Calendar / ICS
    const icsBtn = h('button', { class: 'btn', id: 'ics-fetch', onclick: function () {
      say(icsMsg, L('syncing'));
      busy(icsBtn, function () { return DN.cal.fetch(S().state.settings.ics.url); })
        .then(function (ev) { say(icsMsg, L('ics_loaded', { n: ev.length })); }, function (e) { say(icsMsg, errText(e), true); });
    } }, L('ics_fetch'));
    const paste = h('textarea', { class: 'input area', id: 'ics-text', placeholder: 'BEGIN:VCALENDAR …', 'aria-label': L('ics_paste') });
    const pasteBtn = h('button', { class: 'btn', id: 'ics-load', onclick: function () {
      try { const ev = DN.cal.setFromText(paste.value); say(icsMsg, L('ics_loaded', { n: ev.length })); paste.value = ''; } catch (e) { say(icsMsg, errText(e), true); }
    } }, L('ics_load_text'));
    const icsBody = h('div', { class: 'set-sub' + (ics.enabled ? '' : ' hidden'), id: 'ics-body' },
      row(L('ics_url'), L('ics_url_hint'), field('ics', 'url', { ph: 'https://…/calendar.ics', label: L('ics_url') })),
      h('div', { class: 'btn-row' }, icsBtn),
      row(L('ics_paste'), L('ics_paste_hint'), paste),
      h('div', { class: 'btn-row' }, pasteBtn),
      icsMsg,
      ics.lastFetch ? h('p', { class: 'muted small' }, L('ics_count', { n: (ics.events || []).length }) + ' · ' + U.fmtDateTime(ics.lastFetch, cfg.lang)) : null);
    page.appendChild(section(L('set_ics'), L('set_ics_desc'), [
      row(L('enable'), null, toggle(!!ics.enabled, function (v) { S().patchSettings('ics', { enabled: v }); icsBody.classList.toggle('hidden', !v); }, L('set_ics'))),
      icsBody]));

    // Shortcuts
    const keys = [['Ctrl+K', 'sc_palette'], ['Ctrl+N', 'sc_new'], ['Ctrl+Shift+N', 'sc_new_sticky'], ['Alt+1 / 2 / 3', 'sc_views'], ['/', 'sc_search'], ['Ctrl+Z / Ctrl+Y', 'sc_undo'], ['Esc', 'sc_close'], ['Ctrl+Alt+N', 'sc_global']];
    page.appendChild(section(L('set_shortcuts'), null, h('div', { class: 'kbd-list' }, keys.map(function (k) {
      return h('div', { class: 'kbd-row' }, h('kbd', null, k[0]), h('span', null, L(k[1])));
    }))));

    page.appendChild(h('p', { class: 'muted small center' }, 'DashNote+ · schema v' + st.schemaVersion));
  };
})(typeof window !== 'undefined' ? window : globalThis);
