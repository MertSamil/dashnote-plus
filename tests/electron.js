/* Electron main-process security tests (runs the app from source). Run: node tests/electron.js */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.join(__dirname, '..');
const FAKE_PAT = 'test-pat-not-a-real-token-0000';
let pass = 0, fail = 0;
const failures = [];

function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'expected') + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }
function ok(v, msg) { if (!v) throw new Error(msg || 'assertion failed'); }
async function test(name, fn) {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push(name); console.log('  FAIL ' + name + '\n       ' + String(e && e.message).split('\n').slice(0, 4).join('\n       ')); }
}
async function launch(dataDir) {
  const app = await _electron.launch({ executablePath: electronPath, args: [ROOT], cwd: ROOT, env: Object.assign({}, process.env, { DASHNOTE_DATA: dataDir }) });
  // Stickies left open come back too, so the first window is not necessarily the main one.
  const isMain = function (w) { return w.url().startsWith('app://') && !w.url().includes('?sticky='); };
  await app.firstWindow();
  let page = app.windows().find(isMain);
  for (let i = 0; i < 100 && !page; i++) { await new Promise(function (r) { setTimeout(r, 100); }); page = app.windows().find(isMain); }
  page.errs = [];
  page.on('pageerror', function (e) { page.errs.push(e.message); });
  await page.waitForSelector('.sidebar', { timeout: 15000 });
  return { app, page };
}
// Calls a dashAPI method and returns either { value } or { error } (IPC errors are thrown in the renderer).
function call(page, method, arg) {
  return page.evaluate(function (a) {
    return window.dashAPI[a.m](a.x).then(function (v) { return { value: v === undefined ? null : v }; }, function (e) { return { error: String(e && e.message) }; });
  }, { m: method, x: arg });
}

