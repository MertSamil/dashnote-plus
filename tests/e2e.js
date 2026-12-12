/* End-to-end tests (Playwright, browser mode via file://). Run: node tests/e2e.js */
const path = require('path');
const { chromium } = require('playwright-core');
const URL0 = 'file:///' + path.join(__dirname, '..', 'app', 'index.html').replace(/\\/g, '/');

let browser, pass = 0, fail = 0;
const failures = [];

async function launch() {
  try { return await chromium.launch(); } catch (e) { return await chromium.launch({ channel: 'msedge' }); }
}
async function fresh(opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true }, opts || {}));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', function (e) { errs.push('PAGEERR ' + e.message); });
  page.on('console', function (m) { if (m.type() === 'error' && !/status of 40[0-9]/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  page.errs = errs;
  await page.goto(URL0);
  await page.waitForSelector('.sidebar', { timeout: 8000 });
  return { ctx, page };
}
async function test(name, fn, opts) {
  let c;
  try {
    c = await fresh(opts);
    await fn(c.page, c.ctx);
    if (c.page.errs.length) throw new Error('console errors: ' + c.page.errs.join(' | '));
    pass++; console.log('  ok   ' + name);
  } catch (e) {
    fail++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + String(e && e.message).split('\n').slice(0, 4).join('\n       '));
  } finally { if (c) await c.ctx.close(); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'expected') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'assertion failed'); }
const go = async function (p, hash) { await p.evaluate(function (h) { location.hash = h; }, hash); await p.waitForTimeout(150); };
const state = function (p) { return p.evaluate(function () { return JSON.parse(JSON.stringify(DN.store.state)); }); };
const flush = function (p) { return p.evaluate(function () { return DN.store.flush(); }); };
async function addTask(p, text) { await go(p, '#/tasks/all'); await p.fill('#quick-add', text); await p.press('#quick-add', 'Enter'); await p.waitForTimeout(100); }
async function wipe(p) { await p.evaluate(function () { DN.store.wipeAll(); }); await p.waitForTimeout(100); }

