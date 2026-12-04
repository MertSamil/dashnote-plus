# ANALYSIS — how others solve it, and what DashNote+ takes from them

## Reference products

| Product | What it does well | What we take | What we skip |
|---|---|---|---|
| **Windows Sticky Notes** | Zero friction: open, type, done. Colour per note. Always-on-top feel. | One-keystroke capture (`Ctrl+Alt+N`), colour, pin, frameless always-on-top windows | Cloud account sync |
| **OneNote** | Free-form, hierarchical notebooks; everything searchable | Folders + notes tree, instant search across everything | Free-canvas layout (heavy, hard to export) |
| **Azure DevOps Boards** | Work-item model (PBI/Task), states, backlog + board | State model (To Do / Doing / Done), optional PBI/Task sync with the user's own PAT | Sprints, area paths, heavy process |
| **Linear** | Speed, keyboard-first, `Ctrl+K`, calm density, list + board | Command palette, quick-add with inline parsing, calm visual density, list/kanban toggle | Cycles, roadmaps |
| **Notion** | Markdown-ish docs linked to projects, templates | Markdown notes tied to projects, meeting-note template | Databases / blocks engine |

## Needs → solution

| Need | Solution |
|---|---|
| Project-based task tracking | Projects, tasks with status/priority/due/tags, List and Kanban views, drawer for details |
| Structured notes | Markdown editor + live preview, folders, project link, templates (meeting, tech doc, project) |
| Quick stickies | Colour board, pin, convert-to-task, Electron always-on-top windows |
| Never lose data | Local-first JSON, atomic write, hourly backups, soft delete (trash), one-click export/import |
| Move to work PC | Portable folder; data lives next to the exe in `data/`; copy folder or import JSON |
| Optional integrations | Off by default; ADO and ICS configured in Settings with the user's own key |

## UX principles applied

1. **Capture first.** Quick-add bar on top of tasks; `Ctrl+K` anywhere; global sticky shortcut.
2. **Airy and calm.** One accent colour, generous spacing, soft borders, no heavy chrome.
3. **Keyboard-first, mouse-friendly.** Palette, `Esc` closes, visible focus rings.
4. **Empty states teach.** Every empty view says what to do next.
5. **Reversible.** Delete goes to trash; restore any time.
6. **Honest saving.** A visible save indicator; errors are shown, never swallowed.
7. **Responsive.** Sidebar becomes a drawer on narrow screens; notes switch list/editor.
8. **Accessible.** Roles/labels, contrast in both themes, reduced-motion respected.

## Technology choice

Vanilla JS with classic scripts + a small Electron shell.

- Opens straight from `file://` (no server, no build) and also runs as a portable exe → works on locked-down PCs.
- No framework → nothing to break between versions, tiny footprint.
- Same code runs in browser (localStorage) and Electron (JSON file), so Playwright can test the real UI quickly.
