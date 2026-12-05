/* Minimal, XSS-safe Markdown renderer. Input is escaped first; only whitelisted tags are produced. */
(function (root) {
  const DN = root.DN = root.DN || {};

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* eslint-disable no-control-regex -- NUL is deliberately used as a private placeholder delimiter in inline() */
  function inline(raw) {
    let s = esc(raw).replace(/\u0000/g, ''); // NUL is reserved for the code-span placeholders below
    const codes = [];
    s = s.replace(/`([^`]+)`/g, function (m, c) { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    // Text/URL classes exclude the opening delimiters, so each char is scanned from at most one start: linear time.
    s = s.replace(/\[([^[\]]+)\]\((https?:\/\/[^\s()[\]]+|mailto:[^\s()[\]]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,;:!?])/g, function (m, sp, u) {
      // Drop unbalanced trailing ')' (prose around a URL). Count once: re-counting per char was quadratic.
      let extra = (u.match(/\)/g) || []).length - (u.match(/\(/g) || []).length, cut = u.length;
      while (extra > 0 && u[cut - 1] === ')') { cut--; extra--; }
      const tail = u.slice(cut); u = u.slice(0, cut);
      return sp + '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>' + tail;
    });
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^_\w])_([^_\s][^_]*?)_(?![_\w])/g, '$1<em>$2</em>');
    s = s.replace(/~~(.+?)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) { return '<code>' + codes[+i] + '</code>'; });
    return s;
  }
  /* eslint-enable no-control-regex */

  function splitRow(line) {
    let l = line.trim();
    if (l[0] === '|') l = l.slice(1);
    if (l[l.length - 1] === '|') l = l.slice(0, -1);
    return l.split('|').map(function (c) { return c.trim(); });
  }

  const MAX_QUOTE_DEPTH = 16; // deeper '>' nesting renders as text instead of recursing (stack exhaustion)

  /** @param {string} src  @param {{lineOffset?:number, noCheck?:boolean, depth?:number}} [opts] */
  function render(src, opts) {
    const lineOffset = (opts && opts.lineOffset) || 0;
    const checkable = !(opts && opts.noCheck);
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    const isBlockStart = function (l) {
      // eslint-disable-next-line security/detect-unsafe-regex -- each repeated group starts with a fixed delimiter, so matching is linear (ReDoS unit test)
      return /^(#{1,6})\s+/.test(l) || /^```/.test(l) || /^>\s?/.test(l) || /^\s*([-*+]|\d+\.)\s+/.test(l) || /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l);
    };
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*$/.test(l)) { i++; continue; }

      if (/^```/.test(l)) {
        const buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push('<pre><code>' + esc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      let m = l.match(/^(#{1,6})\s+(.*)$/);
      if (m) { out.push('<h' + m[1].length + '>' + inline(m[2]) + '</h' + m[1].length + '>'); i++; continue; }
      // eslint-disable-next-line security/detect-unsafe-regex -- each repeated group starts with a fixed delimiter, so matching is linear (ReDoS unit test)
      if (/^ {0,3}([-*_])( *\1){2,} *$/.test(l)) { out.push('<hr>'); i++; continue; }

      if (/^>\s?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
        const depth = (opts && opts.depth) || 0;
        out.push('<blockquote>' + (depth < MAX_QUOTE_DEPTH ? render(buf.join('\n'), { noCheck: true, depth: depth + 1 }) : '<p>' + inline(buf.join(' ')) + '</p>') + '</blockquote>');
        continue;
      }

      // eslint-disable-next-line security/detect-unsafe-regex -- each repeated group starts with a fixed delimiter, so matching is linear (ReDoS unit test)
      if (l.indexOf('|') >= 0 && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        const head = splitRow(l); i += 2;
        const rows = [];
        while (i < lines.length && lines[i].indexOf('|') >= 0 && !/^\s*$/.test(lines[i])) { rows.push(splitRow(lines[i])); i++; }
        out.push('<table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>');
        continue;
      }

      if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
        const ordered = /^\s*\d+\./.test(l);
        const items = [];
        while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          const mm = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
          const indent = Math.min(3, Math.floor(mm[1].replace(/\t/g, '  ').length / 2));
          let text = mm[3], task = null;
          const tm = text.match(/^\[( |x|X)\]\s+(.*)$/);
          if (tm) { task = tm[1] !== ' '; text = tm[2]; }
          let html = '';
          if (task !== null) {
            html = '<input type="checkbox" class="md-check" data-line="' + (i + lineOffset) + '"' + (task ? ' checked' : '') + (checkable ? '' : ' disabled') + '> ';
          }
          html += inline(text);
          items.push('<li class="ind' + indent + (task !== null ? ' task' : '') + '">' + html + '</li>');
          i++;
        }
        out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>'));
        continue;
      }

      const buf = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && (buf.length === 0 || !isBlockStart(lines[i]))) { buf.push(lines[i]); i++; }
      out.push('<p>' + buf.map(inline).join('<br>') + '</p>');
    }
    return out.join('\n');
  }

  /** Toggle the "- [ ]" at the given source line. Returns new source. */
  function toggleCheck(src, lineNo) {
    const lines = String(src).split('\n');
    const l = lines[lineNo];
    if (l == null) return src;
    lines[lineNo] = /\[ \]/.test(l) ? l.replace('[ ]', '[x]') : l.replace(/\[[xX]\]/, '[ ]');
    return lines.join('\n');
  }

  /** The single HTML sink for user content: only render()/esc() output (both escape all input) reaches innerHTML. */
  function paint(el, src, emptyText) {
    const html = String(src || '').trim() ? render(src) : '<p class="muted">' + esc(emptyText || '') + '</p>';
    el.innerHTML = html; // eslint-disable-line no-unsanitized/property -- html is built only by render()/esc() above
  }

  DN.md = { render: render, esc: esc, inline: inline, toggleCheck: toggleCheck, paint: paint };
  if (typeof module !== 'undefined' && module.exports) module.exports = DN.md;
})(typeof window !== 'undefined' ? window : globalThis);
