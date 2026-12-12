/* Smoke test for the packaged, fuse-hardened exe. Playwright cannot attach (the inspect fuse is off), so this
 * spawns the exe with a throwaway data folder and waits for the renderer to persist its first state via IPC.
 * Run after `npm run pack`: node tests/smoke-exe.js */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EXE = path.join(__dirname, '..', 'dist', 'DashNote+-win32-x64', 'DashNote+.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const check = (cond, msg) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg); if (!cond) fail++; };

async function run(env, args, waitFor) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-exe-'));
  const child = spawn(EXE, args || [], { env: Object.assign({}, process.env, { DASHNOTE_DATA: dir, DASHNOTE_NO_UPDATE_CHECK: '1' }, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const file = path.join(dir, 'dashnote.json');
  const t0 = Date.now();
  let data = null;
  while (Date.now() - t0 < 20000 && !data && child.exitCode === null) {
    await sleep(200);
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* not yet */ }
    if (waitFor === 'output' && out) break;
  }
  const ms = Date.now() - t0;
  child.kill();
  await sleep(500);
  fs.rmSync(dir, { recursive: true, force: true });
  return { data, out, ms };
}

(async function () {
  if (!fs.existsSync(EXE)) { console.error('missing ' + EXE + ' (run npm run pack)'); process.exit(1); }
  console.log('Packaged exe smoke test');
  const a = await run({});
  check(a.data && Array.isArray(a.data.tasks) && a.data.settings, 'app boots from asar and saves through IPC (' + a.ms + ' ms)');
  const b = await run({ ELECTRON_RUN_AS_NODE: '1' }, ['-e', 'process.stdout.write("RUN_AS_NODE_ACTIVE")'], 'output');
  check(!/RUN_AS_NODE_ACTIVE/.test(b.out), 'ELECTRON_RUN_AS_NODE cannot run arbitrary code');
  const c = await run({ NODE_OPTIONS: '--require ./does-not-exist.js' });
  check(c.data && !/does-not-exist/.test(c.out), 'NODE_OPTIONS is ignored');
  // Change one letter inside a main-process comment (renderer comments are minified away): harmless to the code,
  // so only integrity validation can stop the app.
  const asar = path.join(path.dirname(EXE), 'resources', 'app.asar');
  const orig = fs.readFileSync(asar);
  const at = orig.indexOf('Entry point: wires storage');
  try {
    const bad = Buffer.from(orig);
    bad.write('m', at, 'latin1');
    fs.writeFileSync(asar, bad);
    const d = await run({});
    check(at > 0 && !d.data, 'tampered app.asar refuses to run');
  } finally { fs.writeFileSync(asar, orig); }
  console.log(fail ? fail + ' failed' : 'all passed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
