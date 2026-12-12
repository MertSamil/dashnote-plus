/* Tasks view: shared helpers, constants and the per-session view state. */
import { DN } from '../dn.js';

export const U = DN.util, h = U.h, UI = DN.ui;
export const S = function () { return DN.store; };
export const L = function () { return DN.t.apply(null, arguments); };

export const PRIO_RANK = { urgent: 3, high: 2, normal: 1, low: 0 };
export const PRIOS = ['low', 'normal', 'high', 'urgent'];
export const STATUSES = ['todo', 'doing', 'done'];

export const SORTS = ['manual', 'due', 'priority', 'created'];
export const V = { q: '', sort: SORTS.indexOf(U.ui('tasks').sort) >= 0 ? U.ui('tasks').sort : 'manual', doneOpen: false, composing: null };
export const api = DN.tasks = {};