(async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-electron-'));
  const file = path.join(dir, 'dashnote.json');
  let { app, page } = await launch(dir);
  console.log('Electron security tests (' + dir + ')');

  await test('PAT is stored encrypted on disk, never in plain text', async function () {
    await page.evaluate(function (pat) { DN.store.patchSettings('ado', { pat: pat }); return DN.store.flush(); }, FAKE_PAT);
    const raw = fs.readFileSync(file, 'utf8');
    ok(!raw.includes(FAKE_PAT), 'plain PAT found in dashnote.json');
    const d = JSON.parse(raw);
    eq(d.settings.ado.pat, '', 'pat field on disk');
    ok(typeof d.settings.ado.patEnc === 'string' && d.settings.ado.patEnc.length > 20, 'patEnc missing');
  });

  await test('save drops unknown keys and rejects malformed collections', async function () {
    const before = await page.evaluate(function () { return DN.store.state.tasks.length; });
    eq((await call(page, 'save', { __proto__: null, evil: { a: 1 } })).value, true, 'unknown key save');
    ok(/invalid-save/.test((await call(page, 'save', { tasks: 'not-an-array' })).error || ''), 'string collection accepted');
    ok(/invalid-save/.test((await call(page, 'save', [1, 2])).error || ''), 'array payload accepted');
    const loaded = (await call(page, 'load')).value;
    ok(!('evil' in loaded), 'unknown key persisted');
    eq(loaded.tasks.length, before, 'tasks changed');
  });

  await test('http bridge refuses non-https, file:, credentials in URL and unknown methods', async function () {
    const cases = [
      [{ url: 'http://example.com/' }, /https-required/],
      [{ url: 'file:///C:/Windows/win.ini' }, /https-required/],
      [{ url: 'ftp://example.com/' }, /https-required/],
      [{ url: 'https://user:pw@example.com/' }, /invalid-request/],
      [{ url: 'https://example.com/', method: 'DELETE' }, /invalid-request/],
      [{ url: 'https://example.com/', method: 'POST', body: { x: 1 } }, /invalid-request/],
      ['https://example.com/', /invalid-request/]
    ];
    for (const [req, re] of cases) {
      const r = await call(page, 'http', req);
      ok(r.error && re.test(r.error), JSON.stringify(req) + ' -> ' + JSON.stringify(r));
    }
  });

  await test('navigation away from the app and window.open are blocked', async function () {
    const url0 = page.url();
    await page.evaluate(function () { location.href = 'https://example.com/'; });
    await page.waitForTimeout(800);
    eq(page.url(), url0, 'page navigated away');
    const opened = await page.evaluate(function () { return window.open('https://example.com/') === null; });
    ok(opened, 'window.open returned a window');
    eq(app.windows().length, 1, 'extra window created');
  });

  await test('device permissions (geolocation) are denied', async function () {
    const code = await page.evaluate(function () {
      return new Promise(function (res) {
        navigator.geolocation.getCurrentPosition(function () { res('granted'); }, function (e) { res(e.code); }, { timeout: 3000 });
      });
    });
    eq(code, 1, 'geolocation result');
  });

  await test('sticky window sees only stickies/settings and cannot overwrite other data', async function () {
    const id = await page.evaluate(function () {
      DN.store.add('tasks', { title: 'keep me' });
      const s = DN.stickies.create(); return DN.store.flush().then(function () { return s.id; });
    });
    await page.evaluate(function (sid) { return window.dashAPI.openSticky(sid); }, id);
    let sw = null;
    for (let i = 0; i < 40 && !sw; i++) { await page.waitForTimeout(100); sw = app.windows().find(function (w) { return w !== page; }); }
    ok(sw, 'sticky window did not open');
    await sw.waitForSelector('.sticky-solo .sticky-text', { timeout: 10000 });
    const seen = await sw.evaluate(function () { return window.dashAPI.load(); });
    ok(!('tasks' in seen) && !('notes' in seen), 'sticky received other collections: ' + Object.keys(seen).join(','));
    ok(Array.isArray(seen.stickies), 'sticky did not receive stickies');
    await sw.evaluate(function () { return window.dashAPI.save({ tasks: [], notes: [] }); });
    ok(/forbidden|invalid/.test((await call(sw, 'http', { url: 'https://example.com/' })).error || ''), 'sticky may use http bridge');
    eq((await call(sw, 'notify', { id: 'abc', title: 'x' })).value, false, 'sticky may show notifications');
    eq((await call(sw, 'trayState', { labels: {} })).value, false, 'sticky may set the tray menu');
    await page.evaluate(function (sid) { return window.dashAPI.openSticky(sid); }, id); // second call focuses, no duplicate
    await page.waitForTimeout(500);
    eq(app.windows().length, 2, 'duplicate sticky window');
    await page.evaluate(function () { return DN.store.flush(); });
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    ok(d.tasks.some(function (t) { return t.title === 'keep me'; }), 'sticky save wiped tasks');
    await sw.close();
  });

  await test('cloud backup: client credentials stay encrypted, status never exposes secrets, bad input rejected', async function () {
    const FAKE_ID = 'fake-client-id-1234567890.apps.example', FAKE_SECRET = 'fake-client-secret-abcdef';
    const c = function (m, a) { return page.evaluate(function (x) { return window.dashAPI.cloud[x.m].apply(null, x.a).then(function (v) { return { value: v === undefined ? null : v }; }, function (e) { return { error: String(e && e.message) }; }); }, { m: m, a: a }); };
    const s = (await c('status', [])).value;
    ok(s && s.connected === false && s.hasClient === false && s.auto === false, 'default must be off: ' + JSON.stringify(s));
    ok(/cloud-/.test((await c('setClient', ['google', 'x', 'y'])).error || ''), 'short client id accepted');
    ok(/cloud-/.test((await c('setClient', ['evil', FAKE_ID, FAKE_SECRET])).error || ''), 'unknown provider accepted');
    ok(/invalid-request/.test((await c('restore', ['../../etc/passwd'])).error || ''), 'bad restore name accepted');
    ok(/cloud-/.test((await c('backupNow', [])).error || ''), 'backup without connection did not fail');
    if (s.encryption) {
      const r = await c('setClient', ['google', FAKE_ID, FAKE_SECRET]);
      ok(!r.error, 'setClient failed: ' + r.error);
      const s2 = (await c('status', [])).value;
      ok(s2.hasClient === true && !JSON.stringify(s2).includes(FAKE_ID) && !JSON.stringify(s2).includes(FAKE_SECRET), 'status leaks credentials');
      const raw = fs.readFileSync(path.join(dir, 'cloud.secret.json'), 'utf8');
      ok(!raw.includes(FAKE_ID) && !raw.includes(FAKE_SECRET), 'client credentials stored in plain text');
      ok(!fs.readFileSync(file, 'utf8').includes(FAKE_ID), 'client id leaked into dashnote.json');
      await c('disconnect', []);
      ok(!fs.existsSync(path.join(dir, 'cloud.secret.json')), 'secret file survived disconnect');
    }
  });

  await test('cloud backup: Settings section renders without errors', async function () {
    await page.evaluate(function () { location.hash = '#/settings'; });
    await page.waitForSelector('#cloud-body', { timeout: 5000 });
    ok(await page.locator('#cloud-id, #cloud-connect, #cloud-backup').count() > 0, 'cloud controls missing');
    ok(page.errs.length === 0, 'renderer errors: ' + page.errs.join('|'));
  });

  await test('UI is served from app:// and the handler cannot leave the app folder', async function () {
    ok(page.url().startsWith('app://dashnote/index.html'), 'url ' + page.url());
    const res = await page.evaluate(async function () {
      const probe = function (src) {
        return new Promise(function (r) { const s = document.createElement('script'); s.onload = function () { r('loaded'); }; s.onerror = function () { r('blocked'); }; s.src = src; document.head.appendChild(s); });
      };
      return {
        own: await probe('app://dashnote/js/markdown.js'), // pure module, safe to evaluate twice
        dotdot: await probe('app://dashnote/%2e%2e/electron/main.js'),
        slash: await probe('app://dashnote/..%5celectron%5cmain.js'), // decodes to ..\electron\main.js, a real file
        nul: await probe('app://dashnote/js/util.js%00.js'),
        host: await probe('app://other/js/util.js'),
        file: await probe('file:///C:/Windows/win.ini')
      };
    });
    eq(res.own, 'loaded', 'own script');
    eq(res.dotdot, 'blocked', 'encoded ..');
    eq(res.slash, 'blocked', 'backslash traversal');
    eq(res.nul, 'blocked', 'NUL in path');
    eq(res.host, 'blocked', 'foreign host');
    eq(res.file, 'blocked', 'file:// subresource');
  });

  await test('openSticky rejects malformed ids', async function () {
    await call(page, 'openSticky', '../../etc');
    await call(page, 'openSticky', { toString: 1 });
    await page.waitForTimeout(500);
    eq(app.windows().length, 1, 'window opened for bad id');
  });

  await test('notify refuses malformed requests', async function () {
    eq((await call(page, 'notify', { id: '../x', title: 'x' })).value, false, 'bad id');
    eq((await call(page, 'notify', 'x')).value, false, 'not an object');
    eq((await call(page, 'notify', { id: 'a'.repeat(65) })).value, false, 'long id');
  });

  await test('tray: malformed states refused; closing the window keeps the app running', async function () {
    eq((await call(page, 'trayState', 'x')).value, false, 'not an object');
    eq((await call(page, 'trayState', { labels: 'x' })).value, false, 'labels not an object');
    eq((await call(page, 'trayState', { labels: { open: 'Open' }, status: 's'.repeat(500), muted: 'yes' })).value, true, 'valid state');
    const w = await app.browserWindow(page);
    await w.evaluate(function (b) { b.close(); });
    await page.waitForTimeout(300);
    ok(await w.evaluate(function (b) { return !b.isDestroyed() && !b.isVisible(); }), 'window was not hidden to the tray');
    await w.evaluate(function (b) { b.show(); });
  });

  await test('PAT is decrypted back after restart; no renderer errors', async function () {
    eq(page.errs.length, 0, 'page errors: ' + page.errs.join(' | '));
    await app.close();
    ({ app, page } = await launch(dir));
    const pat = await page.evaluate(function () { return DN.store.state.settings.ado.pat; });
    eq(pat, FAKE_PAT, 'PAT after restart');
    ok(!fs.readFileSync(file, 'utf8').includes(FAKE_PAT), 'plain PAT on disk after restart');
  });

  const openPop = async function (sid) {
    await page.evaluate(function (x) { return window.dashAPI.openSticky(x); }, sid);
    let w = null;
    for (let i = 0; i < 60 && !w; i++) { await page.waitForTimeout(100); w = app.windows().find(function (x) { return x !== page && x.url().includes(sid); }); }
    ok(w, 'sticky window did not open');
    await w.waitForSelector('.sticky-solo .rte-body', { timeout: 10000 });
    return w;
  };
  const winState = function (w) { return app.browserWindow(w).then(function (h) { return h.evaluate(function (b) { return { top: b.isAlwaysOnTop(), min: b.isMinimized() }; }); }); };

  await test('own title bar: present, native buttons follow the theme, bad colours refused', async function () {
    await page.waitForSelector('.titlebar .tb-search');
    const bar = await page.evaluate(async function () {
      DN.store.setSettings({ skin: 'violet', theme: 'light' });
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--titlebar-bg').trim();
      return {
        bg: bg,
        good: await window.dashAPI.win('titlebar', { color: '#112233', symbolColor: '#ffffff' }),
        bad: await window.dashAPI.win('titlebar', { color: 'red', symbolColor: '#ffffff' }),
        height: document.querySelector('.titlebar').getBoundingClientRect().height
      };
    });
    eq(bar.bg, '#4b2377', 'violet title bar colour');
    eq(bar.good, true, 'valid colour');
    eq(bar.bad, false, 'invalid colour');
    ok(bar.height >= 30 && bar.height <= 48, 'title bar height ' + bar.height);
  });

  await test('popped-out sticky follows colour changes, even after typing in it; pin, minimize, close work', async function () {
    const sid = await page.evaluate(function () { const s = DN.stickies.create(); return DN.store.flush().then(function () { return s.id; }); });
    let w = await openPop(sid);
    await w.locator('.rte-body').click();
    await w.keyboard.type('typed in the popout');
    await w.waitForTimeout(700);
    await page.evaluate(function (x) { DN.store.update('stickies', x, { color: 'pink' }); return DN.store.flush(); }, sid);
    await w.waitForSelector('.sticky.c-pink', { timeout: 3000 });
    ok((await w.locator('.rte-body').innerText()).includes('typed in the popout'), 'text lost on colour change');
    await w.locator('[data-act="pin"]').click();
    await w.waitForTimeout(300);
    eq((await winState(w)).top, true, 'pin did not set always-on-top');
    await w.locator('[data-act="pin"]').click();
    await w.waitForTimeout(300);
    eq((await winState(w)).top, false, 'unpin');
    await w.locator('[data-act="min"]').click();
    await page.waitForTimeout(500);
    eq((await winState(w)).min, true, 'minimize');
    await w.locator('[data-act="close"]').click().catch(function () {});
    await page.waitForTimeout(700);
    ok(w.isClosed(), 'close did not close the window');
    ok(await page.evaluate(function (x) { const s = DN.store.get('stickies', x); return !!s && !s.deletedAt; }, sid), 'closing deleted the note');
  });

  await test('right-click menus work in a popped-out sticky, paste goes through the window', async function () {
    const sid = await page.evaluate(function () {
      const s = DN.store.add('stickies', { text: 'link', html: '<p><a href="https://example.com/">link</a></p>', hv: DN.rte.hash('link'), color: 'yellow' });
      return DN.store.flush().then(function () { return s.id; });
    });
    const w = await openPop(sid);
    // Stubbed so the test does not touch the real clipboard.
    await (await app.browserWindow(w)).evaluate(function (b) { b.pasted = 0; b.webContents.paste = function () { b.pasted++; }; });
    await w.locator('.rte-body a').click({ button: 'right' });
    await w.locator('.menu [data-act="paste"]').click();
    await w.waitForTimeout(300);
    eq(await (await app.browserWindow(w)).evaluate(function (b) { return b.pasted; }), 1, 'paste not forwarded');
    await w.locator('.sticky-foot').click({ button: 'right' });
    await w.locator('.menu [data-act="pin"]').click();
    await w.waitForTimeout(300);
    eq((await winState(w)).top, true, 'pin from the menu');
    await w.locator('.sticky-foot').click({ button: 'right' });
    await w.locator('.menu [data-act="close"]').click().catch(function () {});
    await page.waitForTimeout(700);
    ok(w.isClosed(), 'close from the menu');
  });

  await test('spell check is off until the user turns it on', async function () {
    const spell = function () {
      return app.evaluate(function (e) { const s = e.session.defaultSession; return { on: s.isSpellCheckerEnabled(), langs: s.getSpellCheckerLanguages().length }; });
    };
    const off = await spell();
    eq(off.on, false, 'enabled by default');
    eq(off.langs, 0, 'a dictionary would be downloaded');
    // Enabling is not exercised here: it fetches dictionaries from the network.
  });

  await test('locking the screen stops the timer when "only while the app is open" is on', async function () {
    const id = await page.evaluate(function () {
      DN.store.patchSettings('time', { appOnly: true });
      return DN.store.add('tasks', { title: 'Locked', status: 'doing', priority: 'normal', tags: [] }).id;
    });
    const read = function () {
      return page.evaluate(function (i) {
        const t = DN.store.get('tasks', i), now = Date.now();
        return DN.store.spent(t, now + 3600000) - DN.store.spent(t, now); // what the next hour would add
      }, id);
    };
    const power = function (name) { return app.evaluate(function (e, n) { e.powerMonitor.emit(n); }, name); };
    ok(await read() === 3600000, 'counting');
    await power('lock-screen');
    await page.waitForTimeout(200);
    ok(await read() === 0, 'locked');
    await power('unlock-screen');
    await page.waitForTimeout(200);
    ok(await read() === 3600000, 'counting again');
    await page.evaluate(function (i) { DN.store.purge('tasks', i); DN.store.patchSettings('time', { appOnly: false }); }, id);
  });

  await test('reopens on the Kanban view it was left on', async function () {
    await page.evaluate(function () { location.hash = '#/tasks/all'; });
    await page.locator('[data-view="kanban"]').click();
    await page.waitForSelector('.kanban');
    await page.evaluate(function () { return DN.store.flush(); });
    await app.close();
    ({ app, page } = await launch(dir));
    await page.waitForSelector('.kanban', { timeout: 5000 });
    ok(page.errs.length === 0, 'renderer errors: ' + page.errs.join('|'));
  });

  // ---- what is remembered between starts
  const restart = async function () {
    await page.evaluate(function () { return DN.store.flush(); });
    await app.close();
    ({ app, page } = await launch(dir));
    await page.waitForTimeout(800); // the window is maximized when it is first shown
  };
  const mainState = async function () {
    const w = await app.browserWindow(page);
    return w.evaluate(function (b) { return { max: b.isMaximized(), full: b.isFullScreen(), bounds: b.getNormalBounds(), zoom: b.webContents.getZoomLevel() }; });
  };
  const onMain = async function (fn) { await (await app.browserWindow(page)).evaluate(fn); await page.waitForTimeout(800); };

  await test('main window comes back with the same size and position', async function () {
    await onMain(function (b) { b.unmaximize(); b.setBounds({ x: 60, y: 50, width: 900, height: 640 }); });
    const before = (await mainState()).bounds;
    await restart();
    const after = await mainState();
    eq(after.max, false, 'maximized');
    ['x', 'y', 'width', 'height'].forEach(function (k) { ok(Math.abs(after.bounds[k] - before[k]) <= 2, k + ': ' + after.bounds[k] + ' vs ' + before[k]); });
  });

  await test('main window comes back maximized or full screen', async function () {
    await onMain(function (b) { b.maximize(); });
    await restart();
    eq((await mainState()).max, true, 'maximized');
    await onMain(function (b) { b.setFullScreen(true); });
    await restart();
    await page.waitForTimeout(500);
    eq((await mainState()).full, true, 'full screen');
    await onMain(function (b) { b.setFullScreen(false); });
    await onMain(function (b) { b.unmaximize(); });
  });

  await test('popped-out stickies come back where they were, closed ones do not', async function () {
    const ids = await page.evaluate(function () { return ['left open', 'closed'].map(function (text) { return DN.store.add('stickies', { text: text, color: 'yellow', popped: true }).id; }); });
    await page.evaluate(function () { return DN.store.flush(); });
    const wins = [];
    for (const id of ids) wins.push((await openPop(id)));
    await (await app.browserWindow(wins[0])).evaluate(function (b) { b.setBounds({ x: 120, y: 130, width: 320, height: 340 }); });
    await page.waitForTimeout(800);
    await wins[1].evaluate(function () { window.dashAPI.closeSelf(); }).catch(function () {});
    await page.waitForTimeout(500);
    await restart();
    await page.waitForTimeout(1500);
    const popped = app.windows().filter(function (w) { return ids.some(function (i) { return w.url().includes('?sticky=' + i); }); });
    eq(popped.length, 1, 'sticky windows');
    ok(popped[0].url().includes(ids[0]), 'wrong sticky');
    const b = await (await app.browserWindow(popped[0])).evaluate(function (w) { return w.getBounds(); });
    ok(Math.abs(b.x - 120) <= 2 && Math.abs(b.width - 320) <= 2, 'bounds ' + JSON.stringify(b));
    await popped[0].evaluate(function () { window.dashAPI.closeSelf(); }).catch(function () {});
    await page.waitForTimeout(500);
    await page.evaluate(function (all) { all.forEach(function (i) { DN.store.purge('stickies', i); }); }, ids);
  });

  await test('page, sort order, open note, report range and zoom survive a restart', async function () {
    const noteId = await page.evaluate(function () {
      const first = DN.store.add('notes', { title: 'Older', body: '' });
      DN.store.add('notes', { title: 'Newer', body: '' });
      return first.id;
    });
    await page.evaluate(function () { DN.store.patchSettings('tasksView', 'list'); location.hash = '#/tasks/all'; DN.app.render(); });
    await page.locator('select[aria-label]').filter({ has: page.locator('option[value="due"]') }).selectOption('due');
    await page.evaluate(function () { location.hash = '#/notes'; });
    await page.locator('.nlist').getByText('Older').click();
    await page.waitForTimeout(300);
    await page.evaluate(function () { location.hash = '#/reports'; });
    await page.waitForTimeout(300);
    await page.locator('select').filter({ has: page.locator('option[value="lastweek"]') }).selectOption('month');
    await onMain(function (b) { b.webContents.setZoomLevel(1); });
    await restart();
    await page.waitForTimeout(500);
    eq(await page.evaluate(function () { return location.hash; }), '#/reports', 'route');
    eq(await page.locator('select').filter({ has: page.locator('option[value="lastweek"]') }).inputValue(), 'month', 'report range');
    eq(await page.evaluate(function () { return DN.util.ui('tasks').sort; }), 'due', 'sort stored');
    await page.evaluate(function () { location.hash = '#/tasks/all'; });
    await page.waitForSelector('option[value="due"]', { state: 'attached' });
    eq(await page.locator('select').filter({ has: page.locator('option[value="due"]') }).inputValue(), 'due', 'sort shown');
    await page.evaluate(function () { location.hash = '#/notes'; });
    await page.waitForTimeout(300);
    eq(await page.evaluate(function () { return DN.util.ui('notes').sel; }), noteId, 'open note');
    ok(await page.locator('.notes-layout.has-sel').count() === 1, 'note editor not open');
    eq((await mainState()).zoom, 1, 'zoom');
    await onMain(function (b) { b.webContents.setZoomLevel(0); });
    ok(page.errs.length === 0, 'renderer errors: ' + page.errs.join('|'));
  });

  await test('V4 security: dn:openPath rejects unattached paths and capture/hud stay isolated', async function () {
    await page.evaluate(function (pat) { DN.store.patchSettings('ado', { pat: pat }); return DN.store.flush(); }, FAKE_PAT);
    const badPath = await call(page, 'openPath', { path: 'C:\\Windows\\System32\\cmd.exe' });
    ok(badPath.error && /path-not-attached/.test(badPath.error), 'unattached path rejected: ' + JSON.stringify(badPath));
    const badUrl = await call(page, 'openPath', { path: 'https://evil.example' });
    ok(badUrl.error && /path-not-attached/.test(badUrl.error), 'url path rejected: ' + JSON.stringify(badUrl));

    await call(page, 'openCapture');
    let capWin = null;
    for (let i = 0; i < 40 && !capWin; i++) { await page.waitForTimeout(100); capWin = app.windows().find(function (w) { return w.url().includes('?capture=1'); }); }
    ok(capWin, 'capture window opened');
    await capWin.waitForSelector('#cap-input', { timeout: 10000 });
    const capSeen = await call(capWin, 'load');
    eq(capSeen.value.settings.ado.pat, '', 'capture window received ADO PAT');
    ok(/forbidden|invalid/.test((await call(capWin, 'http', { url: 'https://example.com/' })).error || ''), 'capture cannot call http');
    ok(/forbidden/.test((await call(capWin, 'pickFiles', {})).error || ''), 'capture cannot call pickFiles');
    await capWin.close().catch(function () {});

    await call(page, 'openHud');
    let hudWin = null;
    for (let i = 0; i < 40 && !hudWin; i++) { await page.waitForTimeout(100); hudWin = app.windows().find(function (w) { return w.url().includes('?hud=1'); }); }
    ok(hudWin, 'hud window opened');
    await hudWin.waitForSelector('.hud-shell', { timeout: 10000 });
    const hudSeen = await call(hudWin, 'load');
    eq(hudSeen.value.settings.ado.pat, '', 'hud window received ADO PAT');
    ok(!('notes' in hudSeen.value), 'hud window received notes');
    ok(/forbidden/.test((await call(hudWin, 'openPath', { path: 'C:\\x' })).error || ''), 'hud cannot call openPath');
    await hudWin.close().catch(function () {});
  });

  await test('open-file grants: only paths picked in the native dialog open, a planted path does not', async function () {
    const real = path.join(dir, 'report.txt'), planted = path.join(dir, 'planted.txt');
    fs.writeFileSync(real, 'x'); fs.writeFileSync(planted, 'x');
    // Stub the native dialog and the shell so nothing really opens on the test machine.
    await app.evaluate(function (el, picked) {
      el.dialog.showOpenDialog = async function () { return { canceled: false, filePaths: [picked] }; };
      global.__opened = [];
      el.shell.openPath = async function (p) { global.__opened.push(p); return ''; };
    }, real);
    // A compromised renderer writes a path straight into its own data: attached, but never picked.
    const tid = await page.evaluate(function (f) {
      const t = DN.store.add('tasks', { title: 'grants test', files: [{ path: f.planted, name: 'planted.txt', kind: 'file' }] });
      return DN.store.flush().then(function () { return t.id; });
    }, { planted: planted });
    ok(/path-not-attached/.test((await call(page, 'openPath', { path: planted })).error || ''), 'planted path opened');
    ok(/path-not-attached/.test((await call(page, 'openPath', { path: planted, reveal: true })).error || ''), 'planted path revealed');

    // Picked but not attached yet: still refused.
    const picked = (await call(page, 'pickFiles', {})).value;
    eq(picked.files[0].path, real, 'picked path');
    ok(/path-not-attached/.test((await call(page, 'openPath', { path: real })).error || ''), 'unattached pick opened');

    // Picked and attached: opens.
    await page.evaluate(function (a) { DN.store.update('tasks', a.id, { files: [{ path: a.real, name: 'report.txt', kind: 'file' }] }); return DN.store.flush(); }, { id: tid, real: real });
    eq((await call(page, 'openPath', { path: real })).value, true, 'picked + attached path');
    eq(JSON.stringify(await app.evaluate(function () { return global.__opened; })), JSON.stringify([real]), 'shell.openPath calls');

    const g = JSON.parse(fs.readFileSync(path.join(dir, 'grants.json'), 'utf8'));
    ok(g.files.includes(real) && !g.files.includes(planted), 'grants.json content');
  });

  await test('inbox file: only the file picked in the dialog is read or rewritten', async function () {
    const picked = path.join(dir, 'inbox.md'), other = path.join(dir, 'secret.md');
    fs.writeFileSync(picked, '- Alpha\n'); fs.writeFileSync(other, '- keep me\n');
    await page.evaluate(function (p) { DN.store.patchSettings('inbox', { localPath: p }); return DN.store.flush(); }, other);
    eq((await call(page, 'syncInboxFile')).value.reason, 'no-path', 'unpicked inbox read');
    eq((await call(page, 'markInboxFileDone', ['- keep me'])).value, false, 'unpicked inbox written');
    eq(fs.readFileSync(other, 'utf8'), '- keep me\n', 'unpicked file changed');

    await app.evaluate(function (el, p) { el.dialog.showOpenDialog = async function () { return { canceled: false, filePaths: [p] }; }; }, picked);
    eq((await call(page, 'pickInboxFile')).value, picked, 'pickInboxFile');
    await page.evaluate(function (p) { DN.store.patchSettings('inbox', { localPath: p }); return DN.store.flush(); }, picked);
    const r = (await call(page, 'syncInboxFile')).value;
    ok(r.ok && r.text === '- Alpha\n', 'picked inbox read: ' + JSON.stringify(r));
  });

  await test('CSP: the desktop renderer cannot reach the network directly, in-page data still loads', async function () {
    const r = await page.evaluate(async function () {
      const out = {};
      try { await fetch('https://example.com/'); out.https = 'allowed'; } catch (e) { out.https = 'blocked'; }
      try { await fetch('http://127.0.0.1:9/'); out.local = 'allowed'; } catch (e) { out.local = 'blocked'; }
      try { out.data = await (await fetch('data:text/plain,ok')).text(); } catch (e) { out.data = 'blocked'; }
      return out;
    });
    eq(r.https, 'blocked', 'https fetch');
    eq(r.local, 'blocked', 'localhost fetch');
    eq(r.data, 'ok', 'data: fetch');
  });

  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\n' + pass + ' passed, ' + fail + ' failed' + (fail ? ': ' + failures.join('; ') : ''));
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error('FATAL', e); process.exit(1); });
