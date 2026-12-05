/* Notes: list + Markdown editor, templates, meeting panel. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const V = { q: '', sel: null, mode: 'split', flush: null };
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
  api.select = function (id) { if (V.flush) V.flush(); V.sel = id; DN.app.render(); };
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

  // ---- editor helpers --------------------------------------------------------
  function fire(ta) { ta.dispatchEvent(new Event('input', { bubbles: true })); }
  function wrap(ta, pre, post, ph) {
    const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
    const sel = v.slice(s, e) || ph || '';
    ta.value = v.slice(0, s) + pre + sel + post + v.slice(e);
    ta.focus(); ta.setSelectionRange(s + pre.length, s + pre.length + sel.length); fire(ta);
  }
  function prefixLines(ta, pre) {
    const v = ta.value; let s = ta.selectionStart, e = ta.selectionEnd;
    const ls = v.lastIndexOf('\n', s - 1) + 1; let le = v.indexOf('\n', e); if (le < 0) le = v.length;
    const block = v.slice(ls, le).split('\n');
    const all = block.every(function (l) { return l.indexOf(pre) === 0; });
    const out = block.map(function (l) { return all ? l.slice(pre.length) : pre + l; }).join('\n');
    ta.value = v.slice(0, ls) + out + v.slice(le);
    ta.focus(); ta.setSelectionRange(ls, ls + out.length); fire(ta);
  }
  function link(ta) {
    const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e) || L('ed_link_text');
    const ins = '[' + sel + '](https://)';
    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(e);
    ta.focus(); const a = s + sel.length + 3; ta.setSelectionRange(a, a + 8); fire(ta);
  }
  function onEditorKey(ta, ev) {
    if (ev.isComposing) return;
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    const line = v.slice(ls, s);
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && !ev.shiftKey && !ev.altKey) {
      const k = ev.key.toLowerCase();
      if (k === 'b') { ev.preventDefault(); wrap(ta, '**', '**', L('ed_bold')); return; }
      if (k === 'i') { ev.preventDefault(); wrap(ta, '*', '*', L('ed_italic')); return; }
      if (k === 'k') { ev.preventDefault(); ev.stopPropagation(); link(ta); return; }
    }
    if (ev.key === 'Escape') { ta.blur(); return; }
    const m = /^(\s*)([-*+]|\d+\.)\s(\[[ xX]\]\s)?/.exec(line);
    if (ev.key === 'Enter' && !ev.shiftKey && !mod && s === e && m) {
      ev.preventDefault();
      if (line.slice(m[0].length).trim() === '' ) { // empty item: end the list
        ta.value = v.slice(0, ls) + v.slice(s); ta.setSelectionRange(ls, ls); fire(ta); return;
      }
      let marker = m[2];
      if (/^\d+\.$/.test(marker)) marker = (parseInt(marker, 10) + 1) + '.';
      const ins = '\n' + m[1] + marker + ' ' + (m[3] ? '[ ] ' : '');
      ta.value = v.slice(0, s) + ins + v.slice(e); const p = s + ins.length; ta.setSelectionRange(p, p); fire(ta);
    } else if (ev.key === 'Tab' && m && !mod) {
      ev.preventDefault();
      if (ev.shiftKey) { if (/^ {1,2}/.test(line)) { const cut = /^ {1,2}/.exec(line)[0].length; ta.value = v.slice(0, ls) + v.slice(ls + cut); ta.setSelectionRange(s - cut, s - cut); fire(ta); } }
      else { ta.value = v.slice(0, ls) + '  ' + v.slice(ls); ta.setSelectionRange(s + 2, s + 2); fire(ta); }
    }
  }

  // ---- list column -----------------------------------------------------------
  function noteItem(n) {
    const p = U.plain(DN.md.render ? n.body : n.body).replace(/\s+/g, ' ');
    return h('button', { class: 'nitem' + (n.id === V.sel ? ' sel' : ''), dataset: { id: n.id }, onclick: function () { api.select(n.id); } },
      h('div', { class: 'nitem-top' }, n.pinned ? h('span', { class: 'pin-ico' }, UI.icon('pin', 12)) : null, h('span', { class: 'nitem-title' }, n.title || L('untitled'))),
      h('div', { class: 'nitem-sub' }, h('span', { class: 'muted' }, U.fmtShort(n.updatedAt, S().state.settings.lang)), h('span', { class: 'nitem-prev' }, U.truncate(p, 70))));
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

  // ---- editor ------------------------------------------------------------------
  function editor(note) {
    const st = S();
    const pending = {}; let timer = null;
    const flush = function () {
      clearTimeout(timer); timer = null;
      const keys = Object.keys(pending); if (!keys.length) return;
      const patch = Object.assign({}, pending); keys.forEach(function (k) { delete pending[k]; });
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
    title.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ta.focus(); } });

    const ta = h('textarea', { class: 'n-body', spellcheck: 'true', placeholder: L('note_body_ph'), 'aria-label': L('note_body_ph') });
    ta.value = note.body || '';
    const prev = h('div', { class: 'md preview n-preview' });
    const paint = function () {
      DN.md.paint(prev, ta.value, L('nothing_yet'));
    };
    ta.addEventListener('input', function () { queue({ body: ta.value }); if (V.mode !== 'edit') paintSoon(); });
    let pt = null; const paintSoon = function () { clearTimeout(pt); pt = setTimeout(paint, 120); };
    ta.addEventListener('keydown', function (e) { onEditorKey(ta, e); });
    ta.addEventListener('blur', function () { flush(); refreshListItem(); });
    title.addEventListener('blur', function () { flush(); refreshListItem(); });
    prev.addEventListener('change', function (e) {
      if (e.target.classList && e.target.classList.contains('md-check')) { ta.value = DN.md.toggleCheck(ta.value, +e.target.dataset.line); queue({ body: ta.value }); paint(); }
    });

    const area = h('div', { class: 'n-area mode-' + V.mode }, ta, prev);
    const setMode = function (m) {
      V.mode = m; area.className = 'n-area mode-' + m; if (m !== 'edit') paint();
      modeSeg.querySelectorAll('.seg-btn').forEach(function (b) { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    };
    const modeSeg = h('div', { class: 'seg sm', role: 'group', 'aria-label': L('view') }, ['edit', 'split', 'preview'].map(function (m) {
      return h('button', { class: 'seg-btn' + (V.mode === m ? ' on' : ''), 'aria-pressed': V.mode === m ? 'true' : 'false', dataset: { m: m }, onclick: function () { setMode(m); } }, L(m === 'edit' ? 'edit' : m === 'split' ? 'split' : 'preview'));
    }));
    const tb = function (ico, label, fn) { return h('button', { class: 'icon-btn tb', title: label, 'aria-label': label, onmousedown: function (e) { e.preventDefault(); }, onclick: fn }, typeof ico === 'string' && ico.length <= 3 ? h('b', null, ico) : UI.icon(ico, 16)); };
    const toolbar = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': L('formatting') },
      tb('B', L('ed_bold') + ' (Ctrl+B)', function () { wrap(ta, '**', '**', L('ed_bold')); }),
      tb('I', L('ed_italic') + ' (Ctrl+I)', function () { wrap(ta, '*', '*', L('ed_italic')); }),
      tb('H', L('ed_heading'), function () { prefixLines(ta, '## '); }),
      tb('list', L('ed_list'), function () { prefixLines(ta, '- '); }),
      tb('check', L('ed_check'), function () { prefixLines(ta, '- [ ] '); }),
      tb('>', L('ed_quote'), function () { prefixLines(ta, '> '); }),
      tb('</>', L('ed_code'), function () { wrap(ta, '`', '`', 'code'); }),
      tb('link', L('ed_link') + ' (Ctrl+K)', function () { link(ta); }));

    const folders = st.live('folders');
    const moveMenu = function (ev) {
      const items = [{ label: L('n_unfiled'), checked: !cur().folderId, onClick: function () { flush(); st.update('notes', note.id, { folderId: null }); } }]
        .concat(folders.map(function (f) { return { label: f.name, icon: 'folder', checked: cur().folderId === f.id, onClick: function () { flush(); st.update('notes', note.id, { folderId: f.id }); } }; }));
      UI.menu(ev.currentTarget, items, { alignRight: true });
    };
    const fname = note.folderId && st.get('folders', note.folderId) && !st.get('folders', note.folderId).deletedAt ? st.get('folders', note.folderId).name : L('n_unfiled');

    const head = h('div', { class: 'n-head' },
      h('button', { class: 'btn sm back-btn', onclick: function () { flush(); V.sel = null; DN.app.render(); } }, UI.icon('arrow', 14), L('back')),
      h('div', { class: 'grow' }),
      modeSeg,
      h('button', { class: 'icon-btn', id: 'n-pin', title: cur().pinned ? L('unpin') : L('pin'), 'aria-label': cur().pinned ? L('unpin') : L('pin'), 'aria-pressed': cur().pinned ? 'true' : 'false', onclick: function () { flush(); st.update('notes', note.id, { pinned: !cur().pinned }); } }, UI.icon('pin', 17)),
      h('button', { class: 'btn sm', id: 'n-folder', onclick: moveMenu }, UI.icon('folder', 14), fname),
      h('button', { class: 'icon-btn', id: 'n-more', title: L('more'), 'aria-label': L('more'), onclick: function (ev) {
        UI.menu(ev.currentTarget, [
          { label: L('copy_md'), icon: 'copy', onClick: function () { flush(); const t = cur(); const txt = (t.title ? '# ' + t.title + '\n\n' : '') + t.body; if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { UI.toast(L('copied')); }, function () { UI.toast(L('err_generic'), { error: true }); }); } },
          { label: L('export_md'), icon: 'download', onClick: function () { flush(); const t = cur(); U.download(U.safeName(t.title || 'note') + '.md', (t.title ? '# ' + t.title + '\n\n' : '') + t.body, 'text/markdown'); } },
          { sep: true },
          { label: L('delete'), icon: 'trash', danger: true, onClick: function () { api.remove(cur()); } }
        ], { alignRight: true });
      } }, UI.icon('more', 17)));

    const el = h('div', { class: 'editor' }, head, title, toolbar, area,
      h('div', { class: 'n-foot muted small' }, L('updated') + ': ' + U.fmtDateTime(note.updatedAt, st.state.settings.lang)));
    if (V.mode !== 'edit') paint();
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

    const search = h('input', { class: 'input search-in', id: 'note-filter', type: 'search', placeholder: L('filter_ph'), 'aria-label': L('filter_ph'), value: V.q });
    search.addEventListener('input', function () { V.q = search.value; const pos = search.selectionStart; DN.app.render(); const n = document.getElementById('note-filter'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } });

    const newMenu = function (ev) {
      UI.menu(ev.currentTarget, [{ header: L('templates') }].concat(api.TEMPLATES.map(function (id) {
        return { label: L('tpl_' + id), icon: id === 'blank' ? 'plus' : 'note', onClick: function () { api.create({ template: id, folderId: route.filter === 'f' ? route.arg : null }); DN.app.render(); } };
      })), { alignRight: true });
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
