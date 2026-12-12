/* Today Daily Desk: Morning Ritual triage, Focus tasks, Daily Scratchpad, and Hourly Timeline. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const HOURS = [];
  for (let hr = 8; hr <= 20; hr++) HOURS.push((hr < 10 ? '0' : '') + hr + ':00');
  const PRIO_RANK = { urgent: 3, high: 2, normal: 1, low: 0 };

  const api = DN.today = {};
  api.title = function () { return L('today_title'); };

  function fmtHours(min, lang) {
    const abs = Math.abs(Math.round(min));
    const hrs = Math.floor(abs / 60), rem = abs % 60;
    if (lang === 'tr') return (hrs ? hrs + ' sa ' : '') + (rem || !hrs ? rem + ' dk' : '').trim();
    return (hrs ? hrs + 'h ' : '') + (rem || !hrs ? rem + 'm' : '').trim();
  }

  function todayEvents(today) {
    if (!DN.cal || !DN.cal.upcoming) return [];
    const evs = (S().state.settings.ics && S().state.settings.ics.events) || [];
    return evs.filter(function (ev) {
      if (!ev || typeof ev.start !== 'number') return false;
      const d = U.dateStr(new Date(ev.start));
      return d === today;
    }).sort(function (a, b) { return a.start - b.start; });
  }

  function findDailyNote(today) {
    return S().live('notes').find(function (n) { return n.dailyDate === today; }) || null;
  }

  function ensureDailyNote(today, body) {
    let n = findDailyNote(today);
    if (!n) {
      const lang = S().state.settings.lang;
      n = S().add('notes', {
        title: L('today_scratch_hdr') + ' · ' + DN.recur.fmtDay(today, lang, today),
        body: body || '',
        dailyDate: today,
        folderId: null,
        pinned: false
      }, true);
    }
    return n;
  }

  function openQuickCapture() {
    if (root.dashAPI && root.dashAPI.openCapture) root.dashAPI.openCapture();
    else if (DN.overlay && DN.overlay.openCaptureModal) DN.overlay.openCaptureModal();
  }

  function openHud() {
    if (root.dashAPI && root.dashAPI.openHud) root.dashAPI.openHud();
    else if (DN.overlay && DN.overlay.openHudModal) DN.overlay.openHudModal();
  }

  api.render = function (main) {
    const st = S(), today = U.todayStr(), tomorrow = U.addDays(today, 1), lang = st.state.settings.lang;
    const allOpen = st.live('tasks').filter(function (t) {
      if (t.status === 'done') return false;
      const p = t.projectId && st.get('projects', t.projectId);
      return !t.projectId || (p && !p.deletedAt);
    });

    const overdue = allOpen.filter(function (t) { return U.dueState(t) === 'overdue'; })
      .sort(function (a, b) { return String(a.due).localeCompare(String(b.due)) || (PRIO_RANK[b.priority] - PRIO_RANK[a.priority]); });
    const todayTasks = allOpen.filter(function (t) { return t.due === today; })
      .sort(function (a, b) {
        if (a.timeBlock && !b.timeBlock) return -1;
        if (!a.timeBlock && b.timeBlock) return 1;
        if (a.timeBlock && b.timeBlock && a.timeBlock !== b.timeBlock) return a.timeBlock.localeCompare(b.timeBlock);
        return (PRIO_RANK[b.priority] - PRIO_RANK[a.priority]) || (b.order - a.order);
      });
    const evs = todayEvents(today);
    const cap = DN.graph.capacity(todayTasks, evs, st.state.settings.time);

    // Header + Capacity pill
    const freeText = cap.overloaded
      ? L('today_cap_over', { h: fmtHours(cap.freeMin, lang) })
      : L('today_cap_free', { h: fmtHours(cap.freeMin, lang) });
    const capPill = h('div', {
      class: 'cap-pill' + (cap.overloaded ? ' over' : ''),
      title: L('today_cap_summary', { p: fmtHours(cap.plannedMin, lang), m: fmtHours(cap.meetingMin, lang) })
    },
      UI.icon('clock', 14),
      h('span', { class: 'cap-main' }, freeText),
      h('span', { class: 'cap-sub' }, L('today_cap_summary', { p: fmtHours(cap.plannedMin, lang), m: fmtHours(cap.meetingMin, lang) })));

    const dayLabel = new Date().toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short' });
    const head = h('div', { class: 'view-head' },
      h('div', { class: 'view-title' },
        h('h1', null, L('today_title')),
        h('span', { class: 'today-date muted' }, dayLabel),
        capPill),
      h('div', { class: 'view-tools' },
        h('button', { class: 'btn sm', id: 'today-open-capture', type: 'button', onclick: openQuickCapture }, UI.icon('zap', 14), L('cap_title')),
        h('button', { class: 'btn sm', id: 'today-open-hud', type: 'button', onclick: openHud }, UI.icon('play', 14), L('hud_title'))));
    main.appendChild(head);

    // Left column
    const leftCol = h('div', { class: 'today-left' });

    // 1. Morning Ritual (Overdue triage)
    if (overdue.length) {
      const ritual = h('section', { class: 'today-card ritual-card', 'aria-label': L('today_ritual_title') },
        h('div', { class: 'today-card-head' },
          h('div', { class: 'today-card-t' }, UI.icon('sun', 15), h('span', null, L('today_ritual_title')), h('span', { class: 'count-pill late' }, String(overdue.length))),
          h('button', {
            class: 'btn sm', type: 'button', id: 'ritual-move-all',
            onclick: function () {
              st.untracked(function () {
                overdue.forEach(function (t) { st.update('tasks', t.id, { due: today }, true); });
              });
              st.emit({ coll: 'tasks', op: 'update' });
            }
          }, L('today_move_all'))),
        h('p', { class: 'today-card-sub' }, L('today_ritual_sub', { n: overdue.length })),
        h('div', { class: 'ritual-list' }, overdue.map(function (t) {
          return h('div', { class: 'ritual-row', dataset: { id: t.id } },
            h('button', { class: 'ritual-title', type: 'button', onclick: function () { DN.drawer.open(t.id); } },
              h('span', null, t.title || L('untitled')),
              h('span', { class: 'ritual-due late' }, U.fmtDue(t, lang))),
            h('div', { class: 'ritual-acts' },
              h('button', { class: 'btn sm', type: 'button', dataset: { act: 'today' }, onclick: function () { st.update('tasks', t.id, { due: today }); } }, L('today_move_today')),
              h('button', { class: 'btn sm ghost', type: 'button', dataset: { act: 'tomorrow' }, onclick: function () { st.update('tasks', t.id, { due: tomorrow, timeBlock: '' }); } }, L('today_move_tomorrow')),
              h('button', { class: 'icon-btn sm', type: 'button', title: L('today_clear_due'), 'aria-label': L('today_clear_due'), onclick: function () { st.update('tasks', t.id, { due: '', dueTime: '', timeBlock: '' }); } }, UI.icon('x', 13))));
        })));
      leftCol.appendChild(ritual);
    }

    // 2. Today's Focus Tasks
    const focusIn = h('input', { class: 'input', id: 'today-quick-add', type: 'text', maxlength: 300, placeholder: L('quick_ph'), 'aria-label': L('quick_ph') });
    const submitToday = function () {
      const v = focusIn.value.trim();
      if (!v) return;
      const t = DN.tasks.create(v, { due: today });
      if (t) { focusIn.value = ''; }
    };
    focusIn.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submitToday(); } });

    const focusCard = h('section', { class: 'today-card', 'aria-label': L('today_focus_hdr') },
      h('div', { class: 'today-card-head' },
        h('div', { class: 'today-card-t' }, UI.icon('done', 15), h('span', null, L('today_focus_hdr')), h('span', { class: 'count-pill' }, String(todayTasks.length)))),
      h('div', { class: 'today-add-row' }, focusIn, h('button', { class: 'btn primary sm', type: 'button', onclick: submitToday }, L('add'))),
      todayTasks.length ? h('div', { class: 'today-task-list' }, todayTasks.map(function (t) {
        const src = t.sourceNoteId && st.get('notes', t.sourceNoteId);
        const slotBtn = h('button', {
          class: 'chip-btn' + (t.timeBlock ? ' on' : ''), type: 'button',
          title: L('today_assign_slot'),
          onclick: function (ev) {
            ev.stopPropagation();
            const items = (t.timeBlock ? [{ label: L('today_clear_slot'), icon: 'x', onClick: function () { st.update('tasks', t.id, { timeBlock: '' }); } }, { sep: true }] : [])
              .concat(HOURS.map(function (hh) {
                return { label: hh, checked: t.timeBlock === hh, onClick: function () { st.update('tasks', t.id, { timeBlock: hh }); } };
              }));
            UI.menu(ev.currentTarget, items, { alignRight: true });
          }
        }, UI.icon('clock', 12), t.timeBlock || L('today_assign_slot'));
        const durBtn = h('select', {
          class: 'select sm today-dur', 'aria-label': L('today_duration'),
          onclick: function (e) { e.stopPropagation(); },
          onchange: function (e) { st.update('tasks', t.id, { durationMin: parseInt(e.target.value, 10) || 30 }); }
        }, [15, 30, 45, 60, 90, 120].map(function (m) {
          return h('option', { value: String(m), selected: (t.durationMin || 30) === m }, L('today_dur_min', { n: m }));
        }));
        return h('div', { class: 'today-task-row', dataset: { id: t.id } },
          h('button', {
            class: 'check s-' + t.status, type: 'button', role: 'checkbox', 'aria-checked': 'false', 'aria-label': L('mark_done'),
            onclick: function (e) { e.stopPropagation(); DN.tasks.toggleDone(t); }
          }),
          h('button', { class: 'today-task-main', type: 'button', onclick: function () { DN.drawer.open(t.id); } },
            h('span', { class: 'today-task-title' }, t.title || L('untitled')),
            (src && !src.deletedAt) ? h('span', { class: 'today-task-src' }, '↩ ' + (src.title || L('untitled'))) : null),
          slotBtn,
          durBtn);
      })) : h('div', { class: 'today-empty muted small' }, L('empty_today_title')));
    leftCol.appendChild(focusCard);

    // 3. Daily Scratchpad (linked cleanly to today's daily note)
    const dailyNote = findDailyNote(today);
    const pad = h('textarea', {
      class: 'input scratchpad-ta', id: 'today-scratchpad', rows: 6,
      placeholder: L('today_scratch_ph'), 'aria-label': L('today_scratch_hdr')
    }, '');
    pad.value = dailyNote ? (dailyNote.body || '') : '';
    let padTimer = null;
    const flushPad = function () {
      clearTimeout(padTimer); padTimer = null;
      const val = pad.value;
      const existing = findDailyNote(today);
      if (!existing && !val.trim()) return;
      const note = existing || ensureDailyNote(today, val);
      if (existing && existing.body !== val) {
        st.update('notes', note.id, { body: val, html: DN.rte ? DN.rte.fromMarkdown(val) : '', hv: DN.rte ? DN.rte.hash(val) : '' }, true);
      }
    };
    pad.addEventListener('input', function () {
      clearTimeout(padTimer);
      padTimer = setTimeout(flushPad, 350);
    });
    pad.addEventListener('blur', flushPad);

    const scratchCard = h('section', { class: 'today-card', 'aria-label': L('today_scratch_hdr') },
      h('div', { class: 'today-card-head' },
        h('div', { class: 'today-card-t' }, UI.icon('note', 15), h('span', null, L('today_scratch_hdr'))),
        h('div', { class: 'row-inline' },
          h('button', {
            class: 'btn sm ghost', type: 'button', id: 'today-scratch-task',
            onclick: function () {
              flushPad();
              const selStart = pad.selectionStart || 0, selEnd = pad.selectionEnd || 0;
              let picked = selEnd > selStart ? pad.value.slice(selStart, selEnd).trim() : '';
              if (!picked) {
                const lines = pad.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
                picked = lines[lines.length - 1] || '';
              }
              if (!picked) return;
              const note = ensureDailyNote(today, pad.value);
              DN.tasks.create(picked.replace(/^[-*+]\s+\[[ xX]\]\s+/, '').replace(/^[-*+]\s+/, ''), { due: today, sourceNoteId: note.id });
            }
          }, UI.icon('plus', 13), L('today_line_to_task')),
          h('button', {
            class: 'btn sm ghost', type: 'button', id: 'today-scratch-open',
            onclick: function () {
              flushPad();
              const note = ensureDailyNote(today, pad.value);
              location.hash = '#/notes/all';
              DN.notes && DN.notes.select(note.id);
            }
          }, L('today_open_notes')))),
      pad);
    leftCol.appendChild(scratchCard);

    // Right column: Hourly Timeline (08:00 - 20:00)
    const unblocked = todayTasks.filter(function (t) { return !t.timeBlock; });
    const timeline = h('section', { class: 'today-card timeline-card', 'aria-label': L('today_timeline_hdr') },
      h('div', { class: 'today-card-head' },
        h('div', { class: 'today-card-t' }, UI.icon('calendar', 15), h('span', null, L('today_timeline_hdr')))),
      h('div', { class: 'timeline-list' }, HOURS.map(function (hh) {
        const prefix = hh.slice(0, 3);
        const hrNum = parseInt(hh.slice(0, 2), 10);
        const slotTasks = todayTasks.filter(function (t) { return t.timeBlock && t.timeBlock.slice(0, 3) === prefix; });
        const slotEvents = evs.filter(function (ev) { return !ev.allDay && new Date(ev.start).getHours() === hrNum; });

        const openSlotMenu = function (ev) {
          const items = [{ header: L('today_assign_pick', { t: hh }) }]
            .concat(unblocked.slice(0, 12).map(function (t) {
              return { label: t.title || L('untitled'), icon: 'check', onClick: function () { st.update('tasks', t.id, { due: today, timeBlock: hh }); } };
            }));
          if (unblocked.length) items.push({ sep: true });
          items.push({ label: L('today_new_at', { t: hh }), icon: 'plus', onClick: function () { DN.tasks.createBlank({ due: today, timeBlock: hh }); } });
          UI.menu(ev.currentTarget, items, { alignRight: true });
        };

        const itemsBox = h('div', { class: 'tl-items' });
        slotEvents.forEach(function (ev) {
          const d = new Date(ev.start);
          const hm = (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
          itemsBox.appendChild(h('div', { class: 'tl-event' },
            h('span', { class: 'tl-ev-time' }, hm),
            h('span', { class: 'tl-ev-title' }, ev.summary)));
        });
        slotTasks.forEach(function (t) {
          itemsBox.appendChild(h('div', { class: 'tl-block', dataset: { id: t.id } },
            h('button', { class: 'tl-block-main', type: 'button', onclick: function () { DN.drawer.open(t.id); } },
              h('span', { class: 'gdot s-' + t.status }),
              h('span', { class: 'tl-block-t' }, t.title || L('untitled')),
              h('span', { class: 'tl-block-dur' }, (t.durationMin || 30) + 'dk')),
            h('button', {
              class: 'icon-btn sm', type: 'button', title: L('today_clear_slot'), 'aria-label': L('today_clear_slot'),
              onclick: function (e) { e.stopPropagation(); st.update('tasks', t.id, { timeBlock: '' }); }
            }, UI.icon('x', 12))));
        });
        if (!slotEvents.length && !slotTasks.length) {
          itemsBox.appendChild(h('button', { class: 'tl-empty', type: 'button', onclick: openSlotMenu }, L('today_slot_free')));
        }

        return h('div', { class: 'tl-row', dataset: { hour: hh } },
          h('span', { class: 'tl-hour' }, hh),
          itemsBox,
          h('button', { class: 'icon-btn sm tl-add', type: 'button', title: L('today_assign_pick', { t: hh }), 'aria-label': L('today_assign_pick', { t: hh }), onclick: openSlotMenu }, UI.icon('plus', 13)));
      })));

    main.appendChild(h('div', { class: 'today-grid' }, leftCol, timeline));
  };

  DN.views = DN.views || {};
  DN.views.today = api;
})(typeof window !== 'undefined' ? window : globalThis);
