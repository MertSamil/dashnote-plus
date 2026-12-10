/* Reports: figures, charts, breakdowns, CSV and print/PDF export. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util, h = U.h, UI = DN.ui;
  const S = function () { return DN.store; };
  const L = function () { return DN.t.apply(null, arguments); };

  const V = { preset: 'week', from: '', to: '', projectId: '' };
  const saved = U.ui('reports');
  const isDay = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(v); };
  if (['week', 'lastweek', 'month'].indexOf(saved.preset) >= 0) V.preset = saved.preset;
  if (saved.preset === 'custom' && isDay(saved.from) && isDay(saved.to)) { V.preset = 'custom'; V.from = saved.from; V.to = saved.to; }
  if (typeof saved.projectId === 'string') V.projectId = saved.projectId;
  const api = DN.reports = {};

  const lang = function () { return S().state.settings.lang; };
  const day = function (str, opts) {
    const p = str.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString(lang() === 'tr' ? 'tr-TR' : 'en-GB', opts || { day: 'numeric', month: 'short' });
  };
  const bucketName = function (b) { return b.from === b.to ? day(b.from, { weekday: 'short', day: 'numeric', month: 'short' }) : day(b.from) + ' – ' + day(b.to); };
  const dur = function (ms) { return U.fmtDur(ms, lang()); };

  function range() {
    if (V.preset !== 'custom') return DN.report.range(V.preset);
    return V.from <= V.to ? { from: V.from, to: V.to } : { from: V.to, to: V.from };
  }
  function data() {
    const r = range();
    return Object.assign(DN.report.build(S().live('tasks'), S().live('projects'), { from: r.from, to: r.to, projectId: V.projectId, spent: S().spent }), r);
  }

  api.csv = function (d) {
    d = d || data();
    const stamp = function (ts) { if (!ts) return ''; const x = new Date(ts); return U.dateStr(x) + ' ' + x.toTimeString().slice(0, 5); };
    const header = [L('title'), L('project'), L('tags'), L('status'), L('priority'), L('due'), L('created'), L('started'), L('completed'), L('r_min_range'), L('r_min_total')];
    const lines = d.rows.map(function (r) {
      const t = r.task;
      return [t.title, r.project, t.tags.join(' '), L('s_' + t.status), L('p_' + t.priority), t.due, stamp(t.createdAt), stamp(t.startedAt), stamp(t.completedAt), Math.round(r.inRange / 60000), Math.round(r.total / 60000)];
    });
    // Excel in Turkish locale expects semicolons.
    return DN.report.csv(header, lines, lang() === 'tr' ? ';' : ',');
  };

  // ---- charts --------------------------------------------------------------
  function tip(host) {
    const box = h('div', { class: 'chart-tip', hidden: true });
    host.appendChild(box);
    return {
      bind: function (col, lines) {
        const show = function () {
          U.clear(box);
          lines.forEach(function (x, i) { box.appendChild(h(i ? 'div' : 'b', null, x)); });
          box.hidden = false;
          const left = col.offsetLeft + col.offsetWidth / 2 - box.offsetWidth / 2;
          box.style.left = Math.max(0, Math.min(left, host.clientWidth - box.offsetWidth)) + 'px';
        };
        col.addEventListener('mouseenter', show); col.addEventListener('focus', show);
        col.addEventListener('mouseleave', function () { box.hidden = true; }); col.addEventListener('blur', function () { box.hidden = true; });
      }
    };
  }
  function axis(series) {
    const step = Math.ceil(series.length / 8);
    return h('div', { class: 'chart-x', 'aria-hidden': 'true' }, series.map(function (b, i) {
      return h('span', null, i % step ? '' : (series.length <= 7 ? day(b.from, { weekday: 'short' }) : day(b.from)));
    }));
  }
  const niceMax = function (v) { if (v <= 4) return 4; const p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 4, 5, 10].map(function (m) { return m * p; }).find(function (m) { return m >= v; }); };

  /** Column chart. keys: [{ get(bucket), cls, name, fmt }] */
  function columns(series, keys, max, maxLabel, label) {
    const plot = h('div', { class: 'chart-plot' });
    const wrap = h('div', { class: 'chart', role: 'group', 'aria-label': label }, h('div', { class: 'chart-max muted small' }, maxLabel), plot, axis(series));
    const t = tip(plot);
    series.forEach(function (b) {
      const lines = [bucketName(b)].concat(keys.map(function (k) { return k.name + ': ' + k.fmt(k.get(b)); }));
      const col = h('div', { class: 'chart-col', tabindex: '0', 'aria-label': lines.join(', ') }, keys.map(function (k) {
        const v = k.get(b);
        const bar = h('span', { class: 'chart-bar ' + k.cls });
        bar.style.height = v ? Math.max(2, v / max * 100) + '%' : '0';
        return bar;
      }));
      plot.appendChild(col);
      t.bind(col, lines);
    });
    return wrap;
  }

  function line(series, label) {
    const max = niceMax(Math.max.apply(null, series.map(function (b) { return b.open || 0; }).concat([0])));
    const n = series.length;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + n * 10 + ' 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'chart-svg'); svg.setAttribute('aria-hidden', 'true');
    const pts = series.map(function (b, i) { return b.open === null ? null : (i * 10 + 5) + ',' + (100 - b.open / max * 96 - 2); }).filter(Boolean);
    const poly = document.createElementNS(NS, 'polyline');
    poly.setAttribute('points', pts.length === 1 ? pts[0] + ' ' + pts[0] : pts.join(' '));
    svg.appendChild(poly);
    const plot = h('div', { class: 'chart-plot' }, svg);
    const t = tip(plot);
    series.forEach(function (b) {
      const lines = [bucketName(b), L('r_open') + ': ' + (b.open === null ? '—' : b.open)];
      const col = h('div', { class: 'chart-col', tabindex: '0', 'aria-label': lines.join(', ') });
      if (b.open !== null) { const dot = h('span', { class: 'chart-dot' }); dot.style.bottom = 'calc(' + (b.open / max * 96 + 2) + '% - 4px)'; col.appendChild(dot); }
      plot.appendChild(col);
      t.bind(col, lines);
    });
    return h('div', { class: 'chart', role: 'group', 'aria-label': label }, h('div', { class: 'chart-max muted small' }, String(max)), plot, axis(series));
  }

  // ---- view ----------------------------------------------------------------
  function tile(id, label, value, hint) {
    return h('div', { class: 'stat', id: id }, h('div', { class: 'muted small' }, label), h('div', { class: 'stat-value' }, value), hint ? h('div', { class: 'muted small' }, hint) : null);
  }
  // emptyKey: a sentence under a chart that has nothing to draw, so a blank plot is not mistaken for a bug.
  function card(title, body, extra, emptyKey) {
    return h('section', { class: 'report-card' }, h('div', { class: 'report-card-head' }, h('h2', null, title), extra || null), body,
      emptyKey ? h('p', { class: 'muted small report-empty' }, L(emptyKey)) : null);
  }
  function breakdown(rows, nameOf) {
    if (!rows.length) return h('p', { class: 'muted small' }, L('r_none'));
    // Times show in whole minutes, so a few seconds must not draw a full bar next to "0 min".
    const MIN = 60000;
    const max = Math.max.apply(null, rows.map(function (r) { return r.spent; }).concat([MIN]));
    return h('table', { class: 'report-table' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, L('r_spent')), h('th', { class: 'num' }, ''), h('th', { class: 'num' }, L('completed')))),
      h('tbody', null, rows.slice(0, 12).map(function (r) {
        const bar = h('span', { class: 'meter-fill' });
        bar.style.width = (r.spent < MIN ? 0 : r.spent / max * 100) + '%';
        return h('tr', null, h('th', { scope: 'row' }, nameOf(r)), h('td', { class: 'meter-cell' }, h('span', { class: 'meter' }, bar)), h('td', { class: 'num' }, dur(r.spent)), h('td', { class: 'num' }, String(r.count)));
      })));
  }

  api.render = function (main) {
    const st = S();
    if (V.projectId && V.projectId !== 'none' && !st.live('projects').some(function (p) { return p.id === V.projectId; })) V.projectId = '';
    U.ui('reports', Object.assign({}, V));
    const d = data();

    const rangeSel = h('select', { class: 'select', id: 'r-range', 'aria-label': L('r_range') },
      ['week', 'lastweek', 'month', 'custom'].map(function (k) { return h('option', { value: k, selected: V.preset === k }, L('r_' + k)); }));
    rangeSel.addEventListener('change', function () {
      if (rangeSel.value === 'custom') { const r = range(); V.from = r.from; V.to = r.to; }
      V.preset = rangeSel.value; DN.app.render();
    });
    const dateIn = function (key, label) {
      const el = h('input', { class: 'input', type: 'date', id: 'r-' + key, value: V[key], 'aria-label': label });
      el.addEventListener('change', function () { if (el.value) { V[key] = el.value; DN.app.render(); } });
      return el;
    };
    const projSel = h('select', { class: 'select', id: 'r-project', 'aria-label': L('project') },
      h('option', { value: '' }, L('r_all_projects')), h('option', { value: 'none', selected: V.projectId === 'none' }, L('no_project')),
      st.live('projects').map(function (p) { return h('option', { value: p.id, selected: V.projectId === p.id }, p.name); }));
    projSel.addEventListener('change', function () { V.projectId = projSel.value; DN.app.render(); });

    main.appendChild(h('div', { class: 'view-head' },
      h('div', { class: 'view-title' }, h('h1', null, L('nav_reports')), h('span', { class: 'muted' }, day(d.from) + ' – ' + day(d.to, { day: 'numeric', month: 'short', year: 'numeric' }))),
      h('div', { class: 'view-tools report-tools' }, rangeSel,
        V.preset === 'custom' ? dateIn('from', L('r_from')) : null, V.preset === 'custom' ? dateIn('to', L('r_to')) : null, projSel,
        h('button', { class: 'btn', id: 'r-csv', onclick: function () { U.download('dashnote-report-' + d.from + '_' + d.to + '.csv', '﻿' + api.csv(), 'text/csv;charset=utf-8'); UI.toast(L('exported')); } }, UI.icon('download', 15), 'CSV'),
        h('button', { class: 'btn', id: 'r-pdf', onclick: function () { root.print(); } }, UI.icon('note', 15), L('r_pdf')))));

    const legend = h('div', { class: 'legend small muted' }, h('span', null, h('i', { class: 'swatch s1' }), L('completed')), h('span', null, h('i', { class: 'swatch s2' }), L('r_created')));
    const count = function (v) { return String(v); };
    const flowMax = niceMax(Math.max.apply(null, d.series.map(function (b) { return Math.max(b.completed, b.created); }).concat([0])));
    const hourMax = niceMax(Math.max.apply(null, d.series.map(function (b) { return b.spent / 3600000; }).concat([0])));

    main.appendChild(h('div', { class: 'report', id: 'report' },
      h('div', { class: 'stats' },
        tile('r-completed', L('completed'), String(d.completed), L('r_created') + ': ' + d.created),
        tile('r-spent', L('r_spent'), dur(d.spent)),
        tile('r-average', L('r_average'), d.average ? dur(d.average) : '—', L('r_average_hint')),
        tile('r-overdue', L('r_overdue'), String(d.overdue), L('r_now'))),
      h('div', { class: 'report-grid' },
        card(L('r_flow'), columns(d.series, [
          { get: function (b) { return b.completed; }, cls: 's1', name: L('completed'), fmt: count },
          { get: function (b) { return b.created; }, cls: 's2', name: L('r_created'), fmt: count }
        ], flowMax, String(flowMax), L('r_flow')), legend, !d.completed && !d.created ? 'r_no_flow' : null),
        card(L('r_spent'), columns(d.series, [{ get: function (b) { return b.spent / 3600000; }, cls: 's1', name: L('r_spent'), fmt: function (v) { return dur(v * 3600000); } }], hourMax, dur(hourMax * 3600000), L('r_spent')), null, !d.spent ? 'r_no_time' : null),
        card(L('r_burndown'), line(d.series, L('r_burndown'))),
        card(L('r_by_status'), h('table', { class: 'report-table' }, h('tbody', null, ['todo', 'doing', 'done'].map(function (s) {
          return h('tr', null, h('th', { scope: 'row' }, h('span', { class: 'gdot s-' + s }), ' ' + L('s_' + s)), h('td', { class: 'num' }, String(d.status[s])));
        })))),
        card(L('r_by_project'), breakdown(d.byProject, function (r) { return r.key || L('no_project'); })),
        card(L('r_by_tag'), breakdown(d.byTag, function (r) { return r.key ? '#' + r.key : L('r_no_tag'); }))),
      h('details', { class: 'report-card report-data' }, h('summary', null, L('r_table')),
        h('table', { class: 'report-table' },
          h('thead', null, h('tr', null, [L('r_period'), L('completed'), L('r_created'), L('r_spent'), L('r_open')].map(function (x, i) { return h('th', { class: i ? 'num' : '' }, x); }))),
          h('tbody', null, d.series.map(function (b) {
            return h('tr', null, h('th', { scope: 'row' }, bucketName(b)), h('td', { class: 'num' }, String(b.completed)), h('td', { class: 'num' }, String(b.created)), h('td', { class: 'num' }, dur(b.spent)), h('td', { class: 'num' }, b.open === null ? '—' : String(b.open)));
          }))))));
  };
  api.title = function () { return L('nav_reports'); };

  // Printing includes the data table even if it is folded on screen.
  if (root.addEventListener) root.addEventListener('beforeprint', function () { document.querySelectorAll('.report-data').forEach(function (d) { d.open = true; }); });

  api.areaMenu = function () {
    const press = function (id) { return function () { const b = document.getElementById(id); if (b) b.click(); }; };
    return [
      { label: L('r_export_csv'), icon: 'download', act: 'csv', onClick: press('r-csv') },
      { label: L('r_pdf'), icon: 'note', act: 'pdf', onClick: press('r-pdf') }
    ];
  };

  DN.views = DN.views || {};
  DN.views.reports = api;
})(typeof window !== 'undefined' ? window : globalThis);
