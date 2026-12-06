'use strict';
// Where the user's data lives. Portable (default): data\ next to the exe. Installed (an installer leaves
// installed.txt next to the exe), or run from a folder we cannot write to: %APPDATA%\DashNote+\data.
const fs = require('fs');
const path = require('path');

const MARKER = 'installed.txt';

function writable(dir) {
  const probe = path.join(dir, '.write-test');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
    return true;
  } catch (e) { return false; }
}

function resolveDataDir({ baseDir, appData, override }) {
  if (override) return override;
  const portable = path.join(baseDir, 'data');
  const profile = path.join(appData, 'DashNote+', 'data');
  if (fs.existsSync(path.join(baseDir, MARKER))) return profile;
  // Existing portable data is never silently swapped for an empty profile, even if the folder turned read-only.
  if (fs.existsSync(path.join(portable, 'dashnote.json')) || writable(portable)) return portable;
  return profile;
}

module.exports = { resolveDataDir, MARKER };
