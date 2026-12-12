/* Recurring tasks and reminders: pure date math and the words for it (no DOM, no store), so unit tests can load it. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const R = DN.recur = {};

  const UNITS = ['day', 'week', 'month', 'year'];
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parse(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function str(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function add(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return str(d); }
  function dim(y, m) { return new Date(y, m + 1, 0).getDate(); } // m is 0-based and may overflow
  function weekday(s) { return parse(s).getDay(); }
  // Monday of the week, as a day count, so week distances need no calendar maths.
  function weekNo(s) { const d = parse(s); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 - ((d.getDay() + 6) % 7)) / 7); }
  /** nth (1-4, or -1 = last) weekday wd of month m (0-based, may overflow) in year y. */
  function nthDay(y, m, nth, wd) {
    const first = new Date(y, m, 1);
    if (nth > 0) { first.setDate(1 + ((wd - first.getDay() + 7) % 7) + (nth - 1) * 7); return str(first); }
    const last = new Date(y, m + 1, 0);
    last.setDate(last.getDate() - ((last.getDay() - wd + 7) % 7));
    return str(last);
  }
  /** Which nth weekday of its month a date is: 1-4, or -1 when it falls in the last seven days. */
  R.nthOf = function (s) { const d = parse(s); return d.getDate() + 7 > dim(d.getFullYear(), d.getMonth()) ? -1 : Math.ceil(d.getDate() / 7); };

  /**
   * A repeat rule, cleaned: {every, unit, days (week, JS weekdays), monthMode 'date'|'nth', day (month/year anchor day),
   * nth + wd (month 'nth'), until 'YYYY-MM-DD'|'', basis 'due'|'done'}, or null. `due` fills anchors that are missing.
   */
  R.norm = function (r, due) {
    if (!r || typeof r !== 'object' || UNITS.indexOf(r.unit) < 0) return null;
    const base = DATE.test(due || '') ? due : null;
    const o = { every: Math.min(99, Math.max(1, Math.floor(+r.every) || 1)), unit: r.unit, until: DATE.test(r.until || '') ? r.until : '', basis: r.basis === 'done' ? 'done' : 'due' };
    if (o.unit === 'week') {
      o.days = (Array.isArray(r.days) ? r.days : []).filter(function (n, i, a) { return n >= 0 && n <= 6 && n === Math.floor(n) && a.indexOf(n) === i; }).sort();
      if (!o.days.length) o.days = [base ? weekday(base) : 1];
    }
    if (o.unit === 'month') {
      o.monthMode = r.monthMode === 'nth' ? 'nth' : 'date';
      if (o.monthMode === 'nth') {
        o.nth = [1, 2, 3, 4, -1].indexOf(r.nth) >= 0 ? r.nth : base ? R.nthOf(base) : 1;
        o.wd = r.wd >= 0 && r.wd <= 6 ? r.wd : base ? weekday(base) : 1;
      }
    }
    if (o.unit === 'year' || (o.unit === 'month' && o.monthMode === 'date')) o.day = r.day >= 1 && r.day <= 31 ? Math.floor(r.day) : base ? parse(base).getDate() : 1;
    if (o.unit === 'year') o.month = r.month >= 0 && r.month <= 11 ? Math.floor(r.month) : base ? parse(base).getMonth() : 0;
    return o;
  };

  /** The first date on or after `from` that the rule allows (a task's date when a repeat is picked or the rule changes). */
  R.firstOnOrAfter = function (r, from) {
    if (r.unit === 'week') { for (let i = 0; i < 7; i++) { const d = add(from, i); if (r.days.indexOf(weekday(d)) >= 0) return d; } }
    if (r.unit === 'month') {
      const f = parse(from);
      for (let k = 0; k < 2; k++) {
        const y = f.getFullYear(), m = f.getMonth() + k;
        const d = r.monthMode === 'nth' ? nthDay(y, m, r.nth, r.wd) : str(new Date(y, m, Math.min(r.day, dim(y, m))));
        if (d >= from) return d;
      }
    }
    if (r.unit === 'year') {
      const y0 = parse(from).getFullYear();
      for (let y = y0; y < y0 + 5; y++) { const d = str(new Date(y, r.month, Math.min(r.day, dim(y, r.month)))); if (d >= from) return d; }
    }
    return from;
  };

  // The occurrence after `due`, counted on the rule's own calendar (basis 'due').
  function after(r, due) {
    const d = parse(due), y = d.getFullYear(), m = d.getMonth();
    if (r.unit === 'day') return add(due, r.every);
    if (r.unit === 'week') {
      const w0 = weekNo(due);
      for (let i = 1; i <= r.every * 7 + 7; i++) {
        const c = add(due, i);
        if (r.days.indexOf(weekday(c)) >= 0 && (weekNo(c) - w0) % r.every === 0) return c;
      }
    }
    if (r.unit === 'month') {
      const mm = m + r.every;
      return r.monthMode === 'nth' ? nthDay(y, mm, r.nth, r.wd) : str(new Date(y, mm, Math.min(r.day, dim(y, mm))));
    }
    const yy = y + r.every; // year
    return str(new Date(yy, r.month, Math.min(r.day, dim(yy, r.month))));
  }
  // Counted from the day it was done: one interval after it, then the first day the rule allows.
  function fromDone(r, done) {
    const d = parse(done);
    if (r.unit === 'day') return add(done, r.every);
    if (r.unit === 'week') return R.firstOnOrAfter(r, add(done, r.every * 7));
    if (r.unit === 'month') {
      const y = d.getFullYear(), m = d.getMonth() + r.every;
      return r.monthMode === 'nth' ? R.firstOnOrAfter(r, str(new Date(y, m, 1))) : str(new Date(y, m, Math.min(d.getDate(), dim(y, m))));
    }
    const y = d.getFullYear() + r.every;
    return str(new Date(y, d.getMonth(), Math.min(d.getDate(), dim(y, d.getMonth()))));
  }
  /**
   * The next date of a series whose current date is `due`, finished (or skipped) on `today`; '' when the series has
   * ended. skip=true always counts from the planned date, since skipping is not doing. Dates of the planned calendar
   * that already passed are not handed back: a late finish lands on the first one from `today` on.
   */
  R.next = function (r, due, today, skip) {
    r = R.norm(r, due);
    if (!r) return '';
    let n = r.basis === 'done' && !skip ? fromDone(r, today || due) : after(r, due || today);
    for (let i = 0; today && n < today && i < 4000; i++) n = after(r, n);
    return r.until && n > r.until ? '' : n;
  };

  // ---- reminders ----------------------------------------------------------------------------------------------------
  /** Reminder value cleaned: null, minutes before the due moment (>= 0), or an absolute 'YYYY-MM-DDTHH:MM'. */
  R.normRemind = function (v) {
    if (typeof v === 'number' && isFinite(v) && v >= 0) return Math.floor(v);
    return typeof v === 'string' && STAMP.test(v) ? v : null;
  };
  function moment(date, time) { const p = date.split('-').map(Number), t = time.split(':').map(Number); return new Date(p[0], p[1] - 1, p[2], t[0], t[1]).getTime(); }
  /** When a task is due, in ms: its date at its time, or at `defTime` when it has no time. */
  R.dueAt = function (t, defTime) { return t && t.due ? moment(t.due, t.dueTime || defTime || '09:00') : null; };
  /** When its reminder is set to fire (ignoring snooze), in ms, or null. */
  R.remindAt = function (t, defTime) {
    const v = R.normRemind(t && t.remind);
    if (v === null) return null;
    if (typeof v === 'string') return moment(v.slice(0, 10), v.slice(11));
    const d = R.dueAt(t, defTime);
    return d === null ? null : d - v * 60000;
  };
  R.stamp = function (ms) { const d = new Date(ms); return str(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  /** An absolute reminder moved by as many days as the task's date moved. */
  R.shiftRemind = function (v, fromDue, toDue) {
    if (typeof v !== 'string' || !fromDue || !toDue) return v;
    const days = Math.round((parse(toDue) - parse(fromDue)) / 864e5);
    return add(v.slice(0, 10), days) + v.slice(10);
  };

  // ---- words --------------------------------------------------------------------------------------------------------
  const W = {
    tr: {
      days: ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'],
      short: ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'],
      daysOf: ['pazarı', 'pazartesisi', 'salısı', 'çarşambası', 'perşembesi', 'cuması', 'cumartesisi'],
      months: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
      mon: ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'],
      near: ['Bugün', 'Yarın'], and: ' ve ', unit: { day: 'gün', week: 'hafta', month: 'ay', year: 'yıl' }
    },
    en: {
      days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      short: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      near: ['Today', 'Tomorrow'], and: ' and ', unit: { day: 'day', week: 'week', month: 'month', year: 'year' }
    }
  };
  function w(lang) { return W[lang] || W.en; }
  R.words = w;

  // Turkish suffixes after a number follow how the number is read aloud ("11'i", "20'si", "2027'ye").
  const POSS = { 0: 'u', 1: 'i', 2: 'si', 3: 'ü', 4: 'ü', 5: 'i', 6: 'sı', 7: 'si', 8: 'i', 9: 'u' };
  const TENS = { 1: 'u', 2: 'si', 3: 'u' };
  /** "11'i", "20'si", "6'sı": the day of a month, possessive. */
  R.trDayOf = function (n) { return n + "'" + (n % 10 ? POSS[n % 10] : TENS[n / 10] || 'u'); };
  /** "11'inde", "6'sında": the day of a month, locative. */
  R.trDayOn = function (n) { const s = R.trDayOf(n); return s + (/[ıu]$/.test(s) ? 'nda' : 'nde'); };
  const DAT1 = { 1: 'e', 2: 'ye', 3: 'e', 4: 'e', 5: 'e', 6: 'ya', 7: 'ye', 8: 'e', 9: 'a' };
  const DAT10 = { 1: 'a', 2: 'ye', 3: 'a', 4: 'a', 5: 'ye', 6: 'a', 7: 'e', 8: 'e', 9: 'a' };
  /** "2027'ye", "2030'a": a year, dative. */
  R.trYearTo = function (n) { return n + "'" + (n % 10 ? DAT1[n % 10] : n % 100 ? DAT10[(n % 100) / 10] : 'e'); };
  const LOC1 = { 1: 'de', 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da', 7: 'de', 8: 'de', 9: 'da' };
  const LOC10 = { 1: 'da', 2: 'de', 3: 'da', 4: 'ta', 5: 'de' };
  /** "15:00'te", "15:30'da", "12:00'de": a clock time, locative, after its last spoken number. */
  R.trAt = function (hm) {
    const p = hm.split(':').map(Number), n = p[1] || p[0];
    return hm + "'" + (n % 10 ? LOC1[n % 10] : n ? LOC10[n / 10] : 'da');
  };
  function ordEn(n) { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  /** "Cuma 18 Ara", or "Bugün"/"Yarın" next to `today`. */
  R.fmtDay = function (s, lang, today) {
    const x = w(lang);
    if (today) { const i = [today, add(today, 1)].indexOf(s); if (i >= 0) return x.near[i]; }
    const d = parse(s);
    return lang === 'tr' ? x.days[d.getDay()] + ' ' + d.getDate() + ' ' + x.mon[d.getMonth()] : x.short[d.getDay()] + ' ' + d.getDate() + ' ' + x.mon[d.getMonth()];
  };
  /** "18 Ara" */
  R.fmtShort = function (s, lang) { const d = parse(s); return d.getDate() + ' ' + w(lang).mon[d.getMonth()]; };
  /** "19 Aralık'a": a date, dative (Turkish). */
  R.trDateTo = function (s) { const d = parse(s), m = d.getMonth(); return d.getDate() + ' ' + W.tr.months[m] + "'" + (m === 8 || m === 9 ? 'e' : 'a'); };
  /** "31 Mart 2027" */
  R.fmtLong = function (s, lang) { const d = parse(s); return d.getDate() + ' ' + w(lang).months[d.getMonth()] + ' ' + d.getFullYear(); };
  function list(items, lang) { return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + w(lang).and + items[items.length - 1]; }

  function isWeekdays(r) { return r.unit === 'week' && r.every === 1 && r.days.join() === '1,2,3,4,5'; }
  /** The repeat presets offered for a task dated `due`, named after that date. */
  R.presets = function (due, lang) {
    const d = parse(due), x = w(lang), tr = lang === 'tr', wd = d.getDay(), day = d.getDate();
    return [
      { key: 'day', rule: { every: 1, unit: 'day' }, label: tr ? 'Her gün' : 'Every day' },
      { key: 'weekdays', rule: { every: 1, unit: 'week', days: [1, 2, 3, 4, 5] }, label: tr ? 'Hafta içi her gün (Pzt–Cum)' : 'Every weekday (Mon–Fri)' },
      { key: 'week', rule: { every: 1, unit: 'week', days: [wd] }, label: (tr ? 'Her hafta · ' : 'Every week · ') + x.days[wd] },
      { key: 'month', rule: { every: 1, unit: 'month', monthMode: 'date', day: day }, label: tr ? "Her ay · " + R.trDayOn(day) : 'Every month · on the ' + ordEn(day) },
      { key: 'year', rule: { every: 1, unit: 'year', day: day, month: d.getMonth() }, label: (tr ? 'Her yıl · ' : 'Every year · ') + day + ' ' + x.months[d.getMonth()] }
    ];
  };
  /** Which preset a rule is, or 'custom'. */
  R.presetKey = function (r, due) {
    r = R.norm(r, due);
    if (!r) return 'none';
    if (r.until || r.basis === 'done' || r.every !== 1) return 'custom';
    if (isWeekdays(r)) return 'weekdays';
    if (r.unit === 'day') return 'day';
    const d = due ? parse(due) : null;
    if (r.unit === 'week') return d && r.days.length === 1 && r.days[0] === d.getDay() ? 'week' : 'custom';
    if (r.unit === 'month') return d && r.monthMode === 'date' && r.day === d.getDate() ? 'month' : 'custom';
    return d && r.day === d.getDate() && r.month === d.getMonth() ? 'year' : 'custom';
  };

  /** One line for a rule: "2 haftada bir, Pazartesi ve Cuma · 31 Mart 2027'ye kadar". */
  R.summary = function (r, lang, due) {
    r = R.norm(r, due);
    if (!r) return '';
    const x = w(lang), tr = lang === 'tr';
    let s;
    if (isWeekdays(r)) s = tr ? 'Hafta içi her gün' : 'Every weekday';
    else {
      s = r.every === 1 ? (tr ? 'Her ' + x.unit[r.unit] : 'Every ' + x.unit[r.unit]) : (tr ? r.every + ' ' + x.unit[r.unit] + 'da bir' : 'Every ' + r.every + ' ' + x.unit[r.unit] + 's');
      if (tr && r.every !== 1 && r.unit === 'week') s = r.every + ' haftada bir';
      if (tr && r.every !== 1 && r.unit === 'day') s = r.every + ' günde bir';
      if (tr && r.every !== 1 && r.unit === 'year') s = r.every + ' yılda bir';
      if (r.unit === 'week') s += ', ' + list(r.days.slice().sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); }).map(function (n) { return x.days[n]; }), lang);
      if (r.unit === 'month') {
        if (r.monthMode === 'nth') s += tr ? ', ayın ' + (r.nth < 0 ? 'son' : r.nth + '.') + ' ' + x.daysOf[r.wd] : ', on the ' + (r.nth < 0 ? 'last' : ordEn(r.nth)) + ' ' + x.days[r.wd];
        else s += tr ? ', ayın ' + R.trDayOf(r.day) : ', on the ' + ordEn(r.day);
      }
      if (r.unit === 'year') s += ', ' + r.day + ' ' + x.months[r.month];
    }
    if (r.until) s += tr ? ' · ' + R.fmtLong(r.until, lang).replace(/\d+$/, function (y) { return R.trYearTo(+y); }) + ' kadar' : ' · until ' + R.fmtLong(r.until, lang);
    return s;
  };
  /** Short words for a chip: "Her ayın 20'si", "Her gün", "Her cuma". */
  R.chip = function (r, lang, due) {
    r = R.norm(r, due);
    if (!r) return '';
    const tr = lang === 'tr', x = w(lang);
    if (r.every === 1 && !r.until && r.basis === 'due') {
      if (r.unit === 'month' && r.monthMode === 'date') return tr ? 'Her ayın ' + R.trDayOf(r.day) : 'Monthly on the ' + ordEn(r.day);
      if (r.unit === 'week' && r.days.length === 1) return tr ? 'Her ' + x.days[r.days[0]].toLocaleLowerCase('tr') : 'Every ' + x.days[r.days[0]];
    }
    return R.summary(r, lang, due);
  };
  /** A month rule's two ways for a date: "Ayın 11'i" and "Ayın 2. cuması". */
  R.monthChoices = function (due, lang) {
    const d = parse(due), x = w(lang), n = R.nthOf(due), tr = lang === 'tr';
    return {
      date: tr ? 'Ayın ' + R.trDayOf(d.getDate()) : 'On the ' + ordEn(d.getDate()),
      nth: tr ? 'Ayın ' + (n < 0 ? 'son' : n + '.') + ' ' + x.daysOf[d.getDay()] : 'On the ' + (n < 0 ? 'last' : ordEn(n)) + ' ' + x.days[d.getDay()]
    };
  };

  R.UNITS = UNITS;
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
