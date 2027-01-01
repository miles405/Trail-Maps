/* Trail Maps: screens and buttons. */
(function () {
  'use strict';
  const TM = self.TM, G = TM.geo, N = TM.net, st = TM.store, M = TM.map, D = TM.fmtDist;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PATHS = {
    loop: 'M17 4l3 3-3 3M20 7H9a5 5 0 00-5 5M7 20l-3-3 3-3M4 17h11a5 5 0 005-5', bag: 'M5 8h14l1 12H4zM8.500 11V7.500a3.500 3.500 0 017 0V11',
    x: 'M6 6l12 12M18 6L6 18', gear: 'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5M15 5v4M9 10v4M13 15v4', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16.5 16.5L21 21',
    next: 'M9 5l7 7-7 7', warn: 'M12 4L2.5 20h19zM12 10v5M12 17.6v.2', layers: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5', me: 'M20.5 3.5L3 11l7.5 2.5L13 21z',
    ride: 'M4 18c5 0 3-6 8-6s3-6 8-6M4 18v.01M20 6v.01', cut: 'M6 4v16M18 4v16M6 12h12', draw: 'M4 20l1-5L16 4l4 4L9 19z', del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-4', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h4',
    joint: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v6M12 15v6M3 12h6M15 12h6', move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', join: 'M5 5l7 7M19 5l-7 7M12 12v8M9 17l3 3 3-3', out: 'M12 15V3M8 7l4-4 4 4M5 13v7h14v-7', in: 'M12 3v12M8 11l4 4 4-4M5 13v7h14v-7', star: 'M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z', pin: 'M12 20c-1-5-5-6.5-5-10.5a5 5 0 0110 0c0 4-4 5.500-5 10.500zM12 9.500v.1', route: 'M5 20v-8a4 4 0 014-4h10M14 3l5 5-5 5', plus: 'M12 5v14M5 12h14', list: 'M9 6h11M9 12h11M9 18h11M4.5 6v.1M4.5 12v.1M4.5 18v.1', lot: 'M4 11l8-6 8 6M6.500 10v9h11v-9', phone: 'M7 3h10v18H7zM11 18h2', sound: 'M4 9.500v5h3.500L12 18V6L7.500 9.500zM15.500 9a4 4 0 010 6M18 6.500a8 8 0 010 11', mute: 'M4 9.500v5h3.500L12 18V6L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5'
  };
  const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`;
  const S = { map: null, lay: null, sugg: [], isl: [], undo: [], redo: [], view: 'home', p: {}, rec: null, fix: null, follow: false, gpsMsg: '', q: '', sim: null, detent: 1, saveErr: false, update: null };
  const R = () => st.settings.radius * G.FT;
  const trail = id => S.map.trails.find(t => t.id === id), joint = id => S.map.junctions.find(j => j.id === id);
  const practice = () => st.space !== 'home';
  const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const names = ids => { const a = ids.map(i => (trail(i) || { name: '?' }).name); return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
  const uniq = a => [...new Set(a)];

  /* ---------- saving, undo ---------- */
  function recompute() {
    S.lay = N.layout(S.map); S.isl = N.islands(S.map, S.lay); S.sugg = N.suggest(S.map, R());
    M.draw(S.map, S.lay, S.isl, S.sugg); drawPin(); buttons();
  }
  let chain = Promise.resolve();
  function persist(extra) {
    const m = S.map;
    chain = chain.then(() => st.saveMap(m, extra)).then(() => { S.saveErr = false; top(); return true; }, e => { console.error(e); S.saveErr = true; top(); return false; });
    return chain;
  }
  let lastKey = null, lastAt = 0;
  function commit(next, label, o) {
    o = o || {};
    if (!(o.key && o.key === lastKey && Date.now() - lastAt < 4000)) S.undo.push({ map: S.map, label, all: o.all });
    lastKey = o.key || null; lastAt = Date.now();
    if (S.undo.length > 50) S.undo.shift();
    S.redo = []; S.map = TM.lots.assign({ ...S.map, ...next }); recompute();
    if (label) toast(label, 'Undo', undo);
    return persist(o.extra);
  }
  const patchTrail = (id, p) => ({ trails: S.map.trails.map(t => t.id === id ? { ...t, ...p } : t) });
  function swap(from, to, word, back) {
    const u = from.pop(); if (!u) return;
    to.push({ map: S.map, label: u.label, all: u.all });
    // Pins, favorites, recents and points aren't edits, so undo leaves them as they are now
    S.map = u.all ? u.map : { ...u.map, pin: S.map.pin, favs: S.map.favs, recents: S.map.recents, game: S.map.game }; lastKey = null; recompute(); persist();
    toast(word + (u.label ? ': ' + u.label : ''), ...back);
    if ((S.p.id && !trail(S.p.id) && !joint(S.p.id) && !lm(S.p.id) && !lot(S.p.id)) || (S.view === 'pin' && !S.map.pin) || !['home', 'trail', 'joint', 'settings', 'lm', 'pin', 'lot'].includes(S.view)) show('home'); else render();
  }
  const undo = () => swap(S.undo, S.redo, 'Undone', ['Redo', redo]);
  const redo = () => swap(S.redo, S.undo, 'Redone', ['Undo', undo]);
  function newLine(id, line, shift) {
    const map = { ...S.map, ...patchTrail(id, { line }) }, r = N.reanchor(map, id, R(), shift);
    return { trails: map.trails, junctions: r.junctions, lost: r.lost.length };
  }

  /* ---------- small things ---------- */
  let tt;
  function toast(text, btn, fn) {
    const e = $('#toast'); e.innerHTML = `<div><span>${esc(text)}</span>${btn ? `<button>${btn}</button>` : ''}</div>`; e.className = 'on';
    if (btn) e.querySelector('button').onclick = () => { e.className = ''; fn(); };
    clearTimeout(tt); tt = setTimeout(() => (e.className = ''), btn ? 7000 : 4000);
  }
  function ask(title, text, acts) {
    return new Promise(ok => {
      const d = $('#ask'); if (d.open) d.close();
      d.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts">${acts.map((a, i) => `<button class="btn wide ${a[1] || ''}" data-i="${i}">${esc(a[0])}</button>`).join('')}</div>`;
      d.oncancel = e => { e.preventDefault(); };
      d.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { d.close(); ok(+b.dataset.i); } };
      d.showModal();
    });
  }
  function theme() {
    const t = st.settings.theme, dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name=theme-color]').content = dark ? '#2b3a31' : '#e6eedb';
    M.theme(dark, st.settings.satellite && !practice() && navigator.onLine);
  }

  /* ---------- keep the screen awake ---------- */
  let lock = null; const wake = { want: false, ok: false };
  async function keepAwake(on) {
    wake.want = on;
    if (!on) { if (lock) lock.release().catch(() => {}); lock = null; wake.ok = false; return; }
    if (lock && !lock.released) return;
    try { lock = await navigator.wakeLock.request('screen'); wake.ok = true; lock.onrelease = () => { wake.ok = false; if (wake.want && !document.hidden) keepAwake(true); liveStats(); }; }
    catch (e) { wake.ok = false; }
    if (!wake.want && lock) { lock.release().catch(() => {}); lock = null; }
    liveStats(); if (S.view === 'record') size();
  }

  /* ---------- GPS ---------- */
  let watch = null;
  function gpsOn() {
    if (practice() || watch !== null) return;
    if (!navigator.geolocation) { S.gpsMsg = 'This browser has no GPS.'; return; }
    S.gpsMsg = 'Finding you…';
    watch = navigator.geolocation.watchPosition(p => {
      const c = p.coords; S.gpsMsg = '';
      if (!st.settings.gps) st.set('gps', true);
      onFix({ t: p.timestamp, lng: +c.longitude.toFixed(7), lat: +c.latitude.toFixed(7), acc: Math.round(c.accuracy * 10) / 10, spd: c.speed == null || c.speed < 0 ? null : +c.speed.toFixed(2), hdg: c.heading == null || isNaN(c.heading) || c.heading < 0 ? null : Math.round(c.heading) });
    }, e => {
      if (e.code === 1) {
        S.gpsMsg = 'Location is turned off for this app.'; gpsOff(); S.follow = false; buttons();
        ask('Turn on location', isIOS ? 'Trail Maps needs your location to work.\n\n1. Open iPhone Settings.\n2. Tap Privacy & Security, then Location Services.\n3. Make sure Location Services is on.\n4. Tap Safari Websites, choose "While Using the App", and turn on Precise Location.\n5. Come back, close Trail Maps fully and open it again.' : 'Trail Maps needs your location to work. Allow location for this site in your browser settings, then try again.', [['OK', 'go']]);
      } else S.gpsMsg = 'No GPS signal right now.';
      liveStats();
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function gpsOff() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; }

  function onFix(p) {
    const old = S.fix; S.fix = p; S.fixAt = Date.now();
    if (S.nav) navFix(p); else M.me(p, (p.spd || 0) > 0.8);
    spotInfo();
    if (S.view === 'route' && S.plan.from.kind === 'me' && (!S.plan.res || S.plan.res.wait || G.distLL(S.plan.base, [p.lng, p.lat]) > 12)) { const first = !S.plan.res || S.plan.res.wait; solve(); render(); drawRoute(first); }
    if (S.view === 'free' || S.view === 'dash') funFix(p);
    if (S.wantHere && !practice()) { if (S.view !== 'home' || Date.now() - S.wantHere > 30000) S.wantHere = 0; else if (p.acc <= 12 || (p.acc <= 30 && Date.now() - S.wantHere > 6000)) here(p); }
    if (S.follow) {
      if (!old || S.firstFollow) { S.firstFollow = false; S.fz = Math.max(M.gl.getZoom(), 17.5); M.go([p.lng, p.lat], S.fz); }
      else M.go([p.lng, p.lat], S.fz || M.gl.getZoom(), 700);
    }
    const r = S.rec;
    if (r && r.on && p.t >= r.started - 3000) {
      r.points.push(p);
      st.addFix(r.id, p).then(() => { if (r.failed) { r.failed = false; S.saveErr = false; top(); } }, e => { console.error(e); r.failed = true; S.saveErr = true; top(); });
      const g = r.last;
      if (p.acc <= 20) {
        if (!g) { r.last = p; r.line.push([p.lng, p.lat]); }
        else {
          const d = G.distLL([g.lng, g.lat], [p.lng, p.lat]), dt = Math.max((p.t - g.t) / 1000, 0.2);
          if (d > 2 && d / dt < 20 && !(p.spd != null && p.spd < 0.6 && d < 8)) { r.dist += d; r.last = p; r.line.push([p.lng, p.lat]); }
          else if (d / dt < 20 && d <= 2) g.t = p.t;
          else if (d / dt >= 20 && ++r.odd > 4) { r.last = p; r.odd = 0; r.line.push([p.lng, p.lat]); }
          if (d / dt < 20) r.odd = 0;
        }
        M.live(r.line);
      }
      liveStats();
    }
  }

  /* ---------- recording ---------- */
  async function record(target) {
    if (S.rec) return;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const r = S.rec = { id: N.uid('rec'), on: true, started: practice() ? 0 : Date.now(), clock: Date.now(), target: target || null, points: [], line: [], dist: 0, last: null, odd: 0 };
    try { await st.startSession({ id: r.id, started: r.clock, target: r.target }); } catch (e) { console.error(e); S.rec = null; toast("Can't record: the phone wouldn't save. Free up some storage and try again."); return; }
    S.follow = true; S.firstFollow = true; keepAwake(true); gpsOn();
    show('record'); buttons(); top();
    if (S.sim) S.sim.wait = false;
  }
  async function stopRec() {
    const r = S.rec; if (!r) return;
    r.on = false; if (S.sim) { S.sim.play = false; top(); }
    keepAwake(false); S.follow = false; buttons();
    finish(r);
  }
  function finish(r) {
    const c = G.cleanPass(r.points);
    if (!c) {
      ask('That recording is too short', "There weren't enough good GPS points to make a trail. Wait until GPS shows about 30 feet or better before you start riding.", [['Keep recording', 'go'], ['Throw it away', 'danger']]).then(i => { if (i === 0) resume(r); else discard(r); });
      return;
    }
    r.clean = c;
    const F = r.form = { mode: 'new', name: '', dir: 'both', open: true, limit: null, touched: false, on: null };
    const cmp = S.map.trails.map(t => ({ t, c: G.compare(t.line, c.line) }));
    if (r.target && trail(r.target)) { const k = cmp.find(x => x.t.id === r.target); F.mode = 'pass'; F.on = r.target; F.cmp = k.c; F.fits = k.c.covered > 0.25 && k.c.inside > 0.6; if (!F.fits) F.mode = 'new'; }
    else { const b = cmp.filter(x => x.c.covered > 0.65 && x.c.inside > 0.7).sort((a, b) => a.c.avg - b.c.avg)[0]; if (b) { F.mode = 'pass'; F.on = b.t.id; F.cmp = b.c; F.fits = true; F.guess = true; } }
    F.sug = G.suggestSpeed([r.points]);
    show('save'); suggestLimit();
    M.live(null); M.draft(c.line); M.fit([c.line], 18.5);
  }
  async function suggestLimit() {
    const r = S.rec, F = r.form;
    if (F.touched) return;
    if (F.mode === 'pass') {
      const t = trail(F.on); F.limit = t.limit;
      const old = await st.passes(t.passIds || []); F.sugAll = G.suggestSpeed(old.map(p => p.points).concat([r.points]));
    } else F.limit = F.sug.mph || 10;
    if (S.view === 'save') render();
  }
  function resume(r) {
    r.on = true; r.started = 0; r.clean = r.form = null; r.last = null; M.draft(null); S.follow = true; S.firstFollow = true;
    keepAwake(true); gpsOn(); show('record'); buttons(); M.live(r.line);
  }
  async function discard(r) {
    try { await st.dropSession(r.id); } catch (e) { console.error(e); }
    S.rec = null; M.live(null); M.draft(null); toast('Recording thrown away'); show('home');
  }
  async function saveRec() {
    const r = S.rec, F = r.form, c = r.clean; if (r.busy) return; r.busy = true;
    const pid = N.uid('pass'), extra = { passes: [{ id: pid, points: r.points }], endSession: r.id };
    let id, done, label;
    if (F.mode === 'pass') {
      const t = trail(F.on); id = t.id;
      const line = G.mergePass(t.line, c.line, t.rides || 1, F.cmp.reversed), n = newLine(id, line);
      n.trails = n.trails.map(x => x.id === id ? { ...x, rides: (x.rides || 1) + 1, passIds: (x.passIds || []).concat(pid), limit: F.limit } : x);
      const lost = n.lost; delete n.lost; label = `Ride ${(t.rides || 1) + 1} averaged into ${t.name}` + (lost ? '. A junction no longer lines up.' : '');
      done = commit(n, label, { extra });
    } else {
      id = N.uid('t'); const name = F.name.trim() || freeName(); label = name + ' saved';
      done = commit({ trails: S.map.trails.concat({ id, name, line: c.line, dir: F.dir, open: F.open, limit: F.limit, passIds: [pid], rides: 1, created: Date.now() }) }, label, { extra });
    }
    if (!(await done)) { r.busy = false; S.undo.pop(); S.map = await st.loadMap().catch(() => S.map); recompute(); $('#toast').className = ''; ask("Couldn't save", 'Your phone refused to save. The recording is still here. Free up some storage, then tap Save again.', [['OK', 'go']]); return; }
    S.rec = null; M.draft(null); M.live(null);
    if (S.sugg.some(s => s.members.some(m => m.trail === id))) show('review', { first: id }); else show('trail', { id });
  }
  const freeName = () => { let n = S.map.trails.length + 1; while (S.map.trails.some(t => t.name === 'Trail ' + n)) n++; return 'Trail ' + n; };
  async function recover() {
    let l; try { l = await st.sessions(); } catch (e) { return false; }
    for (const s of l.sort((a, b) => b.started - a.started)) {
      const pts = await st.fixes(s.id);
      if (pts.length < 5) { await st.dropSession(s.id); continue; }
      const f = pts[0], q = pts[pts.length - 1];
      const i = await ask('Unfinished recording found', `The app closed before this trail was saved. ${pts.length} GPS points are safe, covering ${TM.fmtTime((q.t - f.t) / 1000)}.`, [['Save what I have', 'go'], ['Keep recording'], ['Throw it away', 'danger']]);
      const points = pts.map(({ sid, ...p }) => p);
      const r = S.rec = { id: s.id, on: false, started: 0, clock: s.started, target: s.target, points, line: [], dist: 0, last: null, odd: 0 };
      const c = G.cleanPass(points); if (c) { r.line = c.line.slice(); r.dist = c.length; }
      if (i === 0) finish(r); else if (i === 1) resume(r); else { await discard(r); continue; }
      return true;
    }
    return false;
  }
  function liveStats() {
    const r = S.rec; if (S.view !== 'record' || !r || !r.on) return;
    const p = S.fix, fresh = p && Date.now() - S.fixAt < 8000, e = id => document.getElementById(id); if (!e('r-time')) return;
    const secs = practice() ? (r.points.length ? (r.points[r.points.length - 1].t - r.points[0].t) / 1000 : 0) : (Date.now() - r.clock) / 1000;
    e('r-time').textContent = TM.fmtTime(secs).replace(' sec', 's'); e('r-dist').textContent = D(r.dist);
    let v = fresh && p.spd != null ? p.spd : null;
    if (v == null && fresh && r.points.length > 3) { const b = r.points[r.points.length - 1], a = r.points[r.points.length - 4]; v = G.distLL([a.lng, a.lat], [b.lng, b.lat]) / Math.max(0.5, (b.t - a.t) / 1000); }
    e('r-mph').textContent = v == null ? '--' : Math.round(v / G.MPH);
    const g = e('r-gps'); g.className = !fresh || p.acc > 20 ? 'bad' : '';
    g.textContent = !fresh ? (practice() ? 'Press Play on the pretend rider above' : S.gpsMsg || 'Waiting for GPS…') : `GPS within ${Math.round(p.acc / G.FT)} ft` + (p.acc > 20 ? ': wait for better' : '');
    const w = e('r-wake'); w.className = wake.ok ? '' : 'bad'; w.textContent = wake.ok ? 'Screen stays on' : "Screen may turn off: set iPhone Settings > Display & Brightness > Auto-Lock to Never while you ride";
  }
  setInterval(liveStats, 1000);

  /* ---------- practice rider ---------- */
  let simTimer = null;
  function simStart() {
    S.sim = { ride: 8, reverse: false, mph: 14, quality: 'normal', rate: 4, play: false, open: false, rider: null };
    clearInterval(simTimer); let owed = 0, was = performance.now();
    simTimer = setInterval(() => {
      const s = S.sim, now = performance.now(), dt = Math.min(1, (now - was) / 1000); was = now; if (!s || !s.play) { owed = 0; return; }
      owed += dt * s.rate;
      while (owed >= 1 && s.play) {
        owed--; if (!s.rider) simNew(); s.rider.mph = s.mph; s.rider.quality = s.quality; onFix(s.rider.step(1));
        if (s.rider && s.rider.done) { s.play = false; s.rider = null; top(); if (s.ride !== 'route') toast(S.rec && S.rec.on ? 'End of the trail. Tap Stop.' : 'End of the trail'); }
      }
    }, 100);
  }
  function simNew() {
    const s = S.sim, mine = s.ride === 'route' && S.nav, r = TM.practice.RIDES[s.ride] || TM.practice.RIDES[8], xy = s.path = mine ? S.nav.route.line.map(TM.practice.F.to) : s.reverse ? r.xy.slice().reverse() : r.xy;
    s.rider = new TM.practice.Rider(xy, { mph: s.mph, quality: s.quality, start: Math.max(Date.now(), S.fix ? S.fix.t + 1000 : 0) });
  }

  /* ---------- top area and round buttons ---------- */
  function top() {
    let h = '';
    if (S.saveErr) h += `<div class="bar bad" role="alert"><span>Not saved! Your phone may be out of storage. Free up space before you go on.</span></div>`;
    if (S.update && !S.rec && !S.nav) h += `<div class="bar"><span>An update is ready.</span><button class="btn go" data-act="update">Update</button></div>`;
    if (S.sim) {
      const s = S.sim, r = TM.practice.RIDES;
      h += `<div class="sim"><div class="row1"><b>Practice${S.nav ? '' : ' map'}</b>${S.nav ? '<button data-act="sim-miss">Miss turn</button>' : ''}<button data-act="sim-open">${s.open ? 'Hide' : 'Rider'}</button><button class="${s.play ? 'on' : ''}" data-act="sim-play">${s.play ? 'Pause' : 'Play'}</button></div>` +
        (s.open ? `<div class="more"><div><select data-sim="ride" aria-label="Trail to ride">${S.nav ? `<option value="route" ${s.ride === 'route' ? 'selected' : ''}>Follow the directions</option>` : ''}${r.map((x, i) => `<option value="${i}" ${i === s.ride ? 'selected' : ''}>${x.name} (${x.what})</option>`).join('')}</select><button data-act="sim-rev" class="${s.reverse ? 'on' : ''}" aria-pressed="${s.reverse}">Backward</button></div>
        <div><span id="sim-mph">${s.mph} mph</span><input type="range" min="4" max="30" value="${s.mph}" data-sim="mph" aria-label="Rider speed"></div>
        <div><select data-sim="quality" aria-label="GPS quality">${[['good', 'Good GPS'], ['normal', 'Normal GPS'], ['poor', 'Poor GPS']].map(q => `<option value="${q[0]}" ${q[0] === s.quality ? 'selected' : ''}>${q[1]}</option>`).join('')}</select><select data-sim="rate" aria-label="Time speed">${[[1, 'Real time'], [4, '4 times faster'], [10, '10 times faster']].map(q => `<option value="${q[0]}" ${q[0] === s.rate ? 'selected' : ''}>${q[1]}</option>`).join('')}</select></div></div>` : '') + '</div>';
    }
    if (S.nav) h += '<div id="turn"></div>'; $('#top').innerHTML = h; if (S.nav) navPaint(); layoutTop();
  }
  const layoutTop = () => { const b = $('#top').getBoundingClientRect(); document.documentElement.style.setProperty('--topbar', (b.height ? b.height + 4 : 0) + 'px'); };
  function buttons() {
    const b = M.gl && !S.nav ? M.gl.getBearing() : 0, me = S.nav ? !S.nav.free : S.follow;
    $('#btns').innerHTML = (practice() ? '' : `<button data-act="layers" class="${st.settings.satellite ? 'on' : ''}" aria-pressed="${st.settings.satellite}" aria-label="Satellite view">${ic('layers')}</button>`) +
      `<button data-act="me" class="${me ? 'on' : ''}" aria-pressed="${me}" aria-label="Follow my location">${ic('me')}</button>` + (S.map.lots.length ? `<button data-act="lotview" class="${st.settings.lots ? 'on' : ''}" aria-pressed="${st.settings.lots}" aria-label="Show lots">${ic('lot')}</button>` : '') +
      `<button data-act="north" class="compass" aria-label="Turn map north up" ${Math.abs(b) < 1 ? 'style="display:none"' : ''}><svg class="i" viewBox="0 0 24 24" style="transform:rotate(${-b}deg)"><path d="M12 3l4 9H8z" fill="#d93a2b" stroke="none"/><path d="M12 21l4-9H8z" fill="currentColor" stroke="none" opacity=".5"/></svg></button>`;
  }

  /* ---------- the sheet ---------- */
  const V = {};
  function show(view, p) {
    if (V[S.view] && V[S.view].leave) V[S.view].leave();
    S.view = view; S.p = p || {}; if (view === 'home') { S.detent = 1; M.pick(null); }
    render(true); if (V[view].enter) { V[view].enter(); size(); }
  }
  function render(fresh) {
    const b = $('#body'), y = b.scrollTop, a = document.activeElement, id = a && b.contains(a) ? a.id : null, sel = id && a.selectionStart;
    b.innerHTML = V[S.view].html(); size();
    b.scrollTop = fresh === true ? 0 : y;
    if (id && fresh !== true) { const e = document.getElementById(id); if (e) { e.focus(); if (sel != null && e.setSelectionRange) try { e.setSelectionRange(sel, sel); } catch (x) { /* number field */ } } }
    if (V[S.view].after) { V[S.view].after(); size(); }
  }
  function heights() {
    const max = innerHeight - 70, sb = parseFloat(getComputedStyle($('#body')).paddingBottom) - 14, peek = 100 + sb;
    if (S.view === 'home') return [peek, Math.min(max, Math.max(330, innerHeight * 0.48)), max];
    const full = Math.min(Math.max(innerHeight * 0.62, 300), $('#body').scrollHeight + 24); return [Math.min(peek, full), full, S.view === 'settings' || S.view === 'trail' ? Math.max(full, Math.min(max, $('#body').scrollHeight + 24)) : full];
  }
  function size() { $('#sheet').style.height = 'auto'; const h = heights()[S.view === 'home' ? S.detent : (S.p.detent == null ? 1 : S.p.detent)]; setH(h); }
  function setH(h) { $('#sheet').style.height = h + 'px'; document.documentElement.style.setProperty('--sheet', h + 'px'); }
  (function dragSheet() {
    const g = $('#grab'); let y0 = null, h0, moved;
    const setD = d => { if (S.view === 'home') S.detent = d; else S.p.detent = d; };
    const getD = () => S.view === 'home' ? S.detent : (S.p.detent == null ? 1 : S.p.detent);
    g.addEventListener('pointerdown', e => { y0 = e.clientY; h0 = $('#sheet').offsetHeight; moved = 0; g.setPointerCapture(e.pointerId); $('#sheet').classList.add('drag'); });
    g.addEventListener('pointermove', e => { if (y0 === null) return; moved = y0 - e.clientY; const H = heights(); setH(Math.max(H[0] - 10, Math.min(H[2], h0 + moved))); });
    const up = () => {
      if (y0 === null) return; y0 = null; $('#sheet').classList.remove('drag'); const H = heights(), d = getD();
      if (Math.abs(moved) < 6) setD(d === 0 ? 1 : d === 1 && H[2] > H[1] + 20 ? 2 : 0);
      else { const h = h0 + moved; let b = 0; H.forEach((x, i) => { if (Math.abs(x - h) < Math.abs(H[b] - h)) b = i; }); if (b === d && Math.abs(moved) > 40) b = Math.max(0, Math.min(2, d + (moved > 0 ? 1 : -1))); setD(b); }
      setH(H[getD()]);
    };
    g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const H = heights(), d = getD(); setD(d === 2 ? 0 : d + 1); setH(H[getD()]); } });
  })();

  const head = (t, act, tag) => `<div class="head"><${tag || 'h2'}>${esc(t)}</${tag || 'h2'}><button class="x" data-act="${act || 'home'}" aria-label="Close">${ic('x')}</button></div>`;
  const seg = (key, val, opts) => `<div class="seg" role="group">${opts.map(o => `<button data-act="seg" data-k="${key}" data-v="${o[0]}" aria-pressed="${String(val) === String(o[0])}">${o[1]}</button>`).join('')}</div>`;
  const stepper = (v) => `<div class="step"><button data-act="lim" data-d="-1" aria-label="Lower limit">−</button><output>${v} <small>mph limit</small></output><button data-act="lim" data-d="1" aria-label="Raise limit">+</button></div>`;
  const len = t => S.lay.pieces.filter(p => p.trail === t.id).reduce((a, p) => a + p.length, 0);

  /* One row for any trail, landmark or recent pin */
  const lmIcon = k => { const c = M.ICONS[k] || M.ICONS.place; return `<i class="lmi" style="background:${c[1]}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${c[2]}"/></svg></i>`; };
  const starred = id => S.map.favs.includes(id);
  function row(x) {
    if (x.pos && !x.id) { const n = nearest(x.pos); return `<button class="item" data-act="repin" data-at="${x.at}"><i class="lmi" style="background:#d92f25">${ic('pin')}</i><span><b>Dropped pin</b><small>${n ? (n.d <= TM.route.ON ? 'On ' : 'Near ') + esc(n.name) : 'No trail nearby'}</small></span>${ic('next')}</button>`; }
    const o = lot(x.id); if (o) return `<button class="item" data-act="open" data-id="${o.id}">${lotIcon}<span><b>${esc(lotName(o))}</b><small>${o.name ? esc(addr(o)) : 'Lot'}</small></span>${ic('next')}</button>`;
    const t = trail(x.id), l = t ? null : lm(x.id); if (!t && !l) return '';
    if (t) return `<button class="item" data-act="open" data-id="${t.id}"><i class="sign">${t.limit}</i><span><b>${esc(t.name)}</b><small>${D(len(t))}${t.dir !== 'both' ? ', one-way' : ''}${t.open ? '' : ', closed'}</small></span>${ic('next')}</button>`;
    return `<button class="item" data-act="open" data-id="${l.id}">${lmIcon(l.icon)}<span><b>${esc(l.name)}</b><small>${esc(addr(l.addr)) || 'Landmark'}</small></span>${ic('next')}</button>`;
  }
  const list = rows => `<div class="list">${rows.join('')}</div>`;
  V.home = {
    enter() { S.plan = null; },
    html() {
      const q = S.q.trim().toLowerCase(), by = (a, b) => a.name.localeCompare(b.name), T = S.map.trails.slice().sort(by), L = S.map.landmarks.slice().sort(by);
      let h = `<div class="search"><label>${ic('search')}<input id="q" type="text" placeholder="Search trails and landmarks" value="${esc(S.q)}" autocomplete="off" autocorrect="off" enterkeyhint="search" aria-label="Search trails and landmarks"></label>${q ? `<button class="x" data-act="noq" aria-label="Clear search">${ic('x')}</button>` : `<button class="x" data-act="settings" aria-label="Settings and backup">${ic('gear')}</button>`}</div>`;
      if (q) {
        const rank = n => { n = n.toLowerCase(); return n.startsWith(q) ? 0 : n.includes(' ' + q) ? 1 : 2; };
        const hit = T.concat(L).filter(x => (x.name + ' ' + (x.addr ? addr(x.addr) : '')).toLowerCase().includes(q) || (x.note || '').toLowerCase().includes(q)).sort((a, b) => rank(a.name) - rank(b.name) || by(a, b))
          .concat(seenLots().filter(l => (l.name + ' ' + addr(l)).toLowerCase().includes(q)).sort((a, b) => a.num - b.num)).slice(0, 60);
        return h + (hit.length ? list(hit.map(x => row({ id: x.id }))) : `<p class="soft">Nothing called "${esc(S.q)}".</p>`);
      }
      if (T.length) h += `<div class="grid2"><button class="tile" data-act="free">${ic('loop')}Free ride</button><button class="tile" data-act="dash">${ic('bag')}Deliveries</button></div>`;
      h += `<button class="btn rec wide" data-act="rec">${ic('ride')} Record a trail</button><button class="btn wide" data-act="here">${ic('star')} Add landmark where I am</button>`;
      if (S.map.pin) h += `<div class="list row"><button class="item" data-act="pinopen"><i class="lmi" style="background:#d92f25">${ic('pin')}</i><span><b>Dropped pin</b></span></button><button class="btn danger" data-act="pindel">Remove</button></div>`;
      if (T.length && !S.map.lots.length) h += `<button class="btn wide" data-act="mklots">${ic('lot')} Make pretend lots</button>`;
      if (isIOS && !standalone() && !practice()) h += `<p class="warn">${ic('phone')}<span><b>Add this to your Home Screen before you map anything.</b> Tap Share, then Add to Home Screen, and open it from the new icon. Trails saved in Safari don't carry over.</span></p>`;
      let w = '';
      if (S.sugg.length) w += `<button class="item" data-act="review">${ic('warn')}<span><b>${S.sugg.length} ${S.sugg.length === 1 ? 'junction' : 'junctions'} to check</b><small>Do these trails connect?</small></span>${ic('next')}</button>`;
      for (const id of S.isl) w += `<button class="item" data-act="open" data-id="${id}">${ic('warn')}<span><b>${esc(trail(id).name)} isn't connected</b><small>No junction joins it to your other trails</small></span>${ic('next')}</button>`;
      if (w) h += `<div class="list warn">${w}</div>`;
      const favs = S.map.favs.map(id => row({ id })).filter(Boolean), rec = S.map.recents.map(row).filter(Boolean).slice(0, 5);
      if (favs.length) h += '<h3>Favorites</h3>' + list(favs);
      if (rec.length) h += '<h3>Recents <button class="btn" data-act="norec">Clear</button></h3>' + list(rec);
      const un = S.undo.length ? `<button class="btn" data-act="undo" aria-label="Undo">${ic('undo')}</button> ` : '';
      if (L.length) h += '<h3>Landmarks</h3>' + list(L.map(x => row({ id: x.id })));
      if (T.length) h += `<h3>Trails <span>${un}<button class="btn" data-act="addj">${ic('joint')} Add junction</button></span></h3>` + list(T.map(x => row({ id: x.id })));
      else h += `<p class="soft">No trails yet. Tap Record, ride a trail at the speed you want as its limit, then tap Stop.</p>${S.undo.length ? `<button class="btn wide" data-act="undo">${ic('undo')} Undo</button>` : ''}` + (practice() ? '' : `<button class="btn wide" data-act="practice">Try it indoors on the practice map</button>`);
      return h + '<p class="soft small">Press and hold the map to drop a pin.</p>';
    }
  };
  V.record = {
    html: () => `<div class="live"><i></i>${S.rec.target ? 'Riding ' + esc(trail(S.rec.target).name) + ' again' : 'Recording a trail'}</div>
      <div class="stats"><div><b id="r-time">0s</b><span>Time</span></div><div><b id="r-dist">0 ft</b><span>Distance</span></div><div><b id="r-mph">--</b><span>mph</span></div></div>
      <div class="status"><span id="r-gps"></span><span id="r-wake"></span></div>
      <button class="btn rec wide" data-act="stop" style="min-height:68px;font-size:20px">Stop</button>
      ${practice() ? '' : '<p class="soft small">Keep this app open on the screen. iPhone stops GPS when you lock it or switch apps.</p>'}`,
    after: liveStats
  };

  V.save = {
    html() {
      const r = S.rec, c = r.clean, F = r.form, t = F.on && trail(F.on); let h = head(F.mode === 'pass' ? 'Save ride' : 'Save trail', 'discard');
      h += `<p class="soft">${D(c.length)} in ${TM.fmtTime(c.seconds)}. ${c.dropped ? c.dropped + ' bad GPS points ignored.' : ''}</p>`;
      if (c.gaps.length) h += `<p class="warn">${ic('warn')}<span>GPS dropped out ${c.gaps.length === 1 ? 'once' : c.gaps.length + ' times'}, for up to ${D(Math.max(...c.gaps))}. Those parts are straight lines. Ride it again or redraw them later.</span></p>`;
      if (r.target && !F.fits) h += `<p class="warn">${ic('warn')}<span>This ride doesn't follow ${esc(t.name)}, so it can only be saved as a new trail.</span></p>`;
      else if (t) h += `<p>${F.guess ? `This looks like <b>${esc(t.name)}</b>, which you already mapped.` : `This ride covered ${Math.round(F.cmp.covered * 100)}% of <b>${esc(t.name)}</b>.`}</p>` + seg('mode', F.mode, [['pass', 'Average it in'], ['new', 'New trail']]);
      if (F.mode === 'new') h += `<label class="field"><span>Name</span><input type="text" id="s-name" maxlength="60" placeholder="${esc(freeName())}" value="${esc(F.name)}" autocapitalize="words" autocomplete="off" enterkeyhint="done"></label>`;
      const g = F.mode === 'pass' ? F.sugAll : F.sug;
      h += `<div class="field"><span>Speed limit</span>${F.limit == null ? '' : stepper(F.limit)}<p class="soft small">${!g ? '' : g.mph ? `Your steady speed ${F.mode === 'pass' ? 'across all rides ' : ''}was ${g.mph} mph.` : "There wasn't enough steady riding to suggest a limit. Set it yourself."}${g && g.mph && F.limit !== g.mph ? ` <button class="btn" data-act="use" data-v="${g.mph}" style="min-height:44px">Use ${g.mph}</button>` : ''}</p></div>`;
      if (F.mode === 'new') h += `<div class="field"><span>Direction</span>${seg('dir', F.dir, [['both', 'Two-way'], ['forward', 'One-way, as I rode']])}</div><div class="field"><span>Status</span>${seg('open', F.open, [['true', 'Open'], ['false', 'Closed']])}</div>`;
      return h + `<button class="btn go wide" data-act="save">Save</button><div class="grid2"><button class="btn" data-act="more">Keep recording</button><button class="btn danger" data-act="discard">Throw away</button></div>`;
    }
  };

  V.trail = {
    enter() { const l = S.lay.full[S.p.id]; M.pick([l]); if (S.p.at) mks = [M.marker(S.p.at, 'spot', '')]; else M.fit([l]); },
    after() { M.pick([S.lay.full[S.p.id]]); },
    leave() { M.pick(null); clearMks(); },
    html() {
      const t = trail(S.p.id), js = S.map.junctions.filter(j => j.members.some(m => m.trail === t.id)), sg = S.sugg.filter(s => s.members.some(m => m.trail === t.id));
      let h = head(t.name).replace('<button', star(t.id) + '<button') + `<p class="soft">${D(len(t))}, ${t.rides || 1} ${(t.rides || 1) === 1 ? 'ride' : 'rides'}, ${js.length} ${js.length === 1 ? 'junction' : 'junctions'}</p>`;
      if (S.isl.includes(t.id)) h += `<p class="warn">${ic('warn')}<span><b>Not connected to your other trails.</b> ${sg.length ? 'Check its junctions below.' : 'Ride to where it meets another trail, or tap Add junction where they should join.'}</span></p>`;
      if (sg.length) h += `<button class="btn wide" data-act="review" data-id="${t.id}">Check ${sg.length} ${sg.length === 1 ? 'junction' : 'junctions'}</button>`;
      h += goBtns('trail', t.id) + (S.p.at ? `<p class="soft small">Goes to the spot you tapped, ${esc(tag({ kind: 'spot', pos: S.p.at }))}.</p>` : '');
      h += `<div class="grid3"><button class="tile" data-act="again">${ic('ride')}Ride again</button><button class="tile" data-act="trim">${ic('cut')}Trim</button><button class="tile" data-act="redraw">${ic('draw')}Redraw</button></div>
      ${stepper(t.limit)}
      ${seg('dir', t.dir === 'both' ? 'both' : 'one', [['both', 'Two-way'], ['one', 'One-way']])}
      ${t.dir !== 'both' ? `<button class="btn wide" data-act="flip">Reverse one-way direction</button><p class="soft small">Arrows on the map show the way you're allowed to ride.</p>` : ''}
      ${seg('open', t.open, [['true', 'Open'], ['false', 'Closed']])}
      <label class="field"><span>Name</span><input type="text" id="t-name" maxlength="60" value="${esc(t.name)}" autocomplete="off" autocapitalize="words" enterkeyhint="done"></label>
      <div class="grid2"><button class="btn" data-act="addj">Add junction</button><button class="btn danger" data-act="del">Delete trail</button></div>`;
      return h;
    }
  };

  /* Junction questions, one at a time */
  let mks = []; const clearMks = () => { mks.forEach(m => m.remove()); mks = []; };
  const cur = () => { const l = S.p.first ? S.sugg.filter(s => s.members.some(m => m.trail === S.p.first)) : S.sugg; const left = l.filter(s => !(S.p.skip || []).includes(s.id)); return S.p.at ? S.sugg.find(s => s.id === S.p.at) || left[0] : left[0]; };
  function around(pos, ms) { const f = G.frame(pos), q = ms || 22; return [[f.from([-q, -q]), f.from([q, q])]]; }
  function membersLines(members) {
    const P = N.prep(S.map);
    return members.filter(m => P.by[m.trail]).map(m => { const T = P.by[m.trail]; return G.slice(T.xy, T.c, Math.max(0, m.m - 28), Math.min(T.L, m.m + 28)).map(P.f.from); });
  }
  V.review = {
    enter() { this.focus(); }, after() { this.focus(); }, leave() { clearMks(); M.pick(null); S.seen = null; },
    focus() { const s = cur(); if (!s) return; if (S.seen === s.id) return; S.seen = s.id; clearMks(); mks = [M.marker(s.pos, 'spot', '')]; M.pick(membersLines(s.members)); M.fit(around(s.pos), 19.5); },
    html() {
      const s = cur();
      if (!s) return head('Junctions checked') + `<p class="soft">${S.sugg.length ? 'You skipped ' + S.sugg.length + '. They stay on your list.' : 'Nothing left to check.'}</p><button class="btn go wide" data-act="home">Done</button>`;
      const ids = uniq(s.members.map(m => m.trail)), nm = names(ids), g = D(s.gap), self = ids.length === 1, ends = s.members.filter(m => m.end);
      const text = s.joinTo ? `This spot is already a junction. ${nm} seem to meet here too.` : self ? (s.kind === 'end' ? `The start and finish of ${nm} are ${g} apart. If it's a loop, they connect.` : s.kind === 'meet' ? `One end of ${nm} comes back to its own path here.` : `${nm} crosses itself here.`)
        : s.kind === 'cross' ? `${nm} cross here.` : s.overlap ? `${nm} run side by side for ${D(s.overlap)}. This is where that starts or stops.` : s.kind === 'meet' || s.kind === 'end' ? `${ends.length ? 'The end of ' + names(uniq(ends.map(m => m.trail)).slice(0, 1)) + ' reaches ' + (names(ids.filter(i => i !== ends[0].trail)) || 'its own path') : nm + ' meet'} here${s.gap > 0.5 ? `, ${g} apart on GPS` : ''}.` : `${nm} pass within ${g} of each other but don't touch on GPS.`;
      const left = S.sugg.filter(x => !(S.p.skip || []).includes(x.id)).length;
      return head('Do these connect?') + `<p>${esc(text)}</p><p class="soft small">Can you ride from one to the other here?${left > 1 ? ` ${left} to check.` : ''}</p>
        <div class="grid2"><button class="btn go" data-act="yes">Yes, connect</button><button class="btn" data-act="no">No</button></div><div class="grid2"><button class="btn" data-act="adjust">${ic('move')} Move it first</button><button class="btn" data-act="skip">Skip for now</button></div>`;
    }
  };
  function accept(s, pos, members) {
    pos = pos || s.pos; members = (members || s.members).map(m => ({ trail: m.trail, m: m.m, end: m.end || null }));
    const js = s.joinTo && joint(s.joinTo) ? S.map.junctions.map(j => j.id === s.joinTo ? { ...j, pos, members } : j) : S.map.junctions.concat({ id: N.uid('j'), pos, members });
    commit({ junctions: js }, 'Junction saved');
  }

  V.joint = {
    enter() { const j = joint(S.p.id); clearMks(); mks = [M.marker(j.pos, 'spot', '')]; M.pick(membersLines(j.members)); M.fit(around(j.pos, 30), 19); },
    leave() { clearMks(); M.pick(null); },
    html() {
      const j = joint(S.p.id), ids = uniq(j.members.map(m => m.trail));
      return head('Junction') + `<p>${ids.length === 1 ? esc(names(ids)) + ' connects to itself here.' : esc(names(ids)) + ' connect here.'}</p>
        <div class="grid3"><button class="tile" data-act="jmove">${ic('move')}Move</button><button class="tile" data-act="jjoin">${ic('join')}Join with another</button><button class="tile danger" data-act="jdel">${ic('del')}Delete</button></div>`;
    }
  };

  /* Place or move a junction by hand */
  const REACH = 60 * G.FT, mkey = m => m.trail + '@' + Math.round(m.m / 20);
  V.place = {
    enter() { const p = S.p; p.draft = N.uid('d'); clearMks(); mks = [M.marker(p.pos, 'drag', '', x => { p.pos = x; this.near(); render(); })]; this.near(true); render(); M.fit(around(p.pos, 28), 19.5); },
    leave() { clearMks(); M.pick(null); },
    near(first) {
      const p = S.p, l = N.membersNear(S.map, p.pos, REACH); p.list = l;
      const want = p.trails ? new Set(p.trails) : null;
      p.on = new Set(l.filter(m => p.off && p.off.has(m.trail) ? false : p.add && p.add.has(m.trail) ? true : want ? want.has(m.trail) && (m.d <= R() || !l.some(o => o.trail === m.trail && o.d < m.d)) : m.d <= Math.max(R(), 9)).map(mkey));
      M.pick(membersLines(l.filter(m => p.on.has(mkey(m)))));
    },
    html() {
      const p = S.p, l = p.list || [], n = l.filter(m => p.on.has(mkey(m))).length;
      return head(p.id ? 'Move junction' : 'Add junction', 'back') + `<p class="soft">Drag the blue ring to where the trails meet${p.id ? '' : ', or tap the map'}. Trails within 60 ft are listed.</p>` +
        (l.length ? `<div class="list">${l.map(m => `<label class="check"><input type="checkbox" data-m="${mkey(m)}" ${p.on.has(mkey(m)) ? 'checked' : ''}><span>${esc(trail(m.trail).name)}${m.end ? ' <span class="soft">(end)</span>' : ''}</span><span class="soft" style="flex:none">${D(m.d)}</span></label>`).join('')}</div>` : '<p>No trails within 60 ft of here.</p>') +
        `<button class="btn go wide" data-act="place" ${n < 2 ? 'disabled' : ''}>${n < 2 ? 'Pick at least 2 trails' : 'Save junction'}</button>`;
    }
  };
  V.joinj = {
    enter() { const j = joint(S.p.id); mks = [M.marker(j.pos, 'spot', '')]; M.fit(around(j.pos, 60), 18); }, leave: clearMks,
    html: () => head('Join with another', 'back') + '<p>Tap the other junction on the map. The two become one, halfway between them.</p>'
  };

  V.trim = {
    enter() {
      const t = trail(S.p.id), p = S.p; p.a = p.b = 0; p.L = G.lengthLL(t.line);
      clearMks(); mks = [M.marker(t.line[0], 'start', 'A'), M.marker(t.line[t.line.length - 1], 'end', 'B')]; this.draw(); M.fit([t.line]); render();
    },
    leave() { clearMks(); M.cut(null); M.pick(null); },
    draw() {
      const t = trail(S.p.id), p = S.p, keep = G.trim(t.line, p.a, p.L - p.b);
      M.pick([keep]); M.cut([p.a > 0.1 ? G.trim(t.line, 0, p.a) : [], p.b > 0.1 ? G.trim(t.line, p.L - p.b, p.L) : []]);
      mks[0].setLngLat(keep[0]); mks[1].setLngLat(keep[keep.length - 1]);
      const e = $('#tr-a'); if (e) { e.textContent = 'Cut from A: ' + D(p.a); $('#tr-b').textContent = 'Cut from B: ' + D(p.b); $('#tr-l').textContent = D(p.L - p.a - p.b) + ' left'; $('#tr-go').disabled = p.a + p.b < 0.3; }
    },
    html() {
      const p = S.p, r = (k, n) => `<div class="field"><span id="tr-${k}">Cut from ${n}: ${D(p[k] || 0)}</span><div class="nudge"><button class="btn" data-act="nud" data-k="${k}" data-d="-1" aria-label="Less">−</button><input type="range" id="rg-${k}" data-trim="${k}" min="0" max="${Math.max(1, (p.L || 10) - 6)}" step="0.3" value="${p[k] || 0}" aria-label="Cut from ${n}"><button class="btn" data-act="nud" data-k="${k}" data-d="1" aria-label="More">+</button></div></div>`;
      return head('Trim ' + trail(p.id).name, 'back') + r('a', 'A') + r('b', 'B') + `<p class="soft" id="tr-l"></p><button class="btn go wide" id="tr-go" data-act="trimgo">Cut off the red part</button>`;
    },
    after() { if (mks.length) this.draw(); }
  };

  V.redraw = {
    enter() { const t = trail(S.p.id); S.p.line = null; M.pick([t.line]); M.fit([t.line]); drawing(true); },
    leave() { drawing(false); M.pick(null); M.draft(null); M.stroke(null); },
    html() {
      return head('Redraw ' + trail(S.p.id).name, 'back') + (S.p.line ? `<p>The green line is the new path. ${D(G.lengthLL(S.p.line))} long.</p><div class="grid2"><button class="btn" data-act="redo-draw">Try again</button><button class="btn go" data-act="drawgo">Use this</button></div>`
        : `<p>Draw the correct path with one finger. Start and finish on the blue trail to replace just that part.</p><p class="soft small">Use two fingers to move and zoom the map. Zooming in makes drawing more exact.</p>`);
    }
  };

  V.settings = {
    html() {
      const s = st.settings, n = (S.map.rejected || []).length;
      return head('Settings') + `
      <div class="field"><span>Backup</span><div class="grid2"><button class="btn" data-act="export">${ic('out')} Export</button><button class="btn" data-act="import">${ic('in')} Import</button></div><p class="soft small">Your map lives only on this phone. If you delete the app, it's gone. Export a backup after you map trails and keep it somewhere private, like iCloud Drive. The file contains your trail locations.</p></div>
      <div class="field"><span>Look for junctions within</span>${seg('radius', s.radius, [[15, '15 ft'], [20, '20 ft'], [30, '30 ft'], [45, '45 ft']])}<p class="soft small">Go lower if it asks about trails that don't connect. Go higher if it misses real junctions.</p></div>
      ${n ? `<button class="btn wide" data-act="reask">Ask again about ${n} ${n === 1 ? 'spot' : 'spots'} I said no to</button>` : ''}
      <div class="field"><span>Pretend lots</span>${S.map.lots.length ? seg('lots', s.lots, [['true', 'Show'], ['false', 'Hide']]) : ''}<button class="btn wide" data-act="mklots" ${S.map.trails.length ? '' : 'disabled'}>${S.map.lots.length ? 'Shuffle for a new set' : 'Make lots along my trails'}</button><p class="soft small">Made-up lots with made-up addresses, just for fun. They aren't property lines. The house button on the map shows or hides them.</p></div>
      <div class="field"><span>Voice directions</span>${seg('voice', s.voice, [['true', 'On'], ['false', 'Off']])}<button class="btn wide" data-act="trysay">${ic('sound')} Try the voice</button><p class="soft small">${TM.voice.works ? 'If you hear nothing, turn up the volume and turn off silent mode.' : 'This device has no built-in voice. Directions still show on the screen.'}</p></div>
      <div class="field"><span>Speed alerts</span>${seg('alerts', s.alerts, [['true', 'On'], ['false', 'Off']])}<p class="soft small">While navigating, tells you when you're more than 4 mph over the limit, or 5 mph under it on a clear stretch. Ride slower any time you need to.</p></div>
      <div class="field"><span>Appearance</span>${seg('theme', s.theme, [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']])}</div>
      <div class="field"><span>Practice map</span><p class="soft small">Made-up trails and a pretend rider, so you can try things indoors. It's kept separate from your real map.</p>${practice() ? `<button class="btn go wide" data-act="practice">Go back to my real map</button><button class="btn wide" data-act="reset">Reset the practice map</button>` : `<button class="btn wide" data-act="practice">Open the practice map</button>`}</div>
      <div class="field"><span>App version ${TM.VERSION}</span><button class="btn wide" data-act="check">Check for updates</button><p class="soft small">Trails, landmarks, lots, routes, turn-by-turn navigation, free rides and deliveries.</p></div>`;
    }
  };

  /* ---------- pins and landmarks ---------- */
  const lm = id => S.map.landmarks.find(l => l.id === id);
  function nearest(pos) {
    let best = null; const f = G.frame(pos);
    for (const t of S.map.trails) { const l = S.lay.full[t.id]; if (!l) continue; const xy = l.map(f.to); for (let i = 1; i < xy.length; i++) { const d = G.segProject([0, 0], xy[i - 1], xy[i]).d; if (!best || d < best.d) best = { d, name: t.name, id: t.id }; } }
    return best;
  }
  // Saved, but not an edit you would want to undo
  function quiet(next) { S.map = { ...S.map, ...next }; drawPin(); return persist(); }
  function seen(x) {
    const e = x.id ? { id: x.id, at: Date.now() } : { pos: x.pos, at: x.at };
    quiet({ recents: [e].concat(S.map.recents.filter(r => x.id ? r.id !== x.id : r.at !== x.at)).slice(0, 20) });
  }
  let pinMk = null;
  function drawPin() {
    const p = S.map.pin; if (!M.gl) return;
    if (!p) { if (pinMk) pinMk.remove(); pinMk = null; return; }
    if (pinMk) { pinMk.setLngLat(p.pos); return; }
    pinMk = M.pin(p.pos);
    const at = () => { const l = pinMk.getLngLat(); return [+l.lng.toFixed(7), +l.lat.toFixed(7)]; };
    pinMk.on('drag', () => { S.spot = at(); spotInfo(); }); pinMk.on('dragend', () => movePin(at()));
  }
  function movePin(pos) { const at = S.map.pin.at; quiet({ pin: { pos, at }, recents: S.map.recents.map(r => r.at === at && r.pos ? { pos, at } : r) }); S.spot = pos; spotInfo(); }
  function dropPin(pos) {
    pos = pos.map(v => +v.toFixed(7)); const at = Date.now();
    if (pinMk) { pinMk.remove(); pinMk = null; }
    S.map = { ...S.map, pin: { pos, at } }; seen({ pos, at }); pinMk.getElement().firstChild.classList.add('fall'); show('pin'); toast('Pin dropped', 'Remove', A.pindrop);
  }
  function spotInfo() {
    const d = document.getElementById('w-d'), n = document.getElementById('w-n'); if (!d || !S.spot) return;
    const t = nearest(S.spot), f = S.fix, w = document.getElementById('w-a'), own = S.view === 'lm' ? lm(S.p.id).addr : S.view === 'lot' ? null : TM.lots.address(S.map, S.spot);
    w.textContent = own ? addr(own) : ''; w.hidden = !own;
    d.textContent = f ? D(G.distLL([f.lng, f.lat], S.spot)) + ' from you' : practice() ? 'Press Play to see how far you are' : watch !== null ? 'Finding you…' : 'Tap the arrow button to see how far you are';
    n.textContent = !t ? 'No trails mapped yet' : t.d <= TM.route.ON ? 'On ' + t.name : `Closest trail: ${t.name}, ${D(t.d)} away`;
  }
  const spotLines = '<p class="addr" id="w-a"></p><p><b id="w-d"></b><br><span class="soft" id="w-n"></span></p>';
  const star = id => `<button class="x ${starred(id) ? 'on' : ''}" data-act="fav" data-id="${id}" aria-pressed="${starred(id)}" aria-label="Favorite">${ic('star')}</button>`;

  V.pin = {
    enter() { S.spot = S.map.pin.pos; spotInfo(); pinMk.setDraggable(true); M.reveal(S.spot); }, leave() { S.spot = null; if (pinMk) pinMk.setDraggable(false); },
    after: spotInfo,
    html: () => head('Dropped pin') + spotLines + goBtns('pin') + `<div class="grid2"><button class="btn" data-act="pinsave">Save as landmark</button><button class="btn danger" data-act="pindel">Remove pin</button></div><p class="soft small">Drag the pin to adjust it.</p>`
  };
  V.lm = {
    enter() { S.spot = lm(S.p.id).pos; spotInfo(); mks = [M.marker(S.spot, 'spot', '')]; M.reveal(S.spot); }, leave() { S.spot = null; clearMks(); },
    after() { spotInfo(); picture(lm(S.p.id).photo); },
    html() {
      const l = lm(S.p.id);
      return `<div class="head">${lmIcon(l.icon)}<h2>${esc(l.name)}</h2>${star(l.id)}<button class="x" data-act="home" aria-label="Close">${ic('x')}</button></div>` + spotLines + goBtns('lm', l.id) + (l.note ? `<p class="note">${esc(l.note)}</p>` : '') + (l.photo ? '<button class="photo" data-act="zoom" aria-label="See photo larger"><img id="l-pic" alt=""></button>' : '') +
        `<div class="grid3"><button class="tile" data-act="lmedit">${ic('draw')}Edit</button><button class="tile" data-act="lmmove">${ic('move')}Move</button><button class="tile danger" data-act="lmdel">${ic('del')}Delete</button></div>`;
    }
  };
  const pics = {};
  async function picture(id) {
    if (!id) return; if (!pics[id]) pics[id] = await st.photo(id).catch(() => null);
    const e = document.getElementById('l-pic'); if (!e) return;
    if (pics[id]) { if (e.src !== pics[id]) { e.onload = size; e.src = pics[id]; } } else e.parentNode.outerHTML = '<p class="soft">The photo is missing.</p>';
  }
  V.lmedit = {
    enter() { clearMks(); if (!S.p.id) mks = [M.marker(S.p.pos, 'spot', '')]; M.reveal(S.p.pos); }, leave: () => clearMks(),
    after() { picture(S.p.f.photo); },
    html() {
      const p = S.p, f = p.f;
      return head(p.id ? 'Edit landmark' : 'New landmark', 'back') + (p.acc ? `<p class="soft small">At your current spot. GPS is within ${Math.round(p.acc / G.FT)} ft; you can move it later.</p>` : '') +
        `<label class="field"><span>Name</span><input type="text" id="l-name" maxlength="60" placeholder="${esc((M.ICONS[f.icon] || M.ICONS.place)[0])}" value="${esc(f.name)}" autocapitalize="words" autocomplete="off" enterkeyhint="done"></label>
        <div class="field"><span>Icon</span><div class="icons">${Object.keys(M.ICONS).map(k => `<button data-act="lmicon" data-k="${k}" aria-pressed="${k === f.icon}">${lmIcon(k)}<small>${M.ICONS[k][0]}</small></button>`).join('')}</div></div>
        <label class="field"><span>Note (optional)</span><textarea id="l-note" maxlength="1000" rows="3">${esc(f.note)}</textarea></label>
        ${f.photo ? '<div class="photo"><img id="l-pic" alt="Photo of this landmark"></div>' : ''}<div class="${f.photo ? 'grid2' : ''}"><button class="btn wide" data-act="lmphoto">${f.photo ? 'Change photo' : 'Add photo (optional)'}</button>${f.photo ? '<button class="btn danger" data-act="lmnophoto">Remove photo</button>' : ''}</div>
        <button class="btn go wide" data-act="lmsave">Save</button>`;
    }
  };
  V.lmmove = {
    enter() { const l = lm(S.p.id); S.p.pos = l.pos; S.spot = l.pos; spotInfo(); M.places(S.map.landmarks, l.id); mks = [M.marker(l.pos, 'drag', '', x => { S.p.pos = S.spot = x; spotInfo(); })]; M.go(l.pos, Math.max(18, M.gl.getZoom())); },
    leave() { clearMks(); S.spot = null; M.places(S.map.landmarks); }, after: spotInfo,
    html: () => head('Move ' + lm(S.p.id).name, 'back') + '<p class="soft">Drag the blue ring, or tap the map.</p>' + spotLines + `<div class="grid2"><button class="btn" data-act="lmhere">To where I am</button><button class="btn go" data-act="lmmoved">Save</button></div>`
  };
  // Shrinks the photo and drops hidden details such as where it was taken
  async function takePhoto(file) {
    const url = URL.createObjectURL(file), img = new Image();
    try {
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', 0.8), id = N.uid('ph'); if (S.view !== 'lmedit') return;
      pics[id] = data; S.p.f.photo = id; S.p.f.fresh = { id, data }; render();
    } catch (e) { toast("That photo couldn't be opened"); } finally { URL.revokeObjectURL(url); }
  }
  const newLm = (pos, more) => show('lmedit', Object.assign({ pos, f: { name: '', icon: 'place', note: '', photo: null }, from: ['home'] }, more));
  function here(p) { S.wantHere = 0; newLm([p.lng, p.lat], { acc: p.acc }); }

  /* Press and hold to drop a pin. Any sliding, second finger or zooming cancels it. */
  function holdEvents() {
    const c = M.gl.getCanvasContainer(); let timer = null, x0, y0, id = null, down = new Set(), lastUp = 0, held = false, slid = false;
    const stop = () => { clearTimeout(timer); timer = null; };
    const pos = e => { const r = c.getBoundingClientRect(), l = M.gl.unproject([e.clientX - r.left, e.clientY - r.top]); return [l.lng, l.lat]; };
    c.addEventListener('pointerdown', e => {
      down.add(e.pointerId); S.held = false; stop();
      if (down.size > 1 || e.button > 0 || e.timeStamp - lastUp < 350 || S.rec || ink || !['home', 'pin', 'trail', 'joint', 'lm', 'lot', 'route'].includes(S.view) || e.target.closest('.pin,.mk')) return;
      x0 = e.clientX; y0 = e.clientY; id = e.pointerId; const at = pos(e);
      timer = setTimeout(() => { timer = null; if (M.gl.isZooming() || M.gl.isRotating()) return; held = true; slid = false; S.held = true; M.gl.dragPan.disable(); S.follow = false; buttons(); dropPin(at); }, 700);
    });
    addEventListener('pointermove', e => {
      if (e.pointerId !== id) return; const far = Math.hypot(e.clientX - x0, e.clientY - y0);
      if (timer && far > 8) stop();
      if (held && (slid || far > 14) && S.map.pin && pinMk) { slid = true; const q = pos(e); pinMk.setLngLat(q); S.spot = q; spotInfo(); }
    });
    const up = e => {
      if (down.delete(e.pointerId)) lastUp = e.timeStamp; if (e.pointerId !== id) return; stop(); id = null;
      if (held) { held = false; M.gl.dragPan.enable(); if (slid && S.map.pin && pinMk) { const l = pinMk.getLngLat(); movePin([+l.lng.toFixed(7), +l.lat.toFixed(7)]); } }
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    for (const n of ['zoomstart', 'rotatestart', 'dragstart']) M.gl.on(n, e => { if (e.originalEvent) stop(); });
  }

  /* ---------- addresses and lots ---------- */
  const showLots = on => { st.set('lots', on); M.lots(S.map.lots); buttons(); }, seenLots = () => (st.settings.lots ? S.map.lots : []);
  const lot = id => S.map.lots.find(l => l.id === id);
  const addr = a => { const t = a && trail(a.trail); return t ? a.num + ' ' + t.name : ''; };
  const lotName = l => l.name || addr(l);
  const lotIcon = `<i class="lmi" style="background:#6b7f4e">${ic('lot')}</i>`;
  V.lot = {
    enter() { const l = lot(S.p.id); S.spot = l.pos; spotInfo(); mks = [M.marker(l.pos, 'spot', '')]; M.reveal(l.pos); }, leave() { S.spot = null; clearMks(); }, after: spotInfo,
    html() {
      const l = lot(S.p.id);
      return `<div class="head">${lotIcon}<h2>${esc(lotName(l))}</h2>${star(l.id)}<button class="x" data-act="home" aria-label="Close">${ic('x')}</button></div>` + (l.name ? `<p class="addr">${esc(addr(l))}</p>` : '') + spotLines + goBtns('lot', l.id) +
        `<label class="field"><span>Name (optional)</span><input type="text" id="lot-name" maxlength="60" value="${esc(l.name)}" placeholder="${esc(addr(l))}" autocapitalize="words" autocomplete="off" enterkeyhint="done"></label><button class="btn danger wide" data-act="lotdel">Delete lot</button><p class="soft small">Pretend lot, ${l.w} by ${l.d} ft. Not a real property line.</p>`;
    }
  };

  /* ---------- directions ---------- */
  const goBtns = (kind, id) => `<button class="btn go wide" data-act="dir" data-kind="${kind}" data-id="${id || ''}">${ic('route')} Directions</button><div class="grid2"><button class="btn" data-act="from" data-kind="${kind}" data-id="${id || ''}">Start from here</button><button class="btn" data-act="addstop" data-kind="${kind}" data-id="${id || ''}">Add stop</button></div>`;
  const newPlan = () => ({ from: { kind: 'me' }, stops: [], to: null, avoid: S.plan ? S.plan.avoid : new Set(), sel: 0 });
  function point(b) { // the place a button is about
    const { kind, id } = b.dataset; return kind === 'pin' ? { kind, pos: S.map.pin.pos } : kind === 'trail' && S.view === 'trail' && S.p.at ? { kind: 'spot', pos: S.p.at } : { kind, id };
  }
  function resolve(x, start) {
    if (x.kind === 'finish') return { pos: x.pos, name: 'the end of your ride' };
    if (x.kind === 'me') return S.fix ? { pos: [S.fix.lng, S.fix.lat], name: 'My location' } : null;
    if (x.kind === 'lm') { const l = lm(x.id); return l && { pos: l.pos, name: l.name }; }
    if (x.kind === 'lot') { const l = lot(x.id); return l && { pos: l.front, name: lotName(l) }; }
    if (x.kind === 'trail') { const t = trail(x.id); if (!t) return null; const l = S.lay.full[t.id]; return start ? { pos: l[l.length >> 1], name: t.name } : { trail: t.id, name: t.name }; }
    const a = TM.lots.address(S.map, x.pos); return { pos: x.pos, name: (x.kind === 'pin' ? 'Dropped pin' + (a ? ', ' : '') : '') + (a ? addr(a) : x.kind === 'pin' ? '' : 'Spot on the map') };
  }
  const tag = x => (resolve(x) || { name: x.kind === 'me' ? 'My location' : 'Deleted place' }).name;
  function solve() {
    const p = S.plan; p.res = null; if (!p.to) return;
    const list = [p.from].concat(p.stops, p.to).map((x, i) => resolve(x, i === 0));
    if (!list[0] && p.from.kind === 'me') { p.res = { wait: true }; gpsOn(); return; }
    const gone = list.findIndex(x => !x); if (gone >= 0) { p.names = null; p.res = { why: 'One of these places was deleted. Remove it or pick another.', at: gone, here: true }; return; }
    p.base = list[0].pos; p.names = list.map(x => x.name); p.res = TM.route.plan(S.map, S.lay, list, { avoid: p.avoid, close: p.close });
    if (p.res.routes) { const k = p.sig ? p.res.routes.findIndex(r => r.sig === p.sig) : -1; p.sel = k < 0 ? Math.min(p.sel, p.res.routes.length - 1) : k; }
  }
  function drawRoute(fit) {
    const p = S.plan, r = p && p.res; clearMks(); if (!r || !r.routes) { M.routes(null); return; }
    const dots = r.ends.filter(e => e.gap > TM.route.ON).map(e => [e.from, e.pos]); M.routes(r.routes, p.sel, dots);
    r.ends.forEach((e, i) => { if (i === 0 && p.from.kind === 'me') return; mks.push(M.marker(e.from, i === 0 ? 'start' : i === r.ends.length - 1 ? 'end' : 'mid', i === 0 ? 'A' : i === r.ends.length - 1 ? 'B' : String(i))); });
    if (fit) M.fit(r.routes.map(x => x.line).concat(dots), 18);
  }
  const mins = s => s < 60 ? Math.max(1, Math.round(s)) + ' sec' : s < 3600 ? Math.round(s / 60) + ' min' : Math.floor(s / 3600) + ' hr ' + Math.round((s % 3600) / 60) + ' min';
  const clock = s => new Date(Date.now() + s * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const turnsOf = n => n === 0 ? 'no turns' : n === 1 ? '1 turn' : n + ' turns';
  V.route = {
    enter() { solve(); render(); drawRoute(true); }, leave() { clearMks(); M.routes(null); },
    html() {
      const p = S.plan, r = p.res, pts = [p.from].concat(p.stops, p.to), last = pts.length - 1;
      let h = head('Directions', 'endroute') + `<div class="list">${pts.map((x, i) => `<div class="leg"><i class="dot ${i === 0 ? 'a' : i === last ? 'b' : ''}">${i === 0 ? 'A' : i === last ? 'B' : i}</i><button class="item" data-act="repick" data-i="${i}" aria-label="Change ${i === 0 ? 'start' : i === last ? 'destination' : 'stop ' + i}"><span><b>${esc(tag(x))}</b></span></button>${i > 0 && i < last ? `<button class="x" data-act="unstop" data-i="${i}" aria-label="Remove stop">${ic('x')}</button>` : ''}</div>`).join('')}</div>`;
      if (!r) return h;
      if (r.wait) h += `<p class="warn">${ic('me')}<span>${practice() ? 'Press Play on the pretend rider to set your location, or tap My location above to start somewhere else.' : esc(S.gpsMsg || 'Finding you…') + ' You can also tap My location above to start somewhere else.'}</span></p>`;
      else if (r.why) h += `<p class="warn">${ic('warn')}<span>${r.here ? '' : `<b>Can't get to ${esc(p.names[r.at])}.</b> `}${esc(r.why)}</span></p>${r.canClose ? `<button class="btn wide" data-act="close">Get me as close as possible, ${D(r.gap)} away</button>` : ''}`;
      else {
        h += p.from.kind === 'me' ? `<button class="btn go wide" data-act="navstart">${ic('me')} Start</button>` : `<button class="btn wide" data-act="fromme">${ic('me')} Start from where I am instead</button>`;
        h += r.routes.map((x, i) => `<button class="rt" data-act="sel" data-i="${i}" aria-pressed="${i === p.sel}"><span class="t">${mins(x.time)}</span><span class="d"><b>${x.labels.map((l, k) => k ? l.toLowerCase() : l).join(', ')}</b><br>${D(x.length)}, ${turnsOf(x.turns)}, arrive ${clock(x.time)}</span></button>`).join('');
        const a = r.ends[0], off = [];
        if (a.gap > TM.route.ON) off.push(`The route starts on the trail, ${D(a.gap)} from ${p.from.kind === 'me' ? 'you' : esc(p.names[0])}.`);
        r.ends.slice(1).forEach((e, i) => { if (e.gap > TM.route.ON) off.push(`${esc(p.names[i + 1])} is ${D(e.gap)} off the trail. The dotted line shows the way from there.`); });
        r.notes.forEach(n => off.push(esc(n))); if (off.length) h += `<p class="soft">${off.join('<br>')}</p>`;
      }
      return h + `<div class="grid3"><button class="tile" data-act="stopadd">${ic('plus')}Add stop</button><button class="tile" data-act="avoid">${ic('warn')}${p.avoid.size ? `Avoiding ${p.avoid.size}` : 'Avoid trails'}</button><button class="tile" data-act="steps" ${r.routes ? '' : 'disabled'}>${ic('list')}Steps</button></div>`;
    }
  };
  V.steps = {
    enter() { drawRoute(false); }, leave() { clearMks(); M.routes(null); },
    html() {
      const p = S.plan, r = p.res.routes[p.sel];
      return head(`${mins(r.time)}, ${D(r.length)}`, 'toroute') + `<div class="list">${r.steps.map((s, i) => { const n = r.steps[i + 1], go = n && n.at - s.at, t = s.type === 'arrive' ? 'Arrive at ' + p.names[p.names.length - 1] : s.type === 'stop' ? 'Stop at ' + p.names[s.stop + 1] : s.text; return `<div class="item">${turnIcon(s.type)}<span><b>${esc(t)}</b>${go > 0.5 ? `<small>Go ${D(go)}</small>` : ''}</span></div>`; }).join('')}</div>`;
    }
  };
  const TURN = { start: 'M12 20V5M6 11l6-6 6 6', straight: 'M12 20V5M6 11l6-6 6 6', left: 'M18 20v-7a4 4 0 00-4-4H5M10 4L5 9l5 5', 'slight-left': 'M15 20v-6L7 6M7 13V6h7', 'sharp-left': 'M16 20V6L7 15M7 8v7h7', uturn: 'M17 20V9a5 5 0 00-10 0v9M3 14l4 4 4-4', stop: 'M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11z', arrive: 'M6 21V4M6 5h12l-3 4 3 4H6' };
  function turnIcon(t) { const flip = /right$/.test(t); return `<svg class="i turn" viewBox="0 0 24 24" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="${TURN[flip ? t.replace('right', 'left') : t]}"/></svg>`; }
  V.avoid = {
    html: () => head('Avoid trails', 'toroute') + `<div class="list">${S.map.trails.slice().sort((a, b) => a.name.localeCompare(b.name)).map(t => `<label class="check"><input type="checkbox" data-av="${t.id}" ${S.plan.avoid.has(t.id) ? 'checked' : ''}><span>${esc(t.name)}</span></label>`).join('')}</div><button class="btn go wide" data-act="toroute">Done</button>`
  };
  V.pick = {
    html() {
      const s = S.p.slot, q = (S.p.q || '').trim().toLowerCase(), it = (kind, id, icon, a, b) => `<button class="item" data-act="picked" data-kind="${kind}" data-id="${id}">${icon}<span><b>${esc(a)}</b>${b ? `<small>${esc(b)}</small>` : ''}</span></button>`;
      const L = S.map.landmarks.map(l => ({ id: l.id, n: l.name, a: addr(l.addr), h: it('lm', l.id, lmIcon(l.icon), l.name, addr(l.addr)) })), T = S.map.trails.map(t => ({ id: t.id, n: t.name, a: '', h: it('trail', t.id, `<i class="sign">${t.limit}</i>`, t.name, t.open ? '' : 'Closed') }));
      const O = q ? seenLots().map(l => ({ id: l.id, n: lotName(l), a: addr(l), h: it('lot', l.id, lotIcon, lotName(l), l.name ? addr(l) : 'Lot') })) : [], fav = x => (starred(x.id) ? 0 : 1);
      const all = L.concat(T).sort((a, b) => fav(a) - fav(b) || a.n.localeCompare(b.n)).concat(O).filter(x => !q || (x.n + ' ' + x.a).toLowerCase().includes(q)).slice(0, 60);
      return head(s === 'from' ? 'Start from' : s === 'to' ? 'Where to?' : 'Add a stop', 'unpick') + `<div class="search"><label>${ic('search')}<input id="pq" type="text" placeholder="Search, or tap the map" value="${esc(S.p.q || '')}" autocomplete="off" autocorrect="off" aria-label="Search places"></label></div>` +
        `<div class="list">${q ? '' : it('me', '', `<i class="lmi" style="background:#1677e8">${ic('me')}</i>`, 'My location') + (S.map.pin ? it('pin', '', `<i class="lmi" style="background:#d92f25">${ic('pin')}</i>`, 'Dropped pin') : '')}${all.map(x => x.h).join('')}</div>`;
    }
  };
  function choose(x) {
    const p = S.plan, s = S.p.slot; if (s === 'from') p.from = x; else if (s === 'to') p.to = x; else if (typeof s === 'number') p.stops[s] = x; else p.stops.push(x);
    p.close = false; p.sig = null; p.sel = 0; if (!p.to) show('pick', { slot: 'to' }); else show('route');
  }

  /* ---------- fun modes ---------- */
  const GAME = () => S.map.game || { points: 0, done: 0, onTime: 0, log: [] };
  const funWait = () => `<p class="warn">${ic('me')}<span>${practice() ? 'Press Play on the pretend rider, so the app knows where you are.' : esc(S.gpsMsg || 'Finding you…')}</span></p>`;
  const offTrail = r => r.startGap > TM.route.ON ? `<p class="soft">It starts on the trail, ${D(r.startGap)} from you.</p>` : '';
  const count = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const funPlan = mode => ({ mode, from: { kind: 'me' }, stops: [], to: null, avoid: new Set(), sel: 0, res: { wait: true } });
  function funFix(p) { // the first position, or you moved away from where the plan begins
    const P = S.plan; if (!P || !P.res) return; const here = [p.lng, p.lat]; if (!P.res.wait && (!P.base || G.distLL(P.base, here) < 30)) return;
    if (S.view === 'free') makeRide(); else makeOrder(P.job);
  }
  function makeRide() {
    const P = S.plan, old = P.res && P.res.routes && P.res.routes[0].sig, s = st.settings; if (!S.fix) { P.res = { wait: true }; gpsOn(); render(); return; }
    if (S.follow) { S.follow = false; buttons(); } // show the whole ride, not just where I am
    P.base = [S.fix.lng, S.fix.lat]; P.home = s.rideEnd === 'back' ? undefined : false; P.res = TM.fun.ride(S.map, S.lay, { from: P.base, home: P.home, secs: s.rideMins * 60, not: old });
    if (P.res.routes) { const e = P.res.ends[1].pos; P.to = { kind: 'finish', pos: e }; if (P.home !== false) P.home = e; P.names = ['My location', 'the end of your ride']; }
    render(); drawRoute(true);
  }
  V.free = {
    enter: () => makeRide(), leave() { clearMks(); M.routes(null); },
    html() {
      const s = st.settings, r = S.plan.res, x = r.routes && r.routes[0]; let h = head('Free ride') + `<div class="step"><button data-act="ridemins" data-d="-5" aria-label="Shorter">−</button><output>${s.rideMins} <small>minutes</small></output><button data-act="ridemins" data-d="5" aria-label="Longer">+</button></div>` + seg('rideend', s.rideEnd, [['back', 'Finish back here'], ['any', 'Finish anywhere']]);
      if (r.wait) return h + funWait();
      if (!x) return h + `<p class="warn">${ic('warn')}<span>${esc(r.why)}${r.stuck ? ' Try "Finish anywhere".' : ''}</span></p>`;
      h += `<div class="stats"><div><b>${mins(x.time).split(' ')[0]}</b><span>${mins(x.time).split(' ').slice(1).join(' ')}</span></div><div><b>${D(x.length).split(' ')[0]}</b><span>${/mi$/.test(D(x.length)) ? 'miles' : 'feet'}</span></div><div><b>${x.turns}</b><span>${x.turns === 1 ? 'turn' : 'turns'}</span></div></div>`;
      if (Math.abs(x.time - s.rideMins * 60) > s.rideMins * 12) h += `<p class="soft">That's the closest I can get to ${s.rideMins} minutes from here.</p>`;
      return h + `<button class="btn go wide" data-act="navstart">${ic('me')} Start</button><button class="btn wide" data-act="shuffle">${ic('loop')} Different ride</button>` + offTrail(r) + `<p class="soft">${esc(names(uniq(x.used.map(u => u.trail))))}</p><p class="soft small">The time is an estimate from your speed limits. Closed trails are left out.</p>`;
    }
  };
  function makeOrder(same) {
    const P = S.plan; if (!S.fix) { P.res = { wait: true }; gpsOn(); render(); return; } if (S.follow) { S.follow = false; buttons(); } P.base = [S.fix.lng, S.fix.lat]; const l = same && lot(same.lot), k = same && lm(same.lm); let o = null;
    if (l && k) { const res = TM.fun.route(S.map, S.lay, P.base, l, k); if (res.routes) o = { ...same, res }; }
    if (!o) o = TM.fun.order(S.map, S.lay, { from: P.base, last: P.job }); P.res = o.res || { why: o.why }; P.job = o.res ? { lot: o.lot, lm: o.lm, item: o.item, terms: TM.fun.terms(o.res.routes[0].time) } : null;
    if (P.job) { P.stops = [{ kind: 'lot', id: o.lot }]; P.to = { kind: 'lm', id: o.lm }; P.names = ['My location', lotName(lot(o.lot)), lm(o.lm).name]; }
    render(); drawRoute(true);
  }
  V.dash = {
    enter: () => makeOrder(), leave() { clearMks(); M.routes(null); },
    html() {
      const P = S.plan, r = P.res, g = GAME(), j = P.job; let h = head('Deliveries') + `<p class="soft">${g.points.toLocaleString()} points, ${g.done} ${g.done === 1 ? 'delivery' : 'deliveries'}${g.done ? `, ${g.onTime} on time` : ''}</p>`;
      const past = g.log.length ? '<h3>Recent deliveries</h3><div class="list">' + g.log.slice(0, 5).map(x => `<div class="item"><span><b>${esc(x.item)} to ${esc(x.to)}</b><small>${new Date(x.at).toLocaleDateString()}${x.late ? ', late' : ''}</small></span><b>+${x.pts}</b></div>`).join('') + '</div>' : '';
      if (r.why === 'lots') return h + `<p>Orders are picked up at houses on your pretend lots. You don't have any lots yet.</p><button class="btn go wide" data-act="dashlots">${ic('lot')} Make pretend lots</button>` + past;
      if (r.why === 'landmarks') return h + '<p>Orders are taken to your landmarks. Add at least one landmark first.</p>' + past;
      if (r.wait) return h + funWait() + past; if (!j) return h + `<p class="warn">${ic('warn')}<span>${esc(r.why)}</span></p><button class="btn wide" data-act="shuffle">Try again</button>` + past;
      const x = r.routes[0], t = j.terms, l = lm(j.lm);
      return h + `<div class="list"><div class="item">${lotIcon}<span><small>Pick up ${esc(j.item.toLowerCase())}</small><b>${esc(P.names[1])}</b></span></div><div class="item">${lmIcon(l.icon)}<span><small>Take it to</small><b>${esc(l.name)}</b></span></div></div>
        <div class="stats"><div><b>${D(x.length).split(' ')[0]}</b><span>${/mi$/.test(D(x.length)) ? 'miles' : 'feet'}</span></div><div><b>${count(t.limit)}</b><span>time limit</span></div><div><b>${t.base + t.time + t.safe}</b><span>points max</span></div></div>
        <button class="btn go wide" data-act="navstart">${ic('bag')} Accept and start</button><button class="btn wide" data-act="shuffle">Different order</button>` + offTrail(r) +
        `<p class="soft small">${t.base} for delivering, up to ${t.time} for being quick, ${t.safe} for never speeding. Going more than 4 mph over a limit costs ${t.fine} points each time, and speeding never saves time. Riding right at the limits earns most or all of the bonus.</p>` + past;
    }
  };
  // What navigation needs to know about the mode: its own words at each stop
  function funWords(mode, job, left) {
    if (mode === 'ride') return { loop: true, texts: ["That's the end of your ride."] }; if (!job) return {};
    const to = `Delivered to ${tag({ kind: 'lm', id: job.lm })}.`; return { texts: left > 1 ? [`Order picked up at ${tag({ kind: 'lot', id: job.lot })}. Now take it to ${tag({ kind: 'lm', id: job.lm })}.`, to] : [to] };
  }
  function jobPaint(n) {
    const a = document.getElementById('n-job'), b = document.getElementById('n-clock'); if (!a || !n.score) return; const left = n.score.left, late = left <= 0;
    a.textContent = (n.left.length > 1 ? `Pick up ${n.job.item.toLowerCase()}` : `Take ${n.job.item.toLowerCase()} to ${n.names[n.names.length - 1]}`) + (n.score.fast ? `. Speeding: −${n.score.fast * n.score.t.fine}` : '');
    b.textContent = late ? 'No time bonus' : count(left) + ' left'; a.parentNode.classList.toggle('late', late);
    const tall = a.parentNode.offsetHeight; if (n.tall !== tall) { n.tall = tall; size(); } // longer words can take a second line
  }

  /* ---------- navigation ---------- */
  const placeInfo = r => { const e = r.ends.slice(1); return { gaps: e.map(x => x.gap), from: e.map(x => x.from) }; };
  const short = m => { const ft = m / G.FT; if (ft < 15) return 'Now'; if (ft >= 1000) return D(m); const k = ft < 100 ? 10 : 50; return Math.round(ft / k) * k + ' ft'; };
  const say = (t, o) => { return st.settings.voice ? TM.voice.say(t, o) : null; };
  function startNav() {
    const p = S.plan, r = p && p.res && p.res.routes; if (!r || S.rec || p.from.kind !== 'me') return;
    const route = r[p.sel], left = p.stops.concat(p.to), names = p.names.slice(1), heading = S.fix && S.fix.hdg != null && S.fix.spd > 1 ? (90 - S.fix.hdg) * Math.PI / 180 : null;
    const run = TM.nav.create(route, { names, ...placeInfo(p.res), ...funWords(p.mode, p.job, left.length) });
    S.nav = { mode: p.mode, home: p.home, job: p.job, score: p.job ? TM.fun.score(p.job.terms) : null, run, route, left, names, label: route.labels[0], free: false, hold: false, s: null, m: 0, at: 0, brg: null, zoom: null, last: null, dist: 0, t0: null, tried: -1e12, away: false, turned: -1e12, goal: p.res.ends[p.res.ends.length - 1].from };
    S.follow = false; S.fz = null; $('#toast').className = ''; document.documentElement.classList.add('nav'); keepAwake(true); gpsOn(); M.me(null);
    if (practice()) { const s = S.sim; S.nav.sim = { ride: s.ride, rate: s.rate }; s.ride = 'route'; s.rate = 1; s.open = false; s.rider = null; simNew(); s.play = true; }
    say((p.job ? `Pick up the order at ${names[0]}. ` : '') + (run.start(heading) ? 'Turn around when you can.' : route.steps[0].text + '.'));
    show('nav'); top(); buttons(); if (S.fix) navFix(S.fix); requestAnimationFrame(navLoop);
  }
  function stopNav() {
    const n = S.nav; if (!n) return; S.nav = null; document.documentElement.classList.remove('nav'); keepAwake(false); M.puck(null); M.turn(null); M.routes(null); clearMks(); $('#hud').innerHTML = '';
    if (n.sim && S.sim) { S.sim.play = false; S.sim.rider = null; S.sim.ride = n.sim.ride; S.sim.rate = n.sim.rate; }
    M.flat(); if (S.fix) M.me(S.fix, false); top(); buttons();
  }
  function navFix(p) {
    const n = S.nav; if (!n || n.done) return; const s = n.s = n.run.update(p); n.at = performance.now(); if (n.t0 == null) n.t0 = p.t; n.t1 = p.t;
    const q = [p.lng, p.lat]; if (!n.last) n.last = q; else if (p.acc <= 25) { const d = G.distLL(n.last, q); if (d > 5 && d < 80) { n.dist += d; n.last = q; } else if (d >= 80) n.last = q; }
    s.say.forEach(x => { if ((!x.speed || st.settings.alerts) && say(x.text, x) === false) n.run.missed(x.speed); });
    if (n.score && n.score.tick(p.t, s)) toast(`Too fast: −${n.score.t.fine} points`);
    if (s.stopped != null) { n.left.shift(); toast(n.job ? 'Order picked up' : 'Stop reached'); navMarks(); }
    if (s.arrived) { arrived(); return; }
    if (s.on && !s.need) n.away = false;
    if (s.need && p.t - n.tried > (n.away ? 5000 : 3000)) { n.tried = p.t; reroute(p, s); if (n.done) return; }
    navPaint();
  }
  function reroute(p, s) {
    const n = S.nav, list = [{ pos: [p.lng, p.lat], name: 'My location' }].concat(n.left.map(x => resolve(x))); if (list.some(x => !x)) return;
    let res = null; // A free ride gets a new random route for the time that's left
    if (n.mode === 'ride' && (s.time > 90 || n.home === false)) { res = TM.fun.ride(S.map, S.lay, { from: list[0].pos, home: n.home, secs: Math.max(60, s.time), heading: s.dir }); if (res.routes && res.startGap <= 25) { const e = res.ends[1].pos; n.goal = e; n.left = [{ kind: 'finish', pos: e }]; list[1] = resolve(n.left[0]); } }
    if (!res || !res.routes) res = TM.route.plan(S.map, S.lay, list, { avoid: S.plan.avoid, close: S.plan.close, heading: s.dir });
    if (res.here) { if (res.at === list.length - 1) { say(`You've arrived at ${list[res.at].name}.`, { cut: true }); arrived(); } else { n.left.splice(res.at - 1, 1); reroute(p, s); } return; }
    const lost = !res.routes || res.startGap > 25;
    if (lost) { if (!n.away) say(res.routes || !res.why ? 'Head back to the trail.' : "I can't find a way from here. Head back to the route.", { cut: true }); n.away = true; return; }
    const route = res.routes.find(r => r.labels.includes(n.label)) || res.routes[0], names = list.slice(1).map(x => x.name), was = s.joined;
    n.run = TM.nav.create(route, { names, ...placeInfo(res), ...funWords(n.mode, n.job, n.left.length), carry: n.run }); n.route = route; n.names = names; n.away = false; n.reroutes = (n.reroutes || 0) + 1;
    const z = n.s = n.run.update(p); n.m = z.m; simReroute();
    if (was) {
      if (n.run.start(s.dir)) { if (p.t - n.turned > 15000) { say((s.need === 'off' ? 'Rerouting. ' : '') + 'Turn around when you can.', { cut: true }); n.turned = p.t; } }
      else { const a = z.step; say(`Rerouting. ${a.type === 'arrive' || a.type === 'stop' ? 'Continue on ' + trail(z.trail).name : `In ${TM.nav.spoken(z.dist)}, ${a.text[0].toLowerCase()}${a.text.slice(1)}`}.`, { cut: true }); }
    }
    navMarks();
  }
  function arrived(early) {
    const n = S.nav; n.done = true; if (n.t0 == null) n.t0 = n.t1 = 0; const secs = Math.max(1, (n.t1 - n.t0) / 1000), info = { name: n.names[n.names.length - 1], secs, dist: n.dist, mph: n.dist / secs / G.MPH, gap: n.run.halts.length ? S.plan.res && G.distLL(n.run.at(n.run.L), n.goal) : 0 };
    if (n.mode === 'ride') { info.title = early ? 'Ride ended' : 'Ride finished'; info.name = ''; info.gap = 0; info.again = 'free'; if (early) n.goal = S.fix ? [S.fix.lng, S.fix.lat] : n.goal; }
    if (n.score) {
      const r = info.score = n.score.result(), g = GAME(); info.title = 'Delivered!'; info.again = 'dash';
      quiet({ game: { points: g.points + r.total, done: g.done + 1, onTime: g.onTime + (r.late ? 0 : 1), log: [{ at: Date.now(), item: n.job.item, to: info.name, pts: r.total, late: r.late }].concat(g.log).slice(0, 20) } });
    }
    stopNav(); S.plan = null; show('arrived', info); M.marker && (mks = [M.marker(n.goal, 'end', 'B')]); M.go(n.goal, 18);
  }
  function navMarks() { const n = S.nav; clearMks(); n.left.forEach((x, i) => { const a = resolve(x), pos = a && (a.pos || n.run.at(n.run.halts[Math.min(i, n.run.halts.length - 1)].m)); if (pos) mks.push(M.marker(pos, i === n.left.length - 1 ? 'end' : 'mid', i === n.left.length - 1 ? 'B' : String(i + 1))); }); }
  function navPaint() {
    const n = S.nav; if (!n || n.done || !n.s) return; const s = n.s, e = id => document.getElementById(id), T = trail(s.trail), old = !practice() && Date.now() - S.fixAt > 6000;
    let h; const nextTrail = s.step.trail && trail(s.step.trail), endName = n.mode === 'ride' ? 'End of your ride' : n.names[s.step.stop] || ''; jobPaint(n);
    if (n.away || !s.joined || !s.on && s.d > 30) { const me = [S.fix.lng, S.fix.lat], v = G.frame(me).to(n.run.at(s.m)), way = 90 - Math.atan2(v[1], v[0]) * 180 / Math.PI - (s.dir != null ? 90 - s.dir * 180 / Math.PI : n.brg || 0); h = `<div class="main"><i class="aim" style="transform:rotate(${Math.round(way)}deg)">${turnIcon('straight')}</i><div><b>${short(s.d)}</b><span>${n.away || s.joined ? 'Head back to the trail' : 'Go to ' + esc(T.name)}</span></div></div>`; }
    else if (s.opp) h = `<div class="main">${turnIcon('uturn')}<div><b>Turn around</b><span>${esc(T.name)}</span></div></div>`;
    else {
      const w = { straight: 'Continue onto ', uturn: 'Turn around on ' }[s.step.type] || '', halt = !w && !nextTrail;
      h = `<div class="main">${turnIcon(s.step.type)}<div><b>${short(s.dist)}</b><span>${esc(halt ? endName : w + nextTrail.name)}</span></div></div>`;
      if (s.after && s.after.m - s.step.m < 60) h += `<div class="then"><span>Then</span>${turnIcon(s.after.type)}<span>${esc(s.after.trail ? trail(s.after.trail).name : n.names[s.after.stop] || '')}</span></div>`;
    }
    if (old) h += `<div class="lost">${watch === null ? esc(S.gpsMsg || 'Location is off') : 'Waiting for GPS…'}</div>`;
    const t = e('turn'); if (t && t.innerHTML !== h) { const was = t.offsetHeight; t.innerHTML = h; if (t.offsetHeight !== was) layoutTop(); }
    const u = $('#hud'); if (!u.firstChild) u.innerHTML = `<div class="speed" id="n-sp"><i class="sign" id="n-lim"></i><div><b id="n-mph"></b><small>mph</small></div></div><div class="on"><span id="n-on"></span></div><button data-act="recenter" id="n-re" hidden>${ic('me')} Recenter</button>`;
    e('n-lim').textContent = s.limit; e('n-mph').textContent = old ? '--' : Math.round(s.mph); e('n-sp').classList.toggle('over', s.over && s.on && !old); e('n-on').textContent = s.on && s.joined && !n.free ? T.name : ''; e('n-re').hidden = !n.free;
    if (e('n-arr')) { e('n-arr').textContent = clock(s.time).replace(/\s?[AP]M/i, ''); e('n-left').textContent = mins(s.time).split(' ')[0]; e('n-unit').textContent = s.time >= 3600 ? 'hr' : s.time < 60 ? 'sec' : 'min'; if (s.time >= 3600) e('n-left').textContent = Math.floor(s.time / 3600) + ':' + String(Math.floor(s.time % 3600 / 60)).padStart(2, '0'); const d = D(s.left).split(' '); e('n-dist').textContent = d[0]; e('n-du').textContent = d[1] === 'mi' ? 'miles' : 'feet'; }
    const from = Math.min(n.m, s.m) - 2; // a free ride crosses itself, so while riding show only the part coming up
    M.routes([{ line: n.run.cut(from, n.mode === 'ride' && !n.free ? from + 350 : n.run.L) }], 0, !s.on ? [[[S.fix.lng, S.fix.lat], n.run.at(s.m)]] : null);
    const k = s.step, bend = s.on && /left|right|uturn/.test(k.type) && s.dist < 150; M.turn(bend ? n.run.cut(k.m - 12, k.m + 16) : null); n.pad = M.navPad();
  }
  setInterval(() => { if (S.nav && S.nav.s && !practice() && Date.now() - S.fixAt > 6000) navPaint(); }, 1000);
  // Glides the arrow and the view between GPS points, about 30 times a second
  function navLoop(now) {
    const n = S.nav; if (!n || n.done) return; requestAnimationFrame(navLoop); if (n.frame && now - n.frame < 30) return; const dt = Math.min(0.2, n.frame ? (now - n.frame) / 1000 : 0.03); n.frame = now; const s = n.s; if (!s) return;
    const age = Math.min(1.5, Math.max(0, now - n.at) / 1000 * (S.sim ? S.sim.rate : 1)), ease = (k) => 1 - Math.exp(-dt * k); let to, dir;
    if (s.on && s.joined) {
      const goal = Math.max(0, Math.min(n.run.L, s.m + (s.opp ? -1 : 1) * s.v * age)); n.m = Math.abs(goal - n.m) > 60 ? goal : n.m + (goal - n.m) * ease(5); to = n.run.at(n.m); dir = n.run.dir(n.m) + (s.opp ? Math.PI : 0);
    } else { to = [S.fix.lng, S.fix.lat]; dir = s.dir != null ? s.dir : n.dir == null ? n.run.dir(s.m) : n.dir; n.m = s.m; }
    n.dir = dir; const x = n.pos; n.pos = !x || G.distLL(x, to) > 80 ? to : [x[0] + (to[0] - x[0]) * ease(9), x[1] + (to[1] - x[1]) * ease(9)];
    const deg = 90 - dir * 180 / Math.PI, turn = a => ((a % 360) + 540) % 360 - 180; n.brg = n.brg == null ? deg : n.brg + turn(deg - n.brg) * ease(3);
    const z = 18.7 - Math.min(1, s.v / 12.5) * 1.3 + (s.dist < 50 ? 0.35 : 0); n.zoom = n.zoom == null ? z : n.zoom + (z - n.zoom) * ease(1);
    M.puck(n.pos, n.brg); if (!n.free && !n.hold && n.pad) M.drive(n.pos, n.brg, n.zoom, n.pad);
  }
  function navFree() { const n = S.nav; if (n && !n.free) { n.free = true; buttons(); navPaint(); } }
  function navTouch() { // Moving the map yourself lets go of the follow view until you tap Recenter
    const c = M.gl.getCanvasContainer(), up = () => { if (S.nav) S.nav.hold = false; };
    c.addEventListener('pointerdown', () => { if (S.nav) S.nav.hold = true; }); addEventListener('pointerup', up); addEventListener('pointercancel', up); c.addEventListener('wheel', navFree, { passive: true });
    for (const k of ['dragstart', 'zoomstart', 'rotatestart']) M.gl.on(k, e => { if (e.originalEvent) navFree(); });
  }
  V.nav = {
    enter() { navMarks(); navPaint(); }, after: () => navPaint(),
    html: () => `<div class="stats nv"><div><b id="n-arr">--</b><span>arrival</span></div><div><b id="n-left">--</b><span id="n-unit">min</span></div><div><b id="n-dist">--</b><span id="n-du">miles</span></div></div>${S.nav && S.nav.score ? '<div class="job"><span id="n-job"></span><b id="n-clock"></b></div>' : ''}
      <div class="grid4"><button class="tile" data-act="overview">${ic('route')}Overview</button><button class="tile" data-act="navlist">${ic('list')}Steps</button><button class="tile" data-act="mute" aria-pressed="${!st.settings.voice}">${ic(st.settings.voice ? 'sound' : 'mute')}${st.settings.voice ? 'Sound on' : 'Muted'}</button><button class="tile end" data-act="navend">${ic('x')}End</button></div>`
  };
  V.navlist = {
    html() {
      const n = S.nav, k = n.run.nx, a = n.run.steps.slice(k);
      return head('Coming up', 'tonav') + `<div class="list">${a.map((s, i) => { const b = a[i + 1], go = b && b.m - s.m; return `<div class="item">${turnIcon(s.type)}<span><b>${esc(s.text || (s.type === 'arrive' ? 'Arrive at ' : 'Stop at ') + n.names[s.stop])}</b>${go > 0.5 ? `<small>Go ${D(go)}</small>` : ''}</span></div>`; }).join('')}</div>`;
    }
  };
  V.arrived = {
    leave: () => clearMks(),
    html: () => head(S.p.title || "You've arrived") + `${S.p.name ? `<p class="addr">${esc(S.p.name)}</p>` : ''}${scoreCard(S.p.score)}${S.p.gap > TM.route.ON ? `<p class="soft">It's ${D(S.p.gap)} off the trail, at the red marker.</p>` : ''}<div class="stats"><div><b>${mins(S.p.secs).split(' ')[0]}</b><span>${mins(S.p.secs).split(' ').slice(1).join(' ')}</span></div><div><b>${D(S.p.dist).split(' ')[0]}</b><span>${/mi$/.test(D(S.p.dist)) ? 'miles' : 'feet'}</span></div><div><b>${Math.round(S.p.mph)}</b><span>mph average</span></div></div>${S.p.again ? `<div class="grid2"><button class="btn" data-act="home">Done</button><button class="btn go" data-act="${S.p.again}">${S.p.again === 'dash' ? 'Next order' : 'Ride again'}</button></div>` : '<button class="btn go wide" data-act="home">Done</button>'}`
  };
  const scoreCard = r => !r ? '' : `<div class="sum"><div><span>Delivery</span><span>+${r.base}</span></div><div><span>${r.late ? 'Late, no time bonus' : 'Time bonus'}</span><span>+${r.time}</span></div><div>${r.fast ? `<span>Speeding, ${r.fast} ${r.fast === 1 ? 'time' : 'times'}</span><span class="neg">−${r.fine}</span>` : `<span>Never speeding</span><span>+${r.safe}</span>`}</div><div class="all"><span>Points</span><span>${r.total}</span></div></div><p class="soft">You have ${GAME().points.toLocaleString()} points.</p>`;
  // Practice only: keep the pretend rider on the new route, or send it the wrong way on purpose
  function simReroute() {
    const s = S.sim; if (!s || s.ride !== 'route' || !s.rider) return; const F = TM.practice.F, was = s.rider, c0 = G.cum(s.path), here = G.at(s.path, c0, was.m), xy = S.nav.route.line.map(F.to), c = G.cum(xy); if (c[c.length - 1] < 1) return;
    const k = G.project(xy, c, here, (i, m) => m < 60) || { m: 0 }; s.path = G.slice(xy, c, k.m, c[c.length - 1]); const r = s.rider = new TM.practice.Rider(s.path, { mph: s.mph, quality: s.quality, start: was.t }); r.v = was.v;
  }
  function simMiss() {
    const n = S.nav, s = S.sim; if (!n || s.ride !== 'route' || !s.rider) return; const g = TM.route.graph(S.map, S.lay, new Set()), F = TM.practice.F, U = n.route.used, here = n.run.steps;
    for (let i = n.run.nx; i < here.length; i++) {
      const t = here[i], k = U.findIndex((u, j) => j && u.i0 === t.i); if (k < 1 || t.type === 'uturn') continue;
      const a = U[k - 1], b = U[k], e = g.E.find(x => x.p === a.p && x.dir === a.dir); if (!e) continue; const q = (g.out[e.b] || []).filter(x => x.p !== b.p && x.p !== a.p).sort((x, y) => y.len - x.len)[0]; if (!q) continue;
      const P = g.P[q.p], extra = (q.dir > 0 ? P.p.line : P.p.line.slice().reverse()).map(F.to), xy = n.route.line.map(F.to), c = G.cum(xy), hereXY = G.at(s.path, G.cum(s.path), s.rider.m), m = G.project(xy, c, hereXY, (j, v) => Math.abs(v - n.s.m) < 40); if (!m || m.m > t.m - 3) continue;
      const was = s.rider; s.path = G.slice(xy, c, m.m, t.m).concat(extra); s.rider = new TM.practice.Rider(s.path, { mph: s.mph, quality: s.quality, start: was.t }); s.rider.v = was.v; toast(`The rider will miss the turn onto ${trail(b.trail).name}`); return;
    }
    toast('There is no wrong way to go from here');
  }


  let ink = null, fingers = new Set();
  function drawing(on) { ink = on ? [] : null; fingers.clear(); if (on) M.gl.dragPan.disable(); else M.gl.dragPan.enable(); }
  function inkEvents() {
    const c = M.gl.getCanvasContainer(), pt = e => { const r = c.getBoundingClientRect(), l = M.gl.unproject([e.clientX - r.left, e.clientY - r.top]); return [l.lng, l.lat]; };
    let id = null, spoiled = false;
    c.addEventListener('pointerdown', e => {
      if (!ink) return; fingers.add(e.pointerId);
      if (fingers.size > 1) { spoiled = true; id = null; ink = []; M.stroke(null); M.gl.dragPan.enable(); return; }
      if (S.p.line) return; spoiled = false; id = e.pointerId; ink = [pt(e)];
    });
    addEventListener('pointermove', e => { if (!ink || e.pointerId !== id || spoiled) return; ink.push(pt(e)); M.stroke(ink); });
    const up = e => {
      if (!ink) return; fingers.delete(e.pointerId); if (!fingers.size) M.gl.dragPan.disable();
      if (e.pointerId !== id) return; id = null; const l = ink; ink = []; M.stroke(null); if (spoiled || e.type === 'pointercancel' || l.length < 3) return;
      const n = G.redraw(trail(S.p.id).line, l, Math.max(6, 32 * M.perPx()));
      if (!n) { toast('Start or finish on the blue trail'); return; }
      S.p.line = n; M.draft(n); render();
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  /* ---------- backup ---------- */
  async function exportFile() {
    const b = await st.backup();
    if (!b.map.trails.length && !b.map.landmarks.length) { toast('There is nothing to back up yet'); return; }
    const d = new Date(), name = `Trail-Maps-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}${b.practice ? '-practice' : ''}.json`;
    const f = new File([JSON.stringify(b)], name, { type: 'application/json' });
    if (isIOS && navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      // Phones allow sharing only right after a tap, so ask for one
      if (await ask('Backup is ready', 'Tap to choose where to keep it.', [['Save backup', 'go'], ['Cancel']]) === 0) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } else return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('Backup downloaded: ' + name);
  }
  async function importFile(f) {
    let b; try { let j; try { j = JSON.parse(await f.text()); } catch (e) { throw new Error("This isn't a Trail Maps backup file."); } b = st.check(j); } catch (e) { ask("Can't import", e.message, [['OK', 'go']]); return; }
    if (b.practice !== practice()) { ask("Can't import here", b.practice ? 'This is a backup of the practice map. Open the practice map first, so it never mixes with your real trails.' : 'This is a backup of your real map. Go back to your real map first, then import it.', [['OK', 'go']]); return; }
    const n = b.map.trails.length, m = S.map.trails.length, k = b.map.landmarks.length, c = S.map.landmarks.length;
    if (await ask('Import this backup?', `It has ${n} ${n === 1 ? 'trail' : 'trails'} and ${k} ${k === 1 ? 'landmark' : 'landmarks'}${b.made ? ' from ' + new Date(b.made).toLocaleDateString() : ''}.` + (m || c ? `\n\nIt replaces the ${m} ${m === 1 ? 'trail' : 'trails'} and ${c} ${c === 1 ? 'landmark' : 'landmarks'} on this phone. You can undo until you close the app.` : ''), [[m || c ? 'Replace my map' : 'Import', 'go'], ['Cancel']]) !== 0) return;
    if (await commit(b.map, 'Backup imported', { all: true, extra: { passes: b.passes, photos: b.photos } })) { show('home'); M.fit(S.map.trails.map(t => t.line)); }
  }

  /* ---------- switching maps ---------- */
  async function openSpace(name) {
    await chain; gpsOff(); S.follow = false; S.fix = null; S.wantHere = 0; S.view = S.view === 'settings' ? 'settings' : 'home'; M.me(null); if (pinMk) { pinMk.remove(); pinMk = null; } clearInterval(simTimer); S.sim = null;
    await st.use(name); st.set('space', name);
    S.map = TM.lots.assign(await st.loadMap()); S.plan = null; S.undo = []; S.redo = []; S.q = '';
    if (name !== 'home') { if (!S.map.trails.length) await fillPractice(); simStart(); }
    recompute(); theme(); top(); buttons(); await st.tidy(S.map).catch(e => console.error(e)); show('home');
    M.fit(S.map.trails.map(t => t.line), 18, true);
  }
  async function fillPractice() { const b = TM.practice.build(R()); S.map = b.map; await st.saveMap(b.map, { passes: b.passes }); }

  /* ---------- buttons ---------- */
  const A = {
    home() { if (S.plan && S.plan.to && ['pin', 'lm', 'lot', 'trail'].includes(S.view)) show('route'); else show('home'); }, pinopen: () => show('pin'), settings: () => show('settings'), undo, redo,
    rec: () => record(), stop: stopRec, save: saveRec, more: () => resume(S.rec),
    again: () => record(S.p.id),
    async discard() { if (await ask('Throw away this recording?', "It can't be brought back.", [['Keep it', 'go'], ['Throw it away', 'danger']]) === 1) discard(S.rec); },
    open(b) { const id = b.dataset.id; seen({ id }); show(trail(id) ? 'trail' : lot(id) ? 'lot' : 'lm', { id, at: b.at }); if (S.spot && M.gl.getZoom() < 15.5) M.go(S.spot); },
    review: b => show('review', { first: b.dataset.id || null, skip: [] }),
    yes() { const s = cur(); accept(s); S.p.at = null; render(true); },
    no() { const s = cur(); commit({ rejected: (S.map.rejected || []).concat({ pos: s.pos, trails: uniq(s.members.map(m => m.trail)) }) }, 'Marked as not connected'); S.p.at = null; render(true); },
    skip() { S.p.skip = (S.p.skip || []).concat(cur().id); S.p.at = null; render(true); },
    adjust() { const s = cur(); show('place', { pos: s.pos, trails: uniq(s.members.map(m => m.trail)), joinTo: s.joinTo, from: ['review', { ...S.p, at: null }] }); },
    addj() {
      const c = M.gl.getCenter(), from = S.view === 'trail' ? ['trail', { id: S.p.id }] : ['home'];
      let pos = [c.lng, c.lat]; const s = S.fix && !practice() && G.distLL([S.fix.lng, S.fix.lat], pos) < 150 ? [S.fix.lng, S.fix.lat] : null;
      if (s) pos = s; else { const p = M.pad(), l = M.gl.unproject([innerWidth / 2, (p.top + innerHeight - p.bottom) / 2]); pos = [l.lng, l.lat]; }
      if (S.view === 'trail') { const P = N.prep(S.map), T = P.by[S.p.id]; const q = G.project(T.xy, T.c, P.f.to(pos)); pos = P.f.from(q.q); }
      show('place', { pos, from });
    },
    jmove() { const j = joint(S.p.id); show('place', { id: j.id, pos: j.pos, trails: uniq(j.members.map(m => m.trail)), from: ['joint', { id: j.id }] }); },
    jjoin() { show('joinj', { id: S.p.id, from: ['joint', { id: S.p.id }] }); },
    jdel() { const j = joint(S.p.id); show('home'); commit({ junctions: S.map.junctions.filter(x => x.id !== j.id), rejected: (S.map.rejected || []).concat({ pos: j.pos, trails: uniq(j.members.map(m => m.trail)) }) }, 'Junction deleted'); render(); },
    back() { const f = S.p.from || ['home']; show(f[0], f[1]); },
    place() {
      const p = S.p, mem = p.list.filter(m => p.on.has(mkey(m))).map(m => ({ trail: m.trail, m: m.m, end: m.end })), f = p.from;
      if (!p.id && !p.joinTo && S.map.junctions.some(j => G.distLL(j.pos, p.pos) < 12 && mem.every(m => j.members.some(x => x.trail === m.trail)))) { toast('These trails already have a junction here'); return; }
      if (p.id) commit({ junctions: S.map.junctions.map(j => j.id === p.id ? { ...j, pos: p.pos, members: mem } : j) }, 'Junction moved'); else accept({ joinTo: p.joinTo }, p.pos, mem);
      show(f[0], f[1]);
    },
    trim: () => show('trim', { id: S.p.id, from: ['trail', { id: S.p.id }] }), redraw: () => show('redraw', { id: S.p.id, from: ['trail', { id: S.p.id }] }),
    nud(b) { const p = S.p, k = b.dataset.k, o = k === 'a' ? 'b' : 'a'; p[k] = Math.max(0, Math.min(p.L - p[o] - 6, p[k] + b.dataset.d * 5 * G.FT)); $('#rg-' + k).value = p[k]; V.trim.draw(); },
    trimgo() { const p = S.p, t = trail(p.id), n = newLine(p.id, G.trim(t.line, p.a, p.L - p.b), p.a), l = n.lost; delete n.lost; commit(n, t.name + ' trimmed' + (l ? '. It left ' + l + (l === 1 ? ' junction.' : ' junctions.') : '')); show('trail', { id: p.id }); },
    'redo-draw'() { S.p.line = null; M.draft(null); render(); },
    drawgo() { const p = S.p, t = trail(p.id), n = newLine(p.id, p.line), l = n.lost; delete n.lost; commit(n, t.name + ' redrawn' + (l ? '. It left ' + l + (l === 1 ? ' junction.' : ' junctions.') : '')); show('trail', { id: p.id }); },
    async del() {
      const t = trail(S.p.id); if (await ask(`Delete ${t.name}?`, 'Its rides and junction links go too. You can undo until you close the app.', [['Delete trail', 'danger'], ['Cancel']]) !== 0) return;
      show('home'); commit({ trails: S.map.trails.filter(x => x.id !== t.id), lots: S.map.lots.filter(l => l.trail !== t.id), junctions: S.map.junctions.map(j => ({ ...j, members: j.members.filter(m => m.trail !== t.id) })).filter(j => j.members.length > 1), rejected: (S.map.rejected || []).filter(r => !r.trails.includes(t.id)) }, t.name + ' deleted'); render();
    },
    flip() { const t = trail(S.p.id); commit(patchTrail(t.id, { dir: t.dir === 'forward' ? 'reverse' : 'forward' }), 'Direction reversed'); render(); },
    lim(b) {
      const d = +b.dataset.d, lim = v => Math.max(1, Math.min(60, v + d));
      if (S.view === 'save') { S.rec.form.limit = lim(S.rec.form.limit); S.rec.form.touched = true; } else { const t = trail(S.p.id), v = lim(t.limit); commit(patchTrail(t.id, { limit: v }), `${t.name} limit: ${v} mph`, { key: 'lim' + t.id }); }
      render();
    },
    use(b) { S.rec.form.limit = +b.dataset.v; S.rec.form.touched = true; render(); },
    seg(b) {
      const k = b.dataset.k, v = b.dataset.v;
      if (S.view === 'save') { const F = S.rec.form; F[k] = k === 'open' ? v === 'true' : v; if (k === 'mode') { F.touched = false; suggestLimit(); } }
      else if (S.view === 'trail') { const t = trail(S.p.id); if (k === 'open' && String(t.open) !== v) commit(patchTrail(t.id, { open: v === 'true' }), t.name + (v === 'true' ? ' opened' : ' closed')); if (k === 'dir' && (v === 'both') !== (t.dir === 'both')) commit(patchTrail(t.id, { dir: v === 'both' ? 'both' : 'forward' }), t.name + (v === 'both' ? ' is two-way' : ' is one-way')); }
      else if (k === 'radius') { st.set('radius', +v); recompute(); toast(S.sugg.length + (S.sugg.length === 1 ? ' junction' : ' junctions') + ' to check'); }
      else if (k === 'rideend') { st.set('rideEnd', v); makeRide(); return; }
      else if (k === 'lots') showLots(v === 'true');
      else if (k === 'voice' || k === 'alerts') { st.set(k, v === 'true'); if (k === 'voice' && v !== 'true') TM.voice.stop(); }
      else if (k === 'theme') { st.set('theme', v); theme(); }
      render();
    },
    reask() { commit({ rejected: [] }, 'You will be asked again'); render(); },
    dir(b) { const x = point(b), p = S.plan && !S.plan.to ? S.plan : newPlan(); p.to = x; S.plan = p; show('route'); },
    from(b) { const x = point(b), p = S.plan || newPlan(); p.from = x; p.sig = null; S.plan = p; if (p.to) show('route'); else show('pick', { slot: 'to' }); },
    addstop(b) { const x = point(b), p = S.plan || newPlan(); if (p.stops.length >= 8) { toast('Up to 8 stops'); return; } p.stops.push(x); p.sig = null; S.plan = p; if (p.to) show('route'); else show('pick', { slot: 'to' }); },
    stopadd() { if (S.plan.stops.length >= 8) { toast('Up to 8 stops'); return; } show('pick', { slot: 'stop' }); },
    unstop(b) { S.plan.stops.splice(b.dataset.i - 1, 1); S.plan.sig = null; show('route'); },
    repick(b) { const i = +b.dataset.i, n = S.plan.stops.length; show('pick', { slot: i === 0 ? 'from' : i === n + 1 ? 'to' : i - 1 }); },
    picked: b => choose(point(b)), unpick() { if (S.plan && S.plan.to) show('route'); else { S.plan = null; show('home'); } },
    sel(b) { const p = S.plan; p.sel = +b.dataset.i; p.sig = p.res.routes[p.sel].sig; render(); drawRoute(false); },
    close() { S.plan.close = true; show('route'); }, avoid: () => show('avoid'), steps: () => show('steps'), toroute: () => show('route'),
    endroute() { S.plan = null; show('home'); },
    mklots() { S.map.trails.length && commit({ lots: TM.lots.make(S.map) }, 'Lots made'); if (!st.settings.lots) st.set('lots', true); recompute(); if (S.view === 'home') { show('home'); M.fit(S.map.trails.map(t => t.line)); } else render(); },
    lotdel() { const l = lot(S.p.id), n = lotName(l); A.home(); commit({ lots: S.map.lots.filter(x => x.id !== l.id) }, n + ' deleted'); render(); },
    pindrop() { const p = S.map.pin; if (p) quiet({ pin: null, recents: S.map.recents.filter(r => r.at !== p.at) }); if (S.view === 'pin') A.home(); else render(); },
    noq() { S.q = ''; S.detent = 1; render(true); }, norec() { quiet({ recents: [] }); render(); },
    fav(b) { const id = b.dataset.id, on = starred(id); quiet({ favs: on ? S.map.favs.filter(x => x !== id) : S.map.favs.concat(id) }); toast(on ? 'Removed from favorites' : 'Added to favorites'); render(); },
    repin(b) { const r = S.map.recents.find(x => String(x.at) === b.dataset.at); if (!r) return; S.map = { ...S.map, pin: { pos: r.pos, at: r.at } }; seen(r); show('pin'); },
    pindel() { quiet({ pin: null }); A.home(); toast('Pin removed'); },
    pinsave() { newLm(S.map.pin.pos, { fromPin: true, from: ['pin'] }); },
    here() {
      const ok = S.fix && (practice() || Date.now() - S.fixAt < 5000);
      if (ok) return here(S.fix); if (practice()) { toast('Press Play to start the pretend rider'); return; }
      S.wantHere = Date.now(); gpsOn(); toast('Finding you…');
    },
    lmedit() { const l = lm(S.p.id); show('lmedit', { id: l.id, pos: l.pos, f: { name: l.name, icon: l.icon, note: l.note, photo: l.photo }, from: ['lm', { id: l.id }] }); },
    lmmove() { show('lmmove', { id: S.p.id, from: ['lm', { id: S.p.id }] }); },
    lmhere() { if (!S.fix || (!practice() && Date.now() - S.fixAt > 10000)) { gpsOn(); toast(practice() ? 'Press Play to start the pretend rider' : 'Finding you… try again in a moment'); return; } S.p.pos = S.spot = [S.fix.lng, S.fix.lat]; mks[0].setLngLat(S.spot); M.reveal(S.spot); spotInfo(); },
    lmmoved() { const p = S.p; commit({ landmarks: S.map.landmarks.map(l => l.id === p.id ? { ...l, pos: p.pos.map(v => +v.toFixed(7)), addr: null } : l) }, lm(p.id).name + ' moved'); show('lm', { id: p.id }); },
    lmicon(b) { S.p.f.icon = b.dataset.k; render(); },
    lmphoto: () => $('#photo').click(), lmnophoto() { S.p.f.photo = null; S.p.f.fresh = null; render(); },
    async lmsave() {
      const p = S.p, f = p.f; if (p.busy) return; p.busy = true;
      const name = f.name.trim() || (M.ICONS[f.icon] || M.ICONS.place)[0], extra = f.fresh ? { photos: [f.fresh] } : {}, v = { name, icon: f.icon, note: f.note.trim(), photo: f.photo }, id = p.id || N.uid('lm');
      const next = p.id ? { landmarks: S.map.landmarks.map(l => l.id === id ? { ...l, ...v } : l) } : { landmarks: S.map.landmarks.concat({ id, pos: p.pos.map(x => +x.toFixed(7)), created: Date.now(), ...v }) };
      if (p.fromPin) next.pin = null;
      const ok = commit(next, name + ' saved', { extra, all: p.fromPin }); show('lm', { id }); if (!p.id) seen({ id }); await ok;
    },
    async lmdel() { const l = lm(S.p.id); if (await ask(`Delete ${l.name}?`, 'You can undo until you close the app.', [['Delete landmark', 'danger'], ['Cancel']]) !== 0) return; show('home'); commit({ landmarks: S.map.landmarks.filter(x => x.id !== l.id) }, l.name + ' deleted'); render(); },
    zoom() { const d = $('#ask'); d.innerHTML = '<img class="big" alt="Landmark photo"><div class="acts"><button class="btn wide go">Close</button></div>'; d.querySelector('img').src = pics[lm(S.p.id).photo] || ''; d.oncancel = null; d.onclick = () => d.close(); d.showModal(); },
    export: exportFile, import: () => $('#file').click(),
    practice: () => openSpace(practice() ? 'home' : 'practice'),
    async reset() { if (await ask('Reset the practice map?', 'Your changes to the made-up trails are lost. Your real map is not touched.', [['Reset', 'danger'], ['Cancel']]) !== 0) return; await chain; await fillPractice(); S.undo = []; S.redo = []; recompute(); show('home'); M.fit(S.map.trails.map(t => t.line)); },
    lotview() { showLots(!st.settings.lots); toast(st.settings.lots ? 'Lots shown' : 'Lots hidden'); if (S.view === 'home' || S.view === 'pick' || S.view === 'settings') render(); },
    async layers() {
      if (!st.settings.satellite) {
        if (!navigator.onLine) { toast('Satellite view needs internet'); return; }
        if (!st.settings.satOK) { if (await ask('Turn on satellite view?', "The pictures come from Esri, a mapping company. To send them, Esri's computers can see which area you're looking at. Your trails and landmarks are never sent.", [['Turn on', 'go'], ['Not now']]) !== 0) return; st.set('satOK', true); }
      }
      st.set('satellite', !st.settings.satellite); theme(); buttons();
    },
    free() { S.plan = funPlan('ride'); show('free'); }, dash() { S.plan = funPlan('job'); show('dash'); }, shuffle() { if (S.view === 'free') makeRide(); else makeOrder(); },
    ridemins(b) { st.set('rideMins', Math.max(5, Math.min(120, st.settings.rideMins + +b.dataset.d))); makeRide(); },
    dashlots() { commit({ lots: TM.lots.make(S.map) }, 'Lots made'); if (!st.settings.lots) st.set('lots', true); recompute(); A.dash(); },
    navstart: startNav,
    async navend() {
      const n = S.nav; if (n.score && (await ask('Cancel this delivery?', "You won't get any points for it.", [['Keep going', 'go'], ['Cancel delivery', 'danger']]) !== 1 || S.nav !== n)) return;
      TM.voice.stop(); if (n.mode === 'ride') { arrived(true); return; } stopNav(); show(n.score ? 'dash' : 'route');
    }, navlist: () => show('navlist'), tonav: () => show('nav'),
    fromme() { S.plan.from = { kind: 'me' }; S.plan.sig = null; show('route'); },
    overview() { const n = S.nav; navFree(); M.flat(); M.fit([n.run.cut(n.m, n.run.L)], 18.5); },
    recenter() { const n = S.nav; n.free = false; n.hold = false; n.zoom = null; navPaint(); buttons(); },
    mute() { const on = !st.settings.voice; st.set('voice', on); if (on) say('Sound on.'); else TM.voice.stop(); render(); },
    trysay() { TM.voice.say('In 200 feet, turn left. This is how directions will sound.', { cut: true }); },
    'sim-miss': simMiss,
    me() {
      if (S.nav) { if (S.nav.free) A.recenter(); return; }
      if (S.follow) { S.follow = false; buttons(); return; }
      if (practice() && !S.fix) { toast('Press Play to start the pretend rider'); return; }
      S.follow = true; S.firstFollow = true; gpsOn(); if (S.fix) { S.firstFollow = false; M.go([S.fix.lng, S.fix.lat], Math.max(17.5, M.gl.getZoom())); } else toast('Finding you…'); buttons();
    },
    north: () => M.gl.easeTo({ bearing: 0, pitch: 0 }),
    'sim-open'() { S.sim.open = !S.sim.open; top(); }, 'sim-rev'() { S.sim.reverse = !S.sim.reverse; S.sim.rider = null; top(); },
    'sim-play'() { const s = S.sim; s.play = !s.play; if (s.play && !s.rider) { simNew(); if (!S.rec && !S.nav) { S.follow = true; S.firstFollow = true; } onFix(s.rider.fix(1)); s.rider.t += 1000; } if (s.play) s.open = false; top(); buttons(); },
    update() { if (S.rec || S.nav) return; wantReload = true; S.update.postMessage('update-now'); },
    async check() {
      if (!reg) { toast('Updates need the installed app'); return; }
      if (!navigator.onLine) { toast('Connect to the internet to check'); return; }
      toast('Checking…'); try { await reg.update(); } catch (e) { toast("Couldn't check right now"); return; }
      setTimeout(() => { if (!reg.installing && !reg.waiting) toast('You have the latest version, ' + TM.VERSION); }, 800);
    }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && !b.contains(document.activeElement)) document.activeElement.blur();
    if (!b.isConnected && !['save', 'home'].includes(b.dataset.act)) { const s = document.querySelector(`[data-act="${b.dataset.act}"]` + (b.dataset.id ? `[data-id="${b.dataset.id}"]` : '')); if (!s) return; }
    A[b.dataset.act](b);
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { S.q = t.value; $('#toast').className = ''; if (S.detent < 2) S.detent = 2; render(); }
    if (t.id === 'pq') { S.p.q = t.value; render(); }
    if (t.id === 's-name') S.rec.form.name = t.value; if (t.id === 'l-name') S.p.f.name = t.value; if (t.id === 'l-note') S.p.f.note = t.value;
    if (t.dataset.trim) { const p = S.p, k = t.dataset.trim, o = k === 'a' ? 'b' : 'a'; p[k] = Math.min(+t.value, p.L - p[o] - 6); if (p[k] < +t.value) t.value = p[k]; V.trim.draw(); }
    if (t.dataset.sim === 'mph') { S.sim.mph = +t.value; $('#sim-mph').textContent = t.value + ' mph'; }
  });
  document.addEventListener('change', e => {
    const t = e.target, k = t.dataset.sim;
    if (t.dataset.av) { S.plan.avoid[t.checked ? 'add' : 'delete'](t.dataset.av); S.plan.sig = null; S.plan.close = false; }
    if (t.id === 'lot-name') { const l = lot(S.p.id), v = t.value.trim(); if (l && v !== l.name) { commit({ lots: S.map.lots.map(x => x.id === l.id ? { ...x, name: v } : x) }, v ? 'Named ' + v : 'Name removed'); render(); } }
    if (t.id === 't-name') { const r = trail(S.p.id), v = t.value.trim(); if (v && r && v !== r.name) commit(patchTrail(r.id, { name: v }), 'Renamed to ' + v); if (S.view === 'trail') render(); }
    if (t.dataset.m) { const p = S.p, on = t.checked, id = t.dataset.m.split('@')[0]; p.on[on ? 'add' : 'delete'](t.dataset.m); p.add = p.add || new Set(); p.off = p.off || new Set(); p.add[on ? 'add' : 'delete'](id); p.off[on ? 'delete' : 'add'](id); M.pick(membersLines(p.list.filter(m => p.on.has(mkey(m))))); render(); }
    if (k === 'ride' && t.value === 'route') { S.sim.ride = 'route'; S.sim.rider = null; if (S.nav) { S.sim.path = null; } top(); }
    else if (k === 'ride') { S.sim.ride = +t.value; S.sim.rider = null; S.sim.mph = TM.practice.RIDES[S.sim.ride].limit; top(); }
    if (k === 'quality') S.sim.quality = t.value; if (k === 'rate') S.sim.rate = +t.value;
    if (t.id === 'file') { const f = t.files[0]; t.value = ''; if (f) importFile(f); }
    if (t.id === 'photo') { const f = t.files[0]; t.value = ''; if (f) takePhoto(f); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input[type=text]')) e.target.blur(); });

  function mapTap(e) {
    if (S.held) { S.held = false; return; } if (S.rec || ink || S.nav) return;
    if (S.view === 'place') { if (!S.p.id) { S.p.pos = [e.lngLat.lng, e.lngLat.lat]; mks[0].setLngLat(S.p.pos); V.place.near(); render(); } return; }
    if (S.view === 'lmmove') { S.p.pos = S.spot = [e.lngLat.lng, e.lngLat.lat]; mks[0].setLngLat(S.spot); spotInfo(); return; }
    if (['trim', 'lmedit', 'steps', 'avoid', 'free', 'dash'].includes(S.view)) return;
    const hitLot = () => { const f = M.gl.queryRenderedFeatures(e.point, { layers: ['lots'] })[0]; return f && f.properties.id; };
    if (S.view === 'pick') {
      const k = M.hit(e.point, ['lm'], 18), l = !k && !M.hit(e.point, ['trail', 'trail-closed'], 10) && hitLot(), pin = e.originalEvent && e.originalEvent.target.closest('.pin');
      choose(pin ? { kind: 'pin', pos: S.map.pin.pos } : k ? { kind: 'lm', id: k } : l ? { kind: 'lot', id: l } : { kind: 'spot', pos: [e.lngLat.lng, e.lngLat.lat] }); return;
    }
    if (S.view === 'route') { const r = M.hit(e.point, ['route-on', 'route-other'], 22); if (r) { A.sel({ dataset: { i: r.slice(1) } }); return; } }
    if (e.originalEvent && e.originalEvent.target.closest && e.originalEvent.target.closest('.pin') && S.view !== 'joinj') { show('pin'); return; }
    const j = M.hit(e.point, ['joints'], 20);
    if (S.view === 'joinj') {
      if (!j || j === S.p.id) { toast('Tap a different junction'); return; }
      const a = joint(S.p.id), b = joint(j), gap = G.distLL(a.pos, b.pos);
      if (gap > 45) { toast(`Those are ${D(gap)} apart. Junctions can be joined up to 150 ft.`); return; }
      const pos = [(a.pos[0] + b.pos[0]) / 2, (a.pos[1] + b.pos[1]) / 2], ids = new Set(a.members.concat(b.members).map(m => m.trail));
      let mem = N.membersNear(S.map, pos, gap / 2 + 2 * R()).filter(m => ids.has(m.trail));
      for (const id of ids) if (!mem.some(m => m.trail === id)) mem.push(a.members.concat(b.members).find(m => m.trail === id));
      mem = mem.map(m => ({ trail: m.trail, m: m.m, end: m.end || null }));
      commit({ junctions: S.map.junctions.filter(x => x.id !== b.id).map(x => x.id === a.id ? { ...x, pos, members: mem } : x) }, 'Junctions joined'); show('joint', { id: a.id }); return;
    }
    const s = M.hit(e.point, ['maybe'], 18); if (s) { show('review', { at: s, skip: [] }); return; }
    const k = M.hit(e.point, ['lm'], 15), near = M.hit(e.point, ['joints'], 14);
    if (k) { A.open({ dataset: { id: k } }); return; }
    if (near) { show('joint', { id: near }); return; }
    const t = M.hit(e.point, ['trail', 'trail-closed', 'trail-edge'], 22); if (t) { const f = G.frame([e.lngLat.lng, e.lngLat.lat]), xy = S.lay.full[t].map(f.to), q = G.project(xy, G.cum(xy), [0, 0]); A.open({ dataset: { id: t }, at: f.from(q.q) }); return; }
    const wide = M.hit(e.point, ['lm'], 24); if (wide) { A.open({ dataset: { id: wide } }); return; }
    if (j) { show('joint', { id: j }); return; }
    const o = hitLot(); if (o) { A.open({ dataset: { id: o } }); return; }
    if (['trail', 'joint', 'pin', 'lm', 'lot'].includes(S.view)) A.home();
  }

  /* ---------- updates ---------- */
  let reg = null, wantReload = false;
  async function updates() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) location.reload(); });
    try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { console.error(e); return; }
    const ready = w => { if (navigator.serviceWorker.controller) { S.update = w; top(); } };
    if (reg.waiting) ready(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') ready(w); }); });
  }

  /* ---------- start ---------- */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (S.rec && S.rec.on) S.rec.away = Date.now(); return; }
    if (wake.want) keepAwake(true);
    if (watch !== null) { gpsOff(); gpsOn(); } // iPhone can quietly stop GPS while the app is hidden
    const r = S.rec; if (r && r.on && r.away) { const s = (Date.now() - r.away) / 1000; r.away = 0; if (s > 5 && !practice()) toast(`GPS was off for ${TM.fmtTime(s)} while the app was hidden. Check that part of the trail.`); }
    if (reg && navigator.onLine) reg.update().catch(() => {});
  });
  addEventListener('resize', () => { size(); layoutTop(); });
  ['online', 'offline'].forEach(n => addEventListener(n, theme));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);

  (async function start() {
    updates();
    try { await st.use(st.settings.space); const m = await st.loadMap(); S.map = TM.lots.assign(m); if (S.map !== m) await st.saveMap(S.map); }
    catch (e) { console.error(e); $('#body').innerHTML = `<h2>Can't open saved trails</h2><p>${esc(e.message || e)}. Close the app fully and open it again. If you're in a private browsing tab, use a normal one.</p>`; return; }
    if (practice()) { if (!S.map.trails.length) await fillPractice(); simStart(); }
    theme(); show2(); top();
    await M.init('map'); theme(); recompute(); buttons(); render();
    if (S.map.trails.length) M.fit(S.map.trails.map(t => t.line), 18, true);
    M.gl.on('click', mapTap); M.gl.on('dragstart', () => { if (S.follow) { S.follow = false; buttons(); } });
    M.gl.on('zoomstart', e => { if (e.originalEvent) S.fz = null; }); M.gl.on('rotate', () => { if (!S.nav) buttons(); }); navTouch(); inkEvents(); holdEvents();
    st.tidy(S.map).catch(e => console.error(e));
    const busy = await recover();
    if (!busy && st.settings.gps && !practice()) { if (!S.map.trails.length) { S.follow = true; S.firstFollow = true; } gpsOn(); buttons(); }
    TM.ready = true;
  })();
  function show2() { S.lay = N.layout(S.map); S.isl = N.islands(S.map, S.lay); render(true); }
  TM.app = { S, A, show, commit, onFix, recompute }; // used by the tests
})();
