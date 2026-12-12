/* Quick Capture: the Alt+Space window (desktop) and the same form as an in-app dialog. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };
  const O = DN.overlay = {};

  function readClipboardSafe() {
    if (root.dashAPI && root.dashAPI.readClipboard) return root.dashAPI.readClipboard();
    if (navigator.clipboard && navigator.clipboard.readText) {
      return navigator.clipboard.readText().catch(function () { return ''; });
    }
    return Promise.resolve('');
  }

  function buildCaptureUI(closeFn) {
    let mode = 'task';
    let clipText = '';
    const inp = h('input', {
      class: 'input cap-input', id: 'cap-input', type: 'text', maxlength: 300,
      placeholder: L('cap_ph'), 'aria-label': L('cap_title'), autocomplete: 'off'
    });
    const modeBtns = ['task', 'note'].map(function (m) {
      return h('button', {
        class: 'seg-btn' + (mode === m ? ' on' : ''), type: 'button', 'data-mode': m,
        'aria-pressed': mode === m ? 'true' : 'false',
        onclick: function () { mode = m; syncMode(); inp.focus(); }
      }, L('cap_mode_' + m));
    });
    const preview = h('div', { class: 'cap-preview', 'aria-live': 'polite' });
    const clipBadge = h('div', { class: 'cap-clip-pill', hidden: true });
    const clipBtn = h('button', {
      class: 'btn sm ghost', type: 'button', id: 'cap-clip-btn',
      onclick: function () {
        readClipboardSafe().then(function (txt) {
          const clean = String(txt || '').trim().slice(0, 1200);
          if (!clean) { UI.toast(L('cap_clip_empty')); return; }
          clipText = clean;
          paintClip();
          inp.focus();
        });
      }
    }, UI.icon('paperclip', 13), L('cap_clip'));

    function paintClip() {
      U.clear(clipBadge);
      if (!clipText) { clipBadge.hidden = true; return; }
      clipBadge.hidden = false;
      clipBadge.appendChild(UI.icon('link', 12));
      clipBadge.appendChild(h('span', { class: 'grow' }, U.truncate(clipText.replace(/\s+/g, ' '), 56)));
      clipBadge.appendChild(h('button', {
        class: 'icon-btn sm', type: 'button', 'aria-label': L('remove'),
        onclick: function () { clipText = ''; paintClip(); }
      }, UI.icon('x', 11)));
    }

    function paintPreview() {
      U.clear(preview);
      if (mode !== 'task') return;
      const v = inp.value.trim();
      if (!v) return;
      const q = U.parseQuick(v, S().live('projects'));
      if (q.title) preview.appendChild(h('span', { class: 'qp-title' }, q.title));
      if (q.priority) preview.appendChild(h('span', { class: 'chip prio p-' + q.priority }, L('p_' + q.priority)));
      if (q.due) preview.appendChild(h('span', { class: 'chip due' }, U.fmtDue({ due: q.due, dueTime: q.dueTime }, S().state.settings.lang)));
      if (q.projectId) preview.appendChild(h('span', { class: 'chip proj' }, S().projectName(q.projectId)));
      q.tags.forEach(function (g) { preview.appendChild(h('span', { class: 'chip tag' }, '#' + g)); });
    }

    function syncMode() {
      modeBtns.forEach(function (b) {
        const on = b.dataset.mode === mode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      paintPreview();
    }

    function submit() {
      const raw = inp.value.trim();
      if (!raw && !clipText) return;
      const st = S();
      if (mode === 'note') {
        const title = raw || L('cap_mode_note');
        const body = clipText;
        st.add('notes', {
          title: title.slice(0, 200),
          body: body,
          html: DN.rte ? DN.rte.fromMarkdown(body) : '',
          hv: DN.rte ? DN.rte.hash(body) : '',
          folderId: null,
          pinned: false
        });
      } else {
        const q = U.parseQuick(raw || U.firstLine(clipText), st.live('projects'));
        const title = (q.title || raw || U.firstLine(clipText)).slice(0, 300);
        const body = clipText;
        st.add('tasks', {
          title: title,
          body: body,
          html: DN.rte ? DN.rte.fromMarkdown(body) : '',
          hv: DN.rte ? DN.rte.hash(body) : '',
          projectId: q.projectId || null,
          status: 'todo',
          priority: q.priority || 'normal',
          due: q.due || '',
          dueTime: q.dueTime || '',
          tags: q.tags || [],
          repeat: q.repeat || null
        });
      }
      Promise.resolve(st.flush()).then(closeFn, closeFn);
    }

    inp.addEventListener('input', paintPreview);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') { e.preventDefault(); mode = mode === 'task' ? 'note' : 'task'; syncMode(); return; }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeFn(); }
    });

    const box = h('div', { class: 'cap-shell' },
      h('div', { class: 'cap-head' },
        h('span', { class: 'cap-brand' }, UI.icon('zap', 15), h('span', null, L('cap_title'))),
        h('div', { class: 'seg sm' }, modeBtns),
        clipBtn,
        h('button', { class: 'icon-btn sm', id: 'cap-close', type: 'button', 'aria-label': L('close'), onclick: closeFn }, UI.icon('x', 15))),
      inp,
      preview,
      clipBadge,
      h('div', { class: 'cap-foot' },
        h('span', { class: 'muted small' }, L('cap_hint')),
        h('button', { class: 'btn primary sm', id: 'cap-save', type: 'button', onclick: submit }, L('save'))));
    setTimeout(function () { inp.focus(); }, 20);
    return box;
  }

  O.mountCapture = function () {
    document.body.classList.add('mode-capture');
    const close = function () {
      if (root.dashAPI && root.dashAPI.closeSelf) root.dashAPI.closeSelf();
    };
    document.body.appendChild(buildCaptureUI(close));
    S().on(function (ev) { if (ev && ev.external) DN.app && DN.app.render && DN.app.render(); });
  };

  let modalOverlay = null;
  O.openCaptureModal = function () {
    if (modalOverlay) { modalOverlay.remove(); modalOverlay = null; }
    const close = function () { if (modalOverlay) { modalOverlay.remove(); modalOverlay = null; } };
    const box = buildCaptureUI(close);
    modalOverlay = h('div', {
      class: 'overlay cap-modal-wrap',
      onclick: function (e) { if (e.target === modalOverlay) close(); }
    }, box);
    document.body.appendChild(modalOverlay);
  };
})(typeof window !== 'undefined' ? window : globalThis);
