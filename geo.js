/* Trail Maps: geometry, GPS cleanup, averaging, speed suggestion. No screen code here. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {});
  const FT = 0.3048, MPH = 0.44704, MI = 1609.344;
  const RAD = Math.PI / 180;

  // Flat local coordinates in metres. Accurate to centimetres over a few miles.
  function frame(ref) {
    const kx = 111319.49 * Math.cos(ref[1] * RAD), ky = 110574 + 1.12 * Math.abs(ref[1]) * 11;
    return {
      to: p => [(p[0] - ref[0]) * kx, (p[1] - ref[1]) * ky],
      from: q => [+(ref[0] + q[0] / kx).toFixed(7), +(ref[1] + q[1] / ky).toFixed(7)]
    };
  }
  const hyp = Math.hypot;
  const dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]);
  function distLL(a, b) { const f = frame(a), q = f.to(b); return hyp(q[0], q[1]); }

  function cum(xy) {
    const c = [0];
    for (let i = 1; i < xy.length; i++) c.push(c[i - 1] + dist(xy[i - 1], xy[i]));
    return c;
  }
  const lengthOf = xy => { let s = 0; for (let i = 1; i < xy.length; i++) s += dist(xy[i - 1], xy[i]); return s; };
  function lengthLL(line) { if (line.length < 2) return 0; const f = frame(line[0]); return lengthOf(line.map(f.to)); }

  function segProject(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const q = [a[0] + dx * t, a[1] + dy * t];
    return { t, q, d: dist(p, q) };
  }
  // Closest point on a line. accept(segIndex, m) can veto parts of the line.
  function project(xy, c, p, accept) {
    let best = null;
    for (let i = 0; i < xy.length - 1; i++) {
      const r = segProject(p, xy[i], xy[i + 1]);
      if (best && r.d >= best.d) continue;
      const m = c[i] + r.t * (c[i + 1] - c[i]);
      if (accept && !accept(i, m)) continue;
      best = { m, d: r.d, q: r.q, seg: i };
    }
    return best;
  }
  function segAt(c, m) {
    let lo = 0, hi = c.length - 2;
    while (lo < hi) { const k = (lo + hi + 1) >> 1; if (c[k] <= m) lo = k; else hi = k - 1; }
    return lo;
  }
  function at(xy, c, m) {
    if (m <= 0) return xy[0].slice();
    if (m >= c[c.length - 1]) return xy[xy.length - 1].slice();
    const i = segAt(c, m), t = (m - c[i]) / ((c[i + 1] - c[i]) || 1);
    return [xy[i][0] + (xy[i + 1][0] - xy[i][0]) * t, xy[i][1] + (xy[i + 1][1] - xy[i][1]) * t];
  }
  // Direction of travel at m, in radians, measured over a short window.
  function dirAt(xy, c, m, w) {
    w = w || 3;
    const a = at(xy, c, m - w), b = at(xy, c, m + w);
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

  function slice(xy, c, a, b) {
    const out = [at(xy, c, a)];
    for (let i = 0; i < xy.length; i++) if (c[i] > a + 0.01 && c[i] < b - 0.01) out.push(xy[i]);
    out.push(at(xy, c, b));
    return out;
  }
  function resample(xy, step) {
    const c = cum(xy), L = c[c.length - 1];
    if (L < step) return [xy[0], xy[xy.length - 1]];
    const n = Math.round(L / step), out = [];
    for (let i = 0; i <= n; i++) out.push(at(xy, c, (L * i) / n));
    return out;
  }
  // Gaussian smoothing on evenly spaced points; ends stay exactly put.
  function smooth(xy, sigma) {
    const n = xy.length;
    if (n < 3 || sigma <= 0) return xy;
    const r = Math.ceil(sigma * 3), w = [];
    for (let k = -r; k <= r; k++) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
    const get = i => {
      if (i < 0) { const q = xy[Math.min(n - 1, -i)]; return [2 * xy[0][0] - q[0], 2 * xy[0][1] - q[1]]; }
      if (i >= n) { const q = xy[Math.max(0, 2 * n - 2 - i)], e = xy[n - 1]; return [2 * e[0] - q[0], 2 * e[1] - q[1]]; }
      return xy[i];
    };
    return xy.map((_, i) => {
      let x = 0, y = 0, s = 0;
      for (let k = -r; k <= r; k++) { const p = get(i + k), g = w[k + r]; x += p[0] * g; y += p[1] * g; s += g; }
      return [x / s, y / s];
    });
  }
  function simplify(xy, tol) {
    if (xy.length < 3) return xy.slice();
    const keep = new Uint8Array(xy.length); keep[0] = keep[xy.length - 1] = 1;
    const st = [[0, xy.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = segProject(xy[i], xy[a], xy[b]).d; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return xy.filter((_, i) => keep[i]);
  }

  /* ---- Turn raw GPS points into a clean line ----
     point: {t (ms), lng, lat, acc (m), spd (m/s or null)} */
  const MAX_V = 20; // 45 mph: faster than this between two points is a GPS jump
  function goodPoints(raw) {
    const pts = raw.filter(p => isFinite(p.lng) && isFinite(p.lat) && isFinite(p.t)).slice().sort((a, b) => a.t - b.t);
    if (!pts.length) return { pts: [], dropped: 0, f: null };
    let use = pts.filter(p => p.acc <= 20);
    if (use.length < pts.length * 0.5) use = pts.filter(p => p.acc <= 40);
    if (use.length < 2) return { pts: [], dropped: pts.length, f: null };
    const f = frame([use[0].lng, use[0].lat]);
    use = use.map(p => ({ ...p, xy: f.to([p.lng, p.lat]) }));
    // Jumps no bike could make
    let ok = [], bad = [];
    for (const p of use) {
      const last = ok[ok.length - 1];
      if (!last) { ok.push(p); continue; }
      const dt = Math.max((p.t - last.t) / 1000, 0.2), d = dist(p.xy, last.xy);
      if (p.t === last.t) continue;
      if (d / dt > MAX_V && d > 8) {
        bad.push(p);
        const n = bad.length;
        const steady = n >= 5 && bad.slice(1).every((b, i) => dist(b.xy, bad[i].xy) / Math.max((b.t - bad[i].t) / 1000, 0.2) <= MAX_V);
        if (steady) { ok = ok.length < 5 ? bad.slice() : ok.concat(bad); bad = []; }
      } else { ok.push(p); bad = []; }
    }
    // Single points that dart sideways and come back
    ok = ok.filter((p, i) => {
      const a = ok[i - 1], b = ok[i + 1];
      if (!a || !b) return true;
      const out = segProject(p.xy, a.xy, b.xy).d;
      return !(out > 7 && dist(a.xy, p.xy) + dist(p.xy, b.xy) > 2.5 * dist(a.xy, b.xy) + 6);
    });
    return { pts: ok, dropped: pts.length - ok.length, f };
  }

  function cleanPass(raw) {
    const g = goodPoints(raw);
    if (g.pts.length < 2) return null;
    // Standing still: GPS wanders, so squash each stop into one spot
    const kept = [], gaps = [];
    let cl = null;
    for (const p of g.pts) {
      const still = p.spd != null && p.spd >= 0 && p.spd < 0.6;
      if (cl && dist(p.xy, cl.xy) < (still ? 8 : 1.2)) {
        const w = 1 / Math.max(p.acc, 3) ** 2;
        cl.xy = [(cl.xy[0] * cl.w + p.xy[0] * w) / (cl.w + w), (cl.xy[1] * cl.w + p.xy[1] * w) / (cl.w + w)];
        cl.w += w; cl.t1 = p.t; continue;
      }
      if (cl) { const d = dist(p.xy, cl.xy); if (p.t - cl.t1 > 8000 && d > 20) gaps.push(d); }
      cl = { xy: p.xy, w: 1 / Math.max(p.acc, 3) ** 2, t0: p.t, t1: p.t };
      kept.push(cl);
    }
    let xy = kept.map(k => k.xy);
    if (xy.length < 2 || lengthOf(xy) < 5) return null;
    xy = simplify(smooth(resample(xy, 2), 1.6), 0.25);
    return {
      line: xy.map(g.f.from), length: lengthOf(xy), gaps, dropped: g.dropped, total: raw.length,
      seconds: (g.pts[g.pts.length - 1].t - g.pts[0].t) / 1000
    };
  }

  /* ---- Suggested speed limit ----
     Uses only steady riding: no starting, stopping, braking or tight corners. */
  function suggestSpeed(passes) {
    let v = [];
    for (const raw of passes) {
      const g = goodPoints(raw), P = g.pts;
      if (P.length < 8) continue;
      const cl = cleanPass(raw); if (!cl) continue;
      const xy = cl.line.map(g.f.to), c = cum(xy);
      const sp = P.map((p, i) => {
        if (p.spd != null && p.spd >= 0) return p.spd;
        let a = i, b = i;
        while (a > 0 && P[i].t - P[a].t < 2500) a--;
        while (b < P.length - 1 && P[b].t - P[i].t < 2500) b++;
        const dt = (P[b].t - P[a].t) / 1000; return dt > 0 ? dist(P[a].xy, P[b].xy) / dt : 0;
      });
      let hint = 0;
      for (let i = 0; i < P.length; i++) {
        const pr = project(xy, c, P[i].xy, (_, m) => m > hint - 15 && m < hint + 60) || project(xy, c, P[i].xy);
        hint = pr.m;
        if (sp[i] < 1.2) continue;
        let steady = true, near = 0;
        for (let k = i - 1; k >= 0 && P[i].t - P[k].t <= 4000; k--) { near++; if (Math.abs(sp[k] - sp[i]) > 0.9 || sp[k] < 0.8) steady = false; }
        for (let k = i + 1; k < P.length && P[k].t - P[i].t <= 4000; k++) { near++; if (Math.abs(sp[k] - sp[i]) > 0.9 || sp[k] < 0.8) steady = false; }
        if (!steady || near < 3) continue;
        const L = c[c.length - 1], a = Math.max(0, pr.m - 9), b = Math.min(L, pr.m + 9);
        if (Math.abs(angDiff(dirAt(xy, c, a), dirAt(xy, c, b))) > 0.7) continue; // about 40 degrees
        v.push(sp[i]);
      }
    }
    if (v.length < 8) return { mph: null, seconds: v.length };
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
    let m = med(v); v = v.filter(x => x > 0.7 * m); m = med(v);
    return { mph: Math.max(3, Math.min(35, Math.round(m / MPH))), seconds: v.length };
  }

  /* ---- How well does a new ride follow an existing line? ---- */
  function compare(line, passLine) {
    const f = frame(line[0]);
    const A = resample(line.map(f.to), 4), B = passLine.map(f.to), cB = cum(B), cA = cum(A);
    const LB = cB[cB.length - 1];
    let hit = 0, sum = 0, same = 0, opp = 0;
    for (let i = 0; i < A.length; i++) {
      const p = project(B, cB, A[i]);
      if (p.d < 15) {
        hit++; sum += p.d;
        const d = Math.cos(angDiff(dirAt(A, cA, cA[i]), dirAt(B, cB, p.m)));
        if (d > 0.5) same++; else if (d < -0.5) opp++;
      }
    }
    const C = resample(B, 4); let back = 0; const A0 = line.map(f.to), cA0 = cum(A0);
    for (const p of C) if (project(A0, cA0, p).d < 15) back++;
    return { covered: hit / A.length, inside: back / C.length, avg: hit ? sum / hit : Infinity, reversed: opp > same, length: LB };
  }

  /* ---- Average one more ride into a trail line ----
     The current line counts as `weight` rides, so hand edits are kept. */
  function mergePass(line, passLine, weight, reversed) {
    const f = frame(line[0]);
    const A = resample(line.map(f.to), 2), cA = cum(A);
    let B = passLine.map(f.to); if (reversed) B = B.slice().reverse();
    const cB = cum(B), LB = cB[cB.length - 1];
    const dirB = B.slice(0, -1).map((p, i) => Math.atan2(B[i + 1][1] - p[1], B[i + 1][0] - p[0]));
    let D = A.map((p, i) => {
      const h = dirAt(A, cA, cA[i], 4);
      const r = project(B, cB, p, s => Math.cos(angDiff(dirB[s], h)) > 0.5);
      if (!r || r.d > 15) return [0, 0];
      const end = r.m < 0.05 || r.m > LB - 0.05;
      if (end && i > 0 && i < A.length - 1 && r.d > 1) {
        // past the end of the new ride: only trust it if it is beside us, not behind us
        const a = Math.atan2(r.q[1] - p[1], r.q[0] - p[0]);
        if (Math.abs(Math.cos(a - h)) > 0.5) return [0, 0];
      }
      const k = 1 / (weight + 1);
      return [(r.q[0] - p[0]) * k, (r.q[1] - p[1]) * k];
    });
    const r = 5; // blend so the line never kinks where one ride stops
    D = D.map((_, i) => {
      let x = 0, y = 0, s = 0;
      for (let k = -r; k <= r; k++) { const q = D[Math.min(D.length - 1, Math.max(0, i + k))], g = Math.exp(-(k * k) / 8); x += q[0] * g; y += q[1] * g; s += g; }
      return [x / s, y / s];
    });
    return simplify(A.map((p, i) => [p[0] + D[i][0], p[1] + D[i][1]]), 0.2).map(f.from);
  }

  function trim(line, a, b) {
    const f = frame(line[0]), xy = line.map(f.to), c = cum(xy), L = c[c.length - 1];
    return slice(xy, c, Math.max(0, a), Math.min(L, b)).map(f.from);
  }

  /* ---- Redraw: replace the part of a trail between where a finger stroke starts and ends ---- */
  function redraw(line, stroke, snap) {
    if (stroke.length < 2) return null;
    const f = frame(line[0]), xy = line.map(f.to), c = cum(xy), L = c[c.length - 1];
    let s = stroke.map(f.to);
    if (lengthOf(s) < 4) return null;
    const a = project(xy, c, s[0]), b = project(xy, c, s[s.length - 1]);
    const aOn = a.d <= snap, bOn = b.d <= snap;
    if (!aOn && !bOn) return null;
    s = resample(s, 2);
    let out;
    if (aOn && bOn) {
      let lo = a.m, hi = b.m;
      if (lo > hi) { s = s.slice().reverse(); [lo, hi] = [hi, lo]; }
      out = [];
      if (lo > 0.5) out.push(...slice(xy, c, 0, lo)); else out.push(xy[0]);
      out.push(...s.slice(1, -1));
      if (hi < L - 0.5) out.push(...slice(xy, c, hi, L)); else out.push(xy[xy.length - 1]);
    } else {
      // One end is on the trail, so the stroke replaces the trail from there out to the nearer end
      const on = aOn ? a : b; if (bOn) s = s.slice().reverse(); // s now runs away from the trail
      const h = Math.atan2(s[Math.min(4, s.length - 1)][1] - s[0][1], s[Math.min(4, s.length - 1)][0] - s[0][0]);
      const fwd = Math.cos(angDiff(h, dirAt(xy, c, on.m))) >= 0;
      out = fwd ? slice(xy, c, 0, on.m).slice(on.m < 0.5 ? 1 : 0).concat(s.slice(1))
                : s.slice(1).reverse().concat(slice(xy, c, on.m, L).slice(on.m > L - 0.5 ? 1 : 0));
      if (out.length < 2) out = fwd ? s : s.slice().reverse();
    }
    const res = resample(out, 2);
    return simplify(smooth(res, 1.2), 0.25).map(f.from);
  }

  function bounds(lines) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const l of lines) for (const p of l) { w = Math.min(w, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); }
    return w === Infinity ? null : [[w, s], [e, n]];
  }

  TM.fmtDist = m => {
    if (m < 0.1 * MI) return Math.round(m / FT) + ' ft';
    const mi = m / MI; return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + ' mi';
  };
  TM.fmtTime = s => {
    s = Math.max(0, Math.round(s));
    if (s < 60) return s + ' sec';
    if (s < 3600) return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    return Math.floor(s / 3600) + ' hr ' + Math.round((s % 3600) / 60) + ' min';
  };
  TM.geo = { FT, MPH, MI, frame, dist, distLL, cum, lengthOf, lengthLL, segProject, project, at, dirAt, angDiff, slice, resample, smooth, simplify, goodPoints, cleanPass, suggestSpeed, compare, mergePass, trim, redraw, bounds };
})();
