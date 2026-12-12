'use strict';
// Optional cloud backup (Google Drive appDataFolder / OneDrive app folder). Main process only:
// tokens and the user's OAuth client credentials never reach the renderer and are encrypted with DPAPI.
const { net, safeStorage, shell } = require('electron');
const http = require('http');
const nodeCrypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PROVIDERS = {
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/drive.appdata',
    extra: { access_type: 'offline', prompt: 'consent' },
    redirectHost: '127.0.0.1', needsSecret: true
  },
  microsoft: {
    auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'Files.ReadWrite.AppFolder offline_access',
    extra: {},
    redirectHost: 'localhost', needsSecret: false
  }
};
const LATEST = 'dashnote-latest.json';
const SNAP = /^dashnote-\d{4}-\d{2}-\d{2}\.json$/;
const KEEP_SNAPSHOTS = 7;
const TIMEOUT = 30000, MAX_BYTES = 64 * 1024 * 1024, LOGIN_TIMEOUT = 3 * 60 * 1000, AUTO_EVERY = 15 * 60 * 1000;

function create({ dataDir, getPayload, applyRestore }) {
  const file = path.join(dataDir, 'cloud.secret.json');
  let cfg = {};         // { provider, clientIdEnc, clientSecretEnc, refreshEnc, auto, lastBackup, lastError, lastHash }
  let access = null;    // { token, exp }
  let busy = false, timer = null, loginServer = null;

  const canEnc = () => { try { return safeStorage.isEncryptionAvailable(); } catch (e) { return false; } };
  const enc = (s) => safeStorage.encryptString(String(s)).toString('base64');
  const dec = (s) => { try { return safeStorage.decryptString(Buffer.from(String(s), 'base64')); } catch (e) { return ''; } };
  function load() { try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { cfg = {}; } }
  function save() {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(cfg));
      fs.renameSync(tmp, file);
    } catch (e) { /* non-fatal */ }
  }
  const connected = () => !!(cfg.provider && cfg.refreshEnc);
  function status() {
    return {
      encryption: canEnc(), provider: cfg.provider || '', hasClient: !!cfg.clientIdEnc, connected: connected(),
      auto: !!cfg.auto, lastBackup: cfg.lastBackup || 0, lastError: cfg.lastError || ''
    };
  }

  async function form(url, params) {
    const res = await net.fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(params).toString(), credentials: 'omit', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT)
    });
    let j = {}; try { j = await res.json(); } catch (e) { /* not json */ }
    if (!res.ok) throw new Error('cloud-token:' + (j.error || res.status));
    return j;
  }
  function clientParams(p) {
    const o = { client_id: dec(cfg.clientIdEnc) };
    if (PROVIDERS[p].needsSecret && cfg.clientSecretEnc) o.client_secret = dec(cfg.clientSecretEnc);
    return o;
  }
  async function accessToken() {
    if (access && access.exp > Date.now() + 60000) return access.token;
    if (!connected()) throw new Error('cloud-not-connected');
    const p = cfg.provider;
    const j = await form(PROVIDERS[p].token, Object.assign(clientParams(p), { grant_type: 'refresh_token', refresh_token: dec(cfg.refreshEnc), scope: PROVIDERS[p].scope }));
    if (j.refresh_token) { cfg.refreshEnc = enc(j.refresh_token); save(); }
    access = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    return access.token;
  }

  // ---- provider file operations (names are fixed by us; ids come from the provider) ----
  async function api(url, opts, wantJson) {
    const res = await net.fetch(url, Object.assign({ credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) }, opts, {
      headers: Object.assign({ authorization: 'Bearer ' + await accessToken() }, (opts && opts.headers) || {})
    }));
    if (res.status === 401) access = null;
    if (!res.ok && res.status !== 404) throw new Error('cloud-http:' + res.status);
    if (res.status === 404) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('response-too-large');
    return wantJson ? (buf.length ? JSON.parse(buf.toString('utf8')) : {}) : buf;
  }
  const G = 'https://www.googleapis.com/drive/v3/files', GU = 'https://www.googleapis.com/upload/drive/v3/files';
  const M = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
  const ops = {
    google: {
      async list() {
        const j = await api(G + '?spaces=appDataFolder&pageSize=100&fields=' + encodeURIComponent('files(id,name,size,modifiedTime)'), {}, true);
        return (j.files || []).map((f) => ({ id: f.id, name: f.name, size: +f.size || 0, modified: Date.parse(f.modifiedTime) || 0 }));
      },
      async put(name, buf, existing) {
        if (existing) return api(GU + '/' + encodeURIComponent(existing.id) + '?uploadType=media', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: buf }, true);
        const b = 'dn' + nodeCrypto.randomBytes(8).toString('hex');
        const body = Buffer.concat([
          Buffer.from('--' + b + '\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name, parents: ['appDataFolder'] }) + '\r\n--' + b + '\r\ncontent-type: application/json\r\n\r\n'),
          buf, Buffer.from('\r\n--' + b + '--')
        ]);
        return api(GU + '?uploadType=multipart', { method: 'POST', headers: { 'content-type': 'multipart/related; boundary=' + b }, body }, true);
      },
      get: (f) => api(G + '/' + encodeURIComponent(f.id) + '?alt=media', {}, false),
      del: (f) => api(G + '/' + encodeURIComponent(f.id), { method: 'DELETE' }, false)
    },
    microsoft: {
      async list() {
        const j = await api(M + '/children?$select=id,name,size,lastModifiedDateTime&$top=100', {}, true);
        return ((j && j.value) || []).map((f) => ({ id: f.id, name: f.name, size: f.size || 0, modified: Date.parse(f.lastModifiedDateTime) || 0 }));
      },
      put: (name, buf) => api(M + ':/' + encodeURIComponent(name) + ':/content', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: buf }, true),
      get: (f) => api('https://graph.microsoft.com/v1.0/me/drive/items/' + encodeURIComponent(f.id) + '/content', {}, false),
      del: (f) => api('https://graph.microsoft.com/v1.0/me/drive/items/' + encodeURIComponent(f.id), { method: 'DELETE' }, false)
    }
  };

  // ---- sign-in: authorization code + PKCE through a one-shot loopback listener ----
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function connect(provider) {
    const P = PROVIDERS[provider];
    if (!P) return Promise.reject(new Error('cloud-provider'));
    if (!canEnc()) return Promise.reject(new Error('cloud-no-encryption'));
    if (!cfg.clientIdEnc || cfg.provider !== provider) return Promise.reject(new Error('cloud-no-client'));
    if (loginServer) return Promise.reject(new Error('cloud-login-busy'));
    const verifier = b64u(nodeCrypto.randomBytes(48)), challenge = b64u(nodeCrypto.createHash('sha256').update(verifier).digest());
    const state = b64u(nodeCrypto.randomBytes(24));
    return new Promise((resolve, reject) => {
      let done = false, redirect = '';
      const finish = (err, val) => {
        if (done) return; done = true; clearTimeout(to);
        const s = loginServer; loginServer = null; if (s) s.close();
        err ? reject(err) : resolve(val);
      };
      const to = setTimeout(() => finish(new Error('cloud-login-timeout')), LOGIN_TIMEOUT);
      const srv = http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/') { res.writeHead(404).end(); return; }
        const reply = (ok) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end('<!doctype html><meta charset="utf-8"><title>DashNote+</title><body style="font-family:system-ui;padding:3rem">' + (ok ? 'Connected. You can close this tab and return to DashNote+.' : 'Sign-in failed. You can close this tab.') + '</body>'); };
        const code = u.searchParams.get('code');
        if (u.searchParams.get('state') !== state || !code) { reply(false); finish(new Error('cloud-login-denied:' + (u.searchParams.get('error') || 'state'))); return; }
        try {
          const j = await form(P.token, Object.assign(clientParams(provider), { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect }));
          if (!j.refresh_token) throw new Error('cloud-no-refresh-token');
          cfg.refreshEnc = enc(j.refresh_token); cfg.lastError = ''; access = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
          save(); reply(true); finish(null, status());
        } catch (e) { reply(false); finish(e); }
      });
      loginServer = srv;
      srv.on('error', (e) => finish(e));
      srv.listen(0, '127.0.0.1', () => {
        redirect = 'http://' + P.redirectHost + ':' + srv.address().port;
        const q = new URLSearchParams(Object.assign({
          client_id: dec(cfg.clientIdEnc), response_type: 'code', redirect_uri: redirect, scope: P.scope, state,
          code_challenge: challenge, code_challenge_method: 'S256'
        }, P.extra));
        shell.openExternal(P.auth + '?' + q.toString()).catch((e) => finish(e));
      });
    });
  }

  function setClient(provider, clientId, clientSecret) {
    if (!PROVIDERS[provider]) throw new Error('cloud-provider');
    if (!canEnc()) throw new Error('cloud-no-encryption');
    const id = String(clientId || '').trim();
    if (!/^[\w.\-~]{8,256}$/.test(id) && !/^[\w.\-~@]{8,256}$/.test(id)) throw new Error('cloud-bad-client');
    const sec = String(clientSecret || '').trim();
    if (PROVIDERS[provider].needsSecret && !sec) throw new Error('cloud-bad-client');
    cfg = { provider, clientIdEnc: enc(id), clientSecretEnc: sec ? enc(sec) : '', auto: false };
    access = null; save();
    return status();
  }
  function disconnect() { cfg = {}; access = null; try { fs.unlinkSync(file); } catch (e) { /* none */ } return status(); }

  // ---- backup / restore ----
  const today = () => new Date().toISOString().slice(0, 10);
  async function backupNow(force) {
    if (!connected()) throw new Error('cloud-not-connected');
    if (busy) return status();
    busy = true;
    try {
      const buf = Buffer.from(getPayload());
      const hash = nodeCrypto.createHash('sha256').update(buf).digest('hex');
      const o = ops[cfg.provider];
      const files = await o.list();
      const snap = 'dashnote-' + today() + '.json';
      const changed = force || hash !== cfg.lastHash || !files.some((f) => f.name === LATEST);
      if (changed) {
        await o.put(LATEST, buf, files.find((f) => f.name === LATEST));
        if (!files.some((f) => f.name === snap)) await o.put(snap, buf);
        const old = files.filter((f) => SNAP.test(f.name) && f.name !== snap).sort((a, b) => (a.name < b.name ? 1 : -1)).slice(KEEP_SNAPSHOTS - 1);
        for (const f of old) await o.del(f).catch(() => {});
        cfg.lastHash = hash; cfg.lastBackup = Date.now();
      }
      cfg.lastError = ''; save();
    } catch (e) { cfg.lastError = String(e.message || e).slice(0, 200); save(); throw e; }
    finally { busy = false; }
    return status();
  }
  async function list() {
    if (!connected()) throw new Error('cloud-not-connected');
    const files = await ops[cfg.provider].list();
    return files.filter((f) => f.name === LATEST || SNAP.test(f.name)).sort((a, b) => b.modified - a.modified).map((f) => ({ name: f.name, size: f.size, modified: f.modified }));
  }
  async function restore(name) {
    if (name !== LATEST && !SNAP.test(String(name))) throw new Error('invalid-request');
    if (!connected()) throw new Error('cloud-not-connected');
    const o = ops[cfg.provider];
    const f = (await o.list()).find((x) => x.name === name);
    if (!f) throw new Error('cloud-notfound');
    const obj = JSON.parse((await o.get(f)).toString('utf8'));
    applyRestore(obj); // validates, keeps local-only secrets, snapshots the current file first
    cfg.lastHash = ''; save();
    return true;
  }

  function setAuto(on) {
    if (on && !connected()) throw new Error('cloud-not-connected');
    cfg.auto = !!on; save(); schedule();
    return status();
  }
  async function pullInbox() {
    if (!connected()) throw new Error('cloud-not-connected');
    const o = ops[cfg.provider];
    const files = await o.list();
    const f = files.find((x) => String(x.name || '').toLowerCase() === 'inbox.md');
    if (!f) return { found: false, text: '' };
    if (f.size && f.size > 256 * 1024) throw new Error('inbox-too-large');
    const buf = await o.get(f);
    return { found: true, text: buf.slice(0, 256 * 1024).toString('utf8') };
  }
  function schedule() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!cfg.auto || !connected()) return;
    timer = setInterval(() => { backupNow(false).catch(() => {}); }, AUTO_EVERY);
    timer.unref();
    setTimeout(() => { backupNow(false).catch(() => {}); }, 20000).unref(); // shortly after launch
  }
  load(); schedule();
  return { status, setClient, connect, disconnect, backupNow, list, restore, setAuto, pullInbox, stop: () => { if (timer) clearInterval(timer); if (loginServer) loginServer.close(); } };
}

module.exports = { create };
