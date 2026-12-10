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
   */
  U.parseQuick = function (text, projects, today) {
    let title = String(text || '');
    const out = { tags: [], projectId: null, priority: null, due: '' };
    title = title.replace(/(^|\s)!(low|normal|high|urgent|düşük|dusuk|yüksek|yuksek|acil)(?=\s|$)/gi, function (m, sp, p) {
      const map = { low: 'low', 'düşük': 'low', dusuk: 'low', normal: 'normal', high: 'high', 'yüksek': 'high', yuksek: 'high', urgent: 'urgent', acil: 'urgent' };
      out.priority = map[p.toLowerCase()];
      return sp;
    });
    title = title.replace(/(^|\s)#([^\s#@!]+)/g, function (m, sp, tag) {
      if (out.tags.indexOf(tag) < 0) out.tags.push(tag);
      return sp;
    });
    title = title.replace(/(^|\s)@([^\s#@!]+)/g, function (m, sp, name) {
      const n = U.norm(name);
      const p = (projects || []).find(function (x) { return !x.deletedAt && U.norm(x.name).indexOf(n) === 0; });
      if (p) { out.projectId = p.id; return sp; }
      return m;
    });
    title = title.replace(/\s+/g, ' ').trim();
    const dp = pickDate(title, today || U.todayStr());
    if (dp) { out.due = dp.due; title = dp.title; }
    out.title = title;
    return out;
  };

  // A date word at the very start or end of the title: today/tomorrow/next week/YYYY-MM-DD (TR: bugün/yarın/haftaya).
  function pickDate(title, today) {
    const words = title.split(' ').filter(Boolean);
    if (words.length < 2) return null; // never turn the whole title into a date
    const one = function (w) {
      w = w.toLowerCase();
      if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
      if (w === 'today' || w === 'bugün' || w === 'bugun') return today;
      if (w === 'tomorrow' || w === 'tmrw' || w === 'yarın' || w === 'yarin') return U.addDays(today, 1);
      if (w === 'haftaya') return U.addDays(today, 7);
      return null;
    };
    const two = function (a, b) {
      const s = (a + ' ' + b).toLowerCase();
      return (s === 'next week' || s === 'gelecek hafta') ? U.addDays(today, 7) : null;
    };
    let d;
    if (words.length > 2) {
      if ((d = two(words[words.length - 2], words[words.length - 1]))) return { due: d, title: words.slice(0, -2).join(' ') };
      if ((d = two(words[0], words[1]))) return { due: d, title: words.slice(2).join(' ') };
    }
    if ((d = one(words[words.length - 1]))) return { due: d, title: words.slice(0, -1).join(' ') };
    if ((d = one(words[0]))) return { due: d, title: words.slice(1).join(' ') };
    return null;
  }

  U.truncate = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  U.firstLine = function (s) { return String(s || '').split('\n').find(function (l) { return l.trim(); }) || ''; };
  U.plain = function (md) {
    // Checklist boxes and link targets are dropped so a preview reads "Buy milk", not "x Buy milk" or "site https …".
    return String(md || '').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/^[ \t>]*[-*+][ \t]+\[[ xX]\][ \t]*/gm, '').replace(/\[([^[\]]*)\]\([^()]*\([^()]*\)[^()]*\)/g, '$1').replace(/\[([^[\]]*)\]\([^()]*\)/g, '$1')
      .replace(/[#>*_`~|[\]()-]+/g, ' ').replace(/\s+/g, ' ').trim();
  };

  U.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  if (typeof module !== 'undefined' && module.exports) module.exports = U;
})(typeof window !== 'undefined' ? window : globalThis);
