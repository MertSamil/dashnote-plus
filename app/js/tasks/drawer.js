/* Tasks: the detail drawer (DN.drawer). */
import { DN } from '../dn.js';
import { U, h, UI, S, L, PRIOS, STATUSES, api } from './shared.js';

const D = DN.drawer = { id: null, el: null, host: null };

D.close = function () {
  if (D.flush) D.flush();
  const closing = D.id, t = closing && S().get('tasks', closing);
  if (closing && D.fresh === closing && t && !(t.title || '').trim() && !(t.body || '').trim() && !t.html) S().purge('tasks', closing);
  D.fresh = null;
  D.id = null; D.flush = null;
  if (D.host) { D.host.classList.remove('open'); U.clear(D.host); }
  document.body.classList.remove('drawer-open');
  DN.app && DN.app.render && DN.app.render();
};

D.open = function (id) {
  const task = S().get('tasks', id);
  if (!task || task.deletedAt) return;
  if (D.id === id && D.host.classList.contains('open')) { D.focusTitle(); return; }
  if (D.flush) D.flush();
  if (D.id && D.fresh && D.fresh !== id) { const f = S().get('tasks', D.fresh); if (f && !(f.title || '').trim() && !(f.body || '').trim() && !f.html) S().purge('tasks', D.fresh); D.fresh = null; }
  D.id = id;
  D.build(task);
  D.host.classList.add('open');
  document.body.classList.add('drawer-open');
  DN.app.render();
  D.focusTitle();
};
D.focusTitle = function () { const t = D.host.querySelector('.d-title'); t && t.focus(); };

