/* Small helpers shared by every module. No dependencies. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util = {};

  /** How the screen was left (sort, open note, report range). Per device, so it is not part of the user's data. */
  U.ui = function (key, patch) {
    let all = {};
    try { all = JSON.parse(root.localStorage.getItem('dn.ui')) || {}; } catch (e) { /* none yet */ }
    if (!patch) return all[key] || {};
    all[key] = patch;
    try { root.localStorage.setItem('dn.ui', JSON.stringify(all)); } catch (e) { /* ignore */ }
    return patch;
  };

  U.uid = function () {
    if (root.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  };
  U.now = function () { return Date.now(); };

  /** Tiny hyperscript. Strings become text nodes, so nothing is ever parsed as HTML. */
  U.h = function (tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'indeterminate') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (let i = 2; i < arguments.length; i++) appendKid(el, arguments[i]);
    return el;
  };
  function appendKid(el, k) {
    if (k == null || k === false) return;
    if (Array.isArray(k)) { k.forEach(function (x) { appendKid(el, x); }); return; }
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  U.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  U.debounce = function (fn, ms) {
    let t = null;
    const d = function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { t = null; fn.apply(self, args); }, ms);
    };
    d.flush = function () { if (t) { clearTimeout(t); t = null; fn(); } };
    return d;
  };

  /** Lowercase + strip diacritics, Turkish aware (ı/İ/ş/ğ...) so "ısı" finds "isi". */
  U.norm = function (s) {
    return String(s == null ? '' : s)
      .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
      .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  };

  // ---- dates ----------------------------------------------------------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  U.dateStr = function (d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  U.todayStr = function () { return U.dateStr(new Date()); };
  U.addDays = function (str, n) {
    const p = str.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2] + n);
    return U.dateStr(d);
  };
  /** 'overdue' | 'today' | 'soon' (<=3d) | 'later' | null */
  U.dueState = function (task) {
    if (!task || !task.due || task.status === 'done') return null;
    const today = U.todayStr();
    if (task.due < today) return 'overdue';
    if (task.due === today) {
      if (task.dueTime) {
        const n = new Date();
        if (task.dueTime < pad(n.getHours()) + ':' + pad(n.getMinutes())) return 'overdue';
      }
      return 'today';
    }
    return task.due <= U.addDays(today, 3) ? 'soon' : 'later';
  };
  const NEAR_DAYS = { tr: ['Dün', 'Bugün', 'Yarın'], en: ['Yesterday', 'Today', 'Tomorrow'] };
  /** "Today 14:00", "Tomorrow", "Yesterday" or "13 Dec"; long=true spells the full date for tooltips. */
  U.fmtDue = function (task, lang, long) {
    if (!task.due) return '';
    const p = task.due.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    const loc = lang === 'tr' ? 'tr-TR' : 'en-GB';
    const today = U.todayStr();
    const near = [U.addDays(today, -1), today, U.addDays(today, 1)].indexOf(task.due);
    let s = long ? d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : near >= 0 ? (NEAR_DAYS[lang] || NEAR_DAYS.en)[near] : d.toLocaleDateString(loc, { day: 'numeric', month: 'short' });
    if (task.dueTime) s += ' ' + task.dueTime;
    return s;
  };
  U.fmtDateTime = function (ts, lang) {
    if (!ts) return '—';
    return new Date(ts).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  };
  U.fmtShort = function (ts, lang) {
    const d = new Date(ts), n = new Date();
    const loc = lang === 'tr' ? 'tr-TR' : 'en-GB';
    if (U.dateStr(d) === U.dateStr(n)) return d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString(loc, { day: 'numeric', month: 'short' });
  };

  /** Duration as "2h 10m" / "2 sa 10 dk". */
  U.fmtDur = function (ms, lang) {
    const min = Math.floor(Math.max(0, ms || 0) / 60000), h = Math.floor(min / 60), m = min % 60;
    const H = lang === 'tr' ? ' sa' : 'h', M = lang === 'tr' ? ' dk' : 'm';
    return h ? h + H + (m ? ' ' + m + M : '') : m + M;
  };

  // ---- files ----------------------------------------------------------
  U.download = function (filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  };
  U.readFile = function (file) {
    return new Promise(function (res, rej) {
      const r = new FileReader();
      r.onload = function () { res(String(r.result)); };
      r.onerror = function () { rej(r.error || new Error('read failed')); };
      r.readAsText(file);
    });
  };
  U.safeName = function (s) {
    // eslint-disable-next-line no-control-regex -- control chars are invalid in file names, stripping them is the point
    return String(s || 'untitled').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'untitled';
  };

  /**
   * Quick-add syntax:  "Write report #docs @Alpha !high tomorrow"
   * #tag (many), @Project (matches existing project by name prefix), !low|!normal|!high|!urgent
   * Date/time words at the start or end: see pickWhen.
   */
  U.parseQuick = function (text, projects, today) {
    let title = String(text || '');
    const out = { tags: [], projectId: null, priority: null, due: '', dueTime: '' };
    title = title.replace(/(^|\s)!(low|normal|high|urgent|düşük|dusuk|yüksek|yuksek|acil)(?=\s|$)/gi, function (m, sp, p) {
      const map = { low: 'low', 'düşük': 'low', dusuk: 'low', normal: 'normal', high: 'high', 'yüksek': 'high', yuksek: 'high', urgent: 'urgent', acil: 'urgent' };
      out.priority = map[p.toLowerCase()];
      return sp;
    });
    title = title.replace(/(^|\s)#([^\s#@!]+)/g, function (m, sp, tag) {
      if (out.tags.indexOf(tag) < 0) out.tags.push(tag);
      return sp;
    });
    // A whole project name wins over a prefix, so "@Web sitesi" files under "Web sitesi" and keeps "sitesi" out of the title.
    const live = (projects || []).filter(function (x) { return !x.deletedAt && x.name; }).sort(function (a, b) { return b.name.length - a.name.length; });
    for (let at = title.indexOf('@'); at >= 0 && !out.projectId; at = title.indexOf('@', at + 1)) {
      if (at > 0 && !/\s/.test(title[at - 1])) continue;
      const rest = U.norm(title.slice(at + 1));
      const whole = live.find(function (x) { const n = U.norm(x.name); return rest.indexOf(n) === 0 && (rest.length === n.length || /\s/.test(rest[n.length])); });
      if (whole) { out.projectId = whole.id; title = title.slice(0, at) + title.slice(at + 1 + whole.name.length); }
    }
    if (!out.projectId) {
      title = title.replace(/(^|\s)@([^\s#@!]+)/g, function (m, sp, name) {
        const n = U.norm(name);
        const p = live.find(function (x) { return U.norm(x.name).indexOf(n) === 0; });
        if (p) { out.projectId = p.id; return sp; }
        return m;
      });
    }
    title = title.replace(/\s+/g, ' ').trim();
    today = today || U.todayStr();
    const rp = pickRepeat(title);
    if (rp) title = rp.title;
    const dp = pickWhen(title, today);
    if (dp) { out.due = dp.due; out.dueTime = dp.time; title = dp.title; }
    if (rp) {
      // A repeat starts on its first date from the typed date (or today) on: "her ayın 20'si" typed on 11 Dec means 20 Dec.
      const R = DN.recur, start = dp && dp.dated ? dp.due : today;
      out.due = R.firstOnOrAfter(R.norm(rp.rule, start), start);
      out.repeat = R.norm(rp.rule, out.due);
    }
    out.title = title;
    return out;
  };

  // Day of week: JS numbering (0 = Sunday). Keys are U.norm'ed, so "Çarşamba" and "carsamba" both match.
  const WEEKDAYS = { pazar: 0, pazartesi: 1, sali: 2, carsamba: 3, persembe: 4, cuma: 5, cumartesi: 6,
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
  const DAY_WORDS = { today: 0, bugun: 0, tomorrow: 1, tmrw: 1, yarin: 1, haftaya: 7 };
  const TWO_WORDS = { 'next week': 7, 'gelecek hafta': 7, 'obur gun': 2, 'yarindan sonra': 2 };

  function hhmm(w) {
    const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(w);
    return m ? (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2] : '';
  }
  function realDate(y, mo, d) {
    const dt = new Date(y, mo - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? U.dateStr(dt) : '';
  }
  // A named weekday means its next occurrence; typed on that very day it means a week later ("bugün" says today).
  function nextWeekday(today, wd) {
    const p = today.split('-').map(Number);
    return U.addDays(today, ((wd - new Date(p[0], p[1] - 1, p[2]).getDay() + 7) % 7) || 7);
  }
  // One date or time phrase of 1-3 words, or null. A bare weekday counts only at the end of the line:
  // "Cuma namazı" and "Pazar alışverişi" (pazar = market too) are titles; "Cuma günü rapor" is a date.
  function when(ws, today, end) {
    const w = ws.map(U.norm), s = w.join(' ');
    let m;
    if (w.length === 1) {
      if (hhmm(s)) return { time: hhmm(s) };
      if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return realDate(+m[1], +m[2], +m[3]) ? { due: s } : null;
      if ((m = /^(\d{1,2})\.(\d{2})(\.\d{4}|)$/.exec(s))) {
        // 15.12 means the next 15 December; 15.12.2027 is taken as written.
        const y0 = +today.slice(0, 4);
        let d = realDate(m[3] ? +m[3].slice(1) : y0, +m[2], +m[1]);
        if (d && !m[3] && d < today) d = realDate(y0 + 1, +m[2], +m[1]);
        return d ? { due: d } : null;
      }
      if (DAY_WORDS[s] != null) return { due: U.addDays(today, DAY_WORDS[s]) };
      if (end && WEEKDAYS[s] != null) return { due: nextWeekday(today, WEEKDAYS[s]) };
      return null;
    }
    if (w.length === 2) {
      if (TWO_WORDS[s] != null) return { due: U.addDays(today, TWO_WORDS[s]) };
      if ((w[0] === 'saat' || w[0] === 'at') && hhmm(w[1])) return { time: hhmm(w[1]) };
      if (WEEKDAYS[w[0]] != null && w[1] === 'gunu') return { due: nextWeekday(today, WEEKDAYS[w[0]]) };
      if (w[0] === 'next' && WEEKDAYS[w[1]] != null) return { due: nextWeekday(today, WEEKDAYS[w[1]]) };
      return null;
    }
    // "3 gün sonra", "2 hafta sonra", "in 3 days", "in 2 weeks"
    const n = /^\d{1,3}$/.test(w[0]) ? +w[0] : /^\d{1,3}$/.test(w[1]) ? +w[1] : -1;
    if (n >= 0 && w[2] === 'sonra' && (w[1] === 'gun' || w[1] === 'hafta')) return { due: U.addDays(today, n * (w[1] === 'hafta' ? 7 : 1)) };
    if (n >= 0 && w[0] === 'in' && /^(days?|weeks?)$/.test(w[2])) return { due: U.addDays(today, n * (w[2].charAt(0) === 'w' ? 7 : 1)) };
    return null;
  }
  const UNIT_WORDS = { gun: 'day', hafta: 'week', ay: 'month', yil: 'year', sene: 'year', day: 'day', week: 'week', month: 'month', year: 'year' };
  const EVERY_N = { gunde: 'day', haftada: 'week', ayda: 'month', yilda: 'year', senede: 'year' };
  // One repeat phrase starting at word i of the U.norm'ed words: {rule, n (words used)} or null.
  function repeatAt(w, i) {
    const a = w[i], b = w[i + 1], c = w[i + 2];
    // "bu hafta içi" is "this week's weekdays", not a repeat.
    if (a === 'hafta' && b === 'ici' && w[i - 1] !== 'bu') return { rule: { unit: 'week', days: [1, 2, 3, 4, 5] }, n: w[i + 2] === 'her' && w[i + 3] === 'gun' ? 4 : 2 };
    if (a === 'her' && b === 'hafta' && c === 'ici') return { rule: { unit: 'week', days: [1, 2, 3, 4, 5] }, n: 3 };
    if (/^\d{1,2}$/.test(a) && EVERY_N[b] && c === 'bir') return { rule: { unit: EVERY_N[b], every: +a }, n: 3 };
    if (a !== 'her' && a !== 'every') return null;
    if (b === 'ayin' && /^\d{1,2}(['’]?[a-z]*|\.)$/.test(c || '') && parseInt(c, 10) >= 1 && parseInt(c, 10) <= 31) return { rule: { unit: 'month', monthMode: 'date', day: parseInt(c, 10) }, n: 3 };
    if (a === 'every' && b === 'weekday') return { rule: { unit: 'week', days: [1, 2, 3, 4, 5] }, n: 2 };
    if (a === 'every' && /^\d{1,2}$/.test(b) && UNIT_WORDS[String(c).replace(/s$/, '')]) return { rule: { unit: UNIT_WORDS[String(c).replace(/s$/, '')], every: +b }, n: 3 };
    if (WEEKDAYS[b] != null) return { rule: { unit: 'week', days: [WEEKDAYS[b]] }, n: 2 };
    if (UNIT_WORDS[b]) return { rule: { unit: UNIT_WORDS[b] }, n: 2 };
    return null;
  }
  // A repeat phrase anywhere in the title: "her gün", "hafta içi", "her cuma", "her ayın 20'si", "2 haftada bir",
  // "every week". The rule has no anchors yet; parseQuick fills them from the first date. Never the whole title.
  function pickRepeat(title) {
    const words = title.split(' ').filter(Boolean), w = words.map(U.norm);
    for (let i = 0; i < w.length; i++) {
      const r = repeatAt(w, i);
      // A phrase followed by "sonu", "kadar" or "ve" is ordinary words: "her ay sonu", "her ayın 5ine kadar".
      if (r && r.n < words.length && !/^(sonu|kadar|ve)$/.test(w[i + r.n])) return { rule: Object.assign({ every: 1 }, r.rule), title: words.slice(0, i).concat(words.slice(i + r.n)).join(' ') };
    }
    return null;
  }

  // Date and time phrases at the very start or end of the title, at most one of each, in any order:
  // "Toplantı yarın 15:00", "Rapor gönder cuma", "Fatura 3 gün sonra", "Kira 15.12". A time alone means today.
  function pickWhen(title, today) {
    let words = title.split(' ').filter(Boolean);
    let due = '', time = '';
    for (let found = true; found;) {
      found = false;
      for (let k = 0; k < 6 && !found; k++) {
        const n = 3 - (k >> 1), end = !(k & 1); // try longest phrases first, the end of the line before its start
        if (words.length <= n) continue; // never turn the whole title into a date
        const r = when(end ? words.slice(-n) : words.slice(0, n), today, end);
        if (!r || (r.due && due) || (r.time && time)) continue;
        if (r.due) due = r.due; else time = r.time;
        words = end ? words.slice(0, -n) : words.slice(n);
        found = true;
      }
    }
    if (!due && !time) return null;
    return { due: due || today, time: time, title: words.join(' '), dated: !!due };
  }

  U.truncate = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  U.firstLine = function (s) { return String(s || '').split('\n').find(function (l) { return l.trim(); }) || ''; };
  U.plain = function (md) {
    // Checklist boxes and link targets are dropped so a preview reads "Buy milk", not "x Buy milk" or "site https …".
    return String(md || '').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/^[ \t>]*[-*+][ \t]+\[[ xX]\][ \t]*/gm, '').replace(/\[([^[\]]*)\]\([^()]*\([^()]*\)[^()]*\)/g, '$1').replace(/\[([^[\]]*)\]\([^()]*\)/g, '$1')
      .replace(/[#>*_`~|[\]()-]+/g, ' ').replace(/\s+/g, ' ').trim();
  };
  /** Checklist progress of a Markdown body ("- [x] a\n- [ ] b" → {done: 1, total: 2}), or null without one. */
  U.checklist = function (md) {
    const marks = String(md || '').match(/^[ \t>]*[-*+][ \t]+\[[ xX]\]/gm);
    if (!marks) return null;
    return { done: marks.filter(function (m) { return /x\]$/i.test(m); }).length, total: marks.length };
  };

  U.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  if (typeof module !== 'undefined' && module.exports) module.exports = U;
})(typeof window !== 'undefined' ? window : globalThis);
