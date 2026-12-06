/* Report figures computed from tasks. Pure functions: no DOM, so they are unit tested. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util;
  const R = DN.report = {};

  const dayStart = function (str) { const p = str.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).getTime(); };
  /** First millisecond after the given local day. */
  const dayEnd = function (str) { return dayStart(U.addDays(str, 1)); };

  /** Date range (inclusive day strings) for a preset: week (Monday based), lastweek, month. */
  R.range = function (preset, today) {
    today = today || U.todayStr();
    if (preset === 'month') {
      const p = today.split('-').map(Number);
      return { from: U.dateStr(new Date(p[0], p[1] - 1, 1)), to: U.dateStr(new Date(p[0], p[1], 0)) };
    }
    let from = U.addDays(today, -((new Date(dayStart(today)).getDay() + 6) % 7));
    if (preset === 'lastweek') from = U.addDays(from, -7);
    return { from: from, to: U.addDays(from, 6) };
  };

  /** Days, or Monday-based weeks when the range is longer than a month. */
  function buckets(from, to) {
    const days = [];
    for (let d = from; d <= to && days.length < 1100; d = U.addDays(d, 1)) days.push(d);
    if (days.length <= 31) return days.map(function (d) { return { from: d, to: d }; });
    const out = [];
    days.forEach(function (d) {
      const monday = new Date(dayStart(d)).getDay() === 1;
      if (!out.length || monday) out.push({ from: d, to: d });
      else out[out.length - 1].to = d;
    });
    return out;
  }

  /**
   * opts: { from, to, projectId ('' = all, 'none' = no project), now, spent(task, now, from, to) }
   * tasks and projects must already be the live (not deleted) ones.
   */
  R.build = function (tasks, projects, opts) {
    const now = opts.now || Date.now();
    const a = dayStart(opts.from), b = dayEnd(opts.to);
    const spent = opts.spent;
    const names = Object.create(null);
    projects.forEach(function (p) { names[p.id] = p.name; });
    const scope = tasks.filter(function (t) {
      if (!opts.projectId) return true;
      return opts.projectId === 'none' ? !names[t.projectId] : t.projectId === opts.projectId;
    });
    const inRange = function (ts) { return !!ts && ts >= a && ts < b; };
    const completed = scope.filter(function (t) { return inRange(t.completedAt); });
    const created = scope.filter(function (t) { return inRange(t.createdAt); });

    // A task belongs to the report if something happened to it in the range.
    const rows = scope.map(function (t) {
      return { task: t, project: names[t.projectId] || '', inRange: spent(t, now, a, b), total: spent(t, now) };
    }).filter(function (r) { return r.inRange > 0 || inRange(r.task.completedAt) || inRange(r.task.createdAt); });

    const group = function (keysOf) {
      const m = Object.create(null);
      rows.forEach(function (r) {
        const done = inRange(r.task.completedAt) ? 1 : 0;
        if (!done && !r.inRange) return;
        keysOf(r.task).forEach(function (k) {
          const g = m[k] || (m[k] = { key: k, count: 0, spent: 0 });
          g.count += done; g.spent += r.inRange;
        });
      });
      // A timer that was only just started is noise in a breakdown.
      return Object.keys(m).map(function (k) { return m[k]; }).filter(function (g) { return g.count || g.spent >= 60000; }).sort(function (x, y) { return (y.spent - x.spent) || (y.count - x.count) || x.key.localeCompare(y.key); });
    };

    const timed = completed.map(function (t) { return spent(t, now); }).filter(function (ms) { return ms > 0; });
    const status = { todo: 0, doing: 0, done: completed.length };
    scope.forEach(function (t) { if (t.status !== 'done') status[t.status]++; });

    const series = buckets(opts.from, opts.to).map(function (k) {
      const x = dayStart(k.from), y = dayEnd(k.to);
      const hit = function (ts) { return !!ts && ts >= x && ts < y; };
      return {
        from: k.from, to: k.to,
        completed: completed.filter(function (t) { return hit(t.completedAt); }).length,
        created: created.filter(function (t) { return hit(t.createdAt); }).length,
        spent: scope.reduce(function (sum, t) { return sum + spent(t, now, x, y); }, 0),
        // Burndown: tasks still open at the end of the bucket; unknown for the future.
        open: x > now ? null : scope.filter(function (t) {
          if (t.createdAt >= y) return false;
          if (t.status !== 'done') return true;
          return !!t.completedAt && t.completedAt >= y;
        }).length
      };
    });

    return {
      completed: completed.length,
      created: created.length,
      spent: rows.reduce(function (sum, r) { return sum + r.inRange; }, 0),
      average: timed.length ? timed.reduce(function (s, v) { return s + v; }, 0) / timed.length : 0,
      overdue: scope.filter(function (t) { return U.dueState(t) === 'overdue'; }).length,
      status: status,
      byProject: group(function (t) { return [names[t.projectId] || '']; }),
      byTag: group(function (t) { return t.tags.length ? t.tags : ['']; }),
      series: series,
      rows: rows
    };
  };

  /** CSV for spreadsheets. Cells that a spreadsheet would run as a formula are defused with a quote. */
  R.csv = function (header, lines, sep) {
    const cell = function (v) {
      let s = String(v == null ? '' : v);
      if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /["\n\r]/.test(s) || s.indexOf(sep) >= 0 ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [header].concat(lines).map(function (row) { return row.map(cell).join(sep); }).join('\r\n') + '\r\n';
  };
})(typeof window !== 'undefined' ? window : globalThis);
