/* Notes: list + Markdown editor, templates, meeting panel. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const V = { q: '', sel: U.ui('notes').sel || null, mode: 'split', flush: null };
  const api = DN.notes = {};

  // ---- templates (bodies are localised here to keep the dictionary small) ----
  const TPL = {
    blank: { tr: ['', ''], en: ['', ''] },
    meeting: {
      tr: ['Toplantı notu', '**Tarih:** {date}\n**Katılımcılar:** \n**Konum:** {loc}\n\n## Gündem\n- \n\n## Notlar\n- \n\n## Kararlar\n- \n\n## Aksiyonlar\n- [ ] \n'],
      en: ['Meeting notes', '**Date:** {date}\n**Attendees:** \n**Location:** {loc}\n\n## Agenda\n- \n\n## Notes\n- \n\n## Decisions\n- \n\n## Action items\n- [ ] \n']
    },
    standup: {
      tr: ['Günlük durum', '## Dün\n- \n\n## Bugün\n- \n\n## Engeller\n- \n'],
      en: ['Daily standup', '## Yesterday\n- \n\n## Today\n- \n\n## Blockers\n- \n']
    },
    retro: {
      tr: ['Retrospektif', '## İyi giden\n- \n\n## Gelişebilecek\n- \n\n## Denenecekler\n- [ ] \n'],
      en: ['Retrospective', '## Went well\n- \n\n## To improve\n- \n\n## Try next\n- [ ] \n']
    },
    one: {
      tr: ['Birebir görüşme', '**Tarih:** {date}\n\n## Konuşulanlar\n- \n\n## Geri bildirim\n- \n\n## Aksiyonlar\n- [ ] \n'],
      en: ['1:1 meeting', '**Date:** {date}\n\n## Discussed\n- \n\n## Feedback\n- \n\n## Action items\n- [ ] \n']
    },
    tech: {
      tr: ['Teknik doküman', '## Özet\n\n## Amaç\n\n## Tasarım\n\n```\nkod / şema\n```\n\n## Açık sorular\n- \n\n## Referanslar\n- \n'],
      en: ['Technical doc', '## Summary\n\n## Goal\n\n## Design\n\n```\ncode / diagram\n```\n\n## Open questions\n- \n\n## References\n- \n']
    },
    project: {
      tr: ['Proje özeti', '## Hedef\n\n## Kapsam\n- \n\n## Paydaşlar\n- \n\n## Kilometre taşları\n- [ ] \n\n## Riskler\n- \n'],
      en: ['Project brief', '## Goal\n\n## Scope\n- \n\n## Stakeholders\n- \n\n## Milestones\n- [ ] \n\n## Risks\n- \n']
    }
  };
  api.TEMPLATES = Object.keys(TPL);

  api.create = function (opts) {
    opts = opts || {};
    const lang = S().state.settings.lang === 'en' ? 'en' : 'tr';
    const tpl = TPL[opts.template || 'blank'] || TPL.blank;
    const date = U.fmtDateTime(Date.now(), lang);
    const body = tpl[lang][1].replace('{date}', opts.date || date).replace('{loc}', opts.loc || '');
    const title = opts.title || (opts.template && opts.template !== 'blank' ? tpl[lang][0] + ' – ' + U.fmtShort(Date.now(), lang) : '');
    const note = S().add('notes', { title: title, body: opts.body != null ? opts.body : body, folderId: opts.folderId || null, pinned: false });
    V.sel = note.id; V.focusTitle = !title;
    return note;
  };
  api.duplicate = function (n) {
    const d = S().add('notes', { title: ((n.title || L('untitled')) + ' ' + L('copy_suffix')).slice(0, 200), body: n.body || '', html: n.html || undefined, hv: n.hv || undefined, folderId: n.folderId || null, pinned: false });
    V.sel = d.id; DN.app.render(); UI.toast(L('duplicated'));
    return d;
  };
  api.select = function (id) { if (V.flush) V.flush(); V.sel = id; DN.app.render(); };
  api.openOrCreate = function (title, ctx) {
    const clean = String(title || '').trim();
    if (!clean) return null;
    const existing = DN.graph && DN.graph.findNoteByTitle ? DN.graph.findNoteByTitle(S().live('notes'), clean) : null;
    if (existing) {
      if (V.flush) V.flush();
      V.sel = existing.id;
      location.hash = '#/notes/all';
      DN.app.render();
      return existing;
    }
    const created = api.create(Object.assign({}, ctx || {}, { title: clean.slice(0, 200), body: '' }));
    location.hash = '#/notes/all';
    DN.app.render();
    return created;
  };
  api.title = function (route) {
    if (route.filter === 'pinned') return L('n_pinned');
    if (route.filter === 'f') { const f = S().get('folders', route.arg); return f ? f.name : L('n_all'); }
    if (route.filter === 'unfiled') return L('n_unfiled');
    return L('n_all');
  };

  function filtered(route) {
    let list = S().live('notes');
    const folderOk = function (n) { if (!n.folderId) return true; const f = S().get('folders', n.folderId); return f && !f.deletedAt; };
    list = list.filter(folderOk);
    if (route.filter === 'pinned') list = list.filter(function (n) { return n.pinned; });
    else if (route.filter === 'f') list = list.filter(function (n) { return n.folderId === route.arg; });
    else if (route.filter === 'unfiled') list = list.filter(function (n) { return !n.folderId; });
    if (V.q.trim()) {
      const words = U.norm(V.q).split(/\s+/);
      list = list.filter(function (n) { const hay = U.norm(n.title + ' ' + n.body); return words.every(function (w) { return hay.indexOf(w) >= 0; }); });
    }
    return list.sort(function (a, b) { return (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt); });
  }

  function noteItem(n) {
    const p = U.plain(n.body);
    const el = h('button', { class: 'nitem' + (n.id === V.sel ? ' sel' : ''), dataset: { id: n.id }, onclick: function () { api.select(n.id); } },
      h('div', { class: 'nitem-top' },
        n.pinned ? h('span', { class: 'pin-ico' }, UI.icon('pin', 12)) : null,
        h('span', { class: 'nitem-title' }, n.title || L('untitled')),
        h('span', { class: 'nitem-time' }, U.fmtShort(n.updatedAt, S().state.settings.lang))),
      h('div', { class: 'nitem-sub' }, h('span', { class: 'nitem-prev' }, U.truncate(p, 80))));
    UI.contextMenu(el, function () { return noteMenu(n.id); });
    return el;
  }

  function meetingPanel() {
    if (!S().state.settings.ics.url && !(S().state.settings.ics.events || []).length) return null;
    const evs = DN.cal.upcoming(4);
    if (!evs.length) return null;
    const lang = S().state.settings.lang;
    return h('div', { class: 'panel meet' }, h('div', { class: 'panel-head' }, UI.icon('calendar', 14), h('span', null, L('upcoming'))),
      evs.map(function (ev) {
        return h('div', { class: 'meet-row' },
          h('div', { class: 'meet-main' }, h('div', { class: 'meet-title' }, ev.summary || L('untitled')), h('div', { class: 'muted small' }, ev.allDay ? U.fmtShort(ev.start, lang) : U.fmtDateTime(ev.start, lang))),
          h('button', { class: 'btn sm', title: L('meeting_note'), onclick: function () {
            const note = api.create({ template: 'meeting', title: (ev.summary || L('untitled')) + ' – ' + U.fmtShort(ev.start, lang), date: ev.allDay ? U.fmtShort(ev.start, lang) : U.fmtDateTime(ev.start, lang), loc: ev.location || '', folderId: null });
            if (ev.description && ev.description.trim()) S().update('notes', note.id, { body: note.body + '\n> ' + U.truncate(ev.description.replace(/\s+/g, ' '), 300) + '\n' }, true);
            DN.app.render();
          } }, UI.icon('note', 14), L('meeting_note')));
      }));
  }

  // ---- menus (editor header and right-click) -------------------------------
  const flushOpen = function () { if (V.flush) V.flush(); };
  const noteById = function (id) { return S().get('notes', id); };
  const markdownOf = function (n) { return (n.title ? '# ' + n.title + '\n\n' : '') + n.body; };
  function folderItems(id) {
    const move = function (folderId) { return function () { flushOpen(); S().update('notes', id, { folderId: folderId }); }; };
    return [{ label: L('n_unfiled'), checked: !noteById(id).folderId, onClick: move(null) }]
      .concat(S().live('folders').map(function (f) { return { label: f.name, icon: 'folder', checked: noteById(id).folderId === f.id, onClick: move(f.id) }; }));
  }
  function noteActions(id) {
    const fresh = function () { flushOpen(); return noteById(id); };
    return [
      { label: L('copy_md'), icon: 'copy', act: 'copy-md', onClick: function () { UI.copy(markdownOf(fresh())); } },
      { label: L('export_md'), icon: 'download', onClick: function () { const n = fresh(); U.download(U.safeName(n.title || 'note') + '.md', markdownOf(n), 'text/markdown'); } },
      { label: L('print_note'), icon: 'note', onClick: function () { if (V.sel !== id) api.select(id); else flushOpen(); window.print(); } },
      { label: L('to_sticky'), icon: 'sticky', act: 'sticky', onClick: function () { DN.stickies.fromNote(fresh()); } },
      { label: L('duplicate'), icon: 'copy', act: 'dup', onClick: function () { api.duplicate(fresh()); } },
      { sep: true },
      { label: L('delete'), icon: 'trash', danger: true, act: 'del', onClick: function () { api.remove(noteById(id)); } }
    ];
  }
  function noteMenu(id) {
    const n = noteById(id);
    if (!n || n.deletedAt) return null;
    return [
      V.sel === id ? null : { label: L('open'), icon: 'edit', act: 'open', onClick: function () { api.select(id); } },
      { label: L(n.pinned ? 'unpin' : 'pin'), icon: 'pin', act: 'pin', onClick: function () { flushOpen(); S().update('notes', id, { pinned: !noteById(id).pinned }); } },
      { label: L('move_to'), icon: 'folder', act: 'move', sub: function () { return folderItems(id); } },
      { sep: true }
    ].filter(Boolean).concat(noteActions(id));
  }
  const folderOf = function (route) { return route.filter === 'f' ? route.arg : null; };
  function newNote(route, template) { api.create({ template: template, folderId: folderOf(route) }); DN.app.render(); }
  function templateItems(route) {
    return api.TEMPLATES.map(function (id) { return { label: L('tpl_' + id), icon: id === 'blank' ? 'plus' : 'note', onClick: function () { newNote(route, id); } }; });
  }
  api.areaMenu = function (route) {
    return [
      { label: L('new_note'), icon: 'plus', act: 'new', onClick: function () { newNote(route); } },
      { label: L('templates'), icon: 'sparkle', act: 'tpl', sub: function () { return templateItems(route); } }
    ];
  };

  // ---- editor ------------------------------------------------------------------
  function editor(note) {
    const st = S();
    const pending = {}; let timer = null;
    const flush = function () {
      clearTimeout(timer); timer = null;
      const patch = Object.assign({}, pending); Object.keys(pending).forEach(function (k) { delete pending[k]; });
      if (patch.__rte) { delete patch.__rte; Object.assign(patch, DN.rte.fields(rte.value(), 'body')); }
      if (!Object.keys(patch).length) return;
      if (st.get('notes', note.id)) st.update('notes', note.id, patch, true);
    };
    V.flush = function () { flush(); };
    const queue = function (patch) {
      Object.assign(pending, patch); clearTimeout(timer);
      timer = setTimeout(function () { flush(); refreshListItem(); }, 400);
    };
    const cur = function () { return st.get('notes', note.id) || note; };
    const refreshListItem = function () {
      const el = document.querySelector('.nitem[data-id="' + note.id + '"]');
      const n = cur(); if (!el) return;
      const t = el.querySelector('.nitem-title'); if (t) t.textContent = n.title || L('untitled');
      const pv = el.querySelector('.nitem-prev'); if (pv) pv.textContent = U.truncate(U.plain(n.body).replace(/\s+/g, ' '), 70);
    };

    const title = h('input', { class: 'n-title', type: 'text', maxlength: 200, placeholder: L('note_title_ph'), 'aria-label': L('title'), value: note.title });
    title.addEventListener('input', function () { queue({ title: title.value }); });
    title.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); rte.focus(); } });

    const rte = DN.rte.create({
      html: DN.rte.htmlFor(note, 'body'), tools: 'full', placeholder: L('note_body_ph'), label: L('note_body_ph'),
      onInput: function () { queue({ __rte: true }); paintLinks(); },
      onBlur: function () { flush(); refreshListItem(); }
    });
    title.addEventListener('blur', function () { flush(); refreshListItem(); });

    // Sync inline li[data-tid] check items bidirectionally with store tasks
    const syncInlineChecks = function () {
      rte.body.querySelectorAll('li[data-tid]').forEach(function (li) {
        const tid = li.getAttribute('data-tid'), t = st.get('tasks', tid);
        if (!t || t.deletedAt) return;
        if (t.status === 'done') li.setAttribute('data-done', '1');
        else li.removeAttribute('data-done');
      });
    };
    syncInlineChecks();
    rte.body.addEventListener('click', function (e) {
      const li = e.target.closest && e.target.closest('ul.rte-check > li[data-tid]');
      if (li && e.target === li && e.clientX - li.getBoundingClientRect().left < 28) {
        const t = st.get('tasks', li.getAttribute('data-tid'));
        if (t && !t.deletedAt && DN.tasks) setTimeout(function () { DN.tasks.toggleDone(t); paintLiveActions(); }, 0);
      }
    });

    // Live linked tasks panel inside this note
    const actionsBox = h('section', { class: 'note-actions-box', 'aria-label': L('note_live_tasks') });
    const linksBox = h('section', { class: 'note-links-box', 'aria-label': L('note_links_hdr') });
    const filesBox = h('div', { class: 'note-files-box' });

    const paintLiveActions = function () {
      U.clear(actionsBox);
      const linked = st.live('tasks').filter(function (t) { return t.sourceNoteId === note.id; })
        .sort(function (a, b) { return ((a.status === 'done') - (b.status === 'done')) || (b.order - a.order); });
      const headAct = h('div', { class: 'note-sec-head' },
        UI.icon('done', 14),
        h('span', null, L('note_live_tasks')),
        linked.length ? h('span', { class: 'count-pill' }, String(linked.filter(function (t) { return t.status !== 'done'; }).length)) : null);
      const listEl = h('div', { class: 'note-live-list' }, linked.map(function (t) {
        const lang = st.state.settings.lang;
        return h('div', { class: 'note-live-row' + (t.status === 'done' ? ' done' : ''), dataset: { id: t.id } },
          h('button', {
            class: 'check s-' + t.status, type: 'button', role: 'checkbox',
            'aria-checked': t.status === 'done' ? 'true' : 'false',
            'aria-label': t.status === 'done' ? L('mark_open') : L('mark_done'),
            onclick: function () { DN.tasks.toggleDone(t); syncInlineChecks(); paintLiveActions(); }
          }, t.status === 'done' ? UI.icon('check', 12) : null),
          h('button', {
            class: 'note-live-title', type: 'button',
            onclick: function () {
              flush();
              DN.drawer.open(t.id);
            }
          }, t.title || L('untitled')),
          t.due ? h('span', { class: 'chip due ' + (U.dueState(t) || '') }, U.fmtDue(t, lang)) : null);
      }));
      const liveIn = h('input', { class: 'input note-live-in', type: 'text', maxlength: 300, placeholder: L('note_live_ph'), 'aria-label': L('note_live_ph') });
      const addLive = function () {
        const v = liveIn.value.trim();
        if (!v || !DN.tasks) return;
        flush();
        const task = DN.tasks.create(v, { sourceNoteId: note.id });
        if (task) { liveIn.value = ''; paintLiveActions(); liveIn.focus(); }
      };
      liveIn.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addLive(); } });
      actionsBox.appendChild(headAct);
      if (linked.length) actionsBox.appendChild(listEl);
      actionsBox.appendChild(h('div', { class: 'note-live-add' }, liveIn, h('button', { class: 'btn sm', type: 'button', onclick: addLive }, L('add'))));
    };

    const paintLinks = function () {
      U.clear(linksBox);
      if (!DN.graph) return;
      const mdNow = rte.value().md;
      const outgoing = DN.graph.extractWikiLinks(mdNow);
      const bl = DN.graph.backlinks(st.live('notes'), st.live('tasks'), note.id);
      if (!outgoing.length && !bl.notes.length) { linksBox.hidden = true; return; }
      linksBox.hidden = false;
      linksBox.appendChild(h('div', { class: 'note-sec-head' }, UI.icon('link', 14), h('span', null, L('note_links_hdr'))));
      const row = h('div', { class: 'wiki-pills' });
      outgoing.forEach(function (lt) {
        const exists = !!DN.graph.findNoteByTitle(st.live('notes'), lt);
        row.appendChild(h('button', {
          class: 'wiki-pill' + (exists ? '' : ' ghost-link'), type: 'button',
          onclick: function () { flush(); api.openOrCreate(lt, { folderId: cur().folderId || null }); }
        }, UI.icon('link', 12), h('span', null, '[[' + lt + ']]')));
      });
      bl.notes.forEach(function (bn) {
        row.appendChild(h('button', {
          class: 'wiki-pill backlink', type: 'button',
          onclick: function () { flush(); api.select(bn.id); }
        }, UI.icon('backlink', 12), h('span', null, bn.title || L('untitled'))));
      });
      linksBox.appendChild(row);
    };

    const paintFiles = function () {
      U.clear(filesBox);
      filesBox.appendChild(UI.fileCards(cur().files, function (files) {
        flush();
        st.update('notes', note.id, { files: files });
        paintFiles();
      }));
    };

    paintLiveActions();
    paintLinks();
    paintFiles();

    const insertLinkMenu = function (ev) {
      const others = st.live('notes').filter(function (n) { return n.id !== note.id; });
      if (!others.length) { UI.toast(L('note_no_other')); return; }
      UI.menu(ev.currentTarget, others.slice(0, 25).map(function (n) {
        return { label: n.title || L('untitled'), icon: 'note', onClick: function () { rte.insertText('[[' + (n.title || L('untitled')) + ']] '); paintLinks(); } };
      }), { alignRight: true, minWidth: 220 });
    };

    const moveMenu = function (ev) { UI.menu(ev.currentTarget, folderItems(note.id), { alignRight: true }); };
    const fname = note.folderId && st.get('folders', note.folderId) && !st.get('folders', note.folderId).deletedAt ? st.get('folders', note.folderId).name : L('n_unfiled');

    const head = h('div', { class: 'n-head' },
      h('button', { class: 'btn sm back-btn', onclick: function () { flush(); V.sel = null; DN.app.render(); } }, UI.icon('arrow', 14), L('back')),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn sm ghost', id: 'n-wiki-insert', title: L('note_insert_link'), onclick: insertLinkMenu }, UI.icon('link', 14), L('note_insert_link')),
      h('button', { class: 'icon-btn', id: 'n-pin', title: cur().pinned ? L('unpin') : L('pin'), 'aria-label': cur().pinned ? L('unpin') : L('pin'), 'aria-pressed': cur().pinned ? 'true' : 'false', onclick: function () { flush(); st.update('notes', note.id, { pinned: !cur().pinned }); } }, UI.icon('pin', 17)),
      h('button', { class: 'btn sm', id: 'n-folder', onclick: moveMenu }, UI.icon('folder', 14), fname),
      h('button', { class: 'icon-btn', id: 'n-more', title: L('more'), 'aria-label': L('more'), onclick: function (ev) { UI.menu(ev.currentTarget, noteActions(note.id), { alignRight: true }); } }, UI.icon('more', 17)));

    const el = h('div', { class: 'editor' }, head,
      h('div', { class: 'editor-inner' }, title, rte.el, actionsBox, linksBox, filesBox,
        h('div', { class: 'n-foot muted small' }, L('updated') + ': ' + U.fmtDateTime(note.updatedAt, st.state.settings.lang))));
    UI.contextMenu(el, function () { return noteMenu(note.id); });
    if (V.focusTitle) { V.focusTitle = false; setTimeout(function () { title.focus(); }, 0); }
    return el;
  }

  api.remove = function (n) {
    if (V.flush) V.flush();
    S().trash('notes', n.id);
    if (V.sel === n.id) V.sel = null;
    DN.app.render();
    UI.toast(L('note_deleted'), { action: { label: L('undo'), fn: function () { S().restore('notes', n.id); V.sel = n.id; DN.app.render(); } } });
  };

  api.render = function (main, route) {
    const list = filtered(route);
    if (V.sel && !S().get('notes', V.sel)) V.sel = null;
    if (V.sel && S().get('notes', V.sel).deletedAt) V.sel = null;
    const all = S().live('notes');
    U.ui('notes', { sel: V.sel });

    const search = h('input', { class: 'input search-in', id: 'note-filter', type: 'search', placeholder: L('filter_ph'), 'aria-label': L('filter_ph'), value: V.q });
    search.addEventListener('input', function () { V.q = search.value; const pos = search.selectionStart; DN.app.render(); const n = document.getElementById('note-filter'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } });

    const newMenu = function (ev) {
      UI.menu(ev.currentTarget, [{ header: L('templates') }].concat(templateItems(route)), { alignRight: true });
    };

    const col = h('div', { class: 'ncol' },
      h('div', { class: 'view-head compact' },
        h('div', { class: 'view-title' }, h('h1', null, api.title(route)), h('span', { class: 'count-pill' }, String(list.length)))),
      h('div', { class: 'ncol-tools' }, search,
        h('button', { class: 'btn primary', id: 'new-note', onclick: function () { api.create({ folderId: route.filter === 'f' ? route.arg : null }); DN.app.render(); } }, UI.icon('plus', 15), L('new_note')),
        h('button', { class: 'icon-btn', id: 'new-note-tpl', title: L('templates'), 'aria-label': L('templates'), onclick: newMenu }, UI.icon('sparkle', 16))),
      meetingPanel(),
      h('div', { class: 'nlist' }, list.length ? UI.progressive(document.createDocumentFragment(), list, noteItem, 'nl|' + location.hash + '|' + V.q)
        : (V.q.trim() ? UI.empty('search', L('no_results'), L('no_results_hint'))
          : (!all.length ? UI.empty('note', L('empty_notes_title'), L('empty_notes_text'), h('button', { class: 'btn primary', onclick: function () { api.create({}); DN.app.render(); } }, UI.icon('plus', 15), L('new_note')))
            : UI.empty('note', L('empty_list_title'), L('empty_list_text'))))));

    const sel = V.sel && S().get('notes', V.sel);
    const pane = sel ? editor(sel) : h('div', { class: 'editor empty-pane' }, UI.empty('note', L('pick_note_title'), L('pick_note_text')));
    main.appendChild(h('div', { class: 'notes-layout' + (sel ? ' has-sel' : '') }, col, pane));
  };

  DN.views = DN.views || {};
  DN.views.notes = api;
})(typeof window !== 'undefined' ? window : globalThis);
