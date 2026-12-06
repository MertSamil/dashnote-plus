'use strict';
// Where the windows were: main window size/position/maximized/full screen and the popped-out stickies.
// Kept in its own file, apart from the user's data: it belongs to this screen setup, not to cloud backups or restores.
const fs = require('fs');
const path = require('path');

const FILE = 'window-state.json';
const isNum = (v) => Number.isFinite(v);

/** Saved bounds made safe for the current screens (`areas`: display work areas). */
function fitBounds(saved, areas, def) {
  const s = saved || {};
  const size = { width: isNum(s.width) ? Math.max(def.minWidth, s.width) : def.width, height: isNum(s.height) ? Math.max(def.minHeight, s.height) : def.height };
  if (!isNum(s.x) || !isNum(s.y)) return size;
  // The top strip is what the user drags the window by, so it has to be on a screen that still exists.
  const area = areas.find((a) => Math.min(s.x + size.width, a.x + a.width) - Math.max(s.x, a.x) >= 80 && s.y >= a.y - 8 && s.y <= a.y + a.height - 40);
  if (!area) return size; // that screen is gone: let the system centre it
  return { x: s.x, y: s.y, width: Math.min(size.width, area.width), height: Math.min(size.height, area.height) };
}

/** Scaled screens report a size a pixel or two off what was set; keeping the old value stops slow growth. */
function settle(read, last) {
  return last && ['x', 'y', 'width', 'height'].every((k) => Math.abs(read[k] - last[k]) <= 2) ? last : read;
}

function create(dir) {
  const file = path.join(dir, FILE);
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  let data = {};
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (isObj(d)) data = d; } catch (e) { /* first run or damaged: defaults */ }
  if (!isObj(data.stickies)) data.stickies = {};
  let timer = null;
  function flush() {
    clearTimeout(timer); timer = null;
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(data)); fs.renameSync(file + '.tmp', file); } catch (e) { /* not worth bothering the user */ }
  }
  const save = () => { clearTimeout(timer); timer = setTimeout(flush, 500); };
  return { data, save, flush };
}

module.exports = { create, fitBounds, settle, FILE };
