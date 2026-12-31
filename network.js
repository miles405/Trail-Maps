/* Trail Maps: junction finding, trail splitting and connection checks. No screen code here.

   map = { trails: [], junctions: [], rejected: [] }
   trail = { id, name, line: [[lng,lat]...], dir: 'both'|'forward'|'reverse', open, limit, passIds, rides, created }
   junction = { id, pos: [lng,lat], members: [{ trail, m, end: null|'start'|'end' }] }
     m = metres along the trail. end is set when the trail begins or finishes at that junction. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo;
  const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function refOf(map) { const t = map.trails.find(t => t.line.length); return t ? t.line[0] : [0, 0]; }
  function prep(map) {
    const f = G.frame(refOf(map));
    const T = map.trails.map(t => {
      const xy = t.line.map(f.to), c = G.cum(xy);
      return { id: t.id, t, xy, c, L: c[c.length - 1] };
    });
    return { f, T, by: Object.fromEntries(T.map(x => [x.id, x])) };
  }

  function segInt(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    const q = [c[0] - a[0], c[1] - a[1]];
    const t = (q[0] * s[1] - q[1] * s[0]) / den, u = (q[0] * r[1] - q[1] * r[0]) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t, u, p: [a[0] + r[0] * t, a[1] + r[1] * t] };
  }

  /* Look for every place trails cross, meet, or nearly touch. R = search distance in metres. */
  function candidates(P, R) {
    const cell = Math.max(R, 12), grid = new Map(), key = (x, y) => x * 73856093 ^ y * 19349663;
    P.T.forEach((T, ti) => {
      for (let i = 0; i < T.xy.length - 1; i++) {
        const a = T.xy[i], b = T.xy[i + 1];
        const x0 = Math.floor((Math.min(a[0], b[0]) - R) / cell), x1 = Math.floor((Math.max(a[0], b[0]) + R) / cell);
        const y0 = Math.floor((Math.min(a[1], b[1]) - R) / cell), y1 = Math.floor((Math.max(a[1], b[1]) + R) / cell);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
          const k = key(x, y); let g = grid.get(k); if (!g) grid.set(k, (g = [])); g.push([ti, i]);
        }
      }
    });
    const out = [], selfGap = Math.max(40, 4 * R);
    P.T.forEach((A, ai) => {
      if (A.L < 1) return;
      const n = Math.max(1, Math.ceil(A.L / 2)), S = [];
      for (let i = 0; i <= n; i++) S.push({ m: (A.L * i) / n, p: G.at(A.xy, A.c, (A.L * i) / n) });
      const near = new Map(); // other trail -> per-sample hits
      const cross = new Map();
      for (let i = 0; i <= n; i++) {
        const s = S[i], g = grid.get(key(Math.floor(s.p[0] / cell), Math.floor(s.p[1] / cell)));
        if (!g) continue;
        for (const [bi, k] of g) {
          if (bi < ai) continue;
          const B = P.T[bi], r = G.segProject(s.p, B.xy[k], B.xy[k + 1]), mB = B.c[k] + r.t * (B.c[k + 1] - B.c[k]);
          const self = bi === ai;
          if (i < n) {
            const z = segInt(s.p, S[i + 1].p, B.xy[k], B.xy[k + 1]);
            if (z) {
              const mA = s.m + z.t * (S[i + 1].m - s.m), mb = B.c[k] + z.u * (B.c[k + 1] - B.c[k]);
              if (!self || mb - mA > selfGap) { if (!cross.has(bi)) cross.set(bi, []); cross.get(bi).push({ a: mA, b: mb, p: z.p }); }
            }
          }
          if (r.d > R) continue;
          if (self && Math.abs(mB - s.m) < selfGap) continue;
          let h = near.get(bi); if (!h) near.set(bi, (h = []));
          if (!h[i] || r.d < h[i].d) h[i] = { d: r.d, m: mB, q: r.q };
        }
      }
      for (const [bi, X] of cross) if (bi === ai) for (const x of X) out.push(mk(x.p, A, x.a, A, x.b, 'cross', 0));
      for (const [bi, h] of near) {
        const B = P.T[bi], self = bi === ai, X = cross.get(bi) || [];
        if (self) {
          // A trail meeting itself: only its two ends count, so switchbacks don't raise false alarms
          for (const [i, end] of [[0, 'start'], [n, 'end']]) {
            if (!h[i]) continue;
            const other = h[i].m, oe = other < R ? 'start' : other > A.L - R ? 'end' : null;
            if (oe && oe !== end) {
              if (end === 'start') { const a = A.xy[0], b = A.xy[A.xy.length - 1]; out.push({ pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], members: [{ trail: A.id, m: 0, end: 'start' }, { trail: A.id, m: A.L, end: 'end' }], kind: 'end', gap: h[i].d }); }
            } else if (!X.some(x => Math.min(Math.abs(x.a - S[i].m), Math.abs(x.b - S[i].m)) < 1.5 * R))
              out.push({ pos: h[i].q, members: [{ trail: A.id, m: S[i].m, end }, { trail: A.id, m: other, end: null }], kind: 'meet', gap: h[i].d });
          }
          continue;
        }
        let i = 0;
        while (i <= n) {
          if (!h[i]) { i++; continue; }
          let j = i; while (j < n && h[j + 1] && Math.abs(h[j + 1].m - h[j].m) < 3 * R) j++;
          run(i, j); i = j + 1;
        }
        function run(i, j) {
          const len = S[j].m - S[i].m, inRun = X.filter(x => x.a >= S[i].m - 2.1 && x.a <= S[j].m + 2.1);
          if (len > Math.max(6 * R, 50)) {
            // Side by side for a long way: they join where the shared stretch starts and stops
            for (const k of [i, j]) spot(k, k === i ? i : Math.max(i, j - Math.ceil(R)), k === i ? Math.min(j, i + Math.ceil(R)) : j, inRun, 'overlap', len);
          } else spot(null, i, j, inRun, null, 0);
        }
        function spot(k, i, j, inRun, kind, len) {
          const xs = inRun.filter(x => x.a >= S[i].m - 2.1 && x.a <= S[j].m + 2.1);
          const aEnd = i === 0 && S[i].m < 0.01 ? 'start' : j === n ? 'end' : null;
          let best = i; for (let q = i; q <= j; q++) if (h[q].d < h[best].d) best = q;
          let bEnd = null, bAt = null;
          for (let q = i; q <= j; q++) { if (h[q].m < 0.05 && (bAt === null || h[q].d < h[bAt].d)) { bEnd = 'start'; bAt = q; } if (h[q].m > B.L - 0.05 && (bAt === null || h[q].d < h[bAt].d)) { bEnd = 'end'; bAt = q; } }
          let c;
          if (xs.length) {
            const mid = (S[i].m + S[j].m) / 2, x = xs.reduce((a, b) => Math.abs(a.a - mid) <= Math.abs(b.a - mid) ? a : b);
            c = mk(x.p, A, x.a, B, x.b, 'cross', 0);
          } else if (aEnd) {
            const e = aEnd === 'start' ? 0 : n; if (!h[e]) return;
            c = mk(h[e].q, A, S[e].m, B, h[e].m, 'meet', h[e].d);
            if (c.members[1].end) { const b = c.members[1].end === 'start' ? B.xy[0] : B.xy[B.xy.length - 1], a = S[e].p; c.pos = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; c.members[1].m = c.members[1].end === 'start' ? 0 : B.L; c.gap = G.dist(a, b); c.kind = 'end'; }
          } else if (bEnd) c = mk(S[bAt].p, A, S[bAt].m, B, bEnd === 'start' ? 0 : B.L, 'meet', h[bAt].d);
          else {
            const q = k === null ? best : k;
            c = mk([(S[q].p[0] + h[q].q[0]) / 2, (S[q].p[1] + h[q].q[1]) / 2], A, S[q].m, B, h[q].m, 'near', h[q].d);
          }
          if (kind) { c.overlap = len; if (c.kind === 'near') c.kind = 'overlap'; }
          out.push(c);
        }
      }
    });
    function mk(p, A, a, B, b, kind, gap) {
      const e = (T, m) => (m <= R ? 'start' : m >= T.L - R ? 'end' : null);
      let ea = e(A, a), eb = e(B, b);
      if (T2short(A)) ea = shortEnd(A, a); if (T2short(B)) eb = shortEnd(B, b);
      return { pos: p, members: [{ trail: A.id, m: a, end: ea }, { trail: B.id, m: b, end: eb }], kind: kind === 'cross' && (ea || eb) ? 'meet' : kind, gap };
    }
    // On very short trails both ends can be inside the search distance; use only a really close end
    function T2short(T) { return T.L < 3 * R; }
    function shortEnd(T, m) { return m < T.L * 0.25 ? 'start' : m > T.L * 0.75 ? 'end' : null; }
    return out;
  }

  // Put candidates that are really the same spot together (three trails meeting, for example)
  function cluster(P, C, R) {
    const near = 0.75 * R, out = [], rank = { cross: 0, meet: 1, end: 2, near: 3, overlap: 3 };
    C.sort((a, b) => rank[a.kind] - rank[b.kind] || a.gap - b.gap);
    for (const c of C) {
      const g = out.find(o => G.dist(o.pos, c.pos) < near);
      if (!g) { out.push({ pos: c.pos, members: c.members.map(m => ({ ...m })), kind: c.kind, gap: c.gap, overlap: c.overlap || 0 }); continue; }
      for (const m of c.members) if (!hasMember(P, g.members, m, 2 * R)) g.members.push({ ...m });
      g.gap = Math.max(g.gap, c.gap); g.overlap = Math.max(g.overlap, c.overlap || 0);
    }
    return out;
  }
  function hasMember(P, list, m, tol) {
    return list.some(x => x.trail === m.trail && Math.abs(x.m - m.m) < tol && !(x.end && m.end && x.end !== m.end));
  }

  /* Junctions to ask about: found, not yet confirmed, not already turned down */
  function suggest(map, radius) {
    if (!map.trails.length) return [];
    const P = prep(map), R = radius;
    const J = map.junctions.map(j => ({ j, p: P.f.to(j.pos) }));
    const rej = (map.rejected || []).map(r => ({ p: P.f.to(r.pos), s: new Set(r.trails) }));
    return cluster(P, candidates(P, R), R).filter(c => {
      if (J.some(x => G.dist(x.p, c.pos) < 2.5 * R && c.members.every(m => hasMember(P, x.j.members, m, 3 * R)))) return false;
      if (rej.some(x => G.dist(x.p, c.pos) < 2 * R && c.members.every(m => x.s.has(m.trail)))) return false;
      return true;
    }).map(c => {
      let join = null, bd = 1.25 * R;
      for (const x of J) { const d = G.dist(x.p, c.pos); if (d < bd && c.members.some(m => hasMember(P, x.j.members, m, 3 * R))) { bd = d; join = x.j; } }
      if (join) c.members = join.members.concat(c.members.filter(m => !hasMember(P, join.members, m, 3 * R)));
      return {
        id: 's_' + c.members.map(m => m.trail + Math.round(m.m / 8)).sort().join('_'),
        pos: join ? join.pos : P.f.from(c.pos), members: c.members, kind: c.kind, gap: c.gap, overlap: c.overlap, joinTo: join ? join.id : null
      };
    });
  }

  /* Trails near a spot, for adding or moving a junction by hand */
  function membersNear(map, pos, reach) {
    const P = prep(map), p = P.f.to(pos), out = [];
    for (const T of P.T) {
      if (T.xy.length < 2) continue;
      // every separate place this trail comes close
      let i = 0; const hits = [];
      for (let k = 0; k < T.xy.length - 1; k++) {
        const r = G.segProject(p, T.xy[k], T.xy[k + 1]);
        if (r.d <= reach) hits.push({ m: T.c[k] + r.t * (T.c[k + 1] - T.c[k]), d: r.d });
      }
      hits.sort((a, b) => a.d - b.d);
      const used = [];
      for (const h of hits) {
        if (used.some(u => Math.abs(u.m - h.m) < Math.max(40, 2.5 * reach))) continue;
        used.push(h);
        const stub = Math.min(9, T.L * 0.25);
        out.push({ trail: T.id, m: h.m, end: h.m <= stub ? 'start' : h.m >= T.L - stub ? 'end' : null, d: h.d });
        if (used.length === 2) break;
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /* After a trail's line changes, find where its junctions now sit on it.
     shift = how far positions moved along the line (when the start was trimmed). */
  function reanchor(map, trailId, radius, shift) {
    const P = prep(map), T = P.by[trailId], lost = [];
    const junctions = map.junctions.map(j => {
      if (!j.members.some(m => m.trail === trailId)) return j;
      const p = P.f.to(j.pos), taken = [];
      const members = [];
      for (const m of j.members) {
        if (m.trail !== trailId) { members.push(m); continue; }
        const hint = m.m - (shift || 0), reach = Math.max(2 * radius, 12);
        let best = null;
        for (let k = 0; k < T.xy.length - 1; k++) {
          const r = G.segProject(p, T.xy[k], T.xy[k + 1]); if (r.d > reach) continue;
          const mm = T.c[k] + r.t * (T.c[k + 1] - T.c[k]);
          if (taken.some(x => Math.abs(x - mm) < 25)) continue;
          const score = r.d + 0.08 * Math.abs(mm - hint);
          if (!best || score < best.score) best = { score, m: mm };
        }
        if (!best) continue;
        taken.push(best.m);
        const tail = Math.min(radius, T.L * 0.25);
        members.push({ trail: trailId, m: best.m, end: best.m <= tail ? 'start' : best.m >= T.L - tail ? 'end' : null });
      }
      if (members.length < j.members.length) lost.push(j.id);
      return { ...j, members };
    });
    return { junctions: junctions.filter(j => j.members.length > 1), lost };
  }

  /* Trails as the app uses them: bent to pass exactly through confirmed junctions, and split there.
     Returns pieces (graph edges) and nodes. This never changes the saved trail line. */
  function layout(map) {
    const P = prep(map), nodes = {}, pieces = [], full = {};
    map.junctions.forEach(j => (nodes['j:' + j.id] = { id: 'j:' + j.id, pos: j.pos, junction: j.id }));
    for (const T of P.T) {
      let M = [];
      for (const j of map.junctions) for (const m of j.members) if (m.trail === T.id) M.push({ m: Math.min(Math.max(m.m, 0), T.L), end: m.end, node: 'j:' + j.id, p: P.f.to(j.pos) });
      M.sort((a, b) => a.m - b.m || (a.end === 'start' ? -1 : 1));
      let lo = 0, hi = T.L;
      const s = M.filter(m => m.end === 'start').pop(), e = M.find(m => m.end === 'end');
      if (s) lo = s.m; if (e && e.m > lo) hi = e.m;
      M = M.filter(m => m.m >= lo && m.m <= hi);
      M.forEach((m, i) => {
        const q = G.at(T.xy, T.c, m.m); m.dx = m.p[0] - q[0]; m.dy = m.p[1] - q[1];
        const reach = Math.max(12, 2.5 * Math.hypot(m.dx, m.dy));
        m.back = Math.max(0.01, i ? Math.min(reach, m.m - M[i - 1].m) : reach);
        m.fore = Math.max(0.01, i < M.length - 1 ? Math.min(reach, M[i + 1].m - m.m) : reach);
      });
      const ms = new Set([lo, hi]);
      T.c.forEach(v => { if (v > lo && v < hi) ms.add(v); });
      for (const m of M) { ms.add(m.m); for (let d = 2; d < m.back; d += 2) if (m.m - d > lo) ms.add(m.m - d); for (let d = 2; d < m.fore; d += 2) if (m.m + d < hi) ms.add(m.m + d); }
      const V = [...ms].sort((a, b) => a - b).map(v => {
        const q = G.at(T.xy, T.c, v);
        for (const m of M) {
          const d = v - m.m, w = d <= 0 ? 1 + d / m.back : 1 - d / m.fore;
          if (w > 0 && (d !== 0 || w === 1)) { q[0] += m.dx * w; q[1] += m.dy * w; }
          if (d === 0) { q[0] = m.p[0]; q[1] = m.p[1]; break; }
        }
        return { m: v, p: q };
      });
      const S = P.f.from(V[0].p), E = P.f.from(V[V.length - 1].p);
      const stops = [];
      if (!M.length || M[0].m > lo) { nodes['e:' + T.id + ':s'] = { id: 'e:' + T.id + ':s', pos: S }; stops.push({ m: lo, node: 'e:' + T.id + ':s' }); }
      M.forEach(m => stops.push({ m: m.m, node: m.node }));
      if (!M.length || M[M.length - 1].m < hi) { nodes['e:' + T.id + ':e'] = { id: 'e:' + T.id + ':e', pos: E }; stops.push({ m: hi, node: 'e:' + T.id + ':e' }); }
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i], b = stops[i + 1]; if (b.m - a.m < 0.01) continue;
        const xy = V.filter(v => v.m >= a.m && v.m <= b.m).map(v => v.p);
        pieces.push({ id: T.id + ':' + i, trail: T.id, a: a.node, b: b.node, m0: a.m, m1: b.m, line: xy.map(P.f.from), length: G.lengthOf(xy) });
      }
      full[T.id] = V.map(v => P.f.from(v.p));
    }
    return { nodes, pieces, full };
  }

  /* Which trails can't be reached from the main group? */
  function islands(map, lay) {
    if (map.trails.length < 2) return [];
    lay = lay || layout(map);
    const par = {}, find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
    Object.keys(lay.nodes).forEach(k => (par[k] = k));
    lay.pieces.forEach(p => (par[find(p.a)] = find(p.b)));
    const size = {}, of = {};
    lay.pieces.forEach(p => { const g = find(p.a); of[p.trail] = g; size[g] = (size[g] || 0) + p.length; });
    const main = Object.keys(size).sort((a, b) => size[b] - size[a])[0];
    return map.trails.filter(t => of[t.id] !== main).map(t => t.id);
  }

  TM.net = { uid, prep, suggest, membersNear, reanchor, layout, islands };
})();
