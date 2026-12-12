/* Connected workspace helpers: wiki-links, backlinks, inbox.md parser, daily capacity. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const U = DN.util;
  const G = DN.graph = {};

  function hashLine(s) {
    let h1 = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h1 ^= s.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    return (h1 >>> 0).toString(36) + '.' + s.length;
  }
  G.hashLine = hashLine;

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

  /** Parse actionable lines from mobile inbox.md or pasted quick capture text. */
  G.parseInboxLines = function (text) {
    const out = [], seen = new Set();
    String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(function (rawLine) {
      const trimmed = rawLine.trim();
      if (!trimmed) return;
      if (/^#{1,6}\s+/.test(trimmed)) return;
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) return;
      if (/^[-*+]\s+\[[xX]\]\s*/.test(trimmed)) return;
      const line = trimmed
        .replace(/^[-*+]\s+\[\s*\]\s+/, '')
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+[.)]\s+/, '')
        .trim();
      if (!line) return;
      const h = hashLine(U.norm(line));
      if (seen.has(h)) return;
      seen.add(h);
      out.push({ line: line, raw: rawLine, hash: h });
    });
    return out;
  };

  function toMin(hhmm, fallback) {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return fallback;
    return (+m[1]) * 60 + (+m[2]);
  }

  /** Calculate daily work capacity vs planned tasks and meetings in minutes. */
  G.capacity = function (tasks, events, workHours) {
    const wh = workHours || {};
    const fromM = toMin(wh.from, 9 * 60);
    const toM = toMin(wh.to, 18 * 60);
    const workMin = toM > fromM ? toM - fromM : 540;
    const meetingMin = (events || []).reduce(function (sum, ev) {
      if (!ev || ev.allDay) return sum;
      return sum + Math.max(0, Math.round(((ev.end || 0) - (ev.start || 0)) / 60000));
    }, 0);
    const plannedMin = (tasks || []).reduce(function (sum, t) {
      if (!t || t.deletedAt || t.status === 'done') return sum;
      return sum + (typeof t.durationMin === 'number' && t.durationMin > 0 ? t.durationMin : 30);
    }, 0);
    const freeMin = workMin - meetingMin - plannedMin;
    return {
      workMin: workMin,
      meetingMin: meetingMin,
      plannedMin: plannedMin,
      freeMin: freeMin,
      overloaded: freeMin < 0
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
