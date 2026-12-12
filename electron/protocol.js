'use strict';
// The UI is served from a private app:// origin instead of file://, so pages get no file-system reach
// (GrantFileProtocolExtraPrivileges fuse can stay off) and V8 can cache compiled scripts between launches.
const { app, protocol } = require('electron');
const path = require('path');
const fs = require('fs');

const appDir = path.join(__dirname, '..', 'out', 'renderer'); // built by `npm run build` (Vite)
const APP_ORIGIN = 'app://dashnote';
const APP_INDEX = APP_ORIGIN + '/index.html';
const isAppUrl = (u) => String(u).startsWith(APP_ORIGIN + '/');
const MIME = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const fileCache = new Map(); // packaged files never change, so each is read from the asar once

/** Must run before the app is ready. */
function registerScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, codeCache: true } }]);
}

function serveApp(req) {
  const deny = (status) => new Response(null, { status });
  let u;
  try { u = new URL(req.url); } catch (e) { return deny(400); }
  if (u.host !== 'dashnote') return deny(404);
  if (req.method !== 'GET') return deny(405);
  let rel;
  try { rel = decodeURIComponent(u.pathname); } catch (e) { return deny(400); }
  const file = path.resolve(appDir, '.' + rel);
  const inside = path.relative(appDir, file);
  const type = MIME[path.extname(file).toLowerCase()];
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || !type) return deny(404);
  let body = fileCache.get(file);
  if (!body) {
    try { body = fs.readFileSync(file); } catch (e) { return deny(404); }
    if (app.isPackaged) fileCache.set(file, body);
  }
  const headers = { 'content-type': type, 'x-content-type-options': 'nosniff' };
  // frame-ancestors is not settable from the meta CSP. The app never talks to the network, so the header
  // repeats connect-src data: as a second lock in case the meta tag is ever loosened.
  if (type.startsWith('text/html')) headers['content-security-policy'] = "frame-ancestors 'none'; connect-src data:";
  return new Response(body, { status: 200, headers });
}

/** Must run once the app is ready. */
function serve() { protocol.handle('app', serveApp); }

module.exports = { registerScheme, serve, APP_INDEX, isAppUrl };
