# v3 overhaul (spec)

Principles: offline-first, no new runtime deps that need a bundler, no data loss on migration (old notes keep working), every phase ships green (lint, unit, e2e, electron, exe).

## Phases (each = branch -> tests -> merge)
| # | Scope | Items |
|---|---|---|
| A | Sticky + startup fixes | 4 color sync, 5 pin(always-on-top)/minimize/close, 8 restore last view, 11 drawer closes on outside click, 12 new-task via drawer |
| B | Rich text engine (shared) | 1, 6, 10: one `DN.rte` WYSIWYG module (contenteditable) used by Notes, Task details, Sticky. Word shortcuts, toolbar, tables, images (paste/drop, downscaled, stored as files), checklists. Storage: sanitized HTML (`bodyHtml`) + derived Markdown for export. Old `body` markdown migrates on first open. |
| C | Sticky <-> Note | 7 convert sticky to note and note to sticky, "send to sticky" from note/task, duplicate |
| D | Window chrome + icon | 2 app icon (ico/png set, tray-quality), 3 custom title bar (min/max/close, snap layouts via titleBarOverlay, themed, drag region, double-click maximize) |
| E | Themes | 9 theme system rebuild: calm single-hue backgrounds (no mixed-colour gradients), new skins (Notepad paper, OneNote violet, Graphite, Sepia, High contrast), applied to every surface incl. editor, sticky, menus |
| F | Time tracking + reports | 13 start/end per task (manual or auto: start = first move to Doing, end = Done), timer, reports (week/month/range; by project/tag/status; completed vs created; time spent; burndown; CSV/PDF export) |
| G | Installer + polish | 14 NSIS-style installer (per-user, no admin) + portable zip, auto data dir in %APPDATA%, 15 extras: undo/redo everywhere, global search over rich text, trash, autosave indicator, spellcheck, print |

## Rich text storage
- `note.bodyHtml` sanitized by allow-list (p,h1-3,b,i,u,s,ul,ol,li,input[checkbox],table,img,a,blockquote,pre,code,hr,span[style color/background]).
- Images (decision: base64 inside the note, performance-hardened): downscale on paste/drop (<=1600px, WebP/JPEG q~0.82, PNG kept only when small/transparent), hard size cap per image, dedupe identical images by hash, `loading=lazy decoding=async` on render, and base64 is excluded from the search index, list previews and markdown-derived text.
- `note.body` (markdown) regenerated from HTML on save for export/search; import of .md still supported.
