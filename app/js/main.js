/* Renderer entry. Import order is load order: every module may use the ones above it at load time. */
import { DN } from './dn.js';
import './util.js';
import './recur.js';
import './markdown.js';
import './i18n.js';
import './adapter.js';
import './store.js';
import './graph.js';
import './ui.js';
import './rte.js';
import './view-tasks.js';
import './view-today.js';
import './view-notes.js';
import './view-stickies.js';
import './view-misc.js';
import './view-overlay.js';
import './palette.js';
import './remind.js';
import './app.js';

// Read-only handle for the test suites and DevTools. No module reads it.
Object.defineProperty(globalThis, 'DN', { value: DN, writable: false, configurable: false });
