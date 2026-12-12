'use strict';
// Tray icon (open, quick add, Quick Capture, new sticky, one-hour mute, today's status, quit) and starting with Windows.
// The main window sends the labels (in the app's language) and the status line; the menu is rebuilt from them here.
// Windows menus have no bold item, so "Open" is simply first.
const { app, Menu, Tray } = require('electron');

const TRAY_KEYS = ['open', 'quick', 'sticky', 'mute', 'quit', 'capture'];

/** @param {{ icon: string, wins: ReturnType<import('./windows').createWindows> }} o */
function createTray({ icon, wins }) {
  let tray = null, autostartOn;
  let data = { labels: {}, status: '', muted: false };

  function buildMenu() {
    if (!tray) return;
    const l = data.labels;
    tray.setToolTip(data.status ? 'DashNote+\n' + data.status : 'DashNote+');
    if (!l.open) { tray.setContextMenu(null); return; }
    const items = [
      { label: l.open, click: () => wins.showMain() },
      { label: l.quick, click: () => { wins.showMain(); wins.sendMain('dn:trayAction', 'quick'); } },
      l.capture ? { label: l.capture, click: () => wins.openCapture() } : null,
      { label: l.sticky, accelerator: 'Control+Alt+N', registerAccelerator: false, click: () => { wins.showMain(); wins.sendMain('dn:newSticky'); } },
      { type: 'separator' },
      { label: l.mute, type: 'checkbox', checked: data.muted, click: () => wins.sendMain('dn:trayAction', 'mute') }
    ].filter(Boolean);
    if (data.status) items.push({ label: data.status, enabled: false });
    items.push({ type: 'separator' }, { label: l.quit, click: () => app.quit() });
    tray.setContextMenu(Menu.buildFromTemplate(items));
  }

  /** Settings › Reminders › "In the background": the tray icon (closing the window then only hides it) and starting with Windows. */
  function apply(remind) {
    const r = remind || {};
    if (r.tray !== false && !tray) {
      tray = new Tray(icon);
      tray.on('click', () => wins.showMain());
      buildMenu();
    } else if (r.tray === false && tray) {
      tray.destroy();
      tray = null;
      const main = wins.main;
      if (main && !main.isVisible()) wins.showMain(); // without the icon a hidden window could not be reached
    }
    const on = r.autostart === true;
    if (on === autostartOn) return;
    autostartOn = on;
    // Windows starts it hidden in the tray; run from source, Electron needs the app folder first.
    const opts = { path: process.execPath, args: app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'] };
    try { if (app.getLoginItemSettings(opts).openAtLogin !== on) app.setLoginItemSettings(Object.assign({ openAtLogin: on }, opts)); } catch (err) { /* left as it was */ }
  }

  return {
    KEYS: TRAY_KEYS,
    get active() { return !!tray; },
    /** Labels and status as already validated by the IPC layer. */
    setState(next) { data = next; buildMenu(); },
    apply,
    destroy() { if (tray) { tray.destroy(); tray = null; } }
  };
}

module.exports = { createTray };