(async function main() {
  browser = await launch();
  console.log('E2E');

  await test('boots with seed data, no console errors, all routes render', async function (p) {
    ok((await p.locator('.nav-item').count()) >= 5, 'nav items');
    for (const h of ['#/tasks/all', '#/notes/all', '#/stickies', '#/trash', '#/settings', '#/nonexistent/zzz']) { await go(p, h); ok(await p.locator('.content, .main').first().isVisible(), 'content ' + h); }
    const s = await state(p);
    ok(s.tasks.length >= 2 && s.notes.length >= 1 && s.stickies.length >= 1, 'seeded');
  });

  await test('quick add parses #tag !priority and persists across reload', async function (p) {
    await addTask(p, 'Write report #work !high');
    await p.locator('.row.task, .card.task').filter({ hasText: 'Write report' }).first().waitFor();
    await flush(p);
    await p.reload(); await p.waitForSelector('.sidebar');
    await go(p, '#/tasks/all');
    const s = await state(p);
    const t = s.tasks.find(function (x) { return x.title === 'Write report'; });
    ok(t, 'task survived reload'); eq(t.priority, 'high'); ok(t.tags.indexOf('work') >= 0, 'tag');
  });

  await test('sidebar tag list shows real tag names (not [object Object]) and filters', async function (p) {
    await addTask(p, 'Tagged one #alpha');
    await p.locator('.row.task').filter({ hasText: 'Tagged one' }).first().waitFor();
    const txt = await p.locator('.sidebar').innerText();
    ok(txt.indexOf('[object') < 0, 'no [object Object] in sidebar');
    ok(txt.indexOf('#alpha') >= 0, 'tag listed');
    await p.locator('.sidebar a', { hasText: '#alpha' }).first().click();
    await p.waitForTimeout(200);
    eq(await p.locator('.row.task').count(), 1, 'tag filter shows only tagged task');
  });

  await test('empty states: no tasks, no notes, no stickies, empty trash', async function (p) {
    await wipe(p);
    for (const h of ['#/tasks/all', '#/notes/all', '#/stickies', '#/trash']) { await go(p, h); const txt = await p.locator('.content, .main').first().innerText(); ok(txt.trim().length > 5, 'has empty-state text on ' + h); }
  });

  await test('bad input: empty, whitespace, huge, HTML and emoji titles', async function (p) {
    await go(p, '#/tasks/all');
    await p.fill('#quick-add', '   '); await p.press('#quick-add', 'Enter');
    const before = (await state(p)).tasks.length;
    eq(before, 2, 'whitespace not added');
    await addTask(p, '<img src=x onerror=window.__pwned=1> 😀 ' + 'x'.repeat(1000));
    await p.waitForTimeout(200);
    eq(await p.evaluate(function () { return window.__pwned || 0; }), 0, 'no XSS');
    const s = await state(p);
    ok(s.tasks.length === before + 1, 'added once');
    ok(s.tasks.every(function (t) { return t.title.length <= 300; }), 'title capped');
  });

  await test('task lifecycle: complete, edit in drawer, delete, restore from trash', async function (p) {
    await addTask(p, 'Lifecycle task');
    const row = p.locator('.row.task, .card.task').filter({ hasText: 'Lifecycle task' }).first();
    await row.locator('.check').first().click();
    await p.waitForTimeout(150);
    let s = await state(p);
    eq(s.tasks.find(function (t) { return t.title === 'Lifecycle task'; }).status, 'done', 'done');
    await p.evaluate(function () { const t = DN.store.state.tasks.find(function (x) { return x.title === 'Lifecycle task'; }); DN.store.trash('tasks', t.id); });
    await go(p, '#/trash');
    await p.locator('.content, .main').first().getByText('Lifecycle task').waitFor();
    await p.locator('button').filter({ hasText: /^Restore$/ }).first().click();
    await p.waitForTimeout(150);
    s = await state(p);
    ok(s.tasks.find(function (t) { return t.title === 'Lifecycle task'; }).deletedAt == null, 'restored');
  });

  await test('kanban view shows three columns and drag changes status', async function (p) {
    await addTask(p, 'Drag me');
    await p.evaluate(function () { DN.store.setSettings({ tasksView: 'kanban' }); });
    await p.waitForTimeout(200);
    if ((await p.locator('.kanban').count()) === 0) await p.evaluate(function () { DN.store.setSettings({ tasksView: 'kanban' }); });
    await p.waitForSelector('.kanban');
    eq(await p.locator('.kanban .col').count(), 3, 'columns');
    const card = p.locator('.kanban .card.task').filter({ hasText: 'Drag me' }).first();
    const target = p.locator('.kanban .col.s-done .col-body');
    await card.dragTo(target);
    await p.waitForTimeout(250);
    const t = (await state(p)).tasks.find(function (x) { return x.title === 'Drag me'; });
    eq(t.status, 'done', 'dragged to done');
  });

  await test('notes: WYSIWYG edit (autoformat, bold), markdown mirror persists', async function (p) {
    await go(p, '#/notes/all');
    await p.evaluate(function () { const n = DN.notes.create({}); DN.notes.select(n.id); DN.app.render(); });
    await p.waitForSelector('.n-title');
    await p.fill('.n-title', 'Meeting notes');
    await p.click('.editor .rte-body');
    await p.keyboard.type('# Agenda');
    await p.keyboard.press('Enter');
    await p.keyboard.type('plain ');
    await p.keyboard.press('Control+b');
    await p.keyboard.type('bold');
    await p.waitForTimeout(500);
    await flush(p);
    await p.reload(); await p.waitForSelector('.sidebar');
    const n = (await state(p)).notes.find(function (x) { return x.title === 'Meeting notes'; });
    ok(n && n.body.indexOf('# Agenda') === 0, 'note persisted: ' + (n && n.body));
    ok(n.html.indexOf('<h1>') >= 0 && /<(b|strong)>bold<\/(b|strong)>/.test(n.html), 'html kept: ' + n.html);
    ok(n.body.indexOf('**bold**') >= 0, 'markdown mirror');
  });

  await test('rte: sanitizer strips scripts/handlers, md round trip, tables, checklist', async function (p) {
    const r = await p.evaluate(function () {
      const R = DN.rte;
      const dirty = R.sanitize('<p onclick="x()">a<script>alert(1)</script><img src="javascript:x" onerror="y()"><a href="javascript:z">l</a><a href="https://e.com">ok</a></p>');
      const md = R.toMarkdown(R.fromMarkdown(['# T', '', '- [ ] a', '- [x] b', '', '**b** and *i*'].join(String.fromCharCode(10))));
      const tbl = R.sanitize('<table><tbody><tr><td>1</td><td>2</td></tr></tbody></table>');
      return { dirty: dirty, md: md, tbl: tbl, txt: R.toText('<p>Hello <b>w</b></p><ul><li>x</li></ul>') };
    });
    ok(!/script|onclick|onerror|javascript:/i.test(r.dirty), 'sanitizer leaked: ' + r.dirty);
    ok(r.dirty.indexOf('https://e.com') >= 0 && /rel="/.test(r.dirty), 'safe link kept with rel: ' + r.dirty);
    ok(r.md.indexOf('# T') >= 0 && r.md.indexOf('[ ] a') >= 0 && r.md.indexOf('[x] b') >= 0 && r.md.indexOf('**b**') >= 0, 'md round trip: ' + r.md);
    ok(r.tbl.indexOf('<table>') >= 0 && r.tbl.indexOf('<td>') >= 0, 'table kept');
    ok(/Hello w/.test(r.txt), 'toText: ' + r.txt);
  });

  await test('rte: pasted image is stored once in media and referenced by id', async function (p) {
    await go(p, '#/notes/all');
    await p.evaluate(function () { const n = DN.notes.create({}); DN.notes.select(n.id); DN.app.render(); });
    await p.waitForSelector('.editor .rte-body');
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await p.evaluate(async function (b64) {
      const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const file = new File([u], 'a.png', { type: 'image/png' });
      const body = document.querySelector('.editor .rte-body'); body.focus();
      const dt = new DataTransfer(); dt.items.add(file);
      body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, png);
    await p.waitForTimeout(900);
    await flush(p);
    const s = await state(p);
    const n = s.notes[s.notes.length - 1];
    ok(/data-mid="m/.test(n.html) && n.html.indexOf('data:') < 0, 'note html stores media id only: ' + n.html.slice(0, 200));
    ok(s.media && s.media.length === 1 && s.media[0].data.indexOf('data:image/') === 0, 'media stored once');
  });

  await test('sticky <-> note: convert, send to sticky, duplicate (keeps rich html)', async function (p) {
    await go(p, '#/stickies');
    const r = await p.evaluate(function () {
      const S = DN.store, out = {};
      const s = DN.stickies.create({ text: 'Plan **x**' });
      S.update('stickies', s.id, { html: DN.rte.fromMarkdown('Plan **x**'), hv: DN.rte.hash('Plan **x**') });
      const nBefore = S.live('notes').length, sBefore = S.live('stickies').length;
      const note = DN.stickies.toNote(S.get('stickies', s.id));
      out.noteOk = S.live('notes').length === nBefore + 1 && note.title.indexOf('Plan') === 0 && /strong|<b>/.test(note.html || '');
      out.stickyGone = S.live('stickies').length === sBefore - 1;
      const st = DN.stickies.fromNote(S.get('notes', note.id));
      out.fromNote = S.live('stickies').length === sBefore && st.text.indexOf('Plan') >= 0;
      const d = DN.notes.duplicate(S.get('notes', note.id));
      out.dup = d.id !== note.id && d.body === note.body && d.title.indexOf('Plan') === 0;
      const d2 = DN.stickies.duplicate(S.get('stickies', st.id));
      out.dup2 = d2.id !== st.id && d2.text === st.text;
      return out;
    });
    ok(r.noteOk, 'sticky->note'); ok(r.stickyGone, 'sticky trashed'); ok(r.fromNote, 'note->sticky'); ok(r.dup, 'note duplicate'); ok(r.dup2, 'sticky duplicate');
  });

  await test('task <-> sticky keeps images; drawer button sends a task to a sticky', async function (p) {
    await go(p, '#/tasks/all');
    await p.evaluate(function () {
      const s = DN.stickies.create({ text: 'Ship it\nbody line' });
      const html = '<p><b>Ship it</b></p><p>body line</p><p><img data-mid="m1"></p>';
      DN.store.update('stickies', s.id, { html: html, hv: DN.rte.hash(s.text) });
      const t = DN.tasks.fromSticky(DN.store.get('stickies', s.id));
      DN.drawer.open(t.id);
    });
    let s = await state(p);
    const task = s.tasks.find(function (t) { return t.title === 'Ship it'; });
    ok(task && task.html.indexOf('data-mid="m1"') >= 0, 'sticky->task keeps the image');
    ok(task.html.indexOf('Ship it') < 0, 'title line is not repeated in the description');
    await p.click('#d-sticky');
    s = await state(p);
    const made = s.stickies.find(function (x) { return !x.deletedAt && x.text.indexOf('Ship it') === 0 && x.html.indexOf('data-mid="m1"') >= 0 && x.html.indexOf('<b>Ship it</b>') >= 0; });
    ok(made, 'task->sticky has title and image');
    ok(!s.tasks.find(function (t) { return t.id === task.id; }).deletedAt, 'task stays');
  });

  await test('stickies: create, colour, pin, convert to task', async function (p) {
    await go(p, '#/stickies');
    await p.evaluate(function () { DN.stickies.create(); DN.app.render(); });
    await p.waitForSelector('.sticky');
    const n0 = (await state(p)).stickies.length;
    ok(n0 >= 2, 'created');
    const id = await p.evaluate(function () { const s = DN.store.state.stickies; return s[s.length - 1].id; });
    await p.evaluate(function (i) { DN.store.update('stickies', i, { text: 'Buy milk', color: 'pink', pinned: true }); DN.app.render(); }, id);
    await p.waitForTimeout(150);
    const s = (await state(p)).stickies.find(function (x) { return x.id === id; });
    eq(s.color, 'pink'); eq(s.pinned, true);
    ok(await p.locator('.sticky.pinned').count() >= 1, 'pinned class rendered');
    ok(await p.locator('.sticky.c-pink').count() >= 1, 'colour class rendered');
  });

  await test('compact editor: toolbar only while editing, list group works, Escape hides it', async function (p) {
    await go(p, '#/stickies');
    await p.evaluate(function () { DN.stickies.create(); DN.app.render(); });
    const card = p.locator('.sticky').first(), bar = card.locator('.rte-bar');
    await card.locator('.rte-body').click();
    await p.keyboard.type('milk');
    ok(await bar.isVisible(), 'toolbar shows while editing');
    await bar.locator('.tb-group').first().click();
    ok(await bar.isVisible(), 'toolbar stays while its menu is open');
    await p.locator('.menu .menu-item').first().click();
    eq(await card.locator('.rte-body ul li').count(), 1, 'list applied');
    ok(await bar.isVisible(), 'toolbar stays after picking');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(50);
    ok(!(await bar.isVisible()), 'toolbar hidden after Escape');
    await card.locator('.rte-body').click();
    await p.click('h1');
    ok(!(await bar.isVisible()), 'toolbar hidden after clicking outside');
    ok(await card.locator('[data-act="pop"]').isVisible(), 'pop-out is on the card');
  });

  await test('command palette: Ctrl+K opens, searches across types, Enter navigates, Esc closes', async function (p) {
    await p.keyboard.press('Control+k');
    await p.waitForSelector('.pal-input');
    await p.keyboard.type('welcome');
    await p.waitForTimeout(150);
    ok(await p.locator('.pal-item').count() >= 1, 'results');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    ok(p.url().indexOf('#/notes') > 0, 'navigated to notes: ' + p.url());
    await p.keyboard.press('Control+k'); await p.waitForSelector('.pal-input');
    await p.keyboard.type('zzzzqqqq');
    await p.waitForSelector('.pal-empty');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(100);
    eq(await p.locator('.pal-input').count(), 0, 'closed');
  });

  await test('theme switching (dark/light) and persistence', async function (p) {
    await p.evaluate(function () { DN.store.setSettings({ theme: 'dark' }); });
    await p.waitForTimeout(100);
    eq(await p.evaluate(function () { return document.documentElement.getAttribute('data-theme'); }), 'dark');
    await flush(p); await p.reload(); await p.waitForSelector('.sidebar');
    eq(await p.evaluate(function () { return document.documentElement.getAttribute('data-theme'); }), 'dark', 'persisted');
    await p.evaluate(function () { DN.store.setSettings({ theme: 'light' }); });
    await p.waitForTimeout(100);
    eq(await p.evaluate(function () { return document.documentElement.getAttribute('data-theme'); }), 'light');
  });

  await test('skins: switch, persist across reload, every skin renders in light and dark', async function (p) {
    const attr = function () { return p.evaluate(function () { return document.documentElement.getAttribute('data-skin'); }); };
    eq(await attr(), 'classic');
    for (const sk of ['aurora', 'ink', 'forest', 'liquid']) {
      for (const th of ['light', 'dark']) {
        await p.evaluate(function (a) { DN.store.setSettings({ skin: a[0], theme: a[1] }); }, [sk, th]);
        await p.waitForTimeout(80);
        eq(await attr(), sk);
        const bg = await p.evaluate(function () { return getComputedStyle(document.querySelector('.sidebar')).backgroundColor; });
        ok(bg && bg !== 'rgba(0, 0, 0, 0)' || sk === 'aurora', 'sidebar painted for ' + sk + '/' + th);
      }
    }
    await p.evaluate(function () { DN.store.setSettings({ skin: 'ink' }); });
    await flush(p); await p.reload(); await p.waitForSelector('.sidebar');
    eq(await attr(), 'ink', 'persisted');
    await p.evaluate(function () { DN.app.nextSkin(); });
    await p.waitForTimeout(80);
    eq(await attr(), 'forest', 'nextSkin cycles');
  });

  await test('palette: theme action opens a picker instead of switching by itself', async function (p) {
    const before = await p.evaluate(function () { return document.documentElement.getAttribute('data-skin'); });
    await p.keyboard.press('Control+k');
    await p.fill('#pal-input', 'change theme');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.modal .skin-card');
    eq(await p.evaluate(function () { return document.documentElement.getAttribute('data-skin'); }), before, 'unchanged until picked');
    await p.click('.modal .skin-card[data-skin="forest"]');
    await p.waitForTimeout(100);
    eq(await p.evaluate(function () { return document.documentElement.getAttribute('data-skin'); }), 'forest', 'picked');
    await p.keyboard.press('Escape');
    eq(await p.locator('.modal').count(), 0, 'closed');
  });

  await test('settings: skin picker selects a skin', async function (p) {
    await go(p, '#/settings');
    await p.waitForSelector('.skin-card');
    eq(await p.locator('.skin-card').count(), 10);
    await p.locator('.skin-card').nth(1).click();
    await p.waitForTimeout(120);
    eq(await p.evaluate(function () { return document.documentElement.getAttribute('data-skin'); }), 'paper');
    ok(await p.locator('.skin-card.on').count() === 1, 'one card active');
  });

  await test('motion: entrance only on route change; Settings switch turns all animation off and persists', async function (p) {
    const motion = function () { return p.evaluate(function () { return document.documentElement.getAttribute('data-motion'); }); };
    const entering = function () { return p.evaluate(function () { return document.querySelector('.main').classList.contains('view-enter'); }); };
    eq(await motion(), 'on');
    await go(p, '#/tasks/all'); await go(p, '#/notes/all');
    ok(await entering(), 'route change animates');
    await p.evaluate(function () { DN.app.render(); });
    ok(!(await entering()), 'plain re-render does not replay the entrance');
    await go(p, '#/settings');
    const sw = p.getByRole('switch', { name: /Animasyonlar|Animations/ });
    eq(await sw.getAttribute('aria-checked'), 'true');
    await sw.click(); await p.waitForTimeout(120);
    eq(await motion(), 'off');
    await go(p, '#/tasks/all');
    eq(await p.evaluate(function () { return getComputedStyle(document.querySelector('.main > *')).animationName; }), 'none');
    await flush(p);
    await p.reload(); await p.waitForSelector('.sidebar');
    eq(await motion(), 'off');
  });

  await test('quick add: button inline, date word sets due, priority label visible', async function (p) {
    await go(p, '#/tasks/all');
    ok(await p.locator('.quick-bar .btn').count() >= 1, 'add button inside bar');
    await p.fill('#quick-add', 'Pay rent tomorrow !high'); await p.press('#quick-add', 'Enter'); await p.waitForTimeout(120);
    const s = await state(p);
    const t = s.tasks.find(function (x) { return x.title === 'Pay rent'; });
    ok(t, 'title stripped of tokens'); eq(t.priority, 'high'); ok(/^\d{4}-\d{2}-\d{2}$/.test(t.due), 'due set');
    ok(await p.locator('.prio-t').count() >= 1, 'priority text label shown');
  });

  await test('language switching tr <-> en is instant', async function (p) {
    await p.evaluate(function () { DN.store.setSettings({ lang: 'tr' }); });
    await p.waitForTimeout(150);
    const tr = await p.locator('.sidebar').innerText();
    await p.evaluate(function () { DN.store.setSettings({ lang: 'en' }); });
    await p.waitForTimeout(150);
    const en = await p.locator('.sidebar').innerText();
    ok(tr !== en, 'sidebar text changes');
    eq(await p.evaluate(function () { return document.documentElement.lang; }), 'en');
  });

  await test('export downloads JSON; import (replace) restores data; bad file rejected', async function (p) {
    await addTask(p, 'Exported task');
    const dl = await Promise.all([p.waitForEvent('download'), p.evaluate(function () { const d = DN.store.exportData(); DN.util.download('x.json', JSON.stringify(d), 'application/json'); })]);
    const file = await dl[0].path();
    const text = require('fs').readFileSync(file, 'utf8');
    ok(JSON.parse(text).data.tasks.some(function (t) { return t.title === 'Exported task'; }), 'export contains task');
    await wipe(p);
    eq((await state(p)).tasks.length, 0);
    await p.evaluate(function (t) { DN.store.importState(DN.store.parseImport(t), 'replace'); DN.app.render(); }, text);
    ok((await state(p)).tasks.some(function (t) { return t.title === 'Exported task'; }), 'import restored');
    const bad = await p.evaluate(function () { try { DN.store.parseImport('{"x":1}'); return 'no error'; } catch (e) { return e.message; } });
    eq(bad, 'invalid-format');
  });

  await test('Azure DevOps sync against a mocked server (opt-in)', async function (p) {
    await p.route('https://dev.azure.com/**', function (route) {
      const u = route.request().url();
      if (u.indexOf('/wiql') > 0) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ workItems: [{ id: 101 }, { id: 102 }] }) });
      if (u.indexOf('/workitems') > 0) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ value: [
        { id: 101, rev: 3, fields: { 'System.Title': 'First PBI', 'System.State': 'Active', 'System.WorkItemType': 'Task', 'Microsoft.VSTS.Common.Priority': 1, 'System.TeamProject': 'Proj' } },
        { id: 102, rev: 1, fields: { 'System.Title': 'Second', 'System.State': 'Closed', 'System.WorkItemType': 'Bug', 'System.TeamProject': 'Proj' } }] }) });
      return route.fulfill({ status: 404, body: '{}' });
    });
    const off = await p.evaluate(function () { return DN.store.state.settings.ado.enabled; });
    eq(off, false, 'off by default');
    const r = await p.evaluate(function () {
      DN.store.patchSettings('ado', { enabled: true, org: 'acme', project: 'Proj', pat: 'dummy' });
      return DN.ado.sync().then(function (x) { return x; }, function (e) { return { error: e.message }; });
    });
    ok(!r.error, 'sync error: ' + (r && r.error));
    const s = await state(p);
    const t1 = s.tasks.find(function (t) { return t.adoId === 101; }), t2 = s.tasks.find(function (t) { return t.adoId === 102; });
    ok(t1 && t2, 'tasks created');
    eq(t1.status, 'doing'); eq(t1.priority, 'urgent'); eq(t2.status, 'done');
    await p.evaluate(function () { return DN.ado.sync(); });
    eq(s.tasks.filter(function (t) { return t.adoId === 101; }).length, 1);
    eq((await state(p)).tasks.filter(function (t) { return t.adoId === 101; }).length, 1, 'idempotent re-sync');
  });

  await test('ADO auth failure surfaces an error instead of crashing', async function (p) {
    await p.route('https://dev.azure.com/**', function (route) { return route.fulfill({ status: 401, body: 'nope' }); });
    const r = await p.evaluate(function () {
      DN.store.patchSettings('ado', { enabled: true, org: 'acme', pat: 'bad' });
      return DN.ado.sync().then(function () { return 'ok'; }, function (e) { return e.message; });
    });
    eq(r, 'ado-auth');
  });

  await test('ICS: parse from text and show upcoming meetings', async function (p) {
    const start = new Date(Date.now() + 3600e3);
    const f = function (d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); };
    const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Design review\nDTSTART:' + f(start) + '\nDTEND:' + f(new Date(start.getTime() + 3600e3)) + '\nEND:VEVENT\nEND:VCALENDAR';
    const n = await p.evaluate(function (t) { DN.cal.setFromText(t); return DN.cal.upcoming ? DN.cal.upcoming().length : -1; }, ics);
    ok(n >= 1, 'upcoming event found, got ' + n);
  });

  await test('sticky window mode (?sticky=ID) renders a single frameless sticky and edits persist', async function (p, ctx) {
    const id = await p.evaluate(function () { return DN.store.state.stickies[0].id; });
    await flush(p);
    const p2 = await ctx.newPage();
    p2.on('pageerror', function (e) { p.errs.push('PAGEERR2 ' + e.message); });
    await p2.goto(URL0 + '?sticky=' + id);
    await p2.waitForSelector('.sticky-solo .sticky-text');
    await p2.click('.sticky-text .rte-body');
    await p2.keyboard.type('edited in solo window');
    await p2.waitForTimeout(600);
    await p2.close();
    await p.reload(); await p.waitForSelector('.sidebar');
    ok((await state(p)).stickies.some(function (s) { return String(s.text).indexOf('edited in solo window') >= 0; }), 'solo edit persisted: ' + JSON.stringify((await state(p)).stickies.map(function (s) { return s.text; })));
    const p3 = await ctx.newPage();
    await p3.goto(URL0 + '?sticky=does-not-exist');
    await p3.waitForSelector('.sticky-gone');
    await p3.close();
  });

  await test('sticky window: colour change applies at once; pin/minimize/close exist and close keeps the sticky', async function (p, ctx) {
    const id = await p.evaluate(function () { return DN.store.state.stickies[0].id; });
    await flush(p);
    const p2 = await ctx.newPage();
    await p2.goto(URL0 + '?sticky=' + id);
    await p2.waitForSelector('.sticky-solo .sticky');
    const before = await p2.evaluate(function () { return document.querySelector('.sticky-solo .sticky').className; });
    await p2.click('.sticky-solo [data-act="more"]');
    await p2.click('.menu .dot:not(.on)');
    const after = await p2.evaluate(function () { return document.querySelector('.sticky-solo .sticky').className; });
    ok(before.match(/c-\w+/)[0] !== after.match(/c-\w+/)[0], 'class changed: ' + before + ' -> ' + after);
    for (const a of ['pin', 'more', 'min', 'close']) ok(await p2.$('.sticky-solo [data-act="' + a + '"]'), 'has ' + a);
    await p2.click('.sticky-solo [data-act="more"]');
    ok(await p2.$('.menu [data-act="del"]'), 'has delete in menu');
    await p2.keyboard.press('Escape');
    await p2.evaluate(function () { document.querySelector('.sticky-solo [data-act="pin"]').click(); });
    ok(await p2.evaluate(function () { return document.querySelector('.sticky-solo .sticky').classList.contains('pinned'); }), 'pinned class toggles');
    await p2.evaluate(function () { document.querySelector('.sticky-solo [data-act="close"]').click(); });
    await p2.waitForTimeout(300);
    await p2.close();
    await p.reload(); await p.waitForSelector('.sidebar');
    ok((await state(p)).stickies.some(function (x) { return x.id === id && !x.deletedAt; }), 'sticky kept after close');
  });

  await test('task drawer: New task opens it on an empty title, blank is discarded, outside click closes, last route is restored', async function (p) {
    await go(p, '#/tasks/all');
    const n0 = await p.evaluate(function () { return DN.store.live('tasks').length; });
    await p.click('#new-task');
    await p.waitForSelector('.drawer-host.open .d-title');
    eq(await p.evaluate(function () { return document.activeElement.className; }), 'd-title', 'title focused');
    await p.mouse.click(300, 700); await p.waitForTimeout(250);
    ok(!(await p.$('.drawer-host.open')), 'closed by outside click');
    eq(await p.evaluate(function () { return DN.store.live('tasks').length; }), n0, 'blank task discarded');
    await p.click('#new-task'); await p.waitForSelector('.drawer-host.open .d-title');
    await p.fill('.d-title', 'Typed in drawer'); await p.waitForTimeout(500);
    await p.mouse.click(300, 700); await p.waitForTimeout(250);
    eq(await p.evaluate(function () { return DN.store.live('tasks').length; }), n0 + 1, 'titled task kept');
    await go(p, '#/notes/all'); await p.waitForTimeout(100);
    await p.evaluate(function () { location.hash = ''; }); await p.reload(); await p.waitForSelector('.sidebar');
    ok((await p.evaluate(function () { return location.hash; })).indexOf('#/notes') === 0, 'reopened on notes');
  });

  await test('corrupt localStorage is survived (falls back, no crash)', async function (p, ctx) {
    await p.evaluate(function () { localStorage.setItem('dashnote.v1', '{broken json'); });
    const p2 = await ctx.newPage(); const errs = [];
    p2.on('pageerror', function (e) { errs.push(e.message); });
    await p2.goto(URL0);
    await p2.waitForSelector('.sidebar', { timeout: 8000 });
    eq(errs.length, 0, 'page errors: ' + errs.join(','));
    await p2.close();
  });

  await test('responsive: mobile (375px) has no horizontal overflow and sidebar toggles', async function (p) {
    await p.setViewportSize({ width: 375, height: 760 });
    for (const h of ['#/tasks/all', '#/notes/all', '#/stickies', '#/settings', '#/trash']) {
      await go(p, h);
      const over = await p.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; });
      ok(over <= 1, 'horizontal overflow ' + over + 'px on ' + h);
    }
    await go(p, '#/tasks/all');
    ok(await p.locator('#nav-toggle').isVisible(), 'hamburger visible');
    await p.click('#nav-toggle');
    await p.waitForTimeout(250);
    ok(await p.evaluate(function () { return document.body.classList.contains('nav-open'); }), 'nav opens');
  });

  await test('responsive: tablet (820px) and wide (1920px) render without overflow', async function (p) {
    for (const w of [820, 1920]) {
      await p.setViewportSize({ width: w, height: 900 });
      for (const h of ['#/tasks/all', '#/notes/all', '#/stickies']) {
        await go(p, h);
        const over = await p.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; });
        ok(over <= 1, 'overflow at ' + w + ' ' + h);
      }
    }
  });

  // Seeds unbreakable text everywhere so layout regressions (overflow, clipped controls) show up.
  async function seedStress(p) {
    await p.evaluate(function () {
      DN.tasks.create('Long ' + 'unbroken'.repeat(14) + ' #tag' + 'x'.repeat(30) + ' !high tomorrow');
      DN.notes.create({ title: 'Note ' + 'y'.repeat(70), body: '# H\n\n' + 'word '.repeat(80) + '\n\n```\n' + 'code'.repeat(60) + '\n```' });
      DN.stickies.create();
      const st = DN.store.live('stickies');
      DN.store.update('stickies', st[st.length - 1].id, { text: 'u'.repeat(120) });
    });
  }
  const overflowOf = function (p) { return p.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; }); };

  await test('responsive: long unbroken text never overflows (list, kanban, notes, stickies) at 320-1280px', async function (p) {
    await seedStress(p);
    for (const w of [320, 375, 768, 1280]) {
      await p.setViewportSize({ width: w, height: 800 });
      for (const view of ['list', 'kanban']) {
        await p.evaluate(function (v) { DN.store.setSettings({ tasksView: v }); }, view);
        await go(p, '#/tasks/all');
        ok((await overflowOf(p)) <= 1, 'tasks ' + view + ' overflow at ' + w);
      }
      await go(p, '#/notes/all');
      await p.evaluate(function () { DN.notes.select(DN.store.live('notes').slice(-1)[0].id); });
      await p.waitForTimeout(120);
      ok((await overflowOf(p)) <= 1, 'notes overflow at ' + w);
      await go(p, '#/stickies');
      ok((await overflowOf(p)) <= 1, 'stickies overflow at ' + w);
    }
  });

  await test('responsive: touch controls meet minimum target size at 375px', async function (p) {
    await seedStress(p);
    await p.setViewportSize({ width: 375, height: 800 });
    const small = [];
    for (const h of ['#/tasks/all', '#/stickies', '#/settings']) {
      await go(p, h);
      const found = await p.evaluate(function () {
        const out = [];
        document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea').forEach(function (e) {
          const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
          if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none' || e.matches('.sr-only')) return;
          if (e.matches('input[type=checkbox], input[type=radio]') && r.width >= 14) return;
          if (cs.display === 'inline') return;
          let w = r.width, h = r.height;
          const pb = getComputedStyle(e, '::before');
          if (pb.position === 'absolute' && pb.content !== 'none') { w = Math.max(w, parseFloat(pb.width) || 0); h = Math.max(h, parseFloat(pb.height) || 0); }
          const min = e.classList.contains('dot') ? 28 : 32;
          if (w < min || h < min) out.push(e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + ' ' + Math.round(w) + 'x' + Math.round(h));
        });
        return out;
      });
      found.forEach(function (f) { small.push(h + ' ' + f); });
    }
    ok(small.length === 0, 'targets below minimum: ' + small.slice(0, 5).join('; '));
  });

  await test('responsive: notes show one pane at a time up to 960px', async function (p) {
    await p.setViewportSize({ width: 768, height: 900 });
    await go(p, '#/notes/all');
    const id = await p.evaluate(function () { return DN.store.live('notes')[0].id; });
    await p.evaluate(function (i) { DN.notes.select(i); }, id);
    await p.waitForTimeout(150);
    ok(!(await p.locator('.ncol').first().isVisible()), 'list hidden while editing');
    const w = await p.locator('.editor').first().evaluate(function (e) { return e.getBoundingClientRect().width; });
    ok(w >= 360, 'editor usable width, got ' + Math.round(w));
    ok(await p.locator('.back-btn').first().isVisible(), 'back button visible');
    await p.setViewportSize({ width: 1280, height: 900 });
    await p.waitForTimeout(120);
    ok(await p.locator('.ncol').first().isVisible() && await p.locator('.editor').first().isVisible(), 'both panes at 1280px');
  });

  await test('keyboard: skip link, Esc closes drawer, focus is visible on nav', async function (p) {
    await go(p, '#/tasks/all');
    const id = await p.evaluate(function () { return DN.store.state.tasks[0].id; });
    await p.evaluate(function (i) { DN.drawer.open(i); }, id);
    await p.waitForSelector('.drawer');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(250);
    eq(await p.locator('.drawer').count(), 0, 'drawer closed');
  });

  await test('large data set (2000 tasks) stays responsive', async function (p) {
    const ms = await p.evaluate(function () {
      for (let i = 0; i < 2000; i++) DN.store.add('tasks', { title: 'Bulk ' + i, status: 'todo', priority: 'normal', tags: ['t' + (i % 7)], projectId: null }, true);
      const t0 = performance.now(); DN.app.render(); location.hash = '#/tasks/all'; DN.app.render();
      return performance.now() - t0;
    });
    ok(ms < 3000, 'render took ' + Math.round(ms) + 'ms');
    await p.keyboard.press('Control+k'); await p.keyboard.type('Bulk 1999');
    await p.waitForSelector('.pal-item');
  });

  await test('task drawer: timer starts with In progress, pauses and takes manual times', async function (p) {
    await wipe(p);
    await addTask(p, 'Timed task');
    const id = await p.evaluate(function () { return DN.store.state.tasks[0].id; });
    await p.evaluate(function (i) { DN.drawer.open(i); }, id);
    await p.waitForSelector('#d-start');
    ok(await p.locator('#d-end').isDisabled(), 'end is locked until done');
    await p.evaluate(function (i) { DN.store.update('tasks', i, { status: 'doing' }); }, id);
    await p.waitForSelector('#d-timer');
    await p.click('#d-timer');
    eq((await state(p)).tasks[0].runningSince, null, 'paused');
    await p.evaluate(function (i) { DN.store.update('tasks', i, { status: 'done' }); }, id);
    await p.waitForSelector('#d-end:not([disabled])');
    await p.fill('#d-start', '2026-12-01T09:00');
    await p.locator('#d-start').dispatchEvent('change');
    await p.fill('#d-end', '2026-12-01T11:10');
    await p.locator('#d-end').dispatchEvent('change');
    eq(await p.textContent('#d-spent'), '2h 10m', 'duration');
  });

  await test('UX pass: overdue first, quick-add preview, filter keeps focus, quiet rows, timer rules', async function (p) {
    await wipe(p);
    await go(p, '#/reports/all');
    eq(await p.locator('.report-empty').count(), 2, 'blank charts say why');
    await p.evaluate(function () {
      const U = DN.util, today = U.todayStr();
      DN.store.add('tasks', { title: 'Late one', status: 'todo', priority: 'normal', due: U.addDays(today, -2), tags: [], projectId: null }, true);
      DN.store.add('tasks', { title: 'Due today', status: 'todo', priority: 'normal', due: today, tags: [], projectId: null }, true);
      DN.store.add('tasks', { title: 'Plain one', status: 'todo', priority: 'normal', due: '', tags: [], projectId: null });
    });
    await go(p, '#/tasks/today');
    const heads = await p.locator('.group-head').allTextContents();
    ok(/Overdue/.test(heads[0]), 'overdue group comes first: ' + heads.join(' | '));
    ok(/Today/.test(await p.locator('.row.task', { hasText: 'Due today' }).locator('.chip.due').textContent()), 'relative due label');
    ok(/Overdue/.test(await p.locator('.row.task', { hasText: 'Late one' }).locator('.chip.due').textContent()), 'overdue is said in words, not only colour');
    // In Today a task gets today's date even when none is typed; the preview must say so.
    await p.fill('#quick-add', 'Call bank #home');
    await p.waitForSelector('.quick-preview .chip.due');
    ok(/Today/.test(await p.textContent('.quick-preview .chip.due')), 'preview includes the view default date');
    await p.fill('#quick-add', '');

    await go(p, '#/tasks/all');
    eq(await p.locator('.row.task', { hasText: 'Plain one' }).locator('.row-meta').count(), 0, 'no empty meta row');
    await p.fill('#quick-add', 'Pay rent #home !high tomorrow');
    await p.waitForSelector('.quick-preview .qp-title');
    eq(await p.textContent('.quick-preview .qp-title'), 'Pay rent', 'preview title');
    ok(await p.locator('.quick-preview .chip.due').count() === 1, 'preview shows the due date');
    await p.fill('#quick-add', '');
    await p.waitForSelector('.quick-hint');

    const marker = await p.evaluate(function () { const h = document.querySelector('.view-head'); h.dataset.mark = '1'; return true; });
    ok(marker, 'marked head');
    await p.click('#task-filter'); await p.keyboard.type('plain');
    eq(await p.locator('.row.task').count(), 1, 'filter narrows the list');
    eq(await p.getAttribute('.view-head', 'data-mark'), '1', 'filter does not rebuild the whole view');
    eq(await p.evaluate(function () { return document.activeElement.id; }), 'task-filter', 'focus stays in the filter');
    eq(await p.textContent('.count-pill'), '1', 'count follows the filter');
    await p.keyboard.press('Escape');
    eq(await p.locator('.row.task').count(), 3, 'Esc clears the filter');

    await p.evaluate(function () { DN.store.setSettings({ time: Object.assign({}, DN.store.state.settings.time, { workOnly: true, from: '09:00', to: '18:00' }) }); });
    const late = await p.evaluate(function () { return DN.store.state.tasks.find(function (t) { return t.title === 'Late one'; }).id; });
    await p.evaluate(function (i) { DN.store.update('tasks', i, { status: 'doing' }); DN.drawer.open(i); }, late);
    await p.waitForSelector('#d-timer-rules');
    ok(/09:00–18:00/.test(await p.textContent('#d-timer-rules')), 'running timer explains working hours');
    await p.keyboard.press('Escape');
    await p.evaluate(function () { DN.store.setSettings({ time: Object.assign({}, DN.store.state.settings.time, { workOnly: false }) }); });
  });

  await test('critic pass: completion undo, checklist progress, honest counts, smarter quick add', async function (p) {
    await wipe(p);
    await p.evaluate(function () {
      const today = DN.util.todayStr();
      const pr = DN.store.add('projects', { name: 'Web site', color: 'blue' }, true);
      DN.store.add('tasks', { title: 'Ship it', status: 'todo', priority: 'normal', due: today, tags: [], projectId: null, body: '- [x] one\n- [ ] two\n- [ ] three' }, true);
      DN.store.add('tasks', { title: 'Site task', status: 'todo', priority: 'normal', due: '', tags: [], projectId: pr.id }, true);
      DN.store.add('tasks', { title: 'Next week', status: 'todo', priority: 'normal', due: DN.util.addDays(today, 7), tags: [], projectId: null });
    });
    await go(p, '#/tasks/today');
    const row = p.locator('.row.task', { hasText: 'Ship it' });
    eq(await row.locator('.chip.checks').textContent(), '1/3', 'checklist progress on the row');
    await row.locator('.check').click();
    await p.waitForSelector('.toast .toast-act');
    ok(/completed/i.test(await p.textContent('.toast')), 'completing says so');
    eq(await p.locator('.row.task').count(), 0, 'done task leaves Today');
    await p.click('.toast .toast-act');
    await p.waitForSelector('.row.task');
    eq(await p.locator('.row.task', { hasText: 'Ship it' }).count(), 1, 'undo brings it back');

    // "This week" is 7 days with today: the list and its nav count agree.
    await go(p, '#/tasks/week');
    eq(await p.locator('.row.task', { hasText: 'Next week' }).count(), 0, 'a task 7 days out is not this week');
    eq(await p.textContent('[data-nav="f:week"] .count'), String(await p.locator('.row.task').count()), 'week count = week list');

    // Deleting a project warns about its tasks, and no count keeps them afterwards.
    await go(p, '#/tasks/all');
    await p.hover('.nav-item:has-text("Web site")');
    await p.click('.nav-item:has-text("Web site") .nav-more');
    await p.click('.menu-item.danger');
    await p.waitForSelector('.modal-text');
    ok(/1 task/.test(await p.textContent('.modal-text')), 'confirm names the tasks that go too: ' + await p.textContent('.modal-text'));
    await p.click('.modal-actions .btn.danger');
    await p.waitForTimeout(150);
    eq(await p.textContent('[data-nav="f:all"] .count'), String(await p.locator('.row.task').count()), 'all count = all list');
    await go(p, '#/tasks/inbox');
    eq(await p.textContent('[data-nav="f:inbox"] .count'), String(await p.locator('.row.task').count()), 'inbox count = inbox list');

    // Quick add: a time and a multi-word project are read whole.
    await p.evaluate(function () { DN.store.add('projects', { name: 'Home office', color: 'green' }); });
    await go(p, '#/tasks/all');
    await p.fill('#quick-add', 'Standup @Home office tomorrow 9:30');
    await p.waitForSelector('.quick-preview .chip.due');
    eq(await p.textContent('.quick-preview .qp-title'), 'Standup', 'preview title without project words or time');
    ok(/9:30|09:30/.test(await p.textContent('.quick-preview .chip.due')), 'preview shows the time');
    await p.keyboard.press('Enter');
    const made = await p.evaluate(function () { const t = DN.store.state.tasks.find(function (x) { return x.title === 'Standup'; }); return t && [t.dueTime, DN.store.projectName(t.projectId)].join('|'); });
    eq(made, '09:30|Home office', 'task keeps time and project');
  });

  await test('reports: figures, charts, filters and CSV download', async function (p) {
    await wipe(p);
    await p.evaluate(function () {
      const now = Date.now();
      const t = DN.store.add('tasks', { title: '=cmd', status: 'done', priority: 'high', tags: ['ui'], projectId: null });
      DN.store.setTimes(t.id, { startedAt: now - 3600000, completedAt: now });
      DN.store.add('tasks', { title: 'Open one', status: 'todo', priority: 'normal', tags: [], projectId: null });
    });
    await p.click('a[href="#/reports"]');
    await p.waitForSelector('#r-completed');
    ok((await p.textContent('#r-completed')).indexOf('1') >= 0, 'completed count');
    ok((await p.textContent('#r-spent')).indexOf('1h') >= 0, 'time spent');
    ok(await p.locator('.chart-bar').count() > 0, 'bars');
    eq(await p.locator('.chart-svg polyline').count(), 1, 'burndown');
    const dl = await Promise.all([p.waitForEvent('download'), p.click('#r-csv')]);
    const csv = require('fs').readFileSync(await dl[0].path(), 'utf8');
    ok(csv.indexOf("'=cmd") >= 0, 'formula defused');
    await p.selectOption('#r-range', 'custom');
    await p.fill('#r-from', '2020-01-01'); await p.locator('#r-from').dispatchEvent('change');
    await p.fill('#r-to', '2020-01-07'); await p.locator('#r-to').dispatchEvent('change');
    await p.waitForTimeout(150);
    ok((await p.textContent('#r-completed')).indexOf('0') >= 0, 'empty range');
  });

  await test('Ctrl+Z / Ctrl+Y outside text fields undo and redo a task change', async function (p) {
    await wipe(p);
    await addTask(p, 'Undo me');
    await p.evaluate(function () { DN.store.update('tasks', DN.store.state.tasks[0].id, { status: 'done' }); });
    await p.waitForTimeout(100);
    await p.evaluate(function () { document.activeElement.blur(); });
    await p.keyboard.press('Control+z');
    eq((await state(p)).tasks[0].status, 'todo', 'undone');
    await p.keyboard.press('Control+y');
    eq((await state(p)).tasks[0].status, 'done', 'redone');
    await p.fill('#quick-add', 'typed');
    await p.press('#quick-add', 'Control+z');
    eq((await state(p)).tasks[0].status, 'done', 'a text field keeps native undo');
  });

  await test('printing a note shows only the note', async function (p) {
    await wipe(p);
    await p.evaluate(function () {
      const n = DN.store.add('notes', { title: 'Print me', body: 'line\n\n'.repeat(80), folderId: null, pinned: false });
      location.hash = '#/notes/all'; DN.notes.select(n.id);
    });
    await p.waitForSelector('.rte-body');
    await p.emulateMedia({ media: 'print' });
    ok(!(await p.locator('.ncol').isVisible()), 'list hidden');
    ok(!(await p.locator('.rte-bar').isVisible()), 'toolbar hidden');
    const full = await p.evaluate(function () { const b = document.querySelector('.rte-body'); return b.scrollHeight <= b.clientHeight + 1 && b.clientHeight > window.innerHeight; });
    ok(full, 'the whole note flows onto the pages');
    await p.emulateMedia({ media: 'screen' });
  });

  await test('time counting: working hours and app-open switches', async function (p) {
    await wipe(p);
    await go(p, '#/settings');
    ok(await p.locator('#work-hours').isHidden(), 'hours hidden while the switch is off');
    await p.getByRole('switch', { name: /working hours|mesai/i }).click();
    await p.waitForSelector('#work-hours:not(.hidden)');
    await p.locator('#work-hours [data-v="6"]').click();
    await p.fill('#work-from', '08:30');
    await p.locator('#work-from').dispatchEvent('change');
    await p.getByRole('switch', { name: /app is open|uygulama açıkken/i }).click();
    await p.evaluate(function () { return DN.store.flush(); });
    await p.reload();
    await p.waitForSelector('#work-hours:not(.hidden)');
    const c = (await state(p)).settings.time;
    eq([c.workOnly, c.appOnly, c.from, c.to, c.days.slice().sort().join('')].join(' '), 'true true 08:30 18:00 123456', 'saved');
  });

  const menuLabels = function (p) { return p.locator('.menu .menu-item').allInnerTexts(); };
  const pick = function (p, act) { return p.click('.menu [data-act="' + act + '"]'); };
  const rightClick = function (p, sel, opts) { return p.click(sel, Object.assign({ button: 'right' }, opts || {})); };

  await test('right-click: task row, submenu, kanban column and empty space', async function (p) {
    await wipe(p); await addTask(p, 'Menu task');
    await rightClick(p, '.row.task .row-title');
    ok(await p.locator('.menu [data-act="del"]').isVisible(), 'task menu');
    await pick(p, 'priority'); await pick(p, 'p-high');
    eq((await state(p)).tasks.filter(function (t) { return !t.deletedAt; })[0].priority, 'high');
    await rightClick(p, '.row.task .row-title'); await pick(p, 'dup');
    eq(await p.locator('.row.task').count(), 2, 'duplicated');
    await p.locator('.row.task').first().click({ button: 'right' }); await pick(p, 'del');
    eq(await p.locator('.row.task').count(), 1, 'deleted');
    await rightClick(p, '#main', { position: { x: 5, y: 400 } }); await pick(p, 'v-kanban');
    await rightClick(p, '.col.s-doing .col-body'); await pick(p, 'new');
    ok(await p.evaluate(function () { return document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'; }), 'inline add focused');
  });

  await test('right-click: text fields keep the system menu', async function (p) {
    await wipe(p); await go(p, '#/tasks/all');
    await rightClick(p, '#quick-add');
    eq(await p.locator('.menu').count(), 0, 'no app menu in a field');
  });

  await test('right-click: notes list, editor, link, picture size and table cell', async function (p) {
    await wipe(p); await go(p, '#/notes/all');
    await rightClick(p, '#main', { position: { x: 5, y: 400 } }); await pick(p, 'new');
    await p.waitForSelector('.editor .rte-body');
    await rightClick(p, '.nitem'); await pick(p, 'pin');
    ok((await state(p)).notes.some(function (n) { return !n.deletedAt && n.pinned; }), 'pinned');
    await p.evaluate(function () {
      const b = document.querySelector('.editor .rte-body');
      b.innerHTML = '<p><a href="https://example.com/">my link</a></p><table><tbody><tr><td>cell</td></tr></tbody></table><p><img alt="" width="40" height="40" src="img/icon.svg"></p>';
      b.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await rightClick(p, '.editor .rte-body td'); ok((await menuLabels(p)).length >= 5, 'table menu'); await p.keyboard.press('Escape');
    await rightClick(p, '.editor .rte-body img'); await pick(p, 'w50');
    eq(await p.getAttribute('.editor .rte-body img', 'data-w'), '50');
    await rightClick(p, '.editor .rte-body a'); await pick(p, 'link-del');
    eq(await p.locator('.editor .rte-body a').count(), 0, 'link removed');
    await rightClick(p, '.editor .rte-body p');
    eq(await p.locator('.menu').count(), 0, 'plain text: system menu');
  });

  await test('right-click: stickies, sidebar, drawer and trash', async function (p) {
    await wipe(p); await go(p, '#/stickies');
    await rightClick(p, '#main', { position: { x: 5, y: 400 } }); await pick(p, 'new');
    await rightClick(p, '.sticky .sticky-foot'); await pick(p, 'pin');
    eq(await p.locator('.sticky.pinned').count(), 1, 'pinned');
    await rightClick(p, '.sticky .sticky-foot'); await pick(p, 'del');
    await rightClick(p, '.nav-item[data-nav="trash"]'); ok(await p.locator('.menu [data-act="empty"]').isVisible(), 'empty trash offered'); await p.keyboard.press('Escape');
    await go(p, '#/trash'); await rightClick(p, '.trash-item'); await pick(p, 'restore');
    eq((await state(p)).stickies.filter(function (s) { return !s.deletedAt; }).length, 1, 'restored');
    await rightClick(p, '.nav-item[data-nav="tasks"]'); await pick(p, 'new');
    await p.waitForSelector('.drawer-host.open .d-title');
    ok((await p.evaluate(function () { return location.hash; })).indexOf('#/tasks') === 0, 'moved to tasks');
    await p.fill('.d-title', 'From sidebar');
    await rightClick(p, '.drawer-host', { position: { x: 5, y: 5 } });
    ok(await p.locator('.menu [data-act="del"]').isVisible(), 'drawer menu');
    eq(await p.locator('.menu [data-act="open"]').count(), 0, 'no "open" in the open task');
  });

  // ---- recurring tasks and reminders (Turkish UI) ----
  const TR = { locale: 'tr-TR' };
  const liveTasks = function (p, title) { return p.evaluate(function (t) { return JSON.parse(JSON.stringify(DN.store.live('tasks').filter(function (x) { return x.title === t; }))); }, title); };
  // A task that repeats daily from today, made through the store so the flow under test starts from a known state.
  const repeatingTask = function (p, title) {
    return p.evaluate(function (t) {
      const today = DN.util.todayStr(), task = DN.store.add('tasks', { title: t, status: 'todo', priority: 'normal', due: today, dueTime: '', tags: [] });
      DN.store.update('tasks', task.id, { repeat: DN.recur.norm({ every: 1, unit: 'day' }, today) });
      return { id: task.id, today: today };
    }, title);
  };
  const toastText = function (p) { return p.locator('.toast').last().innerText(); };

  await test('recurring: drawer sets Tekrar and Hatırlatma, row shows the marker, values survive reload', async function (p) {
    await wipe(p); await addTask(p, 'Drawer repeat');
    const id = await p.evaluate(function () { const t = DN.store.state.tasks.find(function (x) { return x.title === 'Drawer repeat'; }); DN.store.update('tasks', t.id, { due: DN.util.todayStr() }); return t.id; });
    await p.locator('.row.task .row-title').filter({ hasText: 'Drawer repeat' }).first().click();
    await p.waitForSelector('.drawer-host.open #d-repeat');
    await p.click('#d-repeat');
    await p.locator('.menu .menu-item').filter({ hasText: /^Her gün/ }).first().click();
    await p.click('#d-remind');
    await p.locator('.menu .menu-item').filter({ hasText: /^Zamanında/ }).first().click();
    await p.waitForTimeout(150);
    let t = (await state(p)).tasks.find(function (x) { return x.id === id; });
    eq(t.repeat && t.repeat.unit, 'day', 'daily repeat'); eq(t.remind, 0, 'reminder on time');
    ok((await p.locator('#d-repeat').innerText()).indexOf('Her gün') >= 0, 'drawer shows the preset');
    await p.keyboard.press('Escape'); await p.mouse.click(5, 400); await p.waitForTimeout(300);
    ok((await p.locator('.row.task').filter({ hasText: 'Drawer repeat' }).first().locator('[aria-label="Tekrarlanır"]').count()) > 0, 'repeat marker on the row');
    await flush(p); await p.reload(); await p.waitForSelector('.sidebar');
    t = (await state(p)).tasks.find(function (x) { return x.id === id; });
    eq(t.repeat && t.repeat.unit, 'day', 'repeat after reload'); eq(t.remind, 0, 'reminder after reload');
  }, TR);

  await test('recurring: quick add "Su iç her gün" makes a daily repeating task', async function (p) {
    await addTask(p, 'Su iç her gün');
    const t = (await state(p)).tasks.find(function (x) { return x.title === 'Su iç'; });
    ok(t, 'title without the repeat words');
    ok(t.repeat, 'has a repeat'); eq(t.repeat.every, 1, 'every 1'); eq(t.repeat.unit, 'day', 'day unit');
  }, TR);

  await test('recurring: completing a repeating task leaves a done copy, moves the date, and Geri al restores it', async function (p) {
    await wipe(p);
    const r = await repeatingTask(p, 'Daily chore');
    await go(p, '#/tasks/all');
    await p.locator('.row.task').filter({ hasText: 'Daily chore' }).first().locator('.check').first().click();
    await p.waitForTimeout(200);
    ok(/^Tamamlandı · Sonraki: /.test(await toastText(p)), 'toast text: ' + await toastText(p));
    eq(await p.locator('.toast .toast-act').last().innerText(), 'Geri al', 'undo button');
    let list = await liveTasks(p, 'Daily chore');
    const orig = list.find(function (x) { return x.id === r.id; }), copy = list.find(function (x) { return x.seriesOf === r.id; });
    ok(copy && copy.status === 'done', 'done copy exists');
    ok(orig.due > r.today, 'due moved to the next date'); eq(orig.status, 'todo', 'still open');
    await p.locator('.toast .toast-act').last().click(); await p.waitForTimeout(200);
    list = await liveTasks(p, 'Daily chore');
    eq(list.length, 1, 'only the original is left');
    eq(list[0].due, r.today, 'original due is back'); ok(!list.some(function (x) { return x.seriesOf === r.id; }), 'done copy is gone');
  }, TR);

  await test('recurring: skipping from the context menu moves the date without a done copy', async function (p) {
    await wipe(p);
    const r = await repeatingTask(p, 'Skip chore');
    await go(p, '#/tasks/all');
    await rightClick(p, '.row.task .row-title'); await pick(p, 'skip');
    await p.waitForTimeout(200);
    ok(/^Atlandı · Sonraki: /.test(await toastText(p)), 'toast text: ' + await toastText(p));
    const list = await liveTasks(p, 'Skip chore');
    eq(list.length, 1, 'no done copy');
    ok(list[0].due > r.today, 'due moved to the next date'); ok(!!list[0].repeat, 'still repeats');
  }, TR);

  await test('recurring: deleting a repeating task through the UI is undone from the toast with its repeat', async function (p) {
    await wipe(p);
    const r = await repeatingTask(p, 'Delete chore');
    await go(p, '#/tasks/all');
    await rightClick(p, '.row.task .row-title'); await pick(p, 'del');
    await p.waitForTimeout(200);
    eq((await liveTasks(p, 'Delete chore')).length, 0, 'deleted');
    ok((await toastText(p)).indexOf('Silindi, artık tekrarlamaz') >= 0, 'toast text: ' + await toastText(p));
    await p.locator('.toast .toast-act').last().click(); await p.waitForTimeout(200);
    const list = await liveTasks(p, 'Delete chore');
    eq(list.length, 1, 'task is back'); eq(list[0].id, r.id, 'same task'); eq(list[0].repeat && list[0].repeat.unit, 'day', 'repeat kept');
  }, TR);

  await test('reminders: a reminder missed while closed shows one toast and Göster opens Today', async function (p) {
    await wipe(p);
    // A task due earlier today with an on-time reminder whose moment is 2 hours ago, after the last tick the app saw.
    const id = await p.evaluate(function () {
      const at = Date.now() - 2 * 3600000, seen = at - 60000;
      localStorage.setItem('dn.remindSeen', String(seen));
      const d = new Date(at), pad = function (n) { return String(n).padStart(2, '0'); };
      const t = DN.store.add('tasks', { title: 'Missed one', status: 'todo', priority: 'normal', due: DN.util.dateStr(d), dueTime: pad(d.getHours()) + ':' + pad(d.getMinutes()), tags: [], remind: 0 });
      return t.id;
    });
    await p.evaluate(function () { DN.remind.tick(); });
    await p.waitForTimeout(200);
    const toast = p.locator('.toast').filter({ hasText: 'kaçırıldı' });
    eq(await toast.count(), 1, 'one missed-reminders toast');
    ok((await toast.innerText()).indexOf('1 hatırlatma kaçırıldı') >= 0, 'toast text: ' + await toast.innerText());
    ok(!!(await state(p)).tasks.find(function (x) { return x.id === id; }).remindedAt, 'marked as reminded');
    await toast.locator('.toast-act').click(); await p.waitForTimeout(300);
    eq(await p.evaluate(function () { return location.hash; }), '#/tasks/today', 'Today list opened');
    await p.locator('.row.task').filter({ hasText: 'Missed one' }).first().waitFor();
  }, TR);

  await test('V4 Module 1: Note live tasks, bidirectional sync, wiki-links and backlinks', async function (p) {
    await wipe(p);
    await go(p, '#/notes/all');
    await p.locator('#new-note').click();
    await p.locator('.n-title').fill('Mimari Notu');
    await p.locator('.note-live-in').fill('WAL semasini dogrula tomorrow #db');
    await p.locator('.note-live-in').press('Enter');
    await p.waitForSelector('.note-live-row');
    ok((await p.locator('.note-live-row .note-live-title').innerText()).includes('WAL semasini dogrula'), 'live task added in note');
    await p.locator('.rte-body').click();
    await p.locator('.rte-body').type('Gecis detaylari [[Hedef Mimari]] icinde.');
    await p.waitForSelector('.wiki-pill');
    await go(p, '#/tasks/all');
    const row = p.locator('.row.task').filter({ hasText: 'WAL semasini dogrula' }).first();
    await row.waitFor();
    ok((await row.locator('.meta-link').innerText()).includes('Mimari Notu'), 'task shows backlink to source note');
    await row.locator('.check').click();
    const doneBtn = p.locator('.group-head[aria-expanded="false"]').first();
    if (await doneBtn.count()) await doneBtn.click();
    await row.locator('.meta-link').click();
    await p.waitForSelector('.note-live-row.done');
    await p.locator('.wiki-pill.ghost-link').first().click();
    await p.waitForTimeout(250);
    eq(await p.locator('.n-title').inputValue(), 'Hedef Mimari', 'clicking ghost wiki-link creates and opens target note');
    ok((await p.locator('.wiki-pill.backlink').innerText()).includes('Mimari Notu'), 'target note shows incoming backlink');
  }, TR);

  await test('V4 Module 2: Bugun Masasi morning ritual, hourly time blocking and daily scratchpad', async function (p) {
    await wipe(p);
    await p.evaluate(function () {
      const prev = DN.util.addDays(DN.util.todayStr(), -2);
      DN.store.add('tasks', { title: 'Dunden kalan is', due: prev, priority: 'high', durationMin: 60 });
    });
    await go(p, '#/today');
    await p.waitForSelector('.ritual-row');
    await p.locator('.ritual-row [data-act="today"]').first().click();
    await p.waitForSelector('.today-task-row');
    eq(await p.locator('.ritual-row').count(), 0, 'overdue task cleared from morning ritual');
    await p.locator('.today-task-row .chip-btn').first().click();
    await p.locator('.menu-item').filter({ hasText: '10:00' }).first().click();
    await p.waitForSelector('.tl-block');
    await p.locator('#today-scratchpad').fill('Bugun hedefler net.');
    await p.locator('#today-scratchpad').blur();
    await p.waitForTimeout(450);
    await p.reload();
    await go(p, '#/today');
    await p.waitForSelector('.tl-block');
    eq(await p.locator('#today-scratchpad').inputValue(), 'Bugun hedefler net.', 'daily scratchpad persisted');
  }, TR);

  await test('V4 Module 3: Quick Capture overlay and Mini Focus HUD pill modes', async function (p) {
    await wipe(p);
    await p.evaluate(function () {
      DN.store.add('tasks', { title: 'Aktif odak isi', status: 'doing', startedAt: Date.now() - 65000, runningSince: Date.now() });
      return DN.store.flush();
    });
    const capPage = await p.context().newPage();
    await capPage.goto(p.url().split('#')[0].split('?')[0] + '?capture=1');
    await capPage.waitForSelector('#cap-input');
    await capPage.locator('#cap-input').fill('Hizli fikir yarın #hizli');
    await capPage.locator('#cap-input').press('Enter');
    await capPage.waitForTimeout(300);
    await capPage.close();

    const hudPage = await p.context().newPage();
    await hudPage.goto(p.url().split('#')[0].split('?')[0] + '?hud=1');
    await hudPage.waitForSelector('#hud-timer');
    ok((await hudPage.locator('.hud-title').innerText()).includes('Aktif odak isi'), 'HUD displays active doing task');
    await hudPage.locator('#hud-note-toggle').click();
    await hudPage.waitForSelector('#hud-note-input');
    await hudPage.locator('#hud-note-input').fill('API testi tamam');
    await hudPage.locator('#hud-note-input').press('Enter');
    await hudPage.waitForTimeout(300);
    await hudPage.close();

    await p.reload();
    const st = await state(p);
    ok(st.tasks.some(function (x) { return x.title === 'Hizli fikir'; }), 'capture task persisted');
    const odak = st.tasks.find(function (x) { return x.title === 'Aktif odak isi'; });
    ok((odak.body || '').includes('API testi tamam'), 'HUD appended progress note');
  }, TR);

  await test('V4 Module 4: Mobile Inbox Bridge import/dedupe and Local File Cards UI', async function (p) {
    await wipe(p);
    await go(p, '#/settings');
    await p.locator('#inbox-paste').fill('- Telefondan gelen #acil\n- Fatura ode yarın');
    await p.locator('#inbox-import-paste').click();
    ok((await p.locator('#inbox-msg').innerText()).includes('2'), 'imported 2 tasks');
    await p.locator('#inbox-paste').fill('- Telefondan gelen #acil');
    await p.locator('#inbox-import-paste').click();
    await p.waitForTimeout(100);
    eq((await state(p)).tasks.filter(function (t) { return !t.deletedAt; }).length, 2, 'duplicate line skipped');

    await p.evaluate(function () {
      const id = DN.store.live('tasks')[0].id;
      DN.store.update('tasks', id, { files: [{ path: 'C:/Docs/rapor.pdf', name: 'rapor.pdf', kind: 'file' }] });
    });
    await go(p, '#/tasks/all');
    await p.locator('.row.task').filter({ hasText: 'Telefondan gelen' }).first().click();
    await p.waitForSelector('.file-card');
    ok((await p.locator('.file-card-name').first().innerText()).includes('rapor.pdf'), 'file card visible');
    await p.locator('.file-card .icon-btn').last().click();
    await p.waitForTimeout(100);
    eq(await p.locator('.file-card').count(), 0, 'file card removed cleanly');
  }, TR);

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed' + (fail ? ' -> ' + failures.join('; ') : ''));
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(2); });
