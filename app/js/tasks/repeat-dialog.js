/* Tasks: the custom repeat dialog (DN.tasks.repeatDialog). */
import { DN } from '../dn.js';
import { U, h, UI, S, L, api } from './shared.js';

// ---- custom repeat dialog -------------------------------------------------
/** "Custom repeat": every N days/weeks/months/years, week days or month mode, an end date and what the next date counts from. */
api.repeatDialog = function (task, onSave, back) {
  const R = DN.recur, lang = S().state.settings.lang, x = R.words(lang), today = U.todayStr();
  const due = task.due || today;
  const r0 = R.norm(task.repeat, due) || R.norm({ every: 1, unit: 'week' }, due);
  const s = { every: r0.every, unit: r0.unit, days: r0.days ? r0.days.slice() : R.norm({ unit: 'week' }, due).days, monthMode: r0.monthMode || 'date', until: r0.until, basis: r0.basis };
  // Anchors (month day, nth weekday, year date) come from the task's date, as the choices' labels do.
  const rule = function () { return R.norm({ every: s.every, unit: s.unit, days: s.days, monthMode: s.monthMode, until: s.until, basis: s.basis }, due); };
  const valid = function () { return !(s.unit === 'week' && !s.days.length) && !(s.until && s.until < due); };

  const num = h('span', { class: 'rep-n', 'aria-live': 'polite' });
  const step = function (d, icon, label) { return h('button', { class: 'step-btn', type: 'button', 'aria-label': L(label), onclick: function () { s.every = Math.min(99, Math.max(1, s.every + d)); paint(); } }, UI.icon(icon, 14)); };
  const dec = step(-1, 'minus', 'rep_less'), inc = step(1, 'plus', 'rep_more');
  const seg = function (opts, get, set, label) {
    return h('div', { class: 'seg wide', role: 'group', 'aria-label': label }, opts.map(function (o) {
      return h('button', { class: 'seg-btn', type: 'button', 'data-v': o[0], autofocus: o[0] === get() && label === L('rep_every') ? true : null, onclick: function () { set(o[0]); paint(); } }, o[1]);
    }));
  };
  const unitSeg = seg(R.UNITS.map(function (u) { return [u, x.unit[u]]; }), function () { return s.unit; }, function (v) { s.unit = v; }, L('rep_every'));
  const mc = R.monthChoices(due, lang);
  const monthSeg = seg([['date', mc.date], ['nth', mc.nth]], function () { return s.monthMode; }, function (v) { s.monthMode = v; }, L('rep_monthday'));
  // Monday first, as Turkish calendars are; values stay JS weekdays (0 = Sunday).
  const dayBtns = [1, 2, 3, 4, 5, 6, 0].map(function (n) {
    return h('button', { class: 'day-btn', type: 'button', 'data-day': n, 'aria-label': x.days[n], onclick: function () {
      const i = s.days.indexOf(n);
      if (i >= 0) s.days.splice(i, 1); else s.days.push(n);
      paint();
    } }, x.short[n]);
  });
  const weekSec = h('div', { class: 'rep-sec' }, h('div', { class: 'rep-lbl', id: 'rep-days-l' }, L('rep_days')), h('div', { class: 'rep-days', role: 'group', 'aria-labelledby': 'rep-days-l' }, dayBtns));
  const monthSec = h('div', { class: 'rep-sec' }, h('div', { class: 'rep-lbl' }, L('rep_monthday')), monthSeg);

  const radio = function (name, v, title, sub, extra) {
    const inp = h('input', { type: 'radio', name: name, value: v, onchange: function () { pick(name, v); } });
    return h('label', { class: 'opt' }, inp, h('span', { class: 'grow' }, h('span', { class: 'opt-t' }, title), sub ? h('span', { class: 'opt-s' }, sub) : null), extra || null);
  };
  const untilDefault = function () { return s.until || U.addDays(due, 90); };
  const untilIn = h('input', { type: 'date', class: 'input rep-until', min: due, 'aria-label': L('rep_until'), onclick: function () { if (!s.until) pick('rep-end', 'date'); }, onchange: function () { if (untilIn.value) { s.until = untilIn.value; paint(); } } });
  const pick = function (name, v) {
    if (name === 'rep-end') { s.until = v === 'date' ? untilIn.value || untilDefault() : ''; untilIn.value = s.until || untilDefault(); }
    else s.basis = v;
    paint();
  };
  const ends = h('fieldset', { class: 'rep-sec' }, h('legend', { class: 'rep-lbl' }, L('rep_ends')), radio('rep-end', 'never', L('rep_never')), radio('rep-end', 'date', L('rep_on_date'), null, untilIn));
  const basis = h('fieldset', { class: 'rep-sec' }, h('legend', { class: 'rep-lbl' }, L('rep_basis')),
    radio('rep-basis', 'due', L('rep_by_due'), L('rep_by_due_sub')), radio('rep-basis', 'done', L('rep_by_done'), L('rep_by_done_sub')));
  const sumT = h('div', { class: 'rep-sum-t' }), sumN = h('div', { class: 'rep-sum-n' });
  const sum = h('div', { class: 'rep-sum', 'aria-live': 'polite' }, UI.icon('repeat', 16), h('div', null, sumT, sumN));
  const save = h('button', { class: 'btn primary', type: 'button', onclick: function () { if (!valid()) return; const r = rule(); m.close(); onSave(r); } }, L('save'));

  const paint = function () {
    num.textContent = s.every;
    dec.disabled = s.every <= 1; inc.disabled = s.every >= 99;
    [unitSeg, monthSeg].forEach(function (g) {
      const v = g === unitSeg ? s.unit : s.monthMode;
      g.querySelectorAll('.seg-btn').forEach(function (b) { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    });
    dayBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(s.days.indexOf(+b.dataset.day) >= 0)); });
    weekSec.hidden = s.unit !== 'week'; monthSec.hidden = s.unit !== 'month';
    ends.querySelector('[value="' + (s.until ? 'date' : 'never') + '"]').checked = true;
    if (!untilIn.value) untilIn.value = untilDefault();
    basis.querySelector('[value="' + s.basis + '"]').checked = true;
    save.disabled = !valid();
    if (s.unit === 'week' && !s.days.length) { sumT.textContent = L('rep_pick_day'); sumN.textContent = ''; return; }
    const r = rule();
    sumT.textContent = R.summary(r, lang, due);
    // The date after the task's own, as the drawer's hint says; an undated task first gets its first date from today.
    const n = R.next(r, task.due || R.firstOnOrAfter(r, today), today);
    sumN.textContent = r.basis === 'done' ? L('rep_done_next') : n ? L('rep_next', { d: R.fmtDay(n, lang, today) }) : L('rep_last');
  };

  const m = UI.modal({
    title: L('rep_custom_title'),
    onClose: function () { if (back && document.body.contains(back)) back.focus(); },
    content: h('div', { class: 'rep-dlg' },
      h('div', { class: 'rep-row' }, h('span', { class: 'rep-lbl' }, L('rep_every')), dec, num, inc, unitSeg),
      weekSec, monthSec, ends, basis, sum,
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: function () { m.close(); } }, L('cancel')), save))
  });
  m.el.classList.add('rep-modal');
  paint();
  return m;
};
