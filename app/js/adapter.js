/* Storage adapters. Interface: load() -> Promise<state|null>, save(partial) -> Promise, onExternalChange(cb), kind */
(function (root) {
  const DN = root.DN = root.DN || {};
  const KEY = 'dashnote.v1', BKEY = 'dashnote.v1.bak';

  function makeLocal() {
    let ok = true, mem = null, lastRaw = null; // mem: last known full state; lastRaw: its serialized, known-valid form
    try { localStorage.setItem('dn.probe', '1'); localStorage.removeItem('dn.probe'); } catch (e) { ok = false; }
    const listeners = [];
    if (ok) {
      window.addEventListener('storage', function (e) {
        if (e.key !== KEY || !e.newValue) return;
        try { const s = JSON.parse(e.newValue); mem = s; lastRaw = e.newValue; listeners.forEach(function (cb) { cb(s); }); } catch (x) { /* ignore */ }
      });
    }
    function read() {
      if (!ok) return mem;
      let raw = localStorage.getItem(KEY);
      if (raw) { try { const s = JSON.parse(raw); lastRaw = raw; return s; } catch (e) { /* corrupt: try backup */ } }
      raw = localStorage.getItem(BKEY);
      if (raw) { try { return JSON.parse(raw); } catch (e) { /* give up */ } }
      return null;
    }
    return {
      kind: 'browser', persistent: ok,
      load: function () { mem = read(); return Promise.resolve(mem); },
      save: function (partial) {
        // Merge into the cached state instead of re-reading and re-parsing localStorage on every save.
        const next = Object.assign({}, mem || read() || {}, partial);
        mem = next;
        if (!ok) return Promise.resolve();
        try {
          const raw = JSON.stringify(next);
          if (lastRaw) localStorage.setItem(BKEY, lastRaw);
          localStorage.setItem(KEY, raw);
          lastRaw = raw;
        } catch (e) { DN.onSaveError && DN.onSaveError(e); return Promise.reject(e); }
        return Promise.resolve();
      },
      onExternalChange: function (cb) { listeners.push(cb); },
      http: function (req) {
        return fetch(req.url, { method: req.method || 'GET', headers: req.headers || {}, body: req.body }).then(function (r) {
          return r.text().then(function (text) { return { status: r.status, ok: r.ok, text: text }; });
        });
      }
    };
  }

  function makeElectron(api) {
    const listeners = [];
    api.onExternalChange && api.onExternalChange(function (partial) { listeners.forEach(function (cb) { cb(partial); }); });
    return {
      kind: 'electron', persistent: true,
      load: function () { return api.load(); },
      save: function (partial) { return api.save(partial); },
      onExternalChange: function (cb) { listeners.push(cb); },
      http: function (req) { return api.http(req); }
    };
  }

  DN.makeAdapter = function () {
    return root.dashAPI ? makeElectron(root.dashAPI) : makeLocal();
  };
})(typeof window !== 'undefined' ? window : globalThis);
