/* Unit tests: run with `node tests/unit.test.js` (no framework, no DOM needed). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { navigator: { language: 'en-US', languages: ['en-US'] }, console, setTimeout, clearTimeout, Date, JSON, Math };
ctx.globalThis = ctx;
vm.createContext(ctx);
['util', 'recur', 'markdown', 'ics', 'i18n', 'store', 'graph', 'report', 'integrations', 'remind'].forEach(function (f) {
  const file = path.join(__dirname, '..', 'app', 'js', f + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
});
const DN = ctx.DN, U = DN.util, S = DN.store;

let pass = 0, fail = 0;
let chain = Promise.resolve();
function test(name, fn) {
  chain = chain.then(function () { return fn(); }).then(function () { pass++; console.log('  ok   ' + name); }, function (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); });
}
function memAdapter(initial) {
  let saved = initial || null;
  return { kind: 'mem', load: function () { return Promise.resolve(saved); }, save: function (p) { saved = Object.assign({}, saved || {}, p); return Promise.resolve(); }, onExternalChange: function () {}, get saved() { return saved; } };
}

// ---- quick-add parser
test('parseQuick extracts tags, priority and project', function () {
  const projects = [{ id: 'p1', name: 'Website' }, { id: 'p2', name: 'Home' }];
  const r = U.parseQuick('Fix login #bug #ui !high @web now', projects);
  assert.strictEqual(r.title, 'Fix login now');
  assert.strictEqual(JSON.stringify(r.tags), JSON.stringify(['bug', 'ui']));
  assert.strictEqual(r.priority, 'high');
  assert.strictEqual(r.projectId, 'p1');
});
test('parseQuick keeps unknown @mention in title and handles empty input', function () {
  assert.strictEqual(U.parseQuick('call @nobody', []).title, 'call @nobody');
  assert.strictEqual(U.parseQuick('', []).title, '');
  assert.strictEqual(U.parseQuick(null, null).title, '');
});
test('parseQuick understands Turkish priority words', function () {
  assert.strictEqual(U.parseQuick('rapor !acil', []).priority, 'urgent');
});

test('parseQuick parses date words and never makes the whole title a date/priority', function () {
  const T = '2026-12-05';
  assert.strictEqual(U.parseQuick('Call Ali tomorrow', [], T).due, '2026-12-06');
  assert.strictEqual(U.parseQuick('Call Ali tomorrow', [], T).title, 'Call Ali');
  assert.strictEqual(U.parseQuick('yarın rapor yaz', [], T).due, '2026-12-06');
  assert.strictEqual(U.parseQuick('Plan trip next week', [], T).due, '2026-12-12');
  assert.strictEqual(U.parseQuick('Pay rent 2026-12-31', [], T).due, '2026-12-31');
  assert.strictEqual(U.parseQuick('today', [], T).due, ''); assert.strictEqual(U.parseQuick('today', [], T).title, 'today');
  assert.strictEqual(U.parseQuick('!yüksek', [], T).title, ''); assert.strictEqual(U.parseQuick('!yüksek', [], T).priority, 'high');
});
test('parseQuick reads weekdays, times, "N days later" and day.month dates (T is a Saturday)', function () {
  const T = '2026-12-05', q = function (s) { const r = U.parseQuick(s, [], T); return [r.title, r.due, r.dueTime].join('|'); };
  assert.strictEqual(q('Rapor gönder cuma'), 'Rapor gönder|2026-12-11|');
  assert.strictEqual(q('Toplantı yarın 15:00'), 'Toplantı|2026-12-06|15:00');
  assert.strictEqual(q('Doktor saat 14:30 yarın'), 'Doktor|2026-12-06|14:30');
  assert.strictEqual(q('Stand-up 9:05'), 'Stand-up|2026-12-05|09:05', 'a time alone means today');
  assert.strictEqual(q('Fatura öde 3 gün sonra'), 'Fatura öde|2026-12-08|');
  assert.strictEqual(q('Ship it in 2 weeks'), 'Ship it|2026-12-19|');
  assert.strictEqual(q('Kira 15.12'), 'Kira|2026-12-15|');
  assert.strictEqual(q('Kira 01.12'), 'Kira|2027-12-01|', 'a past day.month means next year');
  assert.strictEqual(q('Kira 31.02'), 'Kira 31.02||', 'no such day');
  assert.strictEqual(q('Cuma günü rapor'), 'rapor|2026-12-11|');
  assert.strictEqual(q('Call mom saturday'), 'Call mom|2026-12-12|', 'the weekday of today means next week');
  assert.strictEqual(q('Cuma namazı'), 'Cuma namazı||', 'a bare weekday first is part of the title');
  assert.strictEqual(q('Pazar alışverişi'), 'Pazar alışverişi||');
  assert.strictEqual(q('15:00'), '15:00||', 'never the whole title');
});
test('parseQuick reads repeat phrases and starts on the first date (T is a Friday)', function () {
  const T = '2026-12-11', q = function (s, t) { const r = U.parseQuick(s, [], t || T); return [r.title, r.due, r.dueTime, r.repeat ? DN.recur.summary(r.repeat, 'tr', r.due) : '-'].join('|'); };
  assert.strictEqual(q("Su faturasını öde her ayın 20'si"), "Su faturasını öde|2026-12-20||Her ay, ayın 20'si");
  assert.strictEqual(q('Spor her gün'), 'Spor|2026-12-11||Her gün');
  assert.strictEqual(q('Standup hafta içi her gün 09:30'), 'Standup|2026-12-11|09:30|Hafta içi her gün');
  assert.strictEqual(q('Rapor her cuma', '2026-12-12'), 'Rapor|2026-12-18||Her hafta, Cuma');
  assert.strictEqual(q('Toplantı 2 haftada bir'), 'Toplantı|2026-12-11||2 haftada bir, Cuma');
  assert.strictEqual(q('Kira her ay 15.01'), 'Kira|2027-01-15||Her ay, ayın 15\'i');
  assert.strictEqual(q('Yıllık bakım her yıl'), 'Yıllık bakım|2026-12-11||Her yıl, 11 Aralık');
  assert.strictEqual(q('Backup every 2 weeks'), 'Backup|2026-12-11||2 haftada bir, Cuma');
  assert.strictEqual(q('her gün'), 'her gün|||-', 'never the whole title');
  assert.strictEqual(U.parseQuick('Plan', [], T).repeat, undefined);
});
test('parseQuick: repeat phrases are not taken out of ordinary words', function () {
  const T = '2026-12-11', q = function (s) { const r = U.parseQuick(s, [], T); return [r.title, r.due, r.repeat ? DN.recur.summary(r.repeat, 'tr', r.due) : '-'].join('|'); };
  const weekdays = U.parseQuick('Toplantı hafta içi', [], T);
  assert.strictEqual(q('Her hafta içi toplantı'), 'toplantı|2026-12-11|' + DN.recur.summary(weekdays.repeat, 'tr', weekdays.due));
  assert.deepStrictEqual(U.parseQuick('Her hafta içi toplantı', [], T).repeat, weekdays.repeat);
  assert.strictEqual(q('Bu hafta içi toplantı notları'), 'Bu hafta içi toplantı notları||-');
  assert.strictEqual(q('Aylık rapor her ay sonu'), 'Aylık rapor her ay sonu||-');
  assert.strictEqual(q('Rapor her ayın 5ine kadar'), 'Rapor her ayın 5ine kadar||-');
  assert.strictEqual(q('Her cuma ve pazartesi rapor'), 'Her cuma ve pazartesi rapor||-');
});
test('parseQuick takes a multi-word project name whole', function () {
  const P = [{ id: 'p1', name: 'Web sitesi' }, { id: 'p2', name: 'Web' }];
  const a = U.parseQuick('Rapor @Web sitesi yarın', P, '2026-12-05');
  assert.deepStrictEqual([a.title, a.projectId, a.due], ['Rapor', 'p1', '2026-12-06']);
  assert.deepStrictEqual([U.parseQuick('Rapor @web', P).title, U.parseQuick('Rapor @web', P).projectId], ['Rapor', 'p2']);
  assert.strictEqual(U.parseQuick('Rapor @web', [P[0]]).projectId, 'p1', 'a prefix still works');
  assert.strictEqual(U.parseQuick('mail a@web sitesi', P).projectId, null, 'an @ inside a word is not a project');
});
test('checklist counts done and open boxes', function () {
  assert.strictEqual(JSON.stringify(U.checklist('- [x] a\n- [ ] b\n  * [X] c\ntext')), '{"done":2,"total":3}');
  assert.strictEqual(U.checklist('- a\nno boxes'), null);
});
test('migrate keeps valid due/dueTime (regression: broken regex wiped dates)', async function () {
  await S.init(memAdapter({ tasks: [{ id: 'd1', title: 'x', due: '2026-03-04', dueTime: '09:30' }] }), { noseed: true });
  assert.strictEqual(S.get('tasks', 'd1').due, '2026-03-04');
  assert.strictEqual(S.get('tasks', 'd1').dueTime, '09:30');
});

// ---- markdown
test('gcMedia keeps referenced images and drops only old orphans (regression: broken regex wiped every image)', function () {
  const old = Date.now() - 3 * 24 * 60 * 60 * 1000, was = { media: S.state.media, notes: S.state.notes };
  const img = function (id, at) { return { id: id, data: 'data:image/png;base64,AAAA', createdAt: at }; };
  S.state.notes = [{ id: 'n1', html: '<p><img data-mid="a1b2-c3"></p>' }];
  S.state.media = [img('a1b2-c3', old), img('orphan', old), img('fresh', Date.now())];
  assert.strictEqual(S.gcMedia(), 1);
  assert.strictEqual(S.state.media.map(function (m) { return m.id; }).join(), 'a1b2-c3,fresh');
  Object.assign(S.state, was); S.mediaReplace = false;
});

test('markdown escapes HTML (no XSS)', function () {
  const html = DN.md.render('<script>alert(1)</script> **b**');
  assert.ok(html.indexOf('<script>') < 0);
  assert.ok(html.indexOf('<strong>b</strong>') >= 0);
});
test('markdown blocks javascript: links', function () {
  const html = DN.md.render('[x](javascript:alert(1))');
  assert.ok(!/href="javascript:/i.test(html));
});
test('markdown: attribute breakout and placeholder forgery are not possible', function () {
  const html = DN.md.render('[x](https://a.test/"onmouseover="alert(1)) https://b.test/\'x `"><img src=x onerror=1>` \u00000\u0000');
  assert.ok(!/<img|onmouseover="|onerror=1>/.test(html), html);
  assert.ok(html.indexOf('undefined') < 0, 'forged code placeholder rendered');
  assert.ok(html.indexOf('\u0000') < 0);
});
test('markdown renders headings, lists, tasks, code and tables', function () {
  const html = DN.md.render('# T\n\n- a\n- b\n\n- [ ] todo\n- [x] done\n\n```\ncode\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |');
  ['<h1', '<ul', '<li', 'checkbox', '<pre', '<table'].forEach(function (t) { assert.ok(html.indexOf(t) >= 0, 'missing ' + t); });
});
test('markdown handles empty and weird input', function () {
  assert.strictEqual(typeof DN.md.render(''), 'string');
  assert.strictEqual(typeof DN.md.render(null), 'string');
  assert.strictEqual(typeof DN.md.render('|||\n```unclosed\n[[['), 'string');
});
test('toggleCheck flips the nth checkbox', function () {
  const out = DN.md.toggleCheck('- [ ] a\n- [ ] b', 1);
  assert.strictEqual(out, '- [ ] a\n- [x] b');
});

// ---- ICS
test('ics parses a simple event and unescapes text', function () {
  const txt = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Standup\\, daily\r\nDTSTART:20300101T090000Z\r\nDTEND:20300101T093000Z\r\nLOCATION:Room 1\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const ev = DN.ics.parse(txt, { from: Date.UTC(2029, 0, 1), to: Date.UTC(2031, 0, 1) });
  assert.strictEqual(ev.length, 1);
  assert.strictEqual(ev[0].summary, 'Standup, daily');
  assert.strictEqual(ev[0].location, 'Room 1');
  assert.strictEqual(ev[0].end - ev[0].start, 30 * 60e3);
});
test('ics expands weekly recurrence with COUNT', function () {
  const txt = 'BEGIN:VEVENT\nSUMMARY:W\nDTSTART:20300101T090000Z\nRRULE:FREQ=WEEKLY;COUNT=3\nEND:VEVENT';
  const ev = DN.ics.parse(txt, { from: Date.UTC(2029, 0, 1), to: Date.UTC(2031, 0, 1) });
  assert.strictEqual(ev.length, 3);
});
test('ics tolerates garbage', function () {
  assert.strictEqual(JSON.stringify(DN.ics.parse('not an ics file', {})), JSON.stringify([]));
  assert.strictEqual(JSON.stringify(DN.ics.parse('', {})), JSON.stringify([]));
});
test('ics exportTasks produces VCALENDAR', function () {
  const out = DN.ics.exportTasks([{ id: 'a', title: 'T1', due: '2030-05-01', status: 'todo' }]);
  assert.ok(/BEGIN:VCALENDAR/.test(out) && /END:VCALENDAR/.test(out));
});

// ---- ADO mapping
test('ado state/priority mapping', function () {
  const a = DN.ado;
  assert.strictEqual(a.mapState('Closed'), 'done');
  assert.strictEqual(a.mapState('Active'), 'doing');
  assert.strictEqual(a.mapState('New'), 'todo');
  assert.strictEqual(a.mapPriority(1), 'urgent');
  assert.strictEqual(a.mapPriority(99), 'normal');
  assert.ok(a.stripHtml('<p>a &amp; b</p>').indexOf('a & b') === 0);
});
test('ado.testConnection rejects without PAT', function () {
  return DN.ado.testConnection({ org: 'x' }).then(function () { throw new Error('should reject'); }, function (e) { assert.strictEqual(e.message, 'ado-no-pat'); });
});

// ---- store
test('store seeds a fresh database and persists CRUD', async function () {
  const ad = memAdapter(null);
  await S.init(ad, {});
  assert.ok(S.live('projects').length >= 1 && S.live('tasks').length >= 1);
  const t = S.add('tasks', { title: 'X', status: 'todo', priority: 'normal', tags: [] });
  S.update('tasks', t.id, { status: 'done' });
  assert.ok(S.get('tasks', t.id).completedAt, 'completedAt set when done');
  S.update('tasks', t.id, { status: 'todo' });
  assert.strictEqual(S.get('tasks', t.id).completedAt, null);
  await S.flush();
  assert.ok(ad.saved.tasks.some(function (x) { return x.id === t.id; }), 'persisted');
});
test('soft delete, restore and purge', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'D', status: 'todo', priority: 'normal', tags: [] });
  S.trash('tasks', t.id);
  assert.strictEqual(S.live('tasks').length, 0);
  assert.strictEqual(S.trashed('tasks').length, 1);
  S.restore('tasks', t.id);
  assert.strictEqual(S.live('tasks').length, 1);
  S.trash('tasks', t.id); S.purge('tasks', t.id);
  assert.strictEqual(S.get('tasks', t.id), null);
});
test('export → import (replace) round-trips and strips the PAT', async function () {
  await S.init(memAdapter(null), {});
  S.patchSettings('ado', { pat: 'SECRET' });
  const text = JSON.stringify(S.exportData());
  assert.ok(text.indexOf('SECRET') < 0, 'PAT must not be exported');
  const parsed = S.parseImport(text);
  await S.init(memAdapter(null), { noseed: true });
  S.importState(parsed, 'replace');
  assert.ok(S.live('tasks').length >= 1);
});
test('import merge adds new records and does not duplicate', async function () {
  await S.init(memAdapter(null), {});
  const parsed = S.parseImport(JSON.stringify(S.exportData()));
  const n = S.live('tasks').length;
  S.importState(parsed, 'merge');
  assert.strictEqual(S.live('tasks').length, n);
  parsed.tasks.push({ id: 'new-id', title: 'N', status: 'todo' });
  S.importState(S.parseImport(JSON.stringify(parsed)), 'merge');
  assert.strictEqual(S.live('tasks').length, n + 1);
});
test('parseImport rejects bad input', function () {
  assert.throws(function () { S.parseImport('{nope'); }, /invalid-json/);
  assert.throws(function () { S.parseImport('{"hello":1}'); }, /invalid-format/);
  assert.throws(function () { S.parseImport('null'); }, /invalid-format/);
  assert.throws(function () { S.parseImport('[]'); }, /invalid-format/);
});
test('migration repairs bad records', async function () {
  await S.init(memAdapter({ tasks: [{ id: 'a', title: null, status: 'weird', priority: 'x', tags: 'no' }], notes: [{ id: 'n' }], stickies: [{ id: 's' }] }), { noseed: true });
  const t = S.get('tasks', 'a');
  assert.strictEqual(t.status, 'todo'); assert.strictEqual(t.priority, 'normal'); assert.ok(Array.isArray(t.tags)); assert.strictEqual(t.title, '');
  assert.strictEqual(S.get('stickies', 's').color, 'yellow');
});

test('migration: invalid skin falls back to classic, valid skin is kept', async function () {
  await S.init(memAdapter({ settings: { skin: 'nope' } }), { noseed: true });
  assert.strictEqual(S.state.settings.skin, 'classic');
  await S.init(memAdapter({ settings: { skin: 'ink' } }), { noseed: true });
  assert.strictEqual(S.state.settings.skin, 'ink');
  await S.init(memAdapter({ settings: { skin: 'liquid' } }), { noseed: true });
  assert.strictEqual(S.state.settings.skin, 'liquid');
});

test('migration: motion defaults on, keeps an explicit off, repairs a non-boolean', async function () {
  await S.init(memAdapter({ settings: {} }), { noseed: true });
  assert.strictEqual(S.state.settings.motion, true);
  await S.init(memAdapter({ settings: { motion: false } }), { noseed: true });
  assert.strictEqual(S.state.settings.motion, false);
  await S.init(memAdapter({ settings: { motion: 'off' } }), { noseed: true });
  assert.strictEqual(S.state.settings.motion, true);
});

// ---- regressions found by independent QA
test('QA: migrate coerces non-string due/title/tags and bad ics events', async function () {
  await S.init(memAdapter({ tasks: [{ id: 'a', title: { x: 1 }, due: 5, tags: [{}, 'ok', 3], createdAt: 'zz' }], settings: { ics: { events: [null, 5, { start: 'x' }] } } }), { noseed: true });
  const t = S.get('tasks', 'a');
  assert.strictEqual(t.due, ''); assert.strictEqual(typeof t.title, 'string');
  assert.strictEqual(JSON.stringify(t.tags), JSON.stringify(['ok'])); assert.strictEqual(typeof t.createdAt, 'number');
  assert.strictEqual(S.state.settings.ics.events.length, 0);
  U.fmtDue(t, 'en');
});

test('fmtDue says Yesterday/Today/Tomorrow for near dates and spells the full date in long form', function () {
  const today = U.todayStr();
  assert.strictEqual(U.fmtDue({ due: today }, 'tr'), 'Bugün');
  assert.strictEqual(U.fmtDue({ due: U.addDays(today, 1), dueTime: '09:30' }, 'en'), 'Tomorrow 09:30');
  assert.strictEqual(U.fmtDue({ due: U.addDays(today, -1) }, 'en'), 'Yesterday');
  const far = U.fmtDue({ due: U.addDays(today, 10) }, 'en');
  assert.ok(/\d/.test(far) && far !== 'Tomorrow', far);
  assert.ok(U.fmtDue({ due: today }, 'en', true).length > 10, 'long form names weekday, month and year');
});

test('plain-text preview drops checklist boxes and link targets', function () {
  assert.strictEqual(U.plain('- [x] Buy milk\n- [ ] Call Ayşe'), 'Buy milk Call Ayşe');
  assert.strictEqual(U.plain('See [the docs](https://example.com/a) now'), 'See the docs now');
  assert.strictEqual(U.plain('> - [x] Buy milk'), 'Buy milk');
  assert.strictEqual(U.plain('[Wiki](https://x.org/A_(b)) page'), 'Wiki page');
});
test('QA: merge import keeps ids that collide with Object.prototype', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const parsed = S.parseImport(JSON.stringify({ tasks: ['__proto__', 'constructor', 'toString', 'ok'].map(function (id) { return { id: id, title: id, status: 'todo' }; }) }));
  S.importState(parsed, 'merge');
  assert.strictEqual(S.live('tasks').length, 4);
});
test('QA: markdown spaced hr and parenthesised URLs', function () {
  assert.ok(DN.md.render('* * *').indexOf('<hr>') >= 0);
  assert.ok(DN.md.render('https://x.com/(a)').indexOf('href="https://x.com/(a)"') >= 0);
  assert.ok(DN.md.render('(see https://x.com/a)').indexOf('href="https://x.com/a"') >= 0);
});

test('markdown and plain-text helpers stay linear on adversarial input (no ReDoS)', function () {
  const n = 50000;
  const inputs = [
    '-'.repeat(n) + 'x', '- '.repeat(n) + 'x', '*'.repeat(n) + '!', '_'.repeat(n), '_a'.repeat(n), '~~'.repeat(n) + 'x',
    '`'.repeat(n), '#'.repeat(n) + 'x', '> '.repeat(n), '| -- '.repeat(n) + 'x', '[' .repeat(n) + '](' .repeat(n),
    'https://' + 'a('.repeat(n), ' '.repeat(n) + 'x', '1. '.repeat(n) + '\n',
    'https://a' + ')'.repeat(n), '[a'.repeat(n), '[a](https://a'.repeat(n), '**a'.repeat(n), '|'.repeat(n) + '\n|--|'
  ];
  for (const s of inputs) {
    const t0 = Date.now();
    DN.md.render(s); DN.md.render('a\n' + s); U.plain(s); U.safeName(s); U.firstLine(s);
    const ms = Date.now() - t0;
    assert.ok(ms < 1500, JSON.stringify(s.slice(0, 12)) + '... took ' + ms + ' ms');
  }
  // Deep quote nesting is capped instead of overflowing the stack; normal nesting and links still render.
  assert.ok(DN.md.render('> '.repeat(n) + 'deep').indexOf('deep') >= 0);
  assert.strictEqual((DN.md.render('> > > x').match(/<blockquote>/g) || []).length, 3);
  assert.ok(DN.md.render('see [doc](https://x.com/a?b=1) and https://y.com/p_(q))').indexOf('href="https://x.com/a?b=1"') >= 0);
  assert.ok(DN.md.render('(https://y.com/p_(q)))').indexOf('href="https://y.com/p_(q)"') >= 0);
});

// ---- i18n
test('i18n: tr and en have identical keys', function () {
  const d = DN.i18n.dicts;
  const en = Object.keys(d.en), tr = Object.keys(d.tr);
  const missTr = en.filter(function (k) { return !(k in d.tr); });
  const missEn = tr.filter(function (k) { return !(k in d.en); });
  assert.strictEqual(JSON.stringify(missTr), JSON.stringify([]), 'missing in tr: ' + missTr.join(','));
  assert.strictEqual(JSON.stringify(missEn), JSON.stringify([]), 'missing in en: ' + missEn.join(','));
});
test('i18n: every L(\'key\') used in code exists', function () {
  const dir = path.join(__dirname, '..', 'app', 'js');
  const keys = new Set();
  fs.readdirSync(dir).filter(function (f) { return f !== 'i18n.js'; }).forEach(function (f) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const re = /\b(?:L|DN\.t)\(\s*'([a-zA-Z0-9_]+)'/g; let m;
    while ((m = re.exec(src))) if (!/_$/.test(m[1])) keys.add(m[1]);
  });
  const miss = Array.from(keys).filter(function (k) { return !(k in DN.i18n.dicts.en); });
  assert.strictEqual(JSON.stringify(miss), JSON.stringify([]), 'undefined keys: ' + miss.join(','));
});
test('i18n: interpolation and fallback', function () {
  DN.i18n.set('en');
  assert.strictEqual(DN.t('definitely_missing_key'), 'definitely_missing_key');
});

// ---- timing and reports
test('timer runs only while a task is in progress and keeps each worked span', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'T', status: 'todo', priority: 'normal', tags: [] });
  assert.strictEqual(t.startedAt, null);
  S.update('tasks', t.id, { status: 'doing' });
  assert.ok(t.startedAt && t.runningSince);
  t.runningSince -= 60000;
  S.toggleTimer(t.id);
  assert.strictEqual(t.runningSince, null);
  assert.strictEqual(t.spans.length, 1);
  S.toggleTimer(t.id);
  t.runningSince -= 30000;
  S.update('tasks', t.id, { status: 'done' });
  assert.ok(t.completedAt && !t.runningSince);
  assert.strictEqual(Math.round(S.spent(t) / 1000), 90);
  S.toggleTimer(t.id);
  assert.strictEqual(t.runningSince, null, 'no timer outside In progress');
});
test('manual start and end define the time spent; trash stops the clock', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'M', status: 'done', priority: 'normal', tags: [] });
  const a = new Date(2026, 11, 1, 9, 0).getTime(), b = new Date(2026, 11, 1, 11, 10).getTime();
  S.setTimes(t.id, { startedAt: a, completedAt: b });
  assert.strictEqual(S.spent(t), b - a);
  assert.strictEqual(U.fmtDur(S.spent(t), 'tr'), '2 sa 10 dk');
  assert.strictEqual(S.spent(t, b, a + 3600000, b + 1), b - a - 3600000, 'clipped to the range');
  S.setTimes(t.id, { startedAt: null });
  assert.strictEqual(S.spent(t), 0);
  const d = S.add('tasks', { title: 'D', status: 'doing', priority: 'normal', tags: [] });
  S.trash('tasks', d.id);
  assert.strictEqual(d.runningSince, null);
});
test('report counts completed, created, time per project and burndown for the range', function () {
  const at = function (day, hour) { return new Date(2026, 11, day, hour || 12).getTime(); };
  const range = DN.report.range('week', '2026-12-06');
  assert.strictEqual(range.from + ' ' + range.to, '2026-11-30 2026-12-06');
  assert.strictEqual(DN.report.range('month', '2026-12-06').to, '2026-12-31');
  const tasks = [
    { id: 'a', title: 'a', status: 'done', tags: ['x'], projectId: 'p', createdAt: at(1), completedAt: at(2), spans: [[at(2, 9), at(2, 11)]] },
    { id: 'b', title: 'b', status: 'todo', tags: [], projectId: null, createdAt: at(3), completedAt: null, spans: [] }
  ];
  const d = DN.report.build(tasks, [{ id: 'p', name: 'Web' }], { from: range.from, to: range.to, projectId: '', now: at(6), spent: S.spent });
  assert.strictEqual(d.completed, 1);
  assert.strictEqual(d.created, 2);
  assert.strictEqual(d.spent, 7200000);
  assert.strictEqual(d.byProject[0].key, 'Web');
  assert.strictEqual(d.series.length, 7);
  assert.strictEqual(d.series.map(function (s) { return s.open; }).join(), '0,1,0,1,1,1,1');
  const none = DN.report.build(tasks, [{ id: 'p', name: 'Web' }], { from: range.from, to: range.to, projectId: 'none', now: at(6), spent: S.spent });
  assert.strictEqual(none.completed, 0);
  assert.strictEqual(DN.report.build(tasks, [], { from: '2026-01-01', to: '2026-12-31', projectId: '', now: at(6), spent: S.spent }).series.length, 53);
});
test('report csv quotes separators and defuses spreadsheet formulas', function () {
  const csv = DN.report.csv(['a', 'b'], [['=1+1', 'x;y'], [-5, '"q"']], ';');
  assert.strictEqual(csv, 'a;b\r\n\'=1+1;"x;y"\r\n-5;"""q"""\r\n');
});

// ---- undo / redo
const tick = function () { return new Promise(function (r) { setTimeout(r, 5); }); };
test('undo and redo step through status changes, reorders and new items', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'U', status: 'todo', priority: 'normal', tags: [] });
  await tick();
  S.update('tasks', t.id, { order: 5 }, true);
  S.update('tasks', t.id, { status: 'done' });
  await tick();
  S.update('tasks', t.id, { title: 'typed' }, true);
  assert.ok(S.undo());
  assert.strictEqual(t.status, 'todo');
  assert.strictEqual(t.completedAt, null);
  assert.notStrictEqual(t.order, 5, 'one drop is one step');
  assert.strictEqual(t.title, 'typed', 'text keeps its own undo');
  assert.ok(S.redo());
  assert.strictEqual(t.status, 'done');
  assert.strictEqual(t.order, 5);
  S.undo(); S.undo();
  assert.ok(t.deletedAt, 'undoing an add moves the item to the trash');
  S.redo();
  assert.strictEqual(t.deletedAt, null);
});
test('undo reverses a project delete with its tasks; a new change drops redo; purge clears history', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const p = S.add('projects', { name: 'P', color: 'blue' });
  const t = S.add('tasks', { title: 'in P', status: 'todo', priority: 'normal', tags: [], projectId: p.id });
  await tick();
  S.trash('projects', p.id);
  S.undo();
  assert.ok(!p.deletedAt && !t.deletedAt && !('deletedWithProject' in t));
  S.update('tasks', t.id, { priority: 'high' });
  await tick();
  assert.strictEqual(S.redo(), false);
  S.untracked(function () { S.add('tasks', { title: 'synced', status: 'todo', priority: 'normal', tags: [] }); });
  S.undo();
  assert.strictEqual(t.priority, 'normal', 'synced items are not an undo step');
  S.trash('tasks', t.id);
  S.purge('tasks', t.id);
  assert.strictEqual(S.undo(), false);
});

// ---- data folder
test('data stays next to a portable exe and moves to the profile when installed or unwritable', function () {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { resolveDataDir, MARKER } = require('../electron/datadir');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-dir-'));
  const dir = function (name) { const d = path.join(root, name); fs.mkdirSync(d); return d; };
  const appData = dir('appdata'), profile = path.join(appData, 'DashNote+', 'data');
  const portable = dir('portable');
  assert.strictEqual(resolveDataDir({ baseDir: portable, appData: appData }), path.join(portable, 'data'));
  assert.strictEqual(resolveDataDir({ baseDir: portable, appData: appData, override: 'X' }), 'X');
  const installed = dir('installed'); fs.writeFileSync(path.join(installed, MARKER), '');
  assert.strictEqual(resolveDataDir({ baseDir: installed, appData: appData }), profile);
  const locked = dir('locked'); fs.writeFileSync(path.join(locked, 'data'), 'a file blocks the folder');
  assert.strictEqual(resolveDataDir({ baseDir: locked, appData: appData }), profile);
  fs.rmSync(root, { recursive: true, force: true });
});

// ---- time counting rules
function timed(rules) {
  return S.init(memAdapter(null), { noseed: true }).then(function () {
    S.patchSettings('time', rules);
    return S.add('tasks', { title: 'T', status: 'doing', tags: [] });
  });
}
const HOUR = 3600000;
const at = function (day, h, m) { return new Date(2026, 10, day, h, m || 0).getTime(); }; // 2 Nov 2026 is a Monday

test('only working hours count, on working days, and recorded time is left alone', function () {
  return timed({ workOnly: true }).then(function (t) {
    t.spans = [[at(1, 1), at(1, 2)]]; // recorded on a Sunday night, before the rule
    t.runningSince = at(6, 17); // Friday 17:00
    assert.strictEqual(S.spent(t, at(9, 10)) / HOUR, 1 + 1 + 1, 'old hour + Friday 17-18 + Monday 9-10');
    assert.strictEqual(S.spent(t, at(7, 12), at(7, 0), at(8, 0)), 0, 'Saturday');
    S.update('tasks', t.id, { status: 'done' });
    assert.ok(t.spans.length > 1);
    assert.ok(t.spans.slice(1).every(function (x) { const d = new Date(x[0]); return d.getDay() % 6 !== 0 && d.getHours() >= 9; }));
  });
});

test('a night shift counts across midnight', function () {
  return timed({ workOnly: true, from: '22:00', to: '06:00', days: [1] }).then(function (t) {
    t.runningSince = at(2, 12);
    assert.strictEqual(S.spent(t, at(3, 12)) / HOUR, 8);
    assert.strictEqual(S.spent(t, at(3, 2), at(3, 0), at(3, 6)) / HOUR, 2);
  });
});

test('changing the rules closes the running part under the old ones', function () {
  return timed({ workOnly: true, days: [] }).then(function (t) {
    t.runningSince = Date.now() - HOUR;
    S.patchSettings('time', { workOnly: false });
    assert.ok(S.spent(t) < 1000, 'the hour under "no working days" never appears');
    assert.ok(t.runningSince, 'still running');
  });
});

test('app-open mode drops closed, asleep and locked time', function () {
  return timed({ appOnly: true }).then(function (t) {
    const start = at(2, 9), min = 60000;
    t.runningSince = start - 10 * HOUR; // left running when the app was closed
    S.clockStart(start);
    assert.strictEqual(S.spent(t, start), 0);
    S.clockTick(start + min); S.clockTick(start + 2 * min);
    assert.strictEqual(JSON.stringify(t.spans), JSON.stringify([[start, start + 2 * min]]), 'ticks extend one span');
    S.clockAway(true, start + 3 * min);
    assert.strictEqual(S.spent(t, start + HOUR), 3 * min, 'locked');
    S.clockAway(false, start + HOUR);
    S.clockTick(start + HOUR + min);
    assert.strictEqual(S.spent(t, start + HOUR + min), 4 * min);
    S.clockTick(start + 5 * HOUR); // woke up with no suspend notice
    assert.strictEqual(S.spent(t, start + 5 * HOUR), 4 * min);
  });
});

test('closed time counts when app-open mode is off', function () {
  return timed({}).then(function (t) {
    const now = Date.now();
    t.runningSince = now - 10 * HOUR;
    S.clockStart(now); S.clockTick(now);
    assert.strictEqual(S.spent(t, now), 10 * HOUR);
  });
});

test('a start typed by hand counts as it is, outside working hours too', function () {
  return timed({ workOnly: true, days: [] }).then(function (t) {
    S.setTimes(t.id, { startedAt: Date.now() - 2 * HOUR });
    assert.strictEqual(Math.round(S.spent(t) / HOUR), 2);
  });
});

test('bad time settings fall back to the defaults', function () {
  const c = S.migrate({ settings: { time: { workOnly: 'yes', days: [1, 9, 'x'], from: '25:00', to: '17:30' } } }).settings.time;
  assert.strictEqual(JSON.stringify(c), JSON.stringify({ workOnly: false, appOnly: false, days: [1], from: '09:00', to: '17:30' }));
});

// ---- window places
test('a saved window place is used only while its screen exists', function () {
  const { fitBounds } = require('../electron/winstate');
  const one = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  const two = one.concat({ x: 1920, y: 0, width: 1280, height: 1000 });
  const def = { width: 1280, height: 820, minWidth: 380, minHeight: 480 };
  const second = { x: 2000, y: 100, width: 900, height: 700 };
  assert.deepStrictEqual(fitBounds(second, two, def), second);
  assert.deepStrictEqual(fitBounds(second, one, def), { width: 900, height: 700 });
  assert.deepStrictEqual(fitBounds({ x: 0, y: -500, width: 900, height: 700 }, one, def), { width: 900, height: 700 });
  assert.deepStrictEqual(fitBounds({ x: 0, y: 0, width: 5000, height: 10 }, one, def), { x: 0, y: 0, width: 1920, height: 480 });
  assert.deepStrictEqual(fitBounds(null, one, def), { width: 1280, height: 820 });
  assert.deepStrictEqual(fitBounds({ x: 'a', width: NaN }, one, def), { width: 1280, height: 820 });
});

test('rounding on a scaled screen does not grow the saved window', function () {
  const { settle } = require('../electron/winstate');
  const last = { x: 60, y: 50, width: 900, height: 640 };
  assert.strictEqual(settle({ x: 60, y: 50, width: 901, height: 641 }, last), last);
  assert.strictEqual(settle({ x: 60, y: 50, width: 950, height: 640 }, last).width, 950);
  assert.strictEqual(settle(last, undefined), last);
});

// ---- recurrence
const RC = DN.recur;
test('recur: month end clamps and keeps the anchor day', function () {
  const r = { every: 1, unit: 'month', monthMode: 'date', day: 31 };
  assert.strictEqual(RC.next(r, '2027-01-31'), '2027-02-28');
  assert.strictEqual(RC.next(r, '2027-02-28'), '2027-03-31');
  assert.strictEqual(RC.next(r, '2028-01-31'), '2028-02-29');
});
test('recur: leap day yearly', function () {
  const r = { every: 1, unit: 'year', day: 29, month: 1 };
  assert.strictEqual(RC.next(r, '2028-02-29'), '2029-02-28');
  assert.strictEqual(RC.next(r, '2031-02-28'), '2032-02-29');
});
test('recur: nth and last weekday of month', function () {
  assert.strictEqual(RC.next({ every: 1, unit: 'month', monthMode: 'nth' }, '2026-12-11'), '2027-01-08');
  assert.strictEqual(RC.next({ every: 1, unit: 'month', monthMode: 'nth', nth: -1, wd: 5 }, '2026-12-25'), '2027-01-29');
});
test('recur: every 2 weeks on Monday and Friday', function () {
  const r = { every: 2, unit: 'week', days: [1, 5] };
  assert.strictEqual(RC.next(r, '2026-12-07'), '2026-12-11');
  assert.strictEqual(RC.next(r, '2026-12-11'), '2026-12-21');
});
test('recur: done basis, skip and until', function () {
  const r = { every: 10, unit: 'day', basis: 'done' };
  assert.strictEqual(RC.next(r, '2026-12-01', '2026-12-05'), '2026-12-15');
  assert.strictEqual(RC.next(r, '2026-12-01', '2026-12-05', true), '2026-12-11');
  assert.strictEqual(RC.next({ every: 1, unit: 'day', until: '2026-12-11' }, '2026-12-11'), '');
});
test('recur: Turkish words', function () {
  assert.strictEqual(RC.summary({ every: 2, unit: 'week', days: [5, 1], until: '2027-03-31' }, 'tr'), "2 haftada bir, Pazartesi ve Cuma · 31 Mart 2027'ye kadar");
  assert.strictEqual(RC.chip({ every: 1, unit: 'month', monthMode: 'date', day: 20 }, 'tr'), "Her ayın 20'si");
  assert.strictEqual(RC.presets('2026-12-11', 'tr')[3].label, "Her ay · 11'inde");
  assert.strictEqual(RC.monthChoices('2026-12-11', 'tr').nth, 'Ayın 2. cuması');
  assert.strictEqual(RC.fmtDay('2026-12-18', 'tr'), 'Cuma 18 Ara');
  assert.strictEqual(RC.trDateTo('2026-12-19'), "19 Aralık'a");
  assert.strictEqual(RC.trDateTo('2026-09-05'), "5 Eylül'e");
});
test('recur: a late finish does not land in the past', function () {
  assert.strictEqual(RC.next({ every: 1, unit: 'day' }, '2026-12-08', '2026-12-11'), '2026-12-11');
  assert.strictEqual(RC.next({ every: 1, unit: 'week', days: [5] }, '2026-12-04', '2026-12-12'), '2026-12-18');
  assert.strictEqual(RC.next({ every: 1, unit: 'month', monthMode: 'date', day: 11 }, '2026-12-11', '2026-12-13'), '2027-01-11');
});
test('repeat: migrate cleans the new task and settings fields', function () {
  const s = S.migrate({ tasks: [{ id: 'a', title: 'A', due: '2026-12-11', repeat: { unit: 'month', every: 'x' }, remind: -5, snoozeUntil: 'soon', seriesOf: 3 }], settings: { remind: { on: 'no', def: 30, time: '7:00', muteUntil: '1' } } });
  const t = s.tasks[0], c = s.settings.remind;
  assert.deepStrictEqual(Object.assign({}, t.repeat), { every: 1, unit: 'month', until: '', basis: 'due', monthMode: 'date', day: 11 });
  assert.strictEqual(t.remind, null); assert.strictEqual(t.snoozeUntil, null); assert.strictEqual(t.remindedAt, null);
  assert.ok(!('seriesOf' in t));
  assert.deepStrictEqual(Object.assign({}, c), { on: true, sound: true, tray: true, autostart: false, def: 30, time: '09:00', muteUntil: 0 });
  assert.strictEqual(S.migrate({}).tasks.length, 0);
});
test('repeat: completing leaves a done copy and moves the task on', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'Bill', body: '- [x] pay\n- [ ] file', status: 'todo', priority: 'high', tags: ['home'], due: '2026-12-11', dueTime: '15:00', repeat: RC.norm({ unit: 'week', every: 1 }, '2026-12-11'), remind: '2026-12-11T09:00', remindedAt: '2026-12-11T09:00' });
  await tick();
  const res = S.completeOccurrence(t.id, '2026-12-11');
  assert.strictEqual(res.next, '2026-12-18');
  assert.strictEqual(res.copy.status, 'done'); assert.strictEqual(res.copy.occurrence, '2026-12-11'); assert.strictEqual(res.copy.seriesOf, t.id);
  assert.strictEqual(res.copy.repeat, null); assert.strictEqual(res.copy.body, '- [x] pay\n- [ ] file');
  assert.ok(typeof res.copy.completedAt === 'number');
  const n = S.get('tasks', t.id);
  assert.strictEqual(n.status, 'todo'); assert.strictEqual(n.due, '2026-12-18'); assert.strictEqual(n.completedAt, null);
  assert.strictEqual(n.body, '- [ ] pay\n- [ ] file');
  assert.strictEqual(n.remind, '2026-12-18T09:00'); assert.strictEqual(n.remindedAt, null);
  assert.strictEqual(S.live('tasks').length, 2);
  res.undo();
  assert.strictEqual(S.live('tasks').length, 1);
  assert.strictEqual(n.due, '2026-12-11'); assert.strictEqual(n.body, '- [x] pay\n- [ ] file'); assert.strictEqual(n.remindedAt, '2026-12-11T09:00');
});
test('repeat: skipping moves the date without a copy; a finished series ends', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'Water', body: '- [x] a', status: 'doing', priority: 'normal', tags: [], due: '2026-12-11', repeat: RC.norm({ unit: 'day', every: 8, until: '2026-12-25' }, '2026-12-11') });
  assert.strictEqual(S.skipOccurrence(t.id, '2026-12-11'), '2026-12-19');
  assert.strictEqual(t.status, 'doing'); assert.strictEqual(t.body, '- [ ] a'); assert.strictEqual(S.live('tasks').length, 1);
  assert.strictEqual(S.skipOccurrence(t.id, '2026-12-19'), '');
  assert.strictEqual(t.due, '2026-12-19');
  assert.strictEqual(S.completeOccurrence(t.id, '2026-12-19'), null);
  const plain = S.add('tasks', { title: 'Once', status: 'todo', priority: 'normal', tags: [] });
  assert.strictEqual(S.completeOccurrence(plain.id), null);
});

test('repeat: Ctrl+Z after complete or skip brings back the ticks and reminder marks', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'Bill', body: '- [x] pay', status: 'todo', priority: 'normal', tags: [], due: '2026-12-11', repeat: RC.norm({ unit: 'week', every: 1 }, '2026-12-11'), remind: '2026-12-11T09:00', remindedAt: '2026-12-11T09:00' });
  await tick();
  S.completeOccurrence(t.id, '2026-12-11');
  await tick();
  assert.strictEqual(t.body, '- [ ] pay');
  assert.strictEqual(S.undo(), true);
  assert.strictEqual(t.due, '2026-12-11'); assert.strictEqual(t.body, '- [x] pay'); assert.strictEqual(t.remindedAt, '2026-12-11T09:00');
  assert.strictEqual(S.live('tasks').length, 1, 'the done copy goes with it');
  S.skipOccurrence(t.id, '2026-12-11');
  await tick();
  assert.strictEqual(t.due, '2026-12-18'); assert.strictEqual(t.body, '- [ ] pay'); assert.strictEqual(t.remindedAt, null);
  assert.strictEqual(S.undo(), true);
  assert.strictEqual(t.due, '2026-12-11'); assert.strictEqual(t.body, '- [x] pay'); assert.strictEqual(t.remindedAt, '2026-12-11T09:00');
  assert.strictEqual(S.redo(), true);
  assert.strictEqual(t.due, '2026-12-18'); assert.strictEqual(t.body, '- [ ] pay');
});
test('repeat: Geri al on the toast keeps the earlier undo history', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'Bill', body: '- [x] pay', status: 'todo', priority: 'normal', tags: [], due: '2026-12-11', repeat: RC.norm({ unit: 'week', every: 1 }, '2026-12-11') });
  await tick();
  S.update('tasks', t.id, { priority: 'high' });
  await tick();
  const res = S.completeOccurrence(t.id, '2026-12-11');
  res.undo();
  await tick();
  assert.ok(!S.get('tasks', res.copy.id), 'the done copy is gone');
  assert.strictEqual(t.due, '2026-12-11'); assert.strictEqual(t.body, '- [x] pay');
  assert.strictEqual(S.undo(), true, 'the priority change can still be undone');
  assert.strictEqual(t.priority, 'normal'); assert.strictEqual(t.due, '2026-12-11');
});

// ---- reminders
const RM = DN.remind;
const atMs = function (d, hm) { const p = d.split('-').map(Number), q = hm.split(':').map(Number); return new Date(p[0], p[1] - 1, p[2], q[0], q[1]).getTime(); };
test('remind: Turkish clock time takes the right suffix', function () {
  assert.deepStrictEqual(['15:00', '12:00', '15:30', '10:00', '00:00', '09:45', '13:20', '16:00', '18:40'].map(RC.trAt),
    ["15:00'te", "12:00'de", "15:30'da", "10:00'da", "00:00'da", "09:45'te", "13:20'de", "16:00'da", "18:40'ta"]);
});
test('remind: pending skips done, already reminded and future reminders; snooze wins', function () {
  const now = atMs('2026-12-11', '15:00');
  const base = { status: 'todo', due: '2026-12-11', dueTime: '15:30' };
  const ids = function (list) { return RM.pending(list, now, '09:00').map(function (x) { return x.task.id; }).join(','); };
  const tasks = [
    Object.assign({ id: 'a', remind: 30 }, base),
    Object.assign({ id: 'b', remind: 0 }, base),
    Object.assign({ id: 'c', remind: 30, remindedAt: '2026-12-11T15:00' }, base),
    Object.assign({ id: 'd', remind: 30 }, base, { status: 'done' }),
    Object.assign({ id: 'e', remind: 30, snoozeUntil: now + 60000 }, base),
    Object.assign({ id: 'f', remind: 60, remindedAt: '2026-12-11T14:30', snoozeUntil: now - 60000 }, base),
    { id: 'g', status: 'todo', due: '2026-12-11', remind: 0 },
    { id: 'h', status: 'todo', remind: '2026-12-11T14:00' },
    Object.assign({ id: 'i', remind: null }, base)
  ];
  assert.strictEqual(ids(tasks), 'a,f,g,h');
  assert.strictEqual(RM.pending(tasks, now, '09:00')[0].at, now);
  assert.strictEqual(RM.pending([tasks[6]], now, '16:00').length, 0);
});
test('remind: snooze choices never touch the due date', function () {
  const now = atMs('2026-12-11', '23:30');
  assert.strictEqual(RM.snoozeTo(0, now, '09:00'), now + 600000);
  assert.strictEqual(RM.snoozeTo(1, now, '09:00'), now + 3600000);
  assert.strictEqual(RM.snoozeTo(2, now, '08:15'), atMs('2026-12-12', '08:15'));
  assert.strictEqual(RM.snoozeTo(undefined, now), now + 600000);
});
test('remind: notification body', function () {
  const now = atMs('2026-12-11', '14:30');
  DN.i18n.set('tr');
  assert.strictEqual(RM.body({ due: '2026-12-11', dueTime: '15:00' }, now, 'İş'), "15:00'te, 30 dk sonra · İş");
  assert.strictEqual(RM.body({ due: '2026-12-11', dueTime: '16:15' }, now, ''), "16:15'te, 1 sa 45 dk sonra");
  assert.strictEqual(RM.body({ due: '2026-12-11', dueTime: '13:30' }, now, ''), "13:30'da, 1 saat önce");
  assert.strictEqual(RM.body({ due: '2026-12-12', dueTime: '09:30' }, now, ''), 'Yarın 09:30');
  assert.strictEqual(RM.body({ due: '2026-12-11' }, now, 'Ev'), 'Bugün · Ev');
  assert.strictEqual(RM.body({}, now, ''), 'Hatırlatma');
  DN.i18n.set('en');
  assert.strictEqual(RM.body({ due: '2026-12-11', dueTime: '14:30' }, now, 'Work'), 'At 14:30, now · Work');
});
test('remind: a new date or reminder drops the snooze; marks stay out of undo', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const t = S.add('tasks', { title: 'Call', status: 'todo', priority: 'normal', tags: [], due: '2026-12-11', dueTime: '15:00', remind: 30 });
  await tick();
  S.clearHistory();
  S.update('tasks', t.id, { snoozeUntil: 123, remindedAt: '2026-12-11T14:30' });
  await tick();
  assert.strictEqual(S.undo(), false, 'reminder marks are not an undo step');
  S.update('tasks', t.id, { title: 'Call Ana' });
  assert.strictEqual(t.snoozeUntil, 123);
  S.update('tasks', t.id, { dueTime: '16:00' });
  assert.strictEqual(t.snoozeUntil, null);
});

test('remind: tray status counts today and overdue, names the next timed task', function () {
  const now = atMs('2026-12-11', '14:30');
  const t = function (due, dueTime, status) { return { due: due, dueTime: dueTime || '', status: status || 'todo' }; };
  DN.i18n.set('tr');
  assert.strictEqual(RM.trayStatus([t('2026-12-10'), t('2026-12-11', '17:00'), t('2026-12-11', '15:00'), t('2026-12-11', '09:00'), t('2026-12-12', '10:00'), t('2026-12-11', '14:45', 'done')], now),
    'Bugün 4 görev · sıradaki 15:00');
  assert.strictEqual(RM.trayStatus([t('2026-12-11', '14:30'), t('2026-12-10', '20:00')], now), 'Bugün 2 görev');
  assert.strictEqual(RM.trayStatus([t('2026-12-12'), t(''), t('2026-12-11', '', 'done')], now), 'Bugün görev yok');
  DN.i18n.set('en');
  assert.strictEqual(RM.trayStatus([t('2026-12-11', '16:00')], now), 'Tasks today: 1 · next 16:00');
});

test('remind: a reminder that falls due while muted or off is marked, not shown later', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const shown = [];
  ctx.dashAPI = { notify: function (x) { shown.push(x.id); return true; } };
  try {
    const now = Date.now(), at = DN.recur.stamp(now - 120000);
    const add = function () { return S.add('tasks', { title: 'Call', status: 'todo', priority: 'normal', tags: [], due: at.slice(0, 10), remind: at }); };
    const a = add();
    S.setSettings({ remind: { on: true, muteUntil: now + 60000 } });
    RM.tick();
    assert.strictEqual(a.remindedAt, at);
    S.setSettings({ remind: { on: true, muteUntil: 0 } });
    RM.tick();
    assert.deepStrictEqual(shown, [], 'not shown when the mute ends');
    const b = add();
    S.setSettings({ remind: { on: false, muteUntil: 0 } });
    RM.tick();
    assert.strictEqual(b.remindedAt, at); assert.deepStrictEqual(shown, []);
    const c = add();
    S.setSettings({ remind: { on: true, muteUntil: 0 } });
    RM.tick();
    assert.deepStrictEqual(shown, [c.id], 'a reminder outside the mute still fires');
  } finally { delete ctx.dashAPI; }
});
test('remind: a notification the system refuses falls back to the in-app toast', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const toasts = [], ui = DN.ui;
  DN.ui = { toast: function (m) { toasts.push(m); } };
  let answer = false;
  ctx.dashAPI = { notify: function () { return answer; } };
  try {
    const t = S.add('tasks', { title: 'Call', status: 'todo', priority: 'normal', tags: [], due: '2026-12-11' });
    RM.notify(t);
    await tick();
    assert.strictEqual(toasts.length, 1);
    answer = true;
    RM.notify(t);
    await tick();
    assert.strictEqual(toasts.length, 1, 'no toast when the system showed it');
  } finally { delete ctx.dashAPI; DN.ui = ui; }
});

// ---- V4 Connected Workspace (graph, capacity, inbox bridge, migration) ----
test('graph: extractWikiLinks, findNoteByTitle and backlinks link notes & tasks cleanly', async function () {
  await S.init(memAdapter(null), { noseed: true });
  const a = S.add('notes', { title: 'SQLite Migration', body: 'Depends on [[Architecture Plan]] and [[architecture plan]]' });
  const b = S.add('notes', { title: 'Architecture Plan', body: 'See [[Missing Note]]' });
  const t = S.add('tasks', { title: 'Write WAL tests', sourceNoteId: a.id });
  assert.strictEqual(JSON.stringify(DN.graph.extractWikiLinks(a.body)), JSON.stringify(['Architecture Plan']));
  assert.strictEqual(DN.graph.findNoteByTitle(S.live('notes'), 'sqlite migration').id, a.id);
  const bl = DN.graph.backlinks(S.live('notes'), S.live('tasks'), b.id);
  assert.strictEqual(bl.notes.length, 1);
  assert.strictEqual(bl.notes[0].id, a.id);
  const blA = DN.graph.backlinks(S.live('notes'), S.live('tasks'), a.id);
  assert.strictEqual(blA.tasks.length, 1);
  assert.strictEqual(blA.tasks[0].id, t.id);
});

test('graph: parseInboxLines skips headings/checked/hr and strips bullets', function () {
  const md = [
    '# Phone Inbox',
    '',
    '- [x] Already finished task',
    '- [ ] Buy coffee tomorrow #home',
    '* Review PR #24 !high',
    '---',
    'Plain standalone capture line',
    '- Buy coffee tomorrow #home'
  ].join('\n');
  const parsed = DN.graph.parseInboxLines(md);
  assert.strictEqual(parsed.length, 3);
  assert.strictEqual(parsed[0].line, 'Buy coffee tomorrow #home');
  assert.strictEqual(parsed[1].line, 'Review PR #24 !high');
  assert.strictEqual(parsed[2].line, 'Plain standalone capture line');
});

test('graph: capacity computes planned, meeting and free minutes accurately', function () {
  const tasks = [
    { status: 'todo', durationMin: 60 },
    { status: 'doing', durationMin: 90 },
    { status: 'done', durationMin: 120 }
  ];
  const base = Date.UTC(2026, 11, 12, 10, 0, 0);
  const evs = [
    { allDay: false, start: base, end: base + 60 * 60000 },
    { allDay: true, start: base, end: base + 24 * 3600000 }
  ];
  const cap = DN.graph.capacity(tasks, evs, { from: '09:00', to: '13:00' }); // 240 work min
  assert.strictEqual(cap.workMin, 240);
  assert.strictEqual(cap.meetingMin, 60);
  assert.strictEqual(cap.plannedMin, 150);
  assert.strictEqual(cap.freeMin, 30);
  assert.strictEqual(cap.overloaded, false);
  const over = DN.graph.capacity(tasks.concat([{ status: 'todo', durationMin: 60 }]), evs, { from: '09:00', to: '13:00' });
  assert.strictEqual(over.overloaded, true);
  assert.strictEqual(over.freeMin, -30);
});

test('store & inbox: migrate normalizes V4 fields and inbox.importText deduplicates', async function () {
  const raw = {
    settings: { inbox: { enabled: true, localPath: 'C:/Sync/inbox.md', importedHashes: ['abc'] } },
    tasks: [{
      id: 't1', title: 'X', status: 'todo', priority: 'normal', tags: [],
      sourceNoteId: 'n1', timeBlock: '09:30', durationMin: 999,
      files: [{ path: 'C:/Docs/spec.pdf', name: 'spec.pdf', kind: 'file' }, { path: 'https://bad.example/spec.pdf', name: 'bad' }]
    }],
    notes: [{ id: 'n1', title: 'Daily', body: 'hi', dailyDate: '2026-12-12', files: [{ path: 'C:/Docs', kind: 'folder' }] }],
    projects: [], folders: [], stickies: [], media: []
  };
  await S.init(memAdapter(raw), { noseed: true });
  const t = S.get('tasks', 't1'), n = S.get('notes', 'n1');
  assert.strictEqual(t.sourceNoteId, 'n1');
  assert.strictEqual(t.timeBlock, '09:30');
  assert.strictEqual(t.durationMin, 480);
  assert.strictEqual(t.files.length, 1);
  assert.strictEqual(n.dailyDate, '2026-12-12');
  assert.strictEqual(n.files[0].kind, 'folder');

  const first = DN.inbox.importText('- Alpha #work\n- Beta');
  assert.strictEqual(first.added, 2);
  const second = DN.inbox.importText('- Alpha #work\n- Gamma');
  assert.strictEqual(second.added, 1);
  assert.strictEqual(second.skipped, 1);
});

// ---- electron/grants.js: paths the user picked in a native dialog
test('grants: persist, match case-insensitively on Windows, refuse URLs and relative paths', function () {
  const os = require('os');
  const { createGrants } = require('../electron/grants');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-grants-'));
  const file = path.join(tmp, 'grants.json');
  const abs = path.resolve(tmp, 'A', 'Report.txt');
  const g = createGrants(file, { platform: 'win32' });
  assert.strictEqual(g.existed, false);
  assert.strictEqual(g.has(abs), false);
  g.add([abs, 'relative.txt', 'https://evil.example/x', 'C:\\bad\0path', '']);
  assert.strictEqual(g.has(abs), true);
  assert.strictEqual(g.has(abs.toUpperCase()), true); // C:\A\b.txt and c:\a\B.TXT are one file on Windows
  assert.strictEqual(createGrants(path.join(tmp, 'posix.json'), { platform: 'linux' }).has(abs), false);
  assert.strictEqual(g.has('relative.txt'), false);
  assert.strictEqual(g.has('https://evil.example/x'), false);
  const again = createGrants(file, { platform: 'win32' });
  assert.strictEqual(again.existed, true);
  assert.strictEqual(again.has(abs), true);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).files, [abs]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('grants: seed trusts existing attachments once, never again; inbox must match the pick', function () {
  const os = require('os');
  const { createGrants, attachedPaths } = require('../electron/grants');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-grants-'));
  const file = path.join(tmp, 'grants.json');
  const a = path.join(tmp, 'a.txt'), b = path.join(tmp, 'b.txt'), gone = path.join(tmp, 'gone.txt'), inbox = path.join(tmp, 'in.md');
  const state = { tasks: [{ files: [{ path: a }] }, { deletedAt: 1, files: [{ path: gone }] }], notes: [{ files: [{ path: b }, null] }] };
  assert.deepStrictEqual(attachedPaths(state), [a, b]);
  assert.deepStrictEqual(attachedPaths(null), []);
  const g = createGrants(file, { platform: 'linux' });
  assert.strictEqual(g.seed(attachedPaths(state), inbox), true);
  assert.ok(g.has(a) && g.has(b) && !g.has(gone));
  assert.ok(g.isInbox(inbox) && !g.isInbox(path.join(tmp, 'other.md')));
  const later = createGrants(file, { platform: 'linux' });
  assert.strictEqual(later.seed([path.join(tmp, 'planted.txt')], path.join(tmp, 'x.md')), false);
  assert.ok(!later.has(path.join(tmp, 'planted.txt')) && later.isInbox(inbox));
  fs.rmSync(tmp, { recursive: true, force: true });
});

chain.then(function () {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
});
