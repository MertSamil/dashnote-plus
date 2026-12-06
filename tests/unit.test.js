/* Unit tests: run with `node tests/unit.test.js` (no framework, no DOM needed). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { navigator: { language: 'en-US', languages: ['en-US'] }, console, setTimeout, clearTimeout, Date, JSON, Math };
ctx.globalThis = ctx;
vm.createContext(ctx);
['util', 'markdown', 'ics', 'i18n', 'store', 'integrations'].forEach(function (f) {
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

chain.then(function () {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
});
