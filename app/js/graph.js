/* Connected workspace helpers: wiki-links and backlinks between notes and tasks. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util;
  const G = DN.graph = {};

  /** Extract unique [[Wiki Link]] titles from markdown or plain text. */
  G.extractWikiLinks = function (text) {
    const out = [], seen = new Set();
    const s = String(text || '');
    const re = /\[\[([^[\]\r\n]{1,120})\]\]/g;
    let m;
    while ((m = re.exec(s))) {
      const title = m[1].trim();
      if (!title) continue;
      const key = U.norm(title);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(title);
    }
    return out;
  };

  /** Find a live note matching `title` (case-insensitive trimmed). */
  G.findNoteByTitle = function (notes, title) {
    const key = U.norm(String(title || '').trim());
    if (!key) return null;
    return (notes || []).find(function (n) {
      return n && !n.deletedAt && U.norm((n.title || '').trim()) === key;
    }) || null;
  };

  /** Return incoming note wiki-links and live linked tasks for `noteId`. */
  G.backlinks = function (notes, tasks, noteId) {
    const allNotes = notes || [], allTasks = tasks || [];
    const target = allNotes.find(function (n) { return n && n.id === noteId && !n.deletedAt; });
    const targetKey = target && target.title ? U.norm(target.title.trim()) : '';
    const refNotes = [];
    if (targetKey) {
      allNotes.forEach(function (n) {
        if (!n || n.deletedAt || n.id === noteId) return;
        const links = G.extractWikiLinks(n.body || '');
        if (links.some(function (l) { return U.norm(l) === targetKey; })) refNotes.push(n);
      });
    }
    const linkedTasks = allTasks.filter(function (t) {
      return t && !t.deletedAt && t.sourceNoteId === noteId;
    });
    return { notes: refNotes, tasks: linkedTasks };
  };
})(typeof window !== 'undefined' ? window : globalThis);
