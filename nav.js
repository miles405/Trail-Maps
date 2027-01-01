/* Trail Maps: turn-by-turn guidance. Follows you along a route and decides what to say and when.
   No screen code here. The voice at the bottom uses only voices that are on the phone itself. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo, FT = G.FT, MPH = G.MPH;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), low = s => s[0].toLowerCase() + s.slice(1);
  const REACH = 10;

  // "300 feet", rounded the way a person would say it
  function spoken(m) {
    const ft = m / FT; if (ft < 1000) { const k = ft < 95 ? 10 : 50; return Math.max(10, Math.round(ft / k) * k) + ' feet'; }
    const mi = Math.round(m / G.MI * 10) / 10; return mi === 1 ? '1 mile' : mi + ' miles';
  }

  /* route: from TM.route.plan. o: { names: stops then destination, gaps: how far each is off the trail, from: where each really is, carry: the run this replaces,
     texts: what to say at each stop instead of the usual words, loop: the route may pass the same place many times } */
  function create(route, o) {
    o = o || {}; const names = o.names || [], gaps = o.gaps || [], f = G.frame(route.line[0]), xy = route.line.map(f.to), c = G.cum(xy), L = c[c.length - 1], old = o.carry;
    const parts = route.used.map(u => ({ a: c[u.i0], b: c[u.i1], trail: u.trail, v: u.v, mph: Math.round(u.v / MPH) }));
    const steps = route.steps.map(s => ({ ...s, m: c[Math.min(s.i, c.length - 1)] })), halts = steps.filter(s => s.type === 'stop' || s.type === 'arrive');
    const marks = parts.slice(1).map(p => p.a).concat(steps.slice(1).map(s => s.m)), bends = [];
    for (let m = 8; m < L - 8; m += 4) if (Math.abs(G.angDiff(G.dirAt(xy, c, m + 8, 4), G.dirAt(xy, c, m - 8, 4))) > 0.6) bends.push(m);
    const Z = { m: 0, max: 0, floor: 0, v: old ? old.v : 0, t: null, trail: [], joined: false, off: 0, offAt: 0, skip: 0, wrong: 0, still: 0, nx: 1, halt: 0, said: {}, done: false, part: null, partAt: 0, fastAt: null, slowAt: null, lastFast: old ? old.lastFast : -1e12, lastSlow: old ? old.lastSlow : -1e12, eased: false, t0: old ? old.t0 : null };

    // Best place on the route between lo and hi. Riding against the line counts against it, so overlapping parts are told apart.
    function search(q, lo, hi, dir, near) {
      let b = null;
      for (let i = 0; i < xy.length - 1; i++) {
        if (c[i + 1] < lo || c[i] > hi) continue; const A = xy[i], B = xy[i + 1]; if (c[i + 1] - c[i] < 1e-6) continue;
        const r = G.segProject(q, A, B); let m = c[i] + r.t * (c[i + 1] - c[i]), d = r.d; if (m < lo || m > hi) { m = clamp(m, lo, hi); d = G.dist(q, G.at(xy, c, m)); }
        const ang = dir == null ? 0 : Math.abs(G.angDiff(Math.atan2(B[1] - A[1], B[0] - A[0]), dir)), opp = ang > 1.9, cost = d + (opp ? 15 : 0) + 0.03 * Math.abs(m - near);
        if (!b || cost < b.cost) b = { m, d, opp, cost };
      }
      return b || { m: clamp(near, lo, hi), d: G.dist(q, G.at(xy, c, clamp(near, lo, hi))), opp: false };
    }
    const partAt = m => { let k = 0; for (let i = 0; i < parts.length; i++) if (parts[i].a <= m + 0.5) k = i; return parts[k]; };
    // Never ask for more speed near turns, junctions, sharp bends, stops or the end
    function calm(m, v) {
      return L - m > 45 && !marks.some(x => x > m - 15 && x < m + v * 6 + 20) && !bends.some(x => x > m - 10 && x < m + v * 3 + 12);
    }
    const side = i => { // which side of the trail the place is on
      if (!o.from || !o.from[i]) return ''; const e = halts[i].m, q = f.to(o.from[i]), a = G.at(xy, c, e), h = G.dirAt(xy, c, Math.max(0, e - 4), 4), z = Math.cos(h) * (q[1] - a[1]) - Math.sin(h) * (q[0] - a[0]);
      return z > 3 ? ', on your left' : z < -3 ? ', on your right' : '';
    };
    const place = s => names[s.stop] || (s.type === 'arrive' ? 'your destination' : 'your stop');
    const there = s => (o.texts && o.texts[s.stop] ? o.texts[s.stop] : `${s.type === 'arrive' ? "You've arrived at" : 'This is your stop,'} ${place(s)}.`) + (gaps[s.stop] > 8 ? ` It's ${spoken(gaps[s.stop])} off the trail${side(s.stop)}.` : '');
    const later = s => (s.type === 'arrive' ? `you'll arrive at ${place(s)}` : s.type === 'stop' ? `you'll reach ${place(s)}` : low(s.text));

    function update(p) {
      const q = f.to([p.lng, p.lat]), dt = Z.t == null ? 1 : clamp((p.t - Z.t) / 1000, 0.1, 10), say = []; let stopped = null;
      let spd = p.spd; if (spd == null) { const a = Z.trail[Z.trail.length - 1]; spd = a ? G.dist(a.q, q) / dt : 0; if (spd > 20) spd = Z.v; }
      Z.v = Z.t == null && !old ? spd : Z.v + (spd - Z.v) * 0.6; Z.t = p.t; if (Z.t0 == null) Z.t0 = p.t;
      let dir = p.hdg != null && spd > 1 ? (90 - p.hdg) * Math.PI / 180 : null;
      if (dir == null && spd > 1 && Z.trail.length) { const a = Z.trail[0].q; if (G.dist(a, q) > 6) dir = Math.atan2(q[1] - a[1], q[0] - a[0]); }
      Z.trail.push({ q }); if (Z.trail.length > 4) Z.trail.shift();
      const thr = clamp(p.acc * 1.3, 12, 25), end = halts[Z.halt].m, far = o.loop ? Math.min(end, Z.m + 150) : end; // a loop must not jump to a later lap
      let b = Z.joined ? search(q, Math.max(Z.floor, Z.m - 30), Math.min(end, Z.m + Math.max(40, spd * dt * 2.5 + 30)), dir, Z.m) : search(q, Z.floor, far, dir, Z.m);
      if (Z.joined && b.d > thr) { // Cut a corner and came back further along?
        const w = search(q, Z.m, far, dir, Z.m); if (w.d <= thr * 0.7 && !w.opp && dir != null) { if (++Z.skip >= 2) { b = w; Z.m = w.m; } } else Z.skip = 0;
      } else Z.skip = 0;
      const on = b.d <= thr;
      if (on) {
        if (!Z.joined || Math.abs(b.m - Z.m) > 45) Z.m = b.m;
        else { const guess = Z.m + (b.opp ? -1 : 1) * Z.v * dt; Z.m = guess + 0.5 * (b.m - guess); }
        Z.m = clamp(Z.m, Z.floor, end); if (!Z.joined) Z.max = Z.m; Z.joined = true; Z.off = 0;
      } else if (p.acc <= 40 && spd > 0.8) { if (!Z.off++) Z.offAt = p.t; }
      Z.max = Math.max(Z.max, Z.m); Z.wrong = on && b.opp && spd > 1.2 ? Z.wrong + 1 : Math.max(0, Z.wrong - 1);
      const need = Z.off >= 3 && p.t - Z.offAt >= 2000 ? 'off' : Z.wrong >= 4 && Z.max - Z.m > 12 ? 'wrong' : null;

      // Stops and arrival
      Z.still = end - Z.m < 30 && on && Z.v < 0.6 ? Z.still + 1 : 0;
      if (on && (end - Z.m < REACH || Z.still >= 4)) {
        const h = halts[Z.halt]; say.push({ text: there(h), cut: true }); Z.m = end;
        if (h.type === 'arrive') Z.done = true; else { stopped = h.stop; Z.halt++; Z.floor = Z.max = end; Z.wrong = 0; Z.nx = steps.indexOf(h) + 1; Z.stopAt = p.t; }
      }
      while (Z.nx < steps.length && !halts.includes(steps[Z.nx]) && steps[Z.nx].m < Z.m - 3) Z.nx++;
      const s = steps[Math.min(Z.nx, steps.length - 1)], after = steps[Z.nx + 1], dist = Math.max(0, s.m - Z.m);

      // Turn prompts: a heads-up, then one right before. Both depend on speed, so they work on short, slow trails.
      if (!Z.done && on && !need && !b.opp) {
        const near = clamp(Z.v * 5, 14, 50), far = clamp(Z.v * 16, 60, 180), id = Z.nx, was = Z.said[id] || 0, halt = halts.includes(s);
        if (was < 2 && dist <= near && !halt) {
          let text = s.text; if (after && after.m - s.m < Math.max(35, Z.v * 6)) { text += ', then ' + later(after); Z.said[id + 1] = 1; }
          say.push({ text: text + '.', cut: true }); Z.said[id] = 2;
        } else if (!was && dist <= far && dist > (halt ? 25 : near + 12) && s.type !== 'straight') { say.push({ text: `In ${spoken(dist)}, ${later(s)}.` }); Z.said[id] = 1; }
      }

      // Speed
      const part = partAt(Z.m); if (part !== Z.part) { if (!Z.part || Z.part.mph !== part.mph) Z.partAt = p.t; Z.part = part; }
      const mph = Z.v / MPH, sure = on && p.acc <= 20 && !Z.done;
      if (mph <= part.mph + 2) Z.eased = true;
      if (sure && mph > part.mph + 4 && spd / MPH > part.mph + 3) {
        if (Z.fastAt == null) Z.fastAt = p.t;
        if (p.t - Z.fastAt >= 1500 && p.t - Z.partAt >= 4000 && p.t - Z.lastFast >= (Z.eased ? 8000 : 15000)) { say.push({ text: `You're going too fast. The limit is ${part.mph}.`, speed: 'fast' }); Z.lastFast = p.t; Z.eased = false; }
      } else Z.fastAt = null;
      if (sure && !b.opp && part.mph - mph >= 5 && mph > 2 && calm(Z.m, Z.v) && p.t - Z.t0 > 12000 && p.t - Z.partAt > 8000 && p.t - (Z.stopAt || -1e12) > 12000) {
        if (Z.slowAt == null) Z.slowAt = p.t;
        if (p.t - Z.slowAt >= 6000 && p.t - Z.lastSlow >= 30000) { say.push({ text: 'Speed up.', speed: 'slow' }); Z.lastSlow = p.t; }
      } else Z.slowAt = null;

      let time = 0; for (const x of parts) if (x.b > Z.m) time += (x.b - Math.max(x.a, Z.m)) / x.v; for (const x of steps) if (x.m > Z.m) time += x.secs;
      return { m: Z.m, d: b.d, on, joined: Z.joined, opp: on && b.opp && spd > 1, need, say, stopped, arrived: Z.done, v: Z.v, mph, limit: part.mph, over: mph > part.mph + 0.5, trail: part.trail, step: s, after, dist, left: L - Z.m, time, dir };
    }
    return {
      // A speed reminder that couldn't be spoken because a turn was being said: try again in 3 seconds
      missed(k) { if (k === 'fast') { Z.lastFast = Z.t - 12000; Z.eased = false; } else Z.lastSlow = Z.t - 27000; },
      update, L, steps, halts, parts, get v() { return Z.v; }, get lastFast() { return Z.lastFast; }, get lastSlow() { return Z.lastSlow; }, get t0() { return Z.t0; }, get nx() { return Z.nx; },
      at: m => f.from(G.at(xy, c, m)), dir: m => G.dirAt(xy, c, clamp(m + 3, 0, L), 6), cut: (a, b) => { a = clamp(a, 0, L); b = clamp(b, 0, L); return b - a < 0.05 ? [] : G.slice(xy, c, a, b).map(f.from); }, start: dir => dir != null && Math.abs(G.angDiff(G.dirAt(xy, c, 6, 6), dir)) > 1.9
    };
  }
  TM.nav = { create, spoken };

  /* ---------- voice ---------- */
  const synth = self.speechSynthesis, apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent); let keep = null, timer = null;
  function pick() { // Only voices stored on the device, so nothing is sent anywhere
    const v = synth ? synth.getVoices().filter(x => /^en/i.test(x.lang) && x.localService) : [];
    return v.find(x => /samantha|ava|allison/i.test(x.name) && /US/i.test(x.lang)) || v.find(x => x.default) || v.find(x => /en.US/i.test(x.lang)) || v[0] || null;
  }
  TM.voice = {
    log: [], // the last things said, for tests
    get works() { return !!synth && (!!pick() || apple); },
    stop() { clearTimeout(timer); if (synth) synth.cancel(); },
    say(text, o) {
      o = o || {}; const busy = synth && (synth.speaking || synth.pending); if (busy && o.speed) return false; // turns matter more than speed reminders
      this.log.push(text); if (this.log.length > 60) this.log.shift(); if (!this.works) return;
      const u = new SpeechSynthesisUtterance(text), v = pick(); if (v) u.voice = v; u.lang = v ? v.lang : 'en-US'; u.rate = 1; keep = u; // held so the phone doesn't drop it halfway
      clearTimeout(timer); if (busy && (o.cut || synth.pending)) { synth.cancel(); timer = setTimeout(() => synth.speak(keep), 80); } else synth.speak(u);
    }
  };
  if (synth) synth.getVoices();
})();
