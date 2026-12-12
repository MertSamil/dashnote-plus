/* Shared module registry. Modules register their public API on it (DN.util, DN.store, DN.views.tasks, ...) and read
 * later-loaded modules through it lazily, which keeps the original load order without import cycles. It is a module
 * export, not a window global. */
export const DN = { views: {} };
