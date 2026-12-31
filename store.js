/* Trail Maps: everything saved on this phone. Nothing here talks to the internet.
   Names start with "trail-maps-nav" so other apps on the same web address can't collide. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {});
  const PRE = 'trail-maps-nav';
  let db = null, space = null;
  const EMPTY = () => ({ v: 1, trails: [], junctions: [], rejected: [] });

  function open(name) {
    return new Promise((ok, no) => {
      const r = indexedDB.open(PRE + '-' + name, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('kv');
        d.createObjectStore('passes', { keyPath: 'id' });
        d.createObjectStore('sessions', { keyPath: 'id' });
        d.createObjectStore('fixes', { autoIncrement: true }).createIndex('sid', 'sid');
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('Storage is busy in another tab'));
    });
  }
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  // The change counts only when the phone says the whole transaction is finished
  function tx(stores, fn, mode) {
    return new Promise((ok, no) => {
      let t, out;
      try { t = db.transaction(stores, mode || 'readwrite', { durability: 'strict' }); } catch (e) { return no(e); }
      t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Save was cancelled'));
      out = fn(t);
    });
  }

  TM.store = {
    EMPTY,
    get space() { return space; },
    async use(name) { if (db) db.close(); db = await open(name); space = name; db.onclose = () => { db = null; }; },
    async reopen() { if (!db) db = await open(space); },
    async loadMap() { return (await req(db.transaction('kv').objectStore('kv').get('map'))) || EMPTY(); },
    /* Save the map, plus any new rides, and clear a finished recording: all or nothing */
    saveMap(map, extra) {
      extra = extra || {};
      return this.reopen().then(() => tx(['kv', 'passes', 'sessions', 'fixes'], t => {
        t.objectStore('kv').put(map, 'map');
        (extra.passes || []).forEach(p => t.objectStore('passes').put(p));
        if (extra.endSession) wipe(t, extra.endSession);
      }));
    },
    async passes(ids) {
      const s = db.transaction('passes').objectStore('passes');
      return (await Promise.all(ids.map(i => req(s.get(i))))).filter(Boolean);
    },
    // Rides no trail uses any more (only run at start-up, so Undo always works while the app is open)
    async tidy(map) {
      const keep = new Set(map.trails.flatMap(t => t.passIds || []));
      const all = await req(db.transaction('passes').objectStore('passes').getAllKeys());
      const drop = all.filter(k => !keep.has(k));
      if (drop.length) await tx(['passes'], t => { drop.forEach(k => t.objectStore('passes').delete(k)); });
    },
    /* Recording: each GPS point is written the moment it arrives */
    async startSession(s) { await this.reopen(); return tx(['sessions'], t => { t.objectStore('sessions').put(s); }); },
    async addFix(sid, p) { await this.reopen(); return tx(['fixes'], t => { t.objectStore('fixes').add({ sid, ...p }); }); },
    async sessions() { return req(db.transaction('sessions').objectStore('sessions').getAll()); },
    async fixes(sid) { return req(db.transaction('fixes').objectStore('fixes').index('sid').getAll(sid)); },
    dropSession(sid) { return tx(['sessions', 'fixes'], t => wipe(t, sid)); },

    settings: Object.assign({ theme: 'auto', radius: 30, satellite: false, gps: false, space: 'home', welcomed: false }, readLS()),
    set(k, v) { this.settings[k] = v; try { localStorage.setItem(PRE + ':settings', JSON.stringify(this.settings)); } catch (e) { /* private mode */ } },

    async backup() {
      const map = await this.loadMap(), ids = map.trails.flatMap(t => t.passIds || []);
      return { app: 'Trail Maps', format: 1, made: new Date().toISOString(), version: TM.VERSION, practice: space !== 'home', map, passes: await this.passes(ids) };
    },
    check(b) {
      if (!b || b.app !== 'Trail Maps' || !b.map || !Array.isArray(b.map.trails)) throw new Error("This isn't a Trail Maps backup file.");
      if (b.format > 1) throw new Error('This backup came from a newer version of Trail Maps. Update the app first, then import it.');
      const num = x => typeof x === 'number' && isFinite(x), pt = p => Array.isArray(p) && num(p[0]) && num(p[1]) && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 180;
      const ids = new Set();
      const map = EMPTY();
      for (const t of b.map.trails) {
        if (typeof t.id !== 'string' || !/^\w+$/.test(t.id) || ids.has(t.id) || !Array.isArray(t.line) || t.line.length < 2 || !t.line.every(pt)) throw new Error('This backup file is damaged, so nothing was changed.');
        ids.add(t.id);
        map.trails.push({ ...t, name: String(t.name || 'Trail').slice(0, 60), dir: ['both', 'forward', 'reverse'].includes(t.dir) ? t.dir : 'both', open: t.open !== false, limit: num(t.limit) ? Math.max(1, Math.min(60, t.limit)) : 10, passIds: (t.passIds || []).filter(x => typeof x === 'string'), rides: num(t.rides) ? t.rides : 1 });
      }
      for (const j of b.map.junctions || []) {
        if (typeof j.id !== 'string' || !/^\w+$/.test(j.id) || !pt(j.pos) || !Array.isArray(j.members) || !j.members.every(m => ids.has(m.trail) && num(m.m))) throw new Error('This backup file is damaged, so nothing was changed.');
        map.junctions.push(j);
      }
      map.rejected = (b.map.rejected || []).filter(r => pt(r.pos) && Array.isArray(r.trails));
      const passes = (b.passes || []).filter(p => p && typeof p.id === 'string' && Array.isArray(p.points));
      return { map, passes, made: b.made, practice: !!b.practice };
    }
  };
  function wipe(t, sid) {
    t.objectStore('sessions').delete(sid);
    const c = t.objectStore('fixes').index('sid').openKeyCursor(IDBKeyRange.only(sid));
    c.onsuccess = () => { if (c.result) { t.objectStore('fixes').delete(c.result.primaryKey); c.result.continue(); } };
  }
  function readLS() { try { return JSON.parse(localStorage.getItem(PRE + ':settings')) || {}; } catch (e) { return {}; } }
})();
