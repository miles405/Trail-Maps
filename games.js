/* Trail Maps: the two fun modes. Free ride makes up a route that takes about as long as you ask.
   Deliveries makes up orders and keeps score. No screen code here. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo;
  const UTURN = 8; // seconds, the same as directions use
  function pick(R, list, weight) {
    const w = list.map(weight); let r = R() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; } return list[list.length - 1];
  }

  /* ---------- free ride ---------- */
  /* o: { from: where I am, home: where to finish (left out = back at the start, false = anywhere), secs, heading, not: a route to avoid repeating, random }
     Returns the same shape as TM.route.plan, so navigation can use it directly. */
  function ride(map, lay, o) {
    const skip = new Set(); let first = null;
    // Starting off the trail: if the closest trail can't make a ride, another one about as close might
    for (let k = 0; k < 4; k++) {
      const r = attempt(map, lay, o, skip); if (r.routes || !r.startTrail || r.startGap <= TM.route.ON) return r.routes || !first ? r : first;
      if (!first) first = r; else if (r.startGap > first.startGap * 1.5 + 10) break; skip.add(r.startTrail);
    }
    return first;
  }
  function attempt(map, lay, o, skip) {
    const K = TM.route, R = o.random || Math.random, goal = o.secs;
    if (!map.trails.length) return { why: 'There are no trails on this map yet.' };
    const g = K.graph(map, lay, new Set()); if (!g.E.length) return { why: 'Every trail is closed.' };
    const usable = new Set(g.E.map(e => e.p)), S = K.snapTo(g, o.from, q => usable.has(q.i) && !skip.has(q.t.id) && [[0, q.L]]); if (!S) return { why: 'Every trail is closed.' };
    const info = { startGap: S.d, startTrail: g.P[S.p].t.id }, loop = o.home !== false, same = loop && !o.home, T = !loop ? null : same ? S : K.snapTo(g, o.home, q => usable.has(q.i) && [[0, q.L]]);
    const cost = e => e.len / e.v, E = g.E; E.forEach((e, i) => (e.i = i));
    const next = E.map(u => (g.out[u.b] || []).map(q => { const back = K.back(u, q); return { q, back, secs: back ? UTURN : K.join(u, q).secs }; }));
    const starts = E.filter(e => e.p === S.p).map(e => ({ ...e, start: true, rest: e.dir > 0 ? e.len - S.s : S.s, against: o.heading != null && Math.abs(G.angDiff(G.dirAt(g.P[e.p].xy, g.P[e.p].c, S.s) + (e.dir > 0 ? 0 : Math.PI), o.heading)) > 1.75 }));

    // H: the quickest way home from the end of each piece. It keeps a wandering ride from getting stuck or running long.
    const H = E.map(() => (loop ? Infinity : 0)), way = [];
    if (loop) for (let again = true, n = 0; again && n < 2000; n++) {
      again = false;
      E.forEach((u, i) => { for (const x of next[i]) {
        const t = x.secs + (x.back ? 20 : 0); let c = t + cost(x.q) + H[x.q.i], end = false;
        if (x.q.p === T.p) { const e = t + (x.q.dir > 0 ? T.s : x.q.len - T.s) / x.q.v; if (e < c) { c = e; end = true; } }
        if (c < H[i] - 1e-6) { H[i] = c; way[i] = { ...x, end }; again = true; }
      } });
    }
    const can = starts.filter(e => H[e.i] < Infinity);
    if (!can.length) return { ...info, stuck: true, why: "You can't get back to this spot without riding the wrong way on a one-way trail." };

    const begin = () => { const e = pick(R, can, x => (x.against ? 0.001 : 1) * (x.rest < 1 ? 0.01 : 1)); return { u: e, free: e.rest < 1, secs: e.rest / e.v, turns: 0, against: !!e.against, seen: { [e.p]: 1 }, parts: [{ e, s0: S.s, s1: e.dir > 0 ? e.len : 0 }] }; };
    const add = (w, x) => { w.secs += (w.free ? 0 : x.secs) + cost(x.q); if (x.back && !w.free) w.turns++; w.free = false; w.seen[x.q.p] = (w.seen[x.q.p] || 0) + 1; w.parts.push({ e: x.q, s0: x.q.dir > 0 ? 0 : x.q.len, s1: x.q.dir > 0 ? x.q.len : 0 }); w.u = x.q; };
    const dead = E.map((e, i) => next[i].every(x => x.back)), fresh = w => x => (dead[x.q.i] ? 0.25 : 1) / (1 + 4 * (w.seen[x.q.p] || 0) ** 2); // mostly trails this ride hasn't used yet, and not many dead ends
    // Keep choosing at random while there is still time to get home, then head home
    function wander() {
      const w = begin();
      for (let n = 0; n < 4000; n++) {
        const fits = next[w.u.i].filter(x => w.secs + x.secs + cost(x.q) + H[x.q.i] <= goal * 1.03); let l = fits.filter(x => !x.back || w.free); if (!l.length) l = fits;
        if (!l.length) break; add(w, pick(R, l, fresh(w)));
      }
      for (let n = 0; n < 4000; n++) {
        const x = way[w.u.i]; if (!x.end) { add(w, x); continue; }
        const q = x.q, s0 = q.dir > 0 ? 0 : q.len; w.secs += (w.free ? 0 : x.secs) + Math.abs(T.s - s0) / q.v; if (x.back && !w.free) w.turns++; w.parts.push({ e: q, s0, s1: T.s }); return w;
      }
      return null;
    }
    // Ride until the time is up and finish right there. both: only trails that can also be ridden back.
    function outward(secs, both) {
      const two = q => !both || E.some(z => z.p === q.p && z.dir !== q.dir), w = begin(); if (!two(w.u)) return null;
      const stop = () => { const p = w.parts[w.parts.length - 1], over = (w.secs - secs) * p.e.v; if (over > 0) { const m = Math.min(over, Math.abs(p.s1 - p.s0)); p.s1 -= Math.sign(p.s1 - p.s0) * m; w.secs -= m / p.e.v; } return w; };
      for (let n = 0; n < 4000 && w.secs < secs; n++) { const all = next[w.u.i].filter(x => two(x.q)); let l = all.filter(x => !x.back || w.free); if (!l.length) l = all; if (!l.length) break; add(w, pick(R, l, fresh(w))); }
      return stop();
    }
    function outAndBack() {
      const w = outward((goal - UTURN) / 2, true); if (!w) return null;
      const home = w.parts.slice().reverse().map(p => ({ e: E.find(z => z.p === p.e.p && z.dir !== p.e.dir), s0: p.s1, s1: p.s0 })); w.parts = w.parts.concat(home); w.secs = w.secs * 2 + UTURN; w.turns = w.turns * 2 + 1; return w;
    }
    const sig = w => w.parts.map(p => p.e.p + (p.e.dir > 0 ? '+' : '-')).join();
    const rate = w => {
      w.parts = w.parts.filter((p, i, a) => Math.abs(p.s1 - p.s0) >= 1 || a.length === 1); let all = 0; const best = {}; for (const p of w.parts) { const m = Math.abs(p.s1 - p.s0); all += m; best[p.e.p] = Math.max(best[p.e.p] || 0, m); }
      w.off = Math.abs(w.secs - goal) / goal; w.score = w.off * 4 + (all ? 1 - Object.values(best).reduce((a, b) => a + b, 0) / all : 1) * 0.6 + w.turns * 0.15 + (w.against ? 1 : 0); return w;
    };
    let tries = []; for (let i = 0; i < 120; i++) { const w = loop ? wander() : outward(goal, false); if (w) tries.push(rate(w)); }
    if (same && !tries.some(w => w.off < 0.12)) for (let i = 0; i < 40; i++) { const w = outAndBack(); if (w) tries.push(rate(w)); }
    tries = tries.filter(w => w.parts.length).sort((a, b) => a.score - b.score); if (!tries.length) return { ...info, why: "I couldn't make a ride from here." };
    const good = []; for (const w of tries) { const s = sig(w); if (w.score <= tries[0].score + 0.15 && !good.some(x => x.sig === s)) { w.sig = s; good.push(w); } if (good.length >= 10) break; }
    const other = good.filter(w => w.sig !== o.not), w = pick(R, other.length ? other : good, () => 1), r = K.measure(g, [w.parts]), end = loop ? T.pos : r.line[r.line.length - 1];
    return { ...info, routes: [{ ...r, sig: w.sig, labels: ['Free ride'] }], ends: [{ pos: S.pos, from: o.from, gap: S.d }, { pos: end, from: end, gap: 0 }], notes: [] };
  }

  /* ---------- deliveries ---------- */
  const ITEMS = ['Pizza', 'Tacos', 'Burgers', 'Groceries', 'Donuts', 'Sandwiches', 'Noodles', 'Hot soup', 'Flowers', 'Birthday cake', 'Dog food', 'Firewood', 'Tool box', 'Lemonade', 'Mail', 'Snacks'];
  const five = x => Math.round(x / 5) * 5;
  /* Time limit and points, from how long the route takes AT the speed limits.
     full: done by then earns the whole time bonus. Going faster than the limits can never earn more. */
  function terms(secs) {
    const base = five(50 + secs / 60 * 15); return { est: secs, full: secs * 1.05 + 10, limit: Math.ceil((secs * 1.6 + 45) / 15) * 15, base, time: five(base * 0.5), safe: five(base * 0.25), fine: 10 };
  }
  // A house from the lots, a place from the landmarks, and a real route between them
  function order(map, lay, o) {
    const R = o.random || Math.random, last = o.last || {}; if (!map.landmarks.length) return { why: 'landmarks' }; if (!map.lots.length) return { why: 'lots' };
    const good = []; let why = '';
    for (let k = 0; k < 24 && good.length < 5; k++) {
      const lot = pick(R, map.lots, x => (x.id === last.lot ? 0.001 : 1)), lm = pick(R, map.landmarks, x => (x.id === last.lm ? 0.2 : 1)), res = route(map, lay, o.from, lot, lm);
      if (!res.routes) { if (!res.at) return { why: res.why || 'No trail can be ridden from here.' }; why = res.why; continue; }
      if (res.notes.length || res.ends[1].gap > 30 || res.ends[2].gap > 120 || G.distLL(res.ends[1].pos, res.ends[2].pos) < 40) continue;
      good.push({ lot: lot.id, lm: lm.id, res });
    }
    if (!good.length) return { why: why ? 'No house and landmark can both be reached from here. ' + why : 'No house and landmark can both be reached from here.' };
    return { ...pick(R, good, x => { const t = x.res.routes[0].time; return t < 60 || t > 1200 ? 0.1 : 1; }), item: ITEMS[Math.floor(R() * ITEMS.length)] };
  }
  const route = (map, lay, from, lot, lm) => TM.route.plan(map, lay, [{ pos: from, name: 'My location' }, { pos: lot.front, name: '' }, { pos: lm.pos, name: lm.name }], { one: true });

  /* Keeps score during a delivery. The clock starts when you reach the trail. Time saved by speeding is added back. */
  function score(t) {
    const z = { t0: null, at: null, saved: 0, fast: 0, since: null, last: -1e12, lim: null, grace: 0 };
    return {
      t, get fast() { return z.fast; }, get clock() { return z.t0 == null ? 0 : (z.at - z.t0) / 1000 + z.saved; }, get left() { return t.limit - this.clock; },
      // s: what navigation knows right now. Returns true when a speeding penalty was just given.
      tick(time, s) {
        if (z.t0 == null) { if (!s.joined) return false; z.t0 = z.at = time; } const dt = Math.max(0, Math.min(5, (time - z.at) / 1000)); z.at = time;
        if (z.lim != null && s.limit < z.lim) z.grace = time + 4000; z.lim = s.limit; // slowing down for a slower trail takes a moment
        if (s.on && s.mph > s.limit) z.saved += (s.mph / s.limit - 1) * dt;
        if (!s.on || s.mph <= s.limit + 4 || time < z.grace) { z.since = null; return false; }
        if (z.since == null) z.since = time; if (time - z.since < 2000 || time - z.last < 10000) return false;
        z.fast++; z.last = time; return true;
      },
      result() {
        const c = this.clock, late = c > t.limit, time = late ? 0 : Math.round(t.time * Math.min(1, (t.limit - c) / (t.limit - t.full))), safe = z.fast ? 0 : t.safe, fine = t.fine * z.fast;
        return { secs: z.t0 == null ? 0 : (z.at - z.t0) / 1000, late, base: t.base, time, safe, fine, fast: z.fast, total: Math.max(0, t.base + time + safe - fine) };
      }
    };
  }
  TM.fun = { ride, order, route, terms, score, ITEMS };
})();
