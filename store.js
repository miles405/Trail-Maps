/* Trail Maps: everything saved on this phone. Nothing here talks to the internet.
   Names start with "trail-maps-nav" so other apps on the same web address can't collide. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {});
  const PRE = 'trail-maps-nav';
  let db = null, space = null;
  const EMPTY = () => ({ v: 1, trails: [], junctions: [], rejected: [], landmarks: [], lots: [], pin: null, favs: [], recents: [], game: { points: 0, done: 0, onTime: 0, log: [] } });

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
    async loadMap() { return Object.assign(EMPTY(), await req(db.transaction('kv').objectStore('kv').get('map'))); },
    /* Save the map, plus any new rides, and clear a finished recording: all or nothing */
    saveMap(map, extra) {
      extra = extra || {};
      return this.reopen().then(() => tx(['kv', 'passes', 'sessions', 'fixes'], t => {
        t.objectStore('kv').put(map, 'map');
        (extra.passes || []).forEach(p => t.objectStore('passes').put(p));
        (extra.photos || []).forEach(p => t.objectStore('kv').put(p.data, 'photo_' + p.id));
        if (extra.endSession) wipe(t, extra.endSession);
      }));
    },
    async passes(ids) {
      const s = db.transaction('passes').objectStore('passes');
      return (await Promise.all(ids.map(i => req(s.get(i))))).filter(Boolean);
    },
    async photo(id) { await this.reopen(); return req(db.transaction('kv').objectStore('kv').get('photo_' + id)); },
    // Rides no trail uses any more (only run at start-up, so Undo always works while the app is open)
    async tidy(map) {
      const keep = new Set(map.trails.flatMap(t => t.passIds || []));
      const all = await req(db.transaction('passes').objectStore('passes').getAllKeys());
      const drop = all.filter(k => !keep.has(k));
      if (drop.length) await tx(['passes'], t => { drop.forEach(k => t.objectStore('passes').delete(k)); });
      const pics = new Set((map.landmarks || []).map(l => 'photo_' + l.photo));
      const old = (await req(db.transaction('kv').objectStore('kv').getAllKeys())).filter(k => String(k).startsWith('photo_') && !pics.has(k));
      if (old.length) await tx(['kv'], t => { old.forEach(k => t.objectStore('kv').delete(k)); });
    },
    /* Recording: each GPS point is written the moment it arrives */
    async startSession(s) { await this.reopen(); return tx(['sessions'], t => { t.objectStore('sessions').put(s); }); },
    async addFix(sid, p) { await this.reopen(); return tx(['fixes'], t => { t.objectStore('fixes').add({ sid, ...p }); }); },
    async sessions() { return req(db.transaction('sessions').objectStore('sessions').getAll()); },
    async fixes(sid) { return req(db.transaction('fixes').objectStore('fixes').index('sid').getAll(sid)); },
    dropSession(sid) { return tx(['sessions', 'fixes'], t => wipe(t, sid)); },

    settings: Object.assign({ theme: 'auto', radius: 30, satellite: false, gps: false, lots: true, voice: true, alerts: true, rideMins: 15, rideEnd: 'back', space: 'home', welcomed: false }, readLS()),
    set(k, v) { this.settings[k] = v; try { localStorage.setItem(PRE + ':settings', JSON.stringify(this.settings)); } catch (e) { /* private mode */ } },

    async backup() {
      const map = await this.loadMap(), ids = map.trails.flatMap(t => t.passIds || []), photos = [];
      for (const l of map.landmarks) if (l.photo) { const data = await this.photo(l.photo); if (data) photos.push({ id: l.photo, data }); }
      return { app: 'Trail Maps', format: 1, made: new Date().toISOString(), version: TM.VERSION, practice: space !== 'home', map, passes: await this.passes(ids), photos };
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
      const word = x => typeof x === 'string' && /^\w+$/.test(x);
      const photos = (Array.isArray(b.photos) ? b.photos : []).filter(p => p && word(p.id) && typeof p.data === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.data)), pics = new Set(photos.map(p => p.id));
      const adr = a => a && ids.has(a.trail) && num(a.num) ? { trail: a.trail, num: Math.round(a.num) } : null;
      for (const l of b.map.landmarks || []) {
        if (!l || !word(l.id) || ids.has(l.id) || !pt(l.pos)) throw new Error('This backup file is damaged, so nothing was changed.');
        ids.add(l.id);
        map.landmarks.push({ id: l.id, pos: [l.pos[0], l.pos[1]], name: String(l.name || 'Landmark').slice(0, 60), icon: word(l.icon) ? l.icon : 'place', note: String(l.note || '').slice(0, 1000), addr: adr(l.addr), photo: pics.has(l.photo) ? l.photo : null, created: num(l.created) ? l.created : Date.now() });
      }
      for (const l of b.map.lots || []) {
        if (!l || !word(l.id) || ids.has(l.id) || !adr(l) || !pt(l.pos) || !pt(l.front) || !Array.isArray(l.rect) || l.rect.length !== 4 || !l.rect.every(pt)) throw new Error('This backup file is damaged, so nothing was changed.');
        ids.add(l.id); map.lots.push({ id: l.id, ...adr(l), name: String(l.name || '').slice(0, 60), rect: l.rect, front: l.front, pos: l.pos, w: num(l.w) ? l.w : 80, d: num(l.d) ? l.d : 100 });
      }
      if (b.map.pin && pt(b.map.pin.pos)) map.pin = { pos: b.map.pin.pos, at: num(b.map.pin.at) ? b.map.pin.at : Date.now() };
      map.favs = (Array.isArray(b.map.favs) ? b.map.favs : []).filter(i => ids.has(i));
      map.recents = (Array.isArray(b.map.recents) ? b.map.recents : []).filter(x => x && num(x.at) && (x.id ? ids.has(x.id) : pt(x.pos))).map(x => x.id ? { id: x.id, at: x.at } : { pos: x.pos, at: x.at }).slice(0, 20);
      // Delivery points. Older backups have none, and then the points on this phone stay as they are.
      const w = b.map.game, whole = x => num(x) ? Math.max(0, Math.round(x)) : 0;
      if (w && typeof w === 'object') map.game = { points: whole(w.points), done: whole(w.done), onTime: whole(w.onTime), log: (Array.isArray(w.log) ? w.log : []).filter(x => x && num(x.at)).slice(0, 20).map(x => ({ at: x.at, item: String(x.item || '').slice(0, 40), to: String(x.to || '').slice(0, 60), pts: whole(x.pts), late: !!x.late })) }; else delete map.game;
      return { map, passes, photos, made: b.made, practice: !!b.practice };
    }
  };
  function wipe(t, sid) {
    t.objectStore('sessions').delete(sid);
    const c = t.objectStore('fixes').index('sid').openKeyCursor(IDBKeyRange.only(sid));
    c.onsuccess = () => { if (c.result) { t.objectStore('fixes').delete(c.result.primaryKey); c.result.continue(); } };
  }
  function readLS() { try { return JSON.parse(localStorage.getItem(PRE + ':settings')) || {}; } catch (e) { return {}; } }
})();
