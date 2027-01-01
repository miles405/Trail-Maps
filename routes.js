/* Trail Maps: finds routes using only recorded trails. No screen code here.
   Every trail piece between two junctions can be ridden in the directions its trail allows. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo, DEG = 180 / Math.PI;
  const ON = 8; // metres (26 ft, normal GPS error): this close to a trail counts as being on it

  /* relax lets us ask "what if closed / avoided / one-way didn't matter?" to explain why there is no route */
  function graph(map, lay, avoid, relax) {
    relax = relax || {};
    const T = Object.fromEntries(map.trails.map(t => [t.id, t])), ref = map.trails.length ? map.trails[0].line[0] : [0, 0], f = G.frame(ref), last = {};
    const P = lay.pieces.map((p, i) => { const xy = p.line.map(f.to), c = G.cum(xy), k = +p.id.split(':').pop(); last[p.trail] = Math.max(last[p.trail] || 0, k); return { i, k, p, xy, c, L: c[c.length - 1], t: T[p.trail] }; });
    const E = [], out = {};
    for (const q of P) for (const dir of [1, -1]) {
      const bad = []; if (!q.t.open) bad.push('closed'); if (avoid.has(q.t.id)) bad.push('avoid');
      if ((q.t.dir === 'forward' && dir < 0) || (q.t.dir === 'reverse' && dir > 0)) bad.push('oneway');
      if (bad.some(b => !relax[b])) continue;
      const w = Math.min(10, q.L), h = (a, b) => { const A = G.at(q.xy, q.c, a), B = G.at(q.xy, q.c, b); return Math.atan2(B[1] - A[1], B[0] - A[0]); };
      const e = { p: q.i, dir, k: q.k, last: 0, trail: q.t.id, a: dir > 0 ? q.p.a : q.p.b, b: dir > 0 ? q.p.b : q.p.a, len: q.L, v: Math.max(1, q.t.limit) * G.MPH, bad, hs: dir > 0 ? h(0, w) : h(q.L, q.L - w), he: dir > 0 ? h(q.L - w, q.L) : h(w, 0) };
      E.push(e); (out[e.a] = out[e.a] || []).push(e);
    }
    E.forEach(e => (e.last = last[e.trail]));
    return { map, f, P, E, out };
  }
  // What happens between two pieces: carrying straight on along one trail is not a turn
  function join(u, q) {
    const ang = G.angDiff(q.hs, u.he) * DEG, a = Math.abs(ang);
    const through = u.trail === q.trail && u.dir === q.dir && (q.k === u.k + u.dir || (u.last > 0 && a < 60 && ((u.dir > 0 && u.k === u.last && q.k === 0) || (u.dir < 0 && u.k === 0 && q.k === u.last))) || (u.last === 0 && u.p === q.p && a < 60));
    const turn = !through && a >= 25;
    return { ang, through, turn, secs: !turn ? 0 : a < 55 ? 1 : a < 120 ? 3 : 5 };
  }
  const back = (u, q) => u.p === q.p && u.dir !== q.dir;
  const WAY = {
    // pen: cost of setting off against the way you're already moving (only used when rerouting)
    time: { len: (e, m) => m / e.v, turn: j => j.secs, pen: 15 },
    turns: { len: (e, m) => m / e.v, turn: j => j.secs + (j.turn ? 1e5 : 0), pen: 1e5 + 15 },
    dist: { len: (e, m) => m, turn: j => j.secs * 1e-3, pen: 60 }
  };

  function starts(g, S) {
    return g.E.filter(e => e.p === S.p).map(e => ({ ...e, start: true, rest: e.dir > 0 ? e.len - S.s : S.s, against: g.heading != null && Math.abs(G.angDiff(G.dirAt(g.P[e.p].xy, g.P[e.p].c, S.s) + (e.dir > 0 ? 0 : Math.PI), g.heading)) > 1.75 }));
  }
  function explore(g, S, W) {
    const X = g.E.concat(starts(g, S)), n = g.E.length, D = X.map(() => Infinity), prev = X.map(() => -1), done = X.map(() => false);
    g.E.forEach((e, i) => (e.i = i));
    for (let i = n; i < X.length; i++) D[i] = W.len(X[i], X[i].rest) + (X[i].against ? W.pen : 0);
    for (;;) {
      let u = -1; for (let i = 0; i < X.length; i++) if (!done[i] && D[i] < Infinity && (u < 0 || D[i] < D[u])) u = i;
      if (u < 0) break; done[u] = true;
      for (const q of g.out[X[u].b] || []) {
        const free = X[u].start && X[u].rest < 1; if (back(X[u], q) && !free) continue;
        const c = D[u] + (free ? 0 : W.turn(join(X[u], q))) + W.len(q, q.len); if (c < D[q.i]) { D[q.i] = c; prev[q.i] = u; }
      }
    }
    return { X, n, D, prev };
  }
  function finish(g, S, T, W, run) {
    const { X, n, D, prev } = run; let best = null;
    const tr = (c, u, tail) => { if (c < Infinity && (!best || c < best.c - 1e-9)) best = { c, u, tail }; };
    for (let i = n; i < X.length; i++) { const e = X[i]; if (e.p !== T.p) continue; const m = (T.s - S.s) * e.dir; if (m >= -0.01) tr(W.len(e, Math.max(0, m)) + (e.against ? W.pen : 0), -1, { e, s0: S.s, s1: T.s }); }
    const L = g.P[T.p].L, piece = g.P[T.p].p, node = T.s < 1 ? piece.a : T.s > L - 1 ? piece.b : null;
    for (let u = 0; u < X.length; u++) {
      if (D[u] === Infinity) continue; if (node && X[u].b === node) tr(D[u], u, null);
      for (const q of g.out[X[u].b] || []) { if (q.p !== T.p) continue; const free = X[u].start && X[u].rest < 1; if (back(X[u], q) && !free) continue; const m = q.dir > 0 ? T.s : L - T.s; tr(D[u] + (free ? 0 : W.turn(join(X[u], q))) + W.len(q, m), u, { e: q, s0: q.dir > 0 ? 0 : L, s1: T.s }); }
    }
    if (!best) return null;
    const parts = best.tail ? [best.tail] : [];
    for (let u = best.u; u >= 0; u = prev[u]) { const e = X[u]; parts.unshift({ e, s0: e.start ? S.s : e.dir > 0 ? 0 : e.len, s1: e.dir > 0 ? e.len : 0 }); }
    const solid = parts.filter(p => Math.abs(p.s1 - p.s0) >= 1);
    return solid.length ? solid : parts.slice(-1);
  }

  function snapTo(g, pos, ok) {
    const p = g.f.to(pos); let best = null;
    for (const q of g.P) {
      const rs = ok(q); if (!rs) continue;
      for (const [lo, hi] of rs) {
        let r = G.project(q.xy, q.c, p); let s = Math.min(hi, Math.max(lo, r.m)), d = G.dist(p, G.at(q.xy, q.c, s));
        if (s !== r.m) { const cut = G.slice(q.xy, q.c, lo, hi), z = G.project(cut, G.cum(cut), p); if (z && z.d < d) { s = lo + z.m; d = z.d; } }
        if (!best || d < best.d - 0.01) best = { p: q.i, s, d };
      }
    }
    if (best) best.pos = g.f.from(G.at(g.P[best.p].xy, g.P[best.p].c, best.s));
    return best;
  }
  // Every stretch that can be ridden to from S
  function reach(g, S, run) {
    const R = {}, add = (p, a, b) => (R[p] = R[p] || []).push([a, b]);
    for (let i = run.n; i < run.X.length; i++) { const e = run.X[i]; if (e.dir > 0) add(e.p, S.s, e.len); else add(e.p, 0, S.s); }
    for (const e of g.E) if (run.D[e.i] < Infinity) add(e.p, 0, e.len);
    return R;
  }

  const listing = a => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  function why(map, lay, avoid, S, T) {
    for (const relax of [{ avoid: 1 }, { closed: 1 }, { avoid: 1, closed: 1 }, { oneway: 1 }, { avoid: 1, closed: 1, oneway: 1 }]) {
      const g = graph(map, lay, avoid, relax), way = finish(g, S, T, WAY.time, explore(g, S, WAY.time)); if (!way) continue;
      const by = { closed: [], avoid: [], oneway: [] }, goal = g.P[T.p].t;
      for (const x of way) for (const b of x.e.bad) { const n = g.P[x.e.p].t.name; if (!by[b].includes(n)) by[b].push(n); }
      if (!goal.open && by.closed.length) return `${goal.name} is closed.`;
      if (avoid.has(goal.id) && by.avoid.length) return `You asked to avoid ${goal.name}.`;
      const s = [];
      if (by.closed.length) s.push(`${listing(by.closed)} ${by.closed.length > 1 ? 'are' : 'is'} closed`);
      if (by.avoid.length) s.push(`you asked to avoid ${listing(by.avoid)}`);
      if (by.oneway.length) s.push(`${listing(by.oneway)} ${by.oneway.length > 1 ? 'are' : 'is'} one-way the other direction`);
      if (s.length) return `The way there is blocked: ${s.join(', and ')}.`;
    }
    const g = graph(map, lay, avoid, { avoid: 1, closed: 1, oneway: 1 });
    return `${g.P[T.p].t.name} isn't connected to ${g.P[S.p].t.name}. No junctions link them.`;
  }

  function measure(g, legs) {
    let time = 0, length = 0, turns = 0, prev = null; const steps = [], line = [], used = [];
    const compass = e => ['east', 'northeast', 'north', 'northwest', 'west', 'southwest', 'south', 'southeast'][((Math.round((e * DEG) / 45) % 8) + 8) % 8];
    legs.forEach((parts, li) => {
      parts.forEach((x, i) => {
        const q = g.P[x.e.p], lo = Math.min(x.s0, x.s1), hi = Math.max(x.s0, x.s1), m = hi - lo; let xy = m > 0.01 ? G.slice(q.xy, q.c, lo, hi) : [G.at(q.xy, q.c, lo)]; if (x.e.dir < 0) xy = xy.reverse();
        const pos = g.f.from(xy[0]), z0 = line[line.length - 1], i0 = z0 && z0[0] === pos[0] && z0[1] === pos[1] ? line.length - 1 : line.length; // where on the line this begins
        if (!prev) { const a = xy[0], b = G.at(xy, G.cum(xy.length > 1 ? xy : [a, a]), 12); steps.push({ type: 'start', text: `Head ${compass(Math.atan2(b[1] - a[1], b[0] - a[0]))} on ${q.t.name}`, trail: q.t.id, at: length, i: i0, secs: 0, pos }); }
        else if (i === 0 && prev.e.p === x.e.p) {
          if (prev.e.dir !== x.e.dir) { turns++; time += 8; steps.push({ type: 'uturn', text: `Turn around on ${q.t.name}`, trail: q.t.id, at: length, i: i0, secs: 8, pos }); }
        } else {
          const j = join(prev.e, x.e);
          if (back(prev.e, x.e)) { turns++; time += 8; steps.push({ type: 'uturn', text: `Turn around on ${q.t.name}`, trail: q.t.id, at: length, i: i0, secs: 8, pos }); }
          else if (!j.through) {
            const a = Math.abs(j.ang), side = j.ang > 0 ? 'left' : 'right'; time += j.secs; if (j.turn) turns++;
            steps.push({ type: !j.turn ? 'straight' : (a < 55 ? 'slight-' : a < 120 ? '' : 'sharp-') + side, text: (!j.turn ? 'Continue onto ' : a < 55 ? `Slight ${side} onto ` : a < 120 ? `Turn ${side} onto ` : `Sharp ${side} onto `) + q.t.name, trail: q.t.id, at: length, i: i0, secs: j.secs, pos, ang: j.ang });
          }
        }
        time += m / x.e.v; length += m; used.push({ piece: q.p.id, p: x.e.p, dir: x.e.dir, s0: x.s0, s1: x.s1, m, trail: q.t.id, v: x.e.v, i0 });
        xy.map(g.f.from).forEach(p => { const z = line[line.length - 1]; if (!z || z[0] !== p[0] || z[1] !== p[1]) line.push(p); }); used[used.length - 1].i1 = line.length - 1; prev = x;
      });
      steps.push({ type: li === legs.length - 1 ? 'arrive' : 'stop', stop: li, at: length, i: line.length - 1, secs: 0, pos: line[line.length - 1] });
    });
    return { time, length, turns, steps, line, used, sig: used.map(u => u.p + (u.dir > 0 ? '+' : '-')).join() };
  }
  function shared(a, b) { // how much of a is also in b, by length
    let s = 0; for (const x of a.used) { const lo = Math.min(x.s0, x.s1), hi = Math.max(x.s0, x.s1); let m = 0; for (const y of b.used) if (y.p === x.p) m = Math.max(m, Math.min(hi, Math.max(y.s0, y.s1)) - Math.max(lo, Math.min(y.s0, y.s1))); s += Math.max(0, m); }
    return a.length ? s / a.length : 1;
  }

  /* points: start, any stops, destination. Each is { pos, name } or { trail, name } for "take me to that trail".
     Returns { routes, ends } or { why, at } where at is the point that can't be reached. */
  function plan(map, lay, points, o) {
    o = o || {}; const first = attempt(map, lay, points, o, null); if (first.routes || first.here || !(first.startGap > ON)) return first;
    // Starting off the trail: another trail about as close may get there when the closest one can't
    const skip = new Set([first.startTrail]);
    for (let k = 0; k < 4; k++) { const r = attempt(map, lay, points, o, skip); if (!r.startTrail || r.startGap > first.startGap * 1.5 + 10) break; if (r.routes) return r; skip.add(r.startTrail); }
    return first;
  }
  function attempt(map, lay, points, o, skip) {
    const fail = r => ({ ...r, startGap: first.d, startTrail: g.P[first.p].t.id });
    const avoid = o.avoid || new Set(), g = graph(map, lay, avoid); let headed = o.heading;
    if (!map.trails.length) return { why: 'There are no trails on this map yet.', at: 0 };
    if (!g.E.length) return { why: 'Every trail is closed or on your avoid list.', at: 0 };
    const all = graph(map, lay, avoid, { closed: 1, avoid: 1, oneway: 1 }), usable = new Set(g.E.map(e => e.p)), notes = [];
    const first = snapTo(g, points[0].pos, q => usable.has(q.i) && !(skip && skip.has(q.t.id)) && [[0, q.L]]); if (!first) return { why: '', at: 0 }; const stops = [first], ends = [{ pos: first.pos, from: points[0].pos, gap: first.d }];
    for (let i = 1; i < points.length; i++) {
      g.heading = i === 1 ? headed : null; const S = stops[i - 1], pt = points[i], run = explore(g, S, WAY.time); let T = null;
      if (pt.trail) {
        const t = map.trails.find(x => x.id === pt.trail);
        if (g.P[S.p].t.id === t.id) return fail({ why: i === 1 ? `You're already on ${t.name}.` : `The stop before this is already on ${t.name}.`, at: i, here: true });
        let best = Infinity;
        run.X.forEach((x, u) => { if (run.D[u] < Infinity) for (const q of g.out[x.b] || []) if (q.trail === t.id && run.D[u] < best) { best = run.D[u]; const m = Math.min(6, q.len / 4), s = q.dir > 0 ? m : q.len - m; T = { p: q.p, s, d: 0, pos: g.f.from(G.at(g.P[q.p].xy, g.P[q.p].c, s)) }; } });
        if (!T) { const q = all.P.find(x => x.t.id === t.id); return fail({ why: why(map, lay, avoid, S, { p: q.i, s: q.L / 2 }), at: i }); }
      } else {
        const R = reach(g, S, run), near = snapTo(all, pt.pos, q => [[0, q.L]]); T = snapTo(g, pt.pos, q => R[q.i]);
        if (T.d > near.d + 3) {
          const reason = why(map, lay, avoid, S, near);
          if (near.d <= ON && !o.close) return fail({ why: reason, at: i, canClose: true, gap: T.d });
          if (T.d > near.d + 10) notes.push(`This is as close as you can ride. ${reason}`);
        }
      }
      stops.push(T); ends.push({ pos: T.pos, from: pt.trail ? T.pos : pt.pos, gap: T.d, trail: g.P[T.p].t.id });
    }
    const go = W => { const legs = []; for (let i = 1; i < stops.length; i++) { g.heading = i === 1 ? headed : null; const l = finish(g, stops[i - 1], stops[i], W, explore(g, stops[i - 1], W)); if (!l) return null; legs.push(l); } return measure(g, legs); };
    const routes = [], add = (r, label) => { if (!r) return; const x = routes.find(q => q.sig === r.sig); if (x) { if (!x.labels.includes(label)) x.labels.push(label); } else routes.push({ ...r, labels: [label] }); };
    add(go(WAY.time), 'Fastest'); if (!o.one) add(go(WAY.turns), 'Fewest turns'); if (!o.one) add(go(WAY.dist), 'Shortest');
    if (!o.one && routes.length < 3) {
      // Look for one more that is honestly different: push away from what we have, piece by piece
      const F = routes[0], tries = [], ps = [...new Set(routes.flatMap(r => r.used.map(u => u.p)))], away = (hit, k) => ({ len: (e, m) => (m / e.v) * (hit(e.p) ? k : 1), turn: j => j.secs, pen: 15 });
      for (const k of [1.5, 2.5, 5]) tries.push(away(p => ps.includes(p), k)); for (const p of ps) tries.push(away(x => x === p, 50));
      const good = tries.map(go).filter(r => r && routes.every(q => shared(r, q) < 0.65) && r.time <= Math.max(1.8 * F.time, F.time + 45) && new Set(r.used.map(u => u.p)).size === r.used.length).sort((a, b) => a.time - b.time)[0];
      if (good) add(good, 'Different way');
    }
    return { routes: routes.slice(0, 3), ends, notes, startGap: first.d, startTrail: g.P[first.p].t.id };
  }
  TM.route = { plan, graph, ON, join, back, snapTo, measure };
})();
