'use strict';
// Update check: once shortly after start and then once a day, the packaged app asks GitHub for the latest release.
// When it is newer it offers to download it (installer for installed copies, zip for portable ones) in the browser.
// Nothing is downloaded or run by the app itself: unsigned code is never executed silently, and portable data stays put.
// Only a GET to api.github.com is sent; no ids, no telemetry. DASHNOTE_NO_UPDATE_CHECK=1 turns it off.
const fs = require('fs');

const DAY = 24 * 60 * 60 * 1000;

/** "v3.1.0" / "3.1.0-beta.1" -> [3, 1, 0] plus pre-release flag; null when it is not a version. */
function parseVersion(v) {
  const s = String(v || '').trim().replace(/^v/, '');
  const dash = s.indexOf('-');
  const core = (dash < 0 ? s : s.slice(0, dash)).split('.');
  if (core.length !== 3 || !core.every((n) => /^\d{1,9}$/.test(n))) return null;
  if (dash >= 0 && dash === s.length - 1) return null;
  return { nums: core.map(Number), pre: dash >= 0 };
}

/** True when `latest` is a stable version above `current`. Pre-releases are never offered. */
function isNewer(latest, current) {
  const a = parseVersion(latest), b = parseVersion(current);
  if (!a || !b || a.pre) return false;
  for (let i = 0; i < 3; i++) if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
  return b.pre; // 3.0.0 is newer than 3.0.0-beta.2
}

/** The download for this copy, only from github.com over https; falls back to the release page. */
function pickDownload(release, installed) {
  const safe = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'github.com' ? x.href : null; } catch (e) { return null; } };
  const want = installed ? /-setup\.exe$/i : /-portable\.zip$/i;
  const asset = (Array.isArray(release.assets) ? release.assets : []).find((a) => a && want.test(String(a.name)));
  return (asset && safe(asset.browser_download_url)) || safe(release.html_url);
}

/**
 * @param {{ repo: string, version: string, installed: boolean, stateFile: string, locale: string,
 *   fetch: typeof fetch, prompt: (o: { title: string, message: string, buttons: string[] }) => Promise<number>,
 *   open: (url: string) => unknown }} o
 */
function createUpdater(o) {
  const tr = /^tr/i.test(o.locale || '');
  let timer = null, busy = false;

  function readSkipped() { try { return JSON.parse(fs.readFileSync(o.stateFile, 'utf8')).skipped || ''; } catch (e) { return ''; } }
  function writeSkipped(v) { try { fs.writeFileSync(o.stateFile, JSON.stringify({ skipped: v })); } catch (e) { /* best effort */ } }

  async function check() {
    if (busy) return 'busy';
    busy = true;
    try {
      const res = await o.fetch('https://api.github.com/repos/' + o.repo + '/releases/latest', {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DashNote+/' + o.version }
      });
      if (!res.ok) return 'unavailable';
      const rel = await res.json();
      const latest = String(rel && rel.tag_name || '').replace(/^v/, '');
      if (!isNewer(latest, o.version) || readSkipped() === latest) return 'current';
      const url = pickDownload(rel, o.installed);
      if (!url) return 'unavailable';
      const choice = await o.prompt({
        title: 'DashNote+',
        message: tr ? 'DashNote+ ' + latest + ' hazır. Şu an ' + o.version + ' kullanıyorsunuz.' : 'DashNote+ ' + latest + ' is available. You have ' + o.version + '.',
        buttons: tr ? ['İndir', 'Sonra', 'Bu sürümü atla'] : ['Download', 'Later', 'Skip this version']
      });
      if (choice === 0) o.open(url);
      else if (choice === 2) writeSkipped(latest);
      return 'offered';
    } catch (e) {
      return 'offline';
    } finally { busy = false; }
  }

  return {
    check,
    start(delay) {
      if (timer) return;
      timer = setTimeout(function tick() { check(); timer = setTimeout(tick, DAY); timer.unref && timer.unref(); }, delay);
      timer.unref && timer.unref();
    },
    stop() { clearTimeout(timer); timer = null; }
  };
}

module.exports = { createUpdater, isNewer, parseVersion, pickDownload };
