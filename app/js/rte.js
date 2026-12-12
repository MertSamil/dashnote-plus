/* DashNote+ rich text: a small WYSIWYG editor (Word/OneNote feel) shared by Notes, Task details and Sticky notes.
 * Source of truth is sanitised HTML (`html`); a Markdown mirror (`body`/`text`) is kept for search, lists and export.
 * Images are never stored inline: they are compressed, hashed and kept once in the `media` collection (data-mid). */
(function (root) {
  const DN = root.DN = root.DN || {};
  const R = DN.rte = {};
  const U = DN.util, h = U && U.h;
  const L = function () { return DN.t.apply(null, arguments); };

  // ---- hashing (cheap content id; not security relevant) ----------------------------------------------------------
  function cyrb53(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  R.hash = function (s) { return cyrb53(String(s || '')) + '.' + String(s || '').length; };

  // ---- sanitiser: allow-list on a parsed DOM; nothing from outside is trusted ------------------------------------------
  const TAGS = { P: 1, DIV: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, DEL: 1, H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, PRE: 1, CODE: 1, A: 1, HR: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TH: 1, TD: 1, IMG: 1, SPAN: 1, MARK: 1, SUB: 1, SUP: 1 };
  const DROP = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, SVG: 1, MATH: 1, LINK: 1, META: 1, TEMPLATE: 1, NOSCRIPT: 1, FORM: 1, INPUT: 1, BUTTON: 1, TEXTAREA: 1, SELECT: 1, CANVAS: 1, VIDEO: 1, AUDIO: 1, HEAD: 1, TITLE: 1 };
  const CSS_VAL = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\)|[a-z]{3,20})$/i;
  const ALIGN = /^(left|center|right|justify)$/;

  function cleanStyle(raw) {
    const out = [];
    String(raw || '').split(';').forEach(function (d) {
      const i = d.indexOf(':'); if (i < 0) return;
      const k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim();
      if ((k === 'color' || k === 'background-color') && CSS_VAL.test(v) && v.toLowerCase() !== 'transparent' && v.toLowerCase() !== 'inherit') out.push(k + ':' + v);
      else if (k === 'text-align' && ALIGN.test(v)) out.push(k + ':' + v);
    });
    return out.join(';');
  }
  function safeHref(v) {
    v = String(v || '').trim();
    return /^(https?:\/\/|mailto:)[^\s<>"']+$/i.test(v) ? v : '';
  }
  const DATA_IMG = /^data:image\/(png|jpe?g|webp|gif|bmp);base64,[a-z0-9+/=]+$/i;

  /** Cleans `node`'s subtree in place. opts.keepData keeps pasted data: images (so the paste step can ingest them). */
  function cleanNode(node, opts) {
    const kids = Array.prototype.slice.call(node.childNodes);
    kids.forEach(function (c) {
      if (c.nodeType === 3) return;
      if (c.nodeType !== 1) { node.removeChild(c); return; }
      const tag = c.tagName.toUpperCase();
      if (DROP[tag]) { node.removeChild(c); return; }
      cleanNode(c, opts);
      if (!TAGS[tag]) { while (c.firstChild) node.insertBefore(c.firstChild, c); node.removeChild(c); return; }
      const keep = {};
      if (tag === 'A') { const href = safeHref(c.getAttribute('href')); if (!href) { while (c.firstChild) node.insertBefore(c.firstChild, c); node.removeChild(c); return; } keep.href = href; keep.target = '_blank'; keep.rel = 'noopener noreferrer'; }
      else if (tag === 'IMG') {
        const mid = c.getAttribute('data-mid'), src = c.getAttribute('src') || '';
        if (mid && /^[\w-]{1,64}$/.test(mid)) { keep['data-mid'] = mid; }
        else if (opts && opts.keepData && DATA_IMG.test(src)) { keep.src = src; }
        else { node.removeChild(c); return; }
        const w = c.getAttribute('data-w'); if (w === '25' || w === '50' || w === '75') keep['data-w'] = w;
        const alt = c.getAttribute('alt'); if (alt) keep.alt = alt.slice(0, 200);
      } else {
        if (tag === 'UL' && /\brte-check\b/.test(c.getAttribute('class') || '')) keep.class = 'rte-check';
        if (tag === 'LI' && c.getAttribute('data-done') === '1') keep['data-done'] = '1';
        if (tag === 'LI') { const tid = c.getAttribute('data-tid'); if (tid && /^[\w-]{1,64}$/.test(tid)) keep['data-tid'] = tid; }
        if (tag === 'TD' || tag === 'TH') { const cs = parseInt(c.getAttribute('colspan'), 10), rs = parseInt(c.getAttribute('rowspan'), 10); if (cs > 1 && cs < 50) keep.colspan = String(cs); if (rs > 1 && rs < 200) keep.rowspan = String(rs); }
        const st = cleanStyle(c.getAttribute('style')); if (st) keep.style = st;
      }
      Array.prototype.slice.call(c.attributes).forEach(function (a) { c.removeAttribute(a.name); });
      Object.keys(keep).forEach(function (k) { c.setAttribute(k, keep[k]); });
    });
  }
  // Inline handlers are stripped up front so the parser never even reports them to the CSP; the allow-list below is the real defence.
  const ON_ATTR = /\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
  function parse(html) { return new DOMParser().parseFromString('<body>' + String(html || '').replace(ON_ATTR, '') + '</body>', 'text/html').body; }
  R.sanitize = function (html, opts) { const b = parse(html); cleanNode(b, opts); return b.innerHTML; };

  // ---- Markdown -> HTML (legacy notes and imports) ------------------------------------------------------------------
  R.fromMarkdown = function (md) {
    if (!md || !String(md).trim()) return '';
    const b = parse(DN.md.render(String(md)));
    Array.prototype.forEach.call(b.querySelectorAll('li.task'), function (li) {
      const cb = li.querySelector('input.md-check');
      if (cb && cb.checked) li.setAttribute('data-done', '1');
      if (cb) cb.remove();
      if (li.parentNode && li.parentNode.tagName === 'UL') li.parentNode.setAttribute('class', 'rte-check');
    });
    cleanNode(b);
    return b.innerHTML;
  };

  // ---- HTML -> Markdown mirror ---------------------------------------------------------------------------------------
  const BLOCK = { P: 1, DIV: 1, H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, PRE: 1, HR: 1, TABLE: 1 };
  function inl(n) {
    if (n.nodeType === 3) return n.nodeValue.replace(/\u00a0/g, ' ');
    if (n.nodeType !== 1) return '';
    const t = n.tagName, c = Array.prototype.map.call(n.childNodes, inl).join('');
    if (t === 'BR') return '\n';
    if (!c.trim() && t !== 'IMG') return c;
    if (t === 'B' || t === 'STRONG') return '**' + c + '**';
    if (t === 'I' || t === 'EM') return '*' + c + '*';
    if (t === 'S' || t === 'STRIKE' || t === 'DEL') return '~~' + c + '~~';
    if (t === 'CODE') return '`' + c + '`';
    if (t === 'A') return '[' + c + '](' + n.getAttribute('href') + ')';
    return c;
  }
  function hasBlock(n) { return Array.prototype.some.call(n.children, function (k) { return BLOCK[k.tagName]; }); }
  function blocks(n, depth) {
    const out = []; let run = '';
    const flush = function () { const s = run.replace(/[ \t]+\n/g, '\n').trim(); if (s) out.push(s); run = ''; };
    Array.prototype.forEach.call(n.childNodes, function (k) {
      if (k.nodeType === 1 && BLOCK[k.tagName]) { flush(); const s = block(k, depth); if (s) out.push(s); } else run += inl(k);
    });
    flush();
    return out.join('\n\n');
  }
  function list(n, depth) {
    const ordered = n.tagName === 'OL', check = n.classList.contains('rte-check'); let i = 0;
    const lines = [];
    Array.prototype.forEach.call(n.children, function (li) {
      if (li.tagName !== 'LI') return;
      i++;
      const own = Array.prototype.filter.call(li.childNodes, function (k) { return !(k.nodeType === 1 && (k.tagName === 'UL' || k.tagName === 'OL')); }).map(inl).join('').replace(/\s+/g, ' ').trim();
      const mark = check ? (li.getAttribute('data-done') === '1' ? '- [x] ' : '- [ ] ') : ordered ? i + '. ' : '- ';
      lines.push('  '.repeat(depth) + mark + own);
      Array.prototype.forEach.call(li.children, function (k) { if (k.tagName === 'UL' || k.tagName === 'OL') lines.push(list(k, depth + 1)); });
    });
    return lines.join('\n');
  }
  function table(n) {
    const rows = Array.prototype.map.call(n.querySelectorAll('tr'), function (tr) {
      return Array.prototype.map.call(tr.children, function (c) { return inl(c).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim(); });
    }).filter(function (r) { return r.length; });
    if (!rows.length) return '';
    const cols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    const pad = function (r) { while (r.length < cols) r.push(''); return '| ' + r.join(' | ') + ' |'; };
    const out = [pad(rows[0]), '|' + ' --- |'.repeat(cols)];
    rows.slice(1).forEach(function (r) { out.push(pad(r)); });
    return out.join('\n');
  }
  function block(n, depth) {
    const t = n.tagName;
    if (t === 'H1' || t === 'H2' || t === 'H3') return '#'.repeat(+t[1]) + ' ' + inl(n).trim();
    if (t === 'UL' || t === 'OL') return list(n, depth);
    if (t === 'BLOCKQUOTE') return blocks(n, depth).split('\n').map(function (l) { return '> ' + l; }).join('\n');
    if (t === 'PRE') return '```\n' + n.textContent.replace(/\n$/, '') + '\n```';
    if (t === 'HR') return '---';
    if (t === 'TABLE') return table(n);
    if (t === 'LI') return inl(n).trim();
    return hasBlock(n) ? blocks(n, depth) : inl(n).trim();
  }
  R.toMarkdown = function (html) {
    if (!html) return '';
    return blocks(parse(html), 0).replace(/\n{3,}/g, '\n\n').trim();
  };
  R.toText = function (html) { const b = parse(html); return (b.textContent || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim(); };

  /** HTML to show/edit for a record: the stored html while it still matches its Markdown mirror, else rebuilt from Markdown. */
  R.htmlFor = function (rec, mdKey) {
    const md = (rec && rec[mdKey]) || '';
    if (rec && typeof rec.html === 'string' && rec.hv === R.hash(md)) return rec.html;
    return R.fromMarkdown(md);
  };
  /** Patch fields for saving an editor value into a record whose Markdown mirror lives in `mdKey`. */
  R.fields = function (value, mdKey) {
    const o = { html: value.html, hv: R.hash(value.md) };
    o[mdKey] = value.md;
    return o;
  };

  // ---- images ---------------------------------------------------------------------------------------------------------
  const MAX_SIDE = 1600, MAX_RAW = 25 * 1024 * 1024, MAX_GIF = 4 * 1024 * 1024;
  function readURL(blob) {
    return new Promise(function (res, rej) { const fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { rej(fr.error); }; fr.readAsDataURL(blob); });
  }
  /** Compresses an image file/blob, stores it once in `media`, returns { id, src } (or null when unsupported/too big). */
  R.ingestBlob = async function (file) {
    if (!file || !/^image\/(png|jpe?g|webp|gif|bmp)$/i.test(file.type)) return null;
    if (file.size > MAX_RAW) { DN.ui.toast(L('rte_img_big'), { error: true }); return null; }
    let url;
    if (/gif$/i.test(file.type)) {
      if (file.size > MAX_GIF) { DN.ui.toast(L('rte_img_big'), { error: true }); return null; }
      url = await readURL(file);
    } else {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      if (bmp.close) bmp.close();
      const out = await new Promise(function (r) { cv.toBlob(r, 'image/webp', 0.88); });
      const keepOriginal = !out || (k === 1 && file.size <= out.size);
      url = await readURL(keepOriginal ? file : out);
    }
    const id = 'm' + cyrb53(url);
    DN.store.putMedia(id, url);
    return { id: id, src: url };
  };

  // ---- editor ---------------------------------------------------------------------------------------------------------
  const SVG = {
    ul: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
    check: 'M4 4h6v6H4zM6 7l1 1 2-2M13 7h7M4 14h6v6H4zM13 17h7',
    link: 'M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1',
    image: 'M4 5h16v14H4zM8 10.5h.01M4 17l5-5 4 4 3-3 4 4',
    table: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14M15 5v14',
    undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
    hl: 'M9 11l4 4M6 18l3-1 8-8-2-2-8 8zM4 21h16',
    hr: 'M4 12h16',
    quote: 'M6 8h4v5H6zM14 8h4v5h-4zM8 13c0 3-1 4-3 5M16 13c0 3-1 4-3 5'
  };
  function svgi(name) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '16'); s.setAttribute('height', '16');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', SVG[name]); s.appendChild(p);
    return s;
  }
  const TEXT_COLORS = [['rte_c_default', ''], ['rte_c_red', '#d1352b'], ['rte_c_orange', '#d9730d'], ['rte_c_green', '#1a8a4a'], ['rte_c_blue', '#2563eb'], ['rte_c_purple', '#7c3aed'], ['rte_c_gray', '#6b7280']];
  const HILITES = [['rte_c_none', ''], ['rte_c_yellow', '#fff2a8'], ['rte_c_green', '#cdf0d3'], ['rte_c_blue', '#cfe3ff'], ['rte_c_pink', '#ffd3e4'], ['rte_c_orange', '#ffddba']];

  /**
   * opts: { html, placeholder, label, tools: 'full'|'basic', onInput(), onBlur(), minHeight }
   * returns { el, body, value(), setHtml(), focus(), isEmpty(), destroy() }
   */
  R.create = function (opts) {
    opts = opts || {};
    const full = opts.tools !== 'basic';
    const body = h('div', { class: 'rte-body md', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label || opts.placeholder || '', 'data-ph': opts.placeholder || '' });
    body.setAttribute('contenteditable', 'true'); body.setAttribute('spellcheck', 'true');
    let lastRange = null, destroyed = false;

    const isEmpty = function () { return !body.textContent.trim() && !body.querySelector('img,table,hr'); };
    const syncEmpty = function () { body.classList.toggle('is-empty', isEmpty()); };
    const resolveImgs = function (scope) {
      Array.prototype.forEach.call((scope || body).querySelectorAll('img[data-mid]'), function (im) {
        if (im.getAttribute('src')) return;
        const d = DN.store.mediaGet(im.getAttribute('data-mid'));
        if (d) im.setAttribute('src', d); else im.setAttribute('alt', L('rte_img_missing'));
      });
    };
    // eslint-disable-next-line no-unsanitized/property -- R.sanitize is an allow-list DOM cleaner
    const setHtml = function (html) { body.innerHTML = R.sanitize(html); resolveImgs(); syncEmpty(); };
    const value = function () {
      if (isEmpty()) return { html: '', md: '', text: '' };
      const c = body.cloneNode(true);
      Array.prototype.forEach.call(c.querySelectorAll('img[data-mid]'), function (im) { im.removeAttribute('src'); im.removeAttribute('class'); });
      const html = R.sanitize(c.innerHTML);
      return { html: html, md: R.toMarkdown(html), text: R.toText(html) };
    };
    const changed = function () { syncEmpty(); opts.onInput && opts.onInput(); };

    // selection bookkeeping so menus/prompts (which steal focus) can put the caret back
    const inBody = function (n) { return n && body.contains(n.nodeType === 3 ? n.parentNode : n); };
    const onSel = function () {
      if (destroyed) return;
      if (!body.isConnected) { destroy(); return; }
      const s = document.getSelection();
      if (s && s.rangeCount && inBody(s.anchorNode)) { lastRange = s.getRangeAt(0).cloneRange(); paintState(); }
    };
    // A live caret in the editor wins: lastRange lags behind it (selectionchange is async) and only serves
    // menus and prompts that took focus away (force = the caller just assigned lastRange itself).
    const restore = function (force) {
      const live = document.getSelection();
      if (!force && document.activeElement === body && live.rangeCount && inBody(live.anchorNode)) return;
      body.focus();
      if (lastRange) { const s = document.getSelection(); s.removeAllRanges(); s.addRange(lastRange); }
    };
    const cmd = function (name, val) { restore(); document.execCommand(name, false, val == null ? null : val); changed(); };
    const closestIn = function (sel) {
      const s = document.getSelection(); if (!s || !s.anchorNode || !inBody(s.anchorNode)) return null;
      const el = s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode;
      const r = el && el.closest(sel); return r && body.contains(r) ? r : null;
    };

    // --- actions
    const heading = function (tag) { cmd('formatBlock', tag); };
    const toggleCheck = function () {
      restore();
      const ul = closestIn('ul');
      if (ul && ul.classList.contains('rte-check')) { document.execCommand('insertUnorderedList'); }
      else if (ul) { ul.className = 'rte-check'; }
      else { document.execCommand('insertUnorderedList'); const u = closestIn('ul'); if (u) u.className = 'rte-check'; }
      changed();
    };
    const toggleList = function (ordered) {
      restore();
      const ul = closestIn('ul.rte-check');
      if (ul && !ordered) { ul.className = ''; changed(); return; }
      document.execCommand(ordered ? 'insertOrderedList' : 'insertUnorderedList');
      if (!ordered) { const u = closestIn('ul'); if (u) u.className = ''; }
      changed();
    };
    const toggleBlock = function (tag) { restore(); cmd('formatBlock', closestIn(tag.toLowerCase()) ? 'p' : tag); };
    const linkAction = async function () {
      restore();
      const cur = closestIn('a');
      const sel = document.getSelection();
      const picked = lastRange ? lastRange.cloneRange() : null;
      const url = await DN.ui.prompt({ title: L('ed_link'), value: cur ? cur.getAttribute('href') : '', placeholder: 'https://', ok: L('save'), maxlength: 2000 });
      if (url == null) { body.focus(); return; }
      lastRange = picked; restore(true);
      let v = url.trim();
      if (!v) { document.execCommand('unlink'); changed(); return; }
      if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = (/@/.test(v) && !/\s/.test(v) ? 'mailto:' : 'https://') + v;
      v = safeHref(v);
      if (!v) { DN.ui.toast(L('rte_bad_link'), { error: true }); return; }
      if (sel && sel.isCollapsed && !cur) document.execCommand('insertHTML', false, '<a href="' + v.replace(/"/g, '&quot;') + '">' + v.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</a>');
      else document.execCommand('createLink', false, v);
      changed();
    };
    const insertHtml = function (html) { restore(); document.execCommand('insertHTML', false, html); changed(); };
    const insertImages = async function (files) {
      let n = 0;
      for (let i = 0; i < files.length; i++) {
        let r = null;
        try { r = await R.ingestBlob(files[i]); } catch (e) { DN.ui.toast(L('rte_img_fail'), { error: true }); }
        if (r) { n++; insertHtml('<img data-mid="' + r.id + '" src="' + r.src + '">'); }
      }
      return n;
    };
    const pickImage = function () {
      const inp = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'sr-only', tabindex: '-1' });
      inp.addEventListener('change', function () { const fl = Array.prototype.slice.call(inp.files); inp.remove(); if (fl.length) insertImages(fl); });
      document.body.appendChild(inp); inp.click();
    };
    const newTable = function (rows, cols) {
      let t = '<table><tbody>';
      for (let r = 0; r < rows; r++) { t += '<tr>'; for (let c = 0; c < cols; c++) t += (r === 0 ? '<th><br></th>' : '<td><br></td>'); t += '</tr>'; }
      const before = Array.prototype.slice.call(body.querySelectorAll('table'));
      insertHtml(t + '</tbody></table><p><br></p>');
      const made = Array.prototype.find.call(body.querySelectorAll('table'), function (x) { return before.indexOf(x) < 0; });
      if (made) { const r = document.createRange(); r.setStart(made.rows[0].cells[0], 0); r.collapse(true); const s = document.getSelection(); s.removeAllRanges(); s.addRange(r); lastRange = r.cloneRange(); }
    };
    const tableOps = function () {
      const cell = closestIn('td,th'), items = [];
      if (cell) {
        const tr = cell.parentElement, tbl = cell.closest('table'), idx = Array.prototype.indexOf.call(tr.children, cell);
        const mk = function (tag) { const c = document.createElement(tag); c.appendChild(document.createElement('br')); return c; };
        items.push({ header: L('rte_table') });
        items.push({ label: L('rte_row_add'), onClick: function () { const nr = document.createElement('tr'); Array.prototype.forEach.call(tr.children, function () { nr.appendChild(mk('td')); }); tr.after(nr); changed(); } });
        items.push({ label: L('rte_col_add'), onClick: function () { Array.prototype.forEach.call(tbl.rows, function (r) { const c = r.children[idx]; const nc = mk(c && c.tagName === 'TH' ? 'th' : 'td'); if (c) c.after(nc); else r.appendChild(nc); }); changed(); } });
        items.push({ label: L('rte_row_del'), danger: true, onClick: function () { if (tbl.rows.length <= 1) tbl.remove(); else tr.remove(); changed(); } });
        items.push({ label: L('rte_col_del'), danger: true, onClick: function () { if (tr.children.length <= 1) tbl.remove(); else Array.prototype.forEach.call(tbl.rows, function (r) { if (r.children[idx]) r.children[idx].remove(); }); changed(); } });
        items.push({ label: L('rte_table_del'), danger: true, icon: 'trash', onClick: function () { tbl.remove(); changed(); } });
      } else {
        [[2, 2], [3, 3], [4, 3], [5, 4]].forEach(function (d) { items.push({ label: d[0] + ' × ' + d[1], onClick: function () { newTable(d[0], d[1]); } }); });
      }
      return items;
    };

    // --- toolbar
    const btns = [];
    const tb = function (content, label, fn, test, extra) {
      const b = h('button', { class: 'icon-btn tb' + (extra ? ' ' + extra : ''), type: 'button', title: label, 'aria-label': label, onmousedown: function (e) { e.preventDefault(); }, onclick: function (e) { fn(e); } }, content);
      if (test) { b.setAttribute('aria-pressed', 'false'); btns.push({ b: b, test: test }); }
      return b;
    };
    const q = function (c) { return function () { try { return document.queryCommandState(c); } catch (e) { return false; } }; };
    const glyph = function (txt, style) { const s = h('span', { class: 'tb-g' }, txt); if (style) s.setAttribute('style', style); return s; };
    const sep = function () { return h('span', { class: 'tb-sep', 'aria-hidden': 'true' }); };
    const headLabel = function () { const b = closestIn('h1,h2,h3'); return b ? b.tagName : 'P'; };
    const headBtn = tb(glyph('Aa'), L('rte_style'), function (e) {
      const cur = headLabel();
      DN.ui.menu(e.currentTarget, [['P', 'rte_h_normal', 'Ctrl+Alt+0'], ['H1', 'rte_h1', 'Ctrl+Alt+1'], ['H2', 'rte_h2', 'Ctrl+Alt+2'], ['H3', 'rte_h3', 'Ctrl+Alt+3']].map(function (d) {
        return { label: L(d[1]), hint: d[2], checked: cur === d[0], onClick: function () { heading(d[0].toLowerCase()); } };
      }));
    });
    const colorMenu = function (list, apply) { return function (e) { DN.ui.menu(e.currentTarget, list.map(function (c) { return { label: L(c[0]), swatch: c[1] || 'transparent', onClick: function () { apply(c[1]); } }; })); }; };
    // compact editor: B I U S | Liste | Ekle
    const groupLbl = function (txt) { return [h('span', { class: 'tb-lbl' }, txt), h('span', { class: 'tb-caret', 'aria-hidden': 'true' }, '▾')]; };
    const listGroup = full ? null : tb(groupLbl(L('ed_list')), L('ed_list'), function (e) {
      restore();
      DN.ui.menu(e.currentTarget, [
        { label: L('ed_list'), hint: 'Ctrl+Shift+8', checked: !!closestIn('ul:not(.rte-check)'), onClick: function () { toggleList(false); } },
        { label: L('rte_ol'), hint: 'Ctrl+Shift+7', checked: !!closestIn('ol'), onClick: function () { toggleList(true); } },
        { label: L('ed_check'), hint: 'Ctrl+Shift+9', checked: !!closestIn('ul.rte-check'), onClick: toggleCheck }
      ]);
    }, function () { return !!closestIn('ul,ol'); }, 'tb-group');
    const insertGroup = full ? null : tb(groupLbl(L('rte_insert')), L('rte_insert'), function (e) {
      const anchor = e.currentTarget;
      restore();
      DN.ui.menu(anchor, [
        { label: L('ed_link'), hint: 'Ctrl+K', onClick: linkAction },
        { label: L('rte_table'), onClick: function () { restore(); DN.ui.menu(anchor, tableOps()); } },
        { label: L('rte_image'), onClick: function () { restore(); pickImage(); } }
      ]);
    }, null, 'tb-group');
    const bar = h('div', { class: 'rte-bar', role: 'toolbar', 'aria-label': L('formatting') },
      full ? headBtn : null,
      tb(glyph('B', 'font-weight:700'), L('ed_bold') + ' (Ctrl+B)', function () { cmd('bold'); }, q('bold')),
      tb(glyph('I', 'font-style:italic'), L('ed_italic') + ' (Ctrl+I)', function () { cmd('italic'); }, q('italic')),
      tb(glyph('U', 'text-decoration:underline'), L('rte_underline') + ' (Ctrl+U)', function () { cmd('underline'); }, q('underline')),
      tb(glyph('S', 'text-decoration:line-through'), L('rte_strike') + ' (Ctrl+Shift+X)', function () { cmd('strikeThrough'); }, q('strikeThrough')),
      full ? sep() : null,
      full ? tb(svgi('hl'), L('rte_highlight') + ' (Ctrl+Shift+H)', colorMenu(HILITES, function (c) { cmd('hiliteColor', c || 'transparent'); })) : null,
      full ? tb(glyph('A', 'font-weight:700;border-bottom:3px solid var(--accent);line-height:1'), L('rte_color'), colorMenu(TEXT_COLORS, function (c) { if (c) cmd('foreColor', c); else cmd('removeFormat'); })) : null,
      sep(),
      !full ? null : tb(svgi('ul'), L('ed_list') + ' (Ctrl+Shift+8)', function () { toggleList(false); }, function () { return !!closestIn('ul:not(.rte-check)'); }),
      !full ? null : tb(glyph('1.', 'font-weight:600;font-size:12px'), L('rte_ol') + ' (Ctrl+Shift+7)', function () { toggleList(true); }, function () { return !!closestIn('ol'); }),
      !full ? null : tb(svgi('check'), L('ed_check') + ' (Ctrl+Shift+9)', toggleCheck, function () { return !!closestIn('ul.rte-check'); }),
      full ? tb(svgi('quote'), L('ed_quote'), function () { toggleBlock('BLOCKQUOTE'); }, function () { return !!closestIn('blockquote'); }) : null,
      full ? tb(glyph('</>', 'font:600 11px var(--mono)'), L('ed_code'), function () { toggleBlock('PRE'); }, function () { return !!closestIn('pre'); }) : null,
      full ? sep() : null,
      !full ? null : tb(svgi('link'), L('ed_link') + ' (Ctrl+K)', linkAction, function () { return !!closestIn('a'); }),
      !full ? null : tb(svgi('table'), L('rte_table'), function (e) { restore(); DN.ui.menu(e.currentTarget, tableOps()); }),
      !full ? null : tb(svgi('image'), L('rte_image'), pickImage),
      full ? null : listGroup,
      full ? null : sep(),
      full ? null : insertGroup,
      full ? tb(svgi('hr'), L('rte_hr'), function () { insertHtml('<hr><p><br></p>'); }) : null,
      full ? sep() : null,
      full ? tb(svgi('undo'), L('rte_undo') + ' (Ctrl+Z)', function () { cmd('undo'); }) : null,
      full ? tb(svgi('redo'), L('rte_redo') + ' (Ctrl+Y)', function () { cmd('redo'); }) : null,
      full ? tb(glyph('Tx', 'font-size:12px'), L('rte_clear') + ' (Ctrl+\\)', function () { cmd('removeFormat'); }) : null);
    let paintRaf = 0;
    function paintState() {
      if (paintRaf) return;
      paintRaf = requestAnimationFrame(function () {
        paintRaf = 0;
        btns.forEach(function (x) { const on = !!x.test(); x.b.classList.toggle('on', on); x.b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      });
    }

    // --- keyboard (Word-style shortcuts)
    const inList = function () { return !!closestIn('li'); };
    const autoformat = function (e) {
      const s = document.getSelection(); if (!s || !s.isCollapsed || !s.rangeCount) return false;
      const findBlk = function () {
        let b = s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode;
        while (b && b !== body && !/^(P|DIV|LI|H1|H2|H3)$/.test(b.tagName)) b = b.parentElement;
        return b;
      };
      let blk = findBlk();
      if (blk === body) { document.execCommand('formatBlock', false, 'p'); blk = findBlk(); }
      if (!blk || blk === body || /^H[1-3]$/.test(blk.tagName)) return false;
      const r = document.createRange(); r.setStart(blk, 0); r.setEnd(s.anchorNode, s.anchorOffset);
      const pre = r.toString();
      let act = null;
      if (/^#{1,3}$/.test(pre) && blk.tagName !== 'LI') act = function () { document.execCommand('formatBlock', false, 'h' + pre.length); };
      else if (/^[-*]$/.test(pre) && !inList()) act = function () { document.execCommand('insertUnorderedList'); const u = closestIn('ul'); if (u) u.className = ''; };
      else if (/^1[.)]$/.test(pre) && !inList()) act = function () { document.execCommand('insertOrderedList'); };
      else if (/^\[( )?\]$/.test(pre)) act = function () { toggleCheck(); };
      else if (pre === '>' && blk.tagName !== 'LI') act = function () { document.execCommand('formatBlock', false, 'blockquote'); };
      if (!act) return false;
      e.preventDefault(); r.deleteContents(); act(); changed(); return true;
    };
    const moveCell = function (back) {
      const cell = closestIn('td,th'); if (!cell) return false;
      const all = Array.prototype.slice.call(cell.closest('table').querySelectorAll('td,th'));
      let i = all.indexOf(cell) + (back ? -1 : 1), target = all[i];
      if (!target && !back) { const tr = cell.parentElement, nr = document.createElement('tr'); Array.prototype.forEach.call(tr.children, function () { const c = document.createElement('td'); c.appendChild(document.createElement('br')); nr.appendChild(c); }); tr.after(nr); target = nr.children[0]; changed(); }
      if (target) { const r = document.createRange(); r.selectNodeContents(target); r.collapse(false); const s = document.getSelection(); s.removeAllRanges(); s.addRange(r); }
      return true;
    };
    body.addEventListener('keydown', function (e) {
      const k = e.key, ctrl = e.ctrlKey || e.metaKey;
      if (k === ' ' && !ctrl && !e.altKey && !e.shiftKey) { autoformat(e); return; }
      if (k === 'Tab' && !ctrl && !e.altKey) {
        if (closestIn('td,th')) { e.preventDefault(); moveCell(e.shiftKey); return; }
        if (inList()) { e.preventDefault(); document.execCommand(e.shiftKey ? 'outdent' : 'indent'); changed(); return; }
        return;
      }
      if (k === 'Enter' && !ctrl && !e.shiftKey) {
        const li = closestIn('li');
        if (li && li.getAttribute('data-done')) setTimeout(function () { const n = closestIn('li'); if (n && n !== li) n.removeAttribute('data-done'); }, 0);
        return;
      }
      if (!ctrl) return;
      const low = k.length === 1 ? k.toLowerCase() : k;
      let run = null;
      if (e.altKey && /^[0-3]$/.test(k)) run = function () { heading(k === '0' ? 'p' : 'h' + k); };
      else if (!e.altKey && low === 'k') run = linkAction;
      else if (!e.altKey && e.shiftKey && low === 'x') run = function () { cmd('strikeThrough'); };
      else if (!e.altKey && e.shiftKey && low === 'h') run = function () { const hl = closestIn('[style*="background"]'); cmd('hiliteColor', hl ? 'transparent' : HILITES[1][1]); };
      else if (!e.altKey && e.shiftKey && (k === '8' || k === '*' || low === 'l')) run = function () { toggleList(false); };
      else if (!e.altKey && e.shiftKey && (k === '7' || k === '&')) run = function () { toggleList(true); };
      else if (!e.altKey && e.shiftKey && (k === '9' || k === '(')) run = toggleCheck;
      else if (!e.altKey && !e.shiftKey && low === 'e') run = function () { cmd('justifyCenter'); };
      else if (!e.altKey && !e.shiftKey && low === 'l') run = function () { cmd('justifyLeft'); };
      else if (!e.altKey && !e.shiftKey && low === 'r') run = function () { cmd('justifyRight'); };
      else if (!e.altKey && !e.shiftKey && low === 'j') run = function () { cmd('justifyFull'); };
      else if (!e.altKey && (k === '\\' || k === ' ') && !e.shiftKey) run = function () { cmd('removeFormat'); };
      else if (!e.altKey && !e.shiftKey && low === 'y') run = function () { cmd('redo'); };
      if (run) { e.preventDefault(); e.stopPropagation(); run(); }
    });

    // --- mouse: checklist boxes, ctrl+click links, image size cycle
    body.addEventListener('click', function (e) {
      const a = e.target.closest && e.target.closest('a[href]');
      if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); root.open(a.getAttribute('href'), '_blank', 'noopener'); return; }
      const li = e.target.closest && e.target.closest('ul.rte-check > li');
      if (li && e.target === li && e.clientX - li.getBoundingClientRect().left < 28) {
        if (li.getAttribute('data-done')) li.removeAttribute('data-done'); else li.setAttribute('data-done', '1');
        changed();
      }
    });
    body.addEventListener('dblclick', function (e) {
      const im = e.target.closest && e.target.closest('img');
      if (!im) return;
      const order = [null, '75', '50', '25'], cur = im.getAttribute('data-w');
      const nx = order[(order.indexOf(cur) + 1) % order.length];
      if (nx) im.setAttribute('data-w', nx); else im.removeAttribute('data-w');
      changed();
    });

    // --- right-click on a link, picture or table cell; everywhere else the system menu (spelling, cut/paste) stays
    const clipboardItems = function () {
      const s = document.getSelection();
      const picked = !!(s && !s.isCollapsed && inBody(s.anchorNode));
      const run = function (name) { return function () { restore(true); document.execCommand(name); if (name === 'cut') changed(); }; };
      const items = picked ? [{ label: L('cut'), act: 'cut', onClick: run('cut') }, { label: L('copy'), icon: 'copy', act: 'copy', onClick: run('copy') }] : [];
      if (root.dashAPI && root.dashAPI.win) items.push({ label: L('paste'), act: 'paste', onClick: function () { restore(true); root.dashAPI.win('paste'); } });
      return items;
    };
    const caretTo = function (e, node) {
      const s = document.getSelection();
      if (!s.rangeCount || !node.contains(s.anchorNode)) {
        let r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
        if (!r || !node.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(node); r.collapse(false); }
        body.focus(); s.removeAllRanges(); s.addRange(r);
      }
      lastRange = s.getRangeAt(0).cloneRange();
    };
    const imageItems = function (im) {
      const cur = im.getAttribute('data-w');
      return [{ header: L('rte_img_size') }].concat([null, '75', '50', '25'].map(function (w) {
        return { label: (w || '100') + '%', checked: cur === w, act: 'w' + (w || '100'), onClick: function () { if (w) im.setAttribute('data-w', w); else im.removeAttribute('data-w'); changed(); } };
      }), { sep: true }, { label: L('rte_img_del'), icon: 'trash', danger: true, act: 'img-del', onClick: function () { im.remove(); changed(); } });
    };
    const linkItems = function (a) {
      const href = a.getAttribute('href');
      // The whole link is selected first, so "remove" and "edit" apply to all of it.
      const whole = function () { const r = document.createRange(); r.selectNodeContents(a); lastRange = r; restore(true); };
      return [
        { label: L('rte_link_open'), icon: 'external', act: 'link-open', onClick: function () { root.open(href, '_blank', 'noopener'); } },
        { label: L('rte_link_copy'), icon: 'copy', act: 'link-copy', onClick: function () { DN.ui.copy(href); } },
        { label: L('rte_link_edit'), icon: 'edit', act: 'link-edit', onClick: function () { whole(); linkAction(); } },
        { label: L('rte_link_del'), icon: 'x', act: 'link-del', onClick: function () { whole(); document.execCommand('unlink'); changed(); } }
      ];
    };
    DN.ui.contextMenu(body, function (e) {
      const hit = function (sel) { const n = e.target.closest && e.target.closest(sel); return n && n !== body && body.contains(n) ? n : null; };
      const im = hit('img');
      if (im) return imageItems(im);
      const a = hit('a[href]'), cell = hit('td,th');
      if (!a && !cell) return null;
      caretTo(e, a || cell);
      const groups = [a ? linkItems(a) : [], clipboardItems(), cell ? tableOps() : []].filter(function (g) { return g.length; });
      return groups.reduce(function (all, g) { return all.concat(all.length ? [{ sep: true }] : [], g); }, []);
    }, { editable: true });

    // --- paste / drop: sanitised HTML, images compressed into media
    const pasteHtml = async function (raw) {
      const b = parse(raw); cleanNode(b, { keepData: true });
      const imgs = Array.prototype.slice.call(b.querySelectorAll('img[src^="data:"]'));
      for (let i = 0; i < imgs.length; i++) {
        let r = null;
        try { const blob = await (await fetch(imgs[i].getAttribute('src'))).blob(); r = await R.ingestBlob(blob); } catch (e) { r = null; }
        if (r) { imgs[i].removeAttribute('src'); imgs[i].setAttribute('data-mid', r.id); imgs[i].setAttribute('src', r.src); } else imgs[i].remove();
      }
      if (b.innerHTML.trim()) { document.execCommand('insertHTML', false, b.innerHTML); changed(); }
    };
    body.addEventListener('paste', function (e) {
      const cd = e.clipboardData; if (!cd) return;
      const files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
      const html = cd.getData('text/html'), text = cd.getData('text/plain');
      if (files.length && !text) { e.preventDefault(); insertImages(files); return; }
      if (html && html.trim()) { e.preventDefault(); pasteHtml(html); return; }
      if (text) { e.preventDefault(); document.execCommand('insertText', false, text); changed(); }
    });
    body.addEventListener('dragover', function (e) { if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.types || [], function (t) { return t === 'Files'; })) e.preventDefault(); });
    body.addEventListener('drop', function (e) {
      const files = Array.prototype.filter.call((e.dataTransfer && e.dataTransfer.files) || [], function (f) { return /^image\//.test(f.type); });
      if (!files.length) return;
      e.preventDefault();
      const pos = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
      if (pos && inBody(pos.startContainer)) lastRange = pos;
      insertImages(files);
    });
    body.addEventListener('input', changed);
    body.addEventListener('blur', function () { opts.onBlur && opts.onBlur(); });

    document.addEventListener('selectionchange', onSel);
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older engines */ }
    setHtml(opts.html || '');
    if (opts.minHeight) body.style.minHeight = opts.minHeight;

    function destroy() { destroyed = true; stopEditing(); document.removeEventListener('selectionchange', onSel); if (paintRaf) cancelAnimationFrame(paintRaf); }
    const el = h('div', { class: 'rte' + (full ? '' : ' rte-basic') }, bar, body);
    const keepsEditing = function (n) { return !!(n && n.nodeType === 1 && (el.contains(n) || n.closest('.menu, .overlay'))); };
    const onOutside = function (e) { if (!keepsEditing(e.target)) stopEditing(); };
    function stopEditing() {
      el.classList.remove('editing');
      document.removeEventListener('mousedown', onOutside, true); document.removeEventListener('focusin', onOutside, true);
    }
    if (!full) {
      el.addEventListener('focusin', function () {
        el.classList.add('editing');
        document.addEventListener('mousedown', onOutside, true); document.addEventListener('focusin', onOutside, true);
      });
      // blur() to nowhere (Escape) fires no focusin elsewhere
      el.addEventListener('focusout', function () {
        setTimeout(function () { if (document.activeElement === document.body && !document.querySelector('.menu, .overlay')) stopEditing(); }, 0);
      });
    }
    return {
      el: el, body: body, bar: bar, value: value, setHtml: setHtml, isEmpty: isEmpty, destroy: destroy,
      insertText: function (txt) { restore(true); document.execCommand('insertText', false, String(txt || '')); changed(); },
      focus: function (end) {
        body.focus();
        if (end) { const r = document.createRange(); r.selectNodeContents(body); r.collapse(false); const s = document.getSelection(); s.removeAllRanges(); s.addRange(r); }
      }
    };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