D.build = function (task) {
  const st = S();
  const host = D.host; U.clear(host);
  const pending = {};
  let timer = null;
  const flush = function () {
    clearTimeout(timer); timer = null;
    if (!Object.keys(pending).length) return;
    const patch = Object.assign({}, pending); Object.keys(pending).forEach(function (k) { delete pending[k]; });
    if (patch.__rte) { delete patch.__rte; Object.assign(patch, DN.rte.fields(rte.value(), 'body')); }
    if (st.get('tasks', task.id)) st.update('tasks', task.id, patch);
  };
  D.flush = flush;
  const queue = function (patch) { Object.assign(pending, patch); clearTimeout(timer); timer = setTimeout(flush, 350); };
  const cur = function () { return st.get('tasks', task.id) || task; };

  // title
  const title = h('textarea', { class: 'd-title', rows: 1, maxlength: 300, 'aria-label': L('title'), placeholder: L('title') }, '');
  title.value = task.title;
  const fit = function () { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
  title.addEventListener('input', function () { fit(); title.classList.toggle('invalid', !title.value.trim()); if (title.value.trim()) queue({ title: title.value.replace(/\n/g, ' ').trim() }); });
  title.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); rte.focus(); } });
  title.addEventListener('blur', function () { if (!title.value.trim()) { delete pending.title; title.value = cur().title; title.classList.remove('invalid'); fit(); } });

  // status (clickable property value -> menu)
  const statusBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-status', 'aria-haspopup': 'menu' });
  const paintStatus = function () {
    const t = cur();
    U.clear(statusBtn);
    statusBtn.appendChild(h('span', { class: 'gdot s-' + t.status }));
    statusBtn.appendChild(h('span', { class: 'grow' }, L('s_' + t.status)));
  };
  statusBtn.addEventListener('click', function () {
    flush();
    const t = cur();
    UI.menu(statusBtn, STATUSES.map(function (s) {
      return { label: L('s_' + s), selected: t.status === s, act: 's-' + s, onClick: function () { api.setStatus(cur(), s); paintStatus(); } };
    }), { minWidth: 180 });
  });
  paintStatus();

  // priority (clickable property value -> menu)
  const prioBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-prio', 'aria-haspopup': 'menu' });
  const paintPrio = function () {
    const t = cur(), p = t.priority || 'normal';
    U.clear(prioBtn);
    prioBtn.className = 'prop-btn' + (p === 'normal' ? ' empty-val' : '');
    prioBtn.appendChild(h('span', { class: 'prio p-' + p, style: p === 'normal' ? { display: 'inline-flex' } : null }, UI.icon('flag', 13)));
    prioBtn.appendChild(h('span', { class: 'grow' }, L('p_' + p)));
  };
  prioBtn.addEventListener('click', function () {
    flush();
    const t = cur();
    UI.menu(prioBtn, PRIOS.map(function (p) {
      return { label: L('p_' + p), selected: t.priority === p, act: 'p-' + p, onClick: function () { st.update('tasks', task.id, { priority: p }); paintPrio(); } };
    }), { minWidth: 180 });
  });
  paintPrio();

  // due (clickable property value -> compact inline date/time picker)
  const dueBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-due', 'aria-expanded': 'false' });
  const dueIn = h('input', { class: 'input', type: 'date', 'aria-label': L('due'), value: task.due || '' });
  const timeIn = h('input', { class: 'input time', type: 'time', 'aria-label': L('due_time'), value: task.dueTime || '', disabled: !task.due });
  const paintDue = function () {
    const t = cur(), ds = U.dueState(t);
    U.clear(dueBtn);
    dueBtn.className = 'prop-btn' + (!t.due ? ' empty-val' : ds === 'overdue' ? ' overdue' : '');
    dueBtn.appendChild(UI.icon(ds === 'overdue' ? 'alert' : 'calendar', 14));
    dueBtn.appendChild(h('span', { class: 'grow' }, t.due ? U.fmtDue(t, st.state.settings.lang) : L('no_due')));
    dueIn.value = t.due || '';
    timeIn.value = t.dueTime || '';
    timeIn.disabled = !t.due;
  };
  const setDue = function (d) {
    dueIn.value = d; timeIn.disabled = !d; if (!d) timeIn.value = ''; flush();
    const t = cur(), patch = { due: d, dueTime: d ? timeIn.value : '', snoozeUntil: null, remindedAt: null };
    const key = t.repeat && d ? DN.recur.presetKey(t.repeat, t.due) : 'none';
    if (key === 'week' || key === 'month' || key === 'year') patch.repeat = DN.recur.presets(d, st.state.settings.lang).filter(function (p) { return p.key === key; })[0].rule;
    if (patch.repeat) patch.repeat = DN.recur.norm(patch.repeat, d);
    st.update('tasks', task.id, patch);
    paintDue();
    if (D.paintRepeat) D.paintRepeat();
  };
  dueIn.addEventListener('change', function () { setDue(dueIn.value); });
  timeIn.addEventListener('change', function () { flush(); st.update('tasks', task.id, { dueTime: timeIn.value, snoozeUntil: null, remindedAt: null }); paintDue(); if (D.paintRepeat) D.paintRepeat(); });
  const quick = function (label, fn) { return h('button', { class: 'chip-btn', type: 'button', onclick: function () { setDue(fn()); } }, label); };
  const duePop = h('div', { class: 'prop-due-pop', hidden: true },
    h('div', { class: 'row-inline' }, dueIn, timeIn),
    h('div', { class: 'chips' }, quick(L('d_today'), function () { return U.todayStr(); }), quick(L('d_tomorrow'), function () { return U.addDays(U.todayStr(), 1); }),
      quick(L('d_nextweek'), function () { return U.addDays(U.todayStr(), 7); }), quick(L('d_clear'), function () { return ''; })));
  dueBtn.addEventListener('click', function () {
    const open = duePop.hidden;
    duePop.hidden = !open;
    dueBtn.setAttribute('aria-expanded', String(open));
    if (open) dueIn.focus();
  });
  paintDue();

  // repeat + reminder
  const R = DN.recur, lang = st.state.settings.lang;
  const today = function () { return U.todayStr(); };
  const remTime = function () { return (st.state.settings.remind || {}).time || '09:00'; };
  const selBtn = function (id, onclick) { return h('button', { class: 'prop-btn', type: 'button', id: id, 'aria-haspopup': 'menu', onclick: onclick }); };
  const fillBtn = function (btn, icon, label, isEmpty) {
    U.clear(btn);
    btn.classList.toggle('empty-val', !!isEmpty);
    btn.appendChild(UI.icon(icon, 14));
    btn.appendChild(h('span', { class: 'grow' }, label));
  };
  const repHint = h('div', { class: 'prop-sub', id: 'd-repeat-hint' }), remHint = h('div', { class: 'prop-sub', id: 'd-remind-hint' });
  // "Her hafta · Cuma" -> label "Her hafta", note "Cuma"; "Hafta içi her gün (Pzt–Cum)" -> "Hafta içi her gün", "Pzt–Cum".
  const split = function (s) { const m = /^(.*?)(?: · | \()(.*?)\)?$/.exec(s); return m ? [m[1], m[2]] : [s, null]; };
  const repLabel = function (t) {
    const key = R.presetKey(t.repeat, t.due);
    if (key === 'none') return L('rep_none');
    const p = R.presets(t.due || today(), lang).filter(function (x) { return x.key === key; })[0];
    return p ? p.label.replace(/ \(.*\)$/, '') : R.summary(t.repeat, lang, t.due);
  };
  const paintRep = function () {
    const t = cur();
    fillBtn(repBtn, 'repeat', repLabel(t), !t.repeat);
    const n = t.repeat ? R.next(t.repeat, t.due || today(), today()) : '';
    repHint.textContent = !t.repeat ? '' : n ? L('rep_next', { d: R.fmtDay(n, lang, today()) }) : L('rep_last');
    repHint.hidden = !repHint.textContent;
  };
  const setRepeat = function (rule) {
    flush();
    const t = cur(), patch = {};
    let due = t.due;
    // A repeat on an undated task starts on its first date from today ("Hafta içi" picked on a Saturday: Monday).
    if (rule && !due) { due = R.firstOnOrAfter(R.norm(rule, today()), today()); patch.due = due; dueIn.value = due; timeIn.disabled = false; }
    patch.repeat = rule ? R.norm(rule, due) : null;
    st.update('tasks', task.id, patch);
    paintDue(); paintRep(); paintRem();
  };
  const repBtn = selBtn('d-repeat', function () {
    flush();
    const t = cur(), key = R.presetKey(t.repeat, t.due);
    const items = [{ label: L('rep_none'), selected: key === 'none', onClick: function () { setRepeat(null); } }];
    R.presets(t.due || today(), lang).forEach(function (p) {
      const parts = split(p.label);
      items.push({ label: parts[0], note: parts[1], selected: key === p.key, onClick: function () { setRepeat(p.rule); } });
    });
    items.push({ sep: true }, { label: L('rep_custom'), note: L('rep_custom_sub'), selected: key === 'custom', onClick: function () { api.repeatDialog(cur(), setRepeat, repBtn); } });
    UI.menu(repBtn, items, { minWidth: 260 });
  });

  const REM = [0, 10, 30, 60, 1440];
  const remName = DN.remind.label;
  // "14:30" on the task's own day, "Bugün 15:00" on another
  const remWhen = function (ms, due, always) { const s = R.stamp(ms), d = s.slice(0, 10); return (always || d !== due ? R.fmtDay(d, lang, today()) + ' ' : '') + s.slice(11); };
  const paintRem = function () {
    const t = cur(), v = t.remind, ms = R.remindAt(t, remTime()), abs = typeof v === 'string';
    const none = v === null || v === undefined;
    const label = none ? L('rem_none') : abs ? remWhen(ms, '', true) : remName(v) + (v === 0 ? ' (' + (t.dueTime || remTime()) + ')' : '');
    fillBtn(remBtn, 'bell', label, none);
    const passive = !t.due && !abs;
    remBtn.classList.toggle('passive', passive);
    remHint.textContent = passive && !none ? L('rem_need_date') : ms === null ? '' : L('rem_at', { d: remWhen(ms, '', true) });
    remHint.hidden = !remHint.textContent;
  };
  const setRemind = function (v) { flush(); st.update('tasks', task.id, { remind: v, snoozeUntil: null, remindedAt: null }); paintRem(); };
  const remBtn = selBtn('d-remind', function () {
    flush();
    const t = cur(), v = t.remind, dated = !!t.due;
    const opts = typeof v === 'number' && REM.indexOf(v) < 0 ? REM.concat([v]).sort(function (a, b) { return a - b; }) : REM;
    const items = [{ label: L('rem_none'), selected: v === null || v === undefined, onClick: function () { setRemind(null); } }];
    opts.forEach(function (m) {
      items.push({ label: remName(m), note: dated ? remWhen(R.remindAt({ due: t.due, dueTime: t.dueTime, remind: m }, remTime()), t.due) : null, selected: v === m, disabled: !dated, onClick: function () { setRemind(m); } });
    });
    items.push({ sep: true }, { label: L('rem_custom'), selected: typeof v === 'string', onClick: function () {
      const at = R.remindAt(cur(), remTime());
      UI.prompt({ title: L('rem_custom_title'), type: 'datetime-local', value: at ? R.stamp(at) : today() + 'T' + remTime() }).then(function (val) {
        if (val && R.normRemind(val)) setRemind(val);
      });
    } });
    UI.menu(remBtn, items, { minWidth: 260 });
  });
  paintRep(); paintRem();
  D.paintRepeat = function () { paintStatus(); paintPrio(); paintDue(); paintRep(); paintRem(); paintProj(); };

  // project (clickable property value -> menu)
  const projBtn = h('button', { class: 'prop-btn', type: 'button', id: 'd-project', 'aria-haspopup': 'menu' });
  const paintProj = function () {
    const t = cur(), p = t.projectId && st.get('projects', t.projectId);
    const alive = p && !p.deletedAt ? p : null;
    U.clear(projBtn);
    projBtn.classList.toggle('empty-val', !alive);
    if (alive) projBtn.appendChild(h('i', { class: 'psq c-' + alive.color }));
    else projBtn.appendChild(UI.icon('folder', 14));
    projBtn.appendChild(h('span', { class: 'grow' }, alive ? alive.name : L('no_project')));
  };
  projBtn.addEventListener('click', function () {
    flush();
    const t = cur();
    const items = [{ label: L('no_project'), selected: !t.projectId, onClick: function () { st.update('tasks', task.id, { projectId: null }); paintProj(); } }]
      .concat(st.live('projects').map(function (p) {
        return { label: p.name, selected: t.projectId === p.id, onClick: function () { st.update('tasks', task.id, { projectId: p.id }); paintProj(); } };
      }));
    UI.menu(projBtn, items, { minWidth: 200 });
  });
  paintProj();

  // tags
  const tagBox = h('div', { class: 'tagbox' });
  const tagIn = h('input', { class: 'tag-input', type: 'text', maxlength: 40, placeholder: L('add_tag'), 'aria-label': L('add_tag'), list: 'tag-suggest' });
  const paintTags = function () {
    U.clear(tagBox);
    cur().tags.forEach(function (g) {
      tagBox.appendChild(h('span', { class: 'chip tag rem' }, '#' + g, h('button', { class: 'chip-x', 'aria-label': L('remove') + ' ' + g, onclick: function () { flush(); st.update('tasks', task.id, { tags: cur().tags.filter(function (x) { return x !== g; }) }, true); paintTags(); st.emit({ coll: 'tasks', op: 'update' }); } }, UI.icon('x', 11))));
    });
    tagBox.appendChild(tagIn);
  };
  const addTag = function () {
    const v = tagIn.value.replace(/^#+/, '').replace(/[,\s]+/g, '-').replace(/^-+|-+$/g, '').trim();
    tagIn.value = '';
    if (!v) return;
    flush();
    const tags = cur().tags;
    if (!tags.some(function (x) { return x.toLowerCase() === v.toLowerCase(); })) { st.update('tasks', task.id, { tags: tags.concat([v]) }, true); st.emit({ coll: 'tasks', op: 'update' }); }
    paintTags(); tagIn.focus();
  };
  tagIn.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); }
    else if (e.key === 'Backspace' && !tagIn.value && cur().tags.length) { const t2 = cur().tags.slice(0, -1); st.update('tasks', task.id, { tags: t2 }, true); st.emit({ coll: 'tasks', op: 'update' }); paintTags(); tagIn.focus(); }
  });
  tagIn.addEventListener('blur', function () { if (tagIn.value.trim()) addTag(); });
  paintTags();
  const datalist = h('datalist', { id: 'tag-suggest' }, st.allTags().map(function (x) { return h('option', { value: x.tag }); }));

  // description
  const rte = DN.rte.create({
    html: DN.rte.htmlFor(task, 'body'), tools: 'basic', placeholder: L('desc_ph'), label: L('description'), minHeight: '140px',
    onInput: function () { queue({ __rte: true }); }
  });

  const prop = function (label, node, id) {
    const lbl = h('span', { class: 'prop-k', id: id || null }, label);
    return h('div', { class: 'prop-row' }, lbl, h('div', { class: 'prop-v' }, node));
  };

  // source note link (Module 1)
  const srcNote = task.sourceNoteId && st.get('notes', task.sourceNoteId);
  const srcRow = (srcNote && !srcNote.deletedAt) ? prop(L('note_source_lbl'),
    h('button', {
      class: 'prop-btn', type: 'button', id: 'd-source-note',
      onclick: function () { flush(); D.close(); location.hash = '#/notes/all'; DN.notes && DN.notes.select(srcNote.id); }
    }, UI.icon('backlink', 14), h('span', { class: 'grow' }, srcNote.title || L('untitled')))) : null;

  // local file cards (Module 4)
  const dFiles = h('div', { class: 'd-files-sec' });
  const paintFiles = function () {
    U.clear(dFiles);
    dFiles.appendChild(UI.fileCards(cur().files, function (files) {
      flush();
      st.update('tasks', task.id, { files: files });
      paintFiles();
    }));
  };
  paintFiles();

  repBtn.setAttribute('aria-describedby', repHint.id); repBtn.setAttribute('aria-labelledby', 'd-repeat-label ' + repBtn.id);
  remBtn.setAttribute('aria-describedby', remHint.id); remBtn.setAttribute('aria-labelledby', 'd-remind-label ' + remBtn.id);

  const panel = h('aside', { class: 'drawer', role: 'complementary', 'aria-label': L('task_details') },
    h('div', { class: 'drawer-head' },
      h('span', { class: 'muted' }, L('task_details')),
      h('div', { class: 'grow' }),
      h('button', { class: 'icon-btn', 'aria-label': L('to_sticky'), title: L('to_sticky'), id: 'd-sticky', onclick: function () { flush(); DN.stickies.fromTask(cur()); } }, UI.icon('sticky', 16)),
      h('button', { class: 'icon-btn', 'aria-label': L('delete'), title: L('delete'), id: 'd-delete', onclick: function () { flush(); api.remove(cur()); } }, UI.icon('trash', 16)),
      h('button', { class: 'icon-btn', 'aria-label': L('close'), title: L('close') + ' (Esc)', id: 'd-close', onclick: function () { D.close(); } }, UI.icon('x', 17))),
    h('div', { class: 'drawer-body' },
      title,
      h('div', { class: 'prop-list' },
        prop(L('status'), statusBtn),
        prop(L('priority'), prioBtn),
        prop(L('due'), [dueBtn, duePop]),
        prop(L('repeat'), [repBtn, repHint], 'd-repeat-label'),
        prop(L('remind'), [remBtn, remHint], 'd-remind-label'),
        prop(L('project'), projBtn),
        prop(L('tags'), [tagBox, datalist]),
        srcRow),
      h('div', { class: 'd-desc-sec' }, h('span', { class: 'd-sec-lbl' }, L('description')), rte.el),
      dFiles),
    h('div', { class: 'drawer-foot' }, L('created') + ': ' + U.fmtDateTime(task.createdAt, st.state.settings.lang) + ' · ' + L('autosave_note')));
  host.appendChild(panel);
  setTimeout(fit, 0);
};

/** Called by the app on store changes so the drawer reflects external edits or deletion. */
D.sync = function () {
  if (!D.id) return;
  const t = S().get('tasks', D.id);
  if (!t || t.deletedAt) { D.close(); return; }
  if (D.paintRepeat && !document.querySelector('.menu')) D.paintRepeat();
};
