/* ICS (iCalendar) parse + export. Supports DAILY/WEEKLY(BYDAY)/MONTHLY recurrences, COUNT/UNTIL/INTERVAL. */
(function (root) {
  const DN = root.DN = root.DN || {};

  function unfold(text) { return String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n'); }
  function unescapeText(s) { return String(s || '').replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\'); }
  function escapeText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }

  /** '20260105T090000Z' | '20260105T090000' | '20260105' -> {ts, allDay} (floating times are local) */
  function parseDate(val, params) {
    // eslint-disable-next-line security/detect-unsafe-regex -- anchored, fixed-width digit groups: no ambiguous backtracking
    const m = String(val).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
    if (!m) return null;
    const allDay = !m[4] || /VALUE=DATE(?!-)/i.test(params || '');
    let ts;
    if (m[7]) ts = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    else ts = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
    return { ts: ts, allDay: allDay };
  }

  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  function expand(ev, rrule, fromTs, toTs) {
    const rule = {};
    rrule.split(';').forEach(function (kv) { const p = kv.split('='); rule[p[0].toUpperCase()] = p[1]; });
    const freq = rule.FREQ, interval = Math.max(1, +rule.INTERVAL || 1);
    const count = rule.COUNT ? +rule.COUNT : Infinity;
    const until = rule.UNTIL ? (parseDate(rule.UNTIL) || {}).ts : Infinity;
    const dur = ev.end - ev.start;
    const out = [];
    const start = new Date(ev.start);
    let produced = 0;
    const push = function (d) {
      if (d.getTime() > until) return false;
      produced++;
      if (produced > count) return false;
      if (d.getTime() + dur >= fromTs && d.getTime() <= toTs) out.push(Object.assign({}, ev, { start: d.getTime(), end: d.getTime() + dur }));
      return d.getTime() <= toTs;
    };
    let guard = 0;
    if (freq === 'DAILY') {
      for (let d = new Date(start); guard++ < 5000; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + interval, d.getHours(), d.getMinutes())) if (!push(d)) break;
    } else if (freq === 'WEEKLY') {
      const byday = rule.BYDAY ? rule.BYDAY.split(',').map(function (x) { return DAYS.indexOf(x.slice(-2)); }).filter(function (x) { return x >= 0; }) : [start.getDay()];
      byday.sort(function (a, b) { return a - b; });
      const weekStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - start.getDay(), start.getHours(), start.getMinutes());
      outer: for (let w = new Date(weekStart); guard++ < 2000; w = new Date(w.getFullYear(), w.getMonth(), w.getDate() + 7 * interval, w.getHours(), w.getMinutes())) {
        for (let k = 0; k < byday.length; k++) {
          const d = new Date(w.getFullYear(), w.getMonth(), w.getDate() + byday[k], w.getHours(), w.getMinutes());
          if (d.getTime() < ev.start) continue;
          if (!push(d)) break outer;
        }
      }
    } else if (freq === 'MONTHLY') {
      for (let n = 0; guard++ < 600; n += interval) {
        const d = new Date(start.getFullYear(), start.getMonth() + n, start.getDate(), start.getHours(), start.getMinutes());
        if (d.getDate() !== start.getDate()) continue;
        if (!push(d)) break;
      }
    } else if (freq === 'YEARLY') {
      for (let n = 0; guard++ < 50; n += interval) {
        const d = new Date(start.getFullYear() + n, start.getMonth(), start.getDate(), start.getHours(), start.getMinutes());
        if (!push(d)) break;
      }
    } else if (ev.start + dur >= fromTs && ev.start <= toTs) out.push(ev);
    return out;
  }

  /** @returns {Array<{uid,summary,start,end,allDay,location,description}>} sorted, limited to the window */
  function parse(text, opts) {
    opts = opts || {};
    const from = opts.from != null ? opts.from : Date.now() - 24 * 3600e3;
    const to = opts.to != null ? opts.to : Date.now() + 60 * 24 * 3600e3;
    const lines = unfold(text);
    const events = [];
    let cur = null;
    lines.forEach(function (line) {
      if (line === 'BEGIN:VEVENT') { cur = { raw: {} }; return; }
      if (line === 'END:VEVENT') {
        if (cur) events.push(cur);
        cur = null; return;
      }
      if (!cur) return;
      const idx = line.indexOf(':');
      if (idx < 0) return;
      const left = line.slice(0, idx), value = line.slice(idx + 1);
      const semi = left.indexOf(';');
      const name = (semi < 0 ? left : left.slice(0, semi)).toUpperCase();
      const params = semi < 0 ? '' : left.slice(semi + 1);
      if (!(name in cur.raw)) cur.raw[name] = { value: value, params: params };
    });
    let out = [];
    events.forEach(function (e) {
      const r = e.raw;
      if (!r.DTSTART || (r.STATUS && /CANCELLED/i.test(r.STATUS.value))) return;
      const s = parseDate(r.DTSTART.value, r.DTSTART.params);
      if (!s) return;
      const en = r.DTEND ? parseDate(r.DTEND.value, r.DTEND.params) : null;
      const ev = {
        uid: r.UID ? r.UID.value : String(s.ts),
        summary: unescapeText(r.SUMMARY ? r.SUMMARY.value : '(no title)'),
        start: s.ts,
        end: en ? en.ts : s.ts + (s.allDay ? 24 * 3600e3 : 3600e3),
        allDay: s.allDay,
        location: unescapeText(r.LOCATION ? r.LOCATION.value : ''),
        description: unescapeText(r.DESCRIPTION ? r.DESCRIPTION.value : '')
      };
      if (r.RRULE) out = out.concat(expand(ev, r.RRULE.value, from, to));
      else if (ev.end >= from && ev.start <= to) out.push(ev);
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out.slice(0, 500);
  }

  function fmtUtc(ts) {
    const d = new Date(ts);
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + 'T' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z';
  }

  /** Export tasks with a due date as all-day / timed events. */
  function exportTasks(tasks) {
    const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DashNote+//EN', 'CALSCALE:GREGORIAN'];
    tasks.filter(function (t) { return t.due && !t.deletedAt; }).forEach(function (t) {
      out.push('BEGIN:VEVENT');
      out.push('UID:' + t.id + '@dashnote');
      out.push('DTSTAMP:' + fmtUtc(Date.now()));
      const d = t.due.replace(/-/g, '');
      if (t.dueTime) {
        const p = t.due.split('-').map(Number), hm = t.dueTime.split(':').map(Number);
        const st = new Date(p[0], p[1] - 1, p[2], hm[0], hm[1]).getTime();
        out.push('DTSTART:' + fmtUtc(st));
        out.push('DTEND:' + fmtUtc(st + 30 * 60e3));
      } else {
        const nxt = new Date(+t.due.slice(0, 4), +t.due.slice(5, 7) - 1, +t.due.slice(8, 10) + 1);
        const p = function (n) { return (n < 10 ? '0' : '') + n; };
        out.push('DTSTART;VALUE=DATE:' + d);
        out.push('DTEND;VALUE=DATE:' + nxt.getFullYear() + p(nxt.getMonth() + 1) + p(nxt.getDate()));
      }
      out.push('SUMMARY:' + escapeText((t.status === 'done' ? '✓ ' : '') + t.title));
      if (t.body) out.push('DESCRIPTION:' + escapeText(t.body.slice(0, 500)));
      out.push('END:VEVENT');
    });
    out.push('END:VCALENDAR');
    return out.join('\r\n');
  }

  DN.ics = { parse: parse, exportTasks: exportTasks };
  if (typeof module !== 'undefined' && module.exports) module.exports = DN.ics;
})(typeof window !== 'undefined' ? window : globalThis);
