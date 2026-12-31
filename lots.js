/* Trail Maps: made-up addresses and made-up lots. Just for fun: these are not real addresses or property lines. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo, FT = G.FT;

  // Numbers start at 100 and go up by 2 every 10 feet: even on the right side of the trail, odd on the left
  const number = (m, left) => 100 + 2 * Math.floor(Math.max(0, m) / FT / 10) + (left ? 1 : 0);
  function address(map, pos, taken) {
    const f = G.frame(pos); let best = null;
    for (const t of map.trails) {
      const xy = t.line.map(f.to), c = G.cum(xy), r = G.project(xy, c, [0, 0]); if (!r || (best && r.d >= best.d)) continue;
      const a = xy[r.seg], b = xy[r.seg + 1], side = (b[0] - a[0]) * -r.q[1] - (b[1] - a[1]) * -r.q[0]; best = { d: r.d, trail: t.id, num: number(r.m, r.d > 1 && side > 0) };
    }
    if (!best) return null;
    let n = best.num; while (taken && taken.has(best.trail + ':' + n)) n += 2;
    return { trail: best.trail, num: n };
  }
  const takenIn = map => new Set((map.landmarks || []).map(l => l.addr).concat(map.lots || []).filter(Boolean).map(a => a.trail + ':' + a.num));
  // Gives an address to anything that doesn't have one. Existing addresses never change.
  function assign(map) {
    if (!map.trails.length) return map; const ids = new Set(map.trails.map(t => t.id)), need = l => !l.addr || !ids.has(l.addr.trail);
    if (!map.landmarks.some(need)) return map;
    const taken = takenIn(map);
    return { ...map, landmarks: map.landmarks.map(l => { if (!need(l)) return l; const a = address(map, l.pos, taken); taken.add(a.trail + ':' + a.num); return { ...l, addr: a }; }) };
  }

  // Lot width in feet for u from 0 to 1: half are 80 or less, three in four are 100 or less, the rest up to 150
  const width = u => (u < 0.5 ? 50 + 60 * u : u < 0.75 ? 80 + 80 * (u - 0.5) : 100 + 200 * (u - 0.75));

  // Does a line cross a box? Box runs from (x0,y0) to (x1,y1).
  function hits(a, b, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
      if (p === 0) { if (q < 0) return false; continue; } const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return true;
  }
  function make(map, random) {
    const R = random || Math.random; if (!map.trails.length) return [];
    const f = G.frame(map.trails[0].line[0]), T = map.trails.map(t => { const xy = t.line.map(f.to), c = G.cum(xy); return { t, xy, c, L: c[c.length - 1] }; });
    const total = T.reduce((a, t) => a + t.L, 0), marks = (map.landmarks || []).map(l => f.to(l.pos)), GAP = 3, SET = 5;
    const segs = T.flatMap(t => t.xy.slice(1).map((b, i) => [t.xy[i], b, Math.hypot(b[0] - t.xy[i][0], b[1] - t.xy[i][1])]));
    let n = Math.min(240, Math.max(1, Math.round(total * 3 / FT / 220)));
    for (; n > 0; n = Math.floor(n * 0.96)) {
      const lots = [], taken = new Set((map.landmarks || []).map(l => l.addr).filter(Boolean).map(a => a.trail + ':' + a.num)); let ok = true;
      for (let i = n - 1; i >= 0 && ok; i--) { // widest first, so big lots find room and the mix stays right
        const w = width((i + 0.5) / n) * FT; ok = false;
        for (let k = 0; k < 500 && !ok; k++) {
          let r = R() * total, t = T[0]; for (t of T) { if (r < t.L) break; r -= t.L; }
          if (t.L < w) continue; const m = w / 2 + R() * (t.L - w), left = R() < 0.5, d = (k < 60 ? 80 + 80 * R() : k < 200 ? 60 + 30 * R() : 45 + 20 * R()) * FT;
          const o = G.at(t.xy, t.c, m), h = G.dirAt(t.xy, t.c, m, w / 2), ux = Math.cos(h), uy = Math.sin(h), vx = left ? -uy : uy, vy = left ? ux : -ux;
          const loc = p => [(p[0] - o[0]) * ux + (p[1] - o[1]) * uy, (p[0] - o[0]) * vx + (p[1] - o[1]) * vy], out = (a, b) => [o[0] + ux * a + vx * b, o[1] + uy * a + vy * b];
          const reach = w / 2 + SET + d + 5; // skip anything too far away to matter
          if (segs.some(s => Math.hypot(s[0][0] - o[0], s[0][1] - o[1]) < reach + s[2] && hits(loc(s[0]), loc(s[1]), -w / 2 - 1.5, SET - 2, w / 2 + 1.5, SET + d + 3))) continue;
          if (marks.some(p => { const q = loc(p); return Math.abs(q[0]) < w / 2 + 4 && q[1] > SET - 4 && q[1] < SET + d + 4; })) continue;
          const box = [out(-w / 2, SET), out(w / 2, SET), out(w / 2, SET + d), out(-w / 2, SET + d)];
          if (lots.some(l => Math.hypot(l.front[0] - o[0], l.front[1] - o[1]) < reach + l.reach && !apart(l.box, box, GAP))) continue;
          const num = number(m, left), key = t.t.id + ':' + num; if (taken.has(key)) continue; taken.add(key);
          lots.push({ box, w, d, reach, trail: t.t.id, num, front: o, mid: out(0, SET + d / 2) }); ok = true;
        }
      }
      if (ok) return lots.map(l => ({ id: TM.net.uid('lot'), trail: l.trail, num: l.num, name: '', rect: l.box.map(f.from), front: f.from(l.front), pos: f.from(l.mid), w: Math.round(l.w / FT), d: Math.round(l.d / FT) }));
    }
    return [];
  }
  function apart(A, B, gap) {
    for (const Q of [A, B]) for (let i = 0; i < 2; i++) {
      const dx = Q[i + 1][0] - Q[i][0], dy = Q[i + 1][1] - Q[i][1], n = Math.hypot(dx, dy), p = X => X.map(v => (v[0] * dx + v[1] * dy) / n), a = p(A), b = p(B);
      if (Math.min(...a) > Math.max(...b) + gap || Math.min(...b) > Math.max(...a) + gap) return true;
    }
    return false;
  }
  TM.lots = { address, assign, make, width, takenIn };
})();
