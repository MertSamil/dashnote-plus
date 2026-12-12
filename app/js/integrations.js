/* Optional integrations. Nothing runs unless enabled in Settings. */
(function (root) {
  const DN = root.DN = root.DN || {};
  const S = function () { return DN.store; };

  // ================= Azure DevOps =========================================
  const ado = DN.ado = {};

  ado.DEFAULT_WIQL = "SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] NOT IN ('Closed','Done','Removed') AND [System.WorkItemType] IN ('Product Backlog Item','Task','Bug','User Story') ORDER BY [System.ChangedDate] DESC";

  ado.baseUrl = function (cfg) {
    let org = String(cfg.org || '').trim().replace(/\/+$/, '');
    if (!org) throw new Error('ado-no-org');
    if (!/^https?:\/\//i.test(org)) org = 'https://dev.azure.com/' + org;
    return org;
  };
  function headers(cfg, json) {
    const h = { 'Authorization': 'Basic ' + btoa(':' + (cfg.pat || '')), 'Accept': 'application/json' };
    if (json) h['Content-Type'] = json;
    return h;
  }
  function call(req) { return S().adapter.http(req); }
  function parse(res) {
    if (res.status === 401 || res.status === 203) throw new Error('ado-auth');
    if (res.status === 403) throw new Error('ado-forbidden');
    if (res.status === 404) throw new Error('ado-notfound');
    if (!res.ok) { let m = ''; try { m = JSON.parse(res.text).message || ''; } catch (e) { /* not json */ } throw new Error('ado-http:' + res.status + (m ? ' ' + m : '')); }
    try { return JSON.parse(res.text); } catch (e) { throw new Error('ado-auth'); } // HTML sign-in page
  }
  function api(cfg) { return 'api-version=' + encodeURIComponent(cfg.apiVersion || '7.1'); }

  ado.testConnection = function (cfg) {
    const base = ado.baseUrl(cfg);
    if (!cfg.pat) return Promise.reject(new Error('ado-no-pat'));
    return call({ url: base + '/_apis/projects?$top=1&' + api(cfg), method: 'GET', headers: headers(cfg) }).then(parse).then(function (j) { return { projects: j.count != null ? j.count : (j.value || []).length }; });
  };

  ado.stripHtml = function (html) {
    return String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
  };
  ado.mapState = function (state) {
    const s = String(state || '').toLowerCase();
    if (['done', 'closed', 'resolved', 'completed', 'removed'].indexOf(s) >= 0) return 'done';
    if (['active', 'in progress', 'committed', 'approved', 'doing'].indexOf(s) >= 0) return 'doing';
    return 'todo';
  };
  ado.mapPriority = function (p) { return ({ 1: 'urgent', 2: 'high', 3: 'normal', 4: 'low' })[p] || 'normal'; };
  ado.itemUrl = function (cfg, id, project) {
    return ado.baseUrl(cfg) + '/' + encodeURIComponent(project || cfg.project || '') + '/_workitems/edit/' + id;
  };

  ado.fetchItems = function (cfg) {
    const base = ado.baseUrl(cfg);
    if (!cfg.pat) return Promise.reject(new Error('ado-no-pat'));
    const proj = cfg.project ? '/' + encodeURIComponent(cfg.project) : '';
    const wiql = (cfg.wiql && cfg.wiql.trim()) || ado.DEFAULT_WIQL;
    return call({ url: base + proj + '/_apis/wit/wiql?' + api(cfg), method: 'POST', headers: headers(cfg, 'application/json'), body: JSON.stringify({ query: wiql }) })
      .then(parse).then(function (j) {
        const ids = (j.workItems || []).map(function (w) { return w.id; }).slice(0, 500);
        if (!ids.length) return [];
        const chunks = [];
        for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
        const fields = ['System.Title', 'System.State', 'System.WorkItemType', 'System.Description', 'Microsoft.VSTS.Common.Priority', 'System.Tags', 'System.TeamProject', 'System.Rev'].join(',');
        return Promise.all(chunks.map(function (c) {
          return call({ url: base + '/_apis/wit/workitems?ids=' + c.join(',') + '&fields=' + fields + '&' + api(cfg), method: 'GET', headers: headers(cfg) }).then(parse).then(function (r) { return r.value || []; });
        })).then(function (parts) { return [].concat.apply([], parts); });
      });
  };

  /** Pull work items into tasks. Returns {added, updated}. */
  ado.sync = function () {
    const st = S(), cfg = st.state.settings.ado;
    return ado.fetchItems(cfg).then(function (items) {
      let added = 0, updated = 0;
      const projCache = {};
      const ensureProject = function (name) {
        name = name || cfg.project || 'Azure DevOps';
        if (projCache[name]) return projCache[name];
        let p = st.live('projects').find(function (x) { return x.name === name && x.ado; });
        if (!p) p = st.add('projects', { name: name, color: 'blue', ado: true }, true);
        return (projCache[name] = p.id);
      };
      st.untracked(function () { items.forEach(function (it) {
        const f = it.fields || {};
        const rev = f['System.Rev'] || it.rev || 0;
        const existing = st.state.tasks.find(function (t) { return t.adoId === it.id; });
        const tags = String(f['System.Tags'] || '').split(';').map(function (x) { return x.trim(); }).filter(Boolean);
        const fresh = {
          title: '[' + (f['System.WorkItemType'] || 'WI') + ' ' + it.id + '] ' + (f['System.Title'] || ''),
          body: ado.stripHtml(f['System.Description']),
          status: ado.mapState(f['System.State']),
          priority: ado.mapPriority(f['Microsoft.VSTS.Common.Priority']),
          tags: tags, adoId: it.id, adoRev: rev, adoState: f['System.State'] || '', adoProject: f['System.TeamProject'] || cfg.project || ''
        };
        if (existing) {
          if (existing.deletedAt) return;
          if ((existing.adoRev || 0) < rev) {
            st.update('tasks', existing.id, {
              title: fresh.title, body: fresh.body || existing.body, status: fresh.status, priority: fresh.priority,
              tags: Array.from(new Set(existing.tags.concat(tags))), adoRev: rev, adoState: fresh.adoState
            }, true);
            updated++;
          }
        } else {
          fresh.projectId = ensureProject(fresh.adoProject);
          fresh.due = ''; fresh.dueTime = '';
          // Imported work was not worked on here, so it carries no timing and no completion date.
          fresh.startedAt = null; fresh.runningSince = null; fresh.completedAt = null;
          st.add('tasks', fresh, true);
          added++;
        }
      }); });
      st.patchSettings('ado', { lastSync: Date.now() });
      st.emit({ op: 'import' });
      return { added: added, updated: updated, total: items.length };
    });
  };

  /** Opt-in: push status change of a linked task to Azure DevOps. Never throws; resolves {ok, error?}. */
  ado.pushStatus = function (task) {
    const cfg = S().state.settings.ado;
    if (!cfg.enabled || !cfg.pushStatus || !task || !task.adoId || !cfg.pat) return Promise.resolve({ skipped: true });
    const state = task.status === 'done' ? cfg.stateDone : task.status === 'doing' ? cfg.stateDoing : cfg.stateTodo;
    if (!state) return Promise.resolve({ skipped: true });
    let base;
    try { base = ado.baseUrl(cfg); } catch (e) { return Promise.resolve({ skipped: true }); }
    return call({
      url: base + '/_apis/wit/workitems/' + task.adoId + '?' + api(cfg), method: 'PATCH', headers: headers(cfg, 'application/json-patch+json'),
      body: JSON.stringify([{ op: 'add', path: '/fields/System.State', value: state }])
    }).then(parse).then(function (r) {
      S().update('tasks', task.id, { adoRev: r.rev || task.adoRev, adoState: state }, true);
      return { ok: true };
    }).catch(function (e) { return { ok: false, error: e.message }; });
  };

  // ================= Calendar (ICS) =======================================
  const cal = DN.cal = {};
  cal.fetch = function (url) {
    if (!/^https?:\/\//i.test(url || '')) return Promise.reject(new Error('ics-url'));
    return S().adapter.http({ url: url, method: 'GET', headers: { 'Accept': 'text/calendar,*/*' } }).then(function (res) {
      if (!res.ok) throw new Error('ics-http:' + res.status);
      if (res.text.indexOf('BEGIN:VCALENDAR') < 0) throw new Error('ics-invalid');
      return cal.setFromText(res.text, url);
    });
  };
  cal.setFromText = function (text, url) {
    if (String(text).indexOf('BEGIN:VCALENDAR') < 0) throw new Error('ics-invalid');
    const events = DN.ics.parse(text);
    S().patchSettings('ics', { events: events, lastFetch: Date.now(), url: url != null ? url : S().state.settings.ics.url });
    S().emit({ coll: 'settings', op: 'update' });
    return events;
  };
  cal.upcoming = function (limit) {
    const evs = (S().state.settings.ics.events || []);
    const from = Date.now() - 2 * 3600e3;
    return evs.filter(function (e) { return e.end >= from; }).slice(0, limit || 20);
  };

  // ================= Mobile Inbox Bridge (inbox.md) ========================
  const inbox = DN.inbox = {};
  inbox.importText = function (text) {
    const st = S();
    const cfg = (st.state.settings && st.state.settings.inbox) || {};
    const known = new Set(Array.isArray(cfg.importedHashes) ? cfg.importedHashes : []);
    const parsed = DN.graph && DN.graph.parseInboxLines ? DN.graph.parseInboxLines(text) : [];
    const fresh = [];
    st.untracked(function () {
      parsed.forEach(function (item) {
        if (known.has(item.hash)) return;
        known.add(item.hash);
        const q = DN.util.parseQuick(item.line, st.live('projects'));
        const title = (q.title || item.line).slice(0, 300);
        if (!title) return;
        st.add('tasks', {
          title: title,
          body: '',
          projectId: q.projectId || null,
          status: 'todo',
          priority: q.priority || 'normal',
          due: q.due || '',
          dueTime: q.dueTime || '',
          tags: q.tags || [],
          repeat: q.repeat || null
        }, true);
        fresh.push(item);
      });
    });
    const nextHashes = Array.from(known).slice(-500);
    st.patchSettings('inbox', { importedHashes: nextHashes, lastSync: Date.now() });
    if (fresh.length) st.emit({ coll: 'tasks', op: 'import' });
    return { added: fresh.length, skipped: parsed.length - fresh.length, raws: fresh.map(function (x) { return x.raw; }) };
  };

  inbox.syncNow = async function (opts) {
    opts = opts || {};
    const st = S();
    const cfg = (st.state.settings && st.state.settings.inbox) || {};
    const api = root.dashAPI;
    let totalAdded = 0;
    if (api && api.syncInboxFile && cfg.localPath) {
      const local = await api.syncInboxFile();
      if (local && local.ok && local.text) {
        const res = inbox.importText(local.text);
        totalAdded += res.added;
        if (cfg.clearAfterImport && res.raws.length && api.markInboxFileDone) {
          await api.markInboxFileDone(res.raws).catch(function () {});
        }
      }
    }
    if (api && api.cloud && api.cloud.pullInbox && cfg.useCloud) {
      try {
        const cloud = await api.cloud.pullInbox();
        if (cloud && cloud.found && cloud.text) {
          const res = inbox.importText(cloud.text);
          totalAdded += res.added;
        }
      } catch (e) {
        if (!opts.quiet) throw e;
      }
    }
    return { added: totalAdded };
  };
})(typeof window !== 'undefined' ? window : globalThis);
