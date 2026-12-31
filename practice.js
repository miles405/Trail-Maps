/* Trail Maps: a made-up practice trail network and a pretend rider.
   The place is invented and sits in open ocean, so it can't be confused with anywhere real. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo;
  const ORIGIN = [0.02, 0.02], F = G.frame(ORIGIN);

  // Smooth curve through hand-placed points (metres east, metres north)
  function curve(pts, closed) {
    const n = pts.length, out = [], P = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      for (let k = 0; k < 16; k++) {
        const t = k / 16, h = (p, q, r, s) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
        out.push([h(a[0], b[0], c[0], d[0]), h(a[1], b[1], c[1], d[1])]);
      }
    }
    out.push(closed ? pts[0] : pts[n - 1]);
    return G.resample(out, 2);
  }
  const RIDES = [
    { name: 'Meadow Loop', limit: 15, what: 'a loop', xy: curve([[130, 0], [100, 85], [0, 130], [-90, 95], [-130, 0], [-95, -90], [0, -130], [95, -85]], true) },
    { name: 'Ridge Run', limit: 20, what: 'two-way', xy: curve([[130, 0], [200, 35], [260, 10], [340, 5], [410, 45], [480, 60]]) },
    { name: 'Creek Cut', limit: 12, what: 'crosses Ridge Run', xy: curve([[300, -180], [285, -100], [305, -20], [310, 60], [285, 140], [300, 220]]) },
    { name: 'Rocky Drop', limit: 10, dir: 'forward', what: 'one-way', xy: curve([[300, 220], [220, 240], [150, 200], [80, 190], [0, 130]]) },
    { name: 'Old Mill Trail', limit: 15, open: false, what: 'closed', xy: curve([[480, 60], [500, -30], [430, -100], [370, -170], [300, -180]]) },
    { name: 'Lookout Spur', limit: 8, what: 'dead end', xy: curve([[-130, 0], [-190, 20], [-240, 70], [-320, 90]]) },
    { name: 'Pretzel', limit: 8, what: 'crosses itself', xy: curve([[0, -130], [-15, -190], [-90, -260], [-165, -235], [-150, -170], [-70, -185], [30, -260]]) },
    { name: 'Pond Loop', limit: 12, what: 'not connected', xy: curve([[-240, -250], [-270, -195], [-335, -200], [-360, -255], [-320, -305], [-262, -300]], true) },
    { name: 'Fox Hollow', limit: 14, unmapped: true, what: 'not mapped yet', xy: curve([[-320, 90], [-270, 150], [-190, 165], [-140, 130], [-90, 95]]) },
    { name: 'Cedar Bend', limit: 11, unmapped: true, what: 'not mapped yet', xy: curve([[-240, -250], [-215, -225], [-195, -240], [-165, -235]]) }
  ];

  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }
  const QUALITY = { good: { sd: 1.5, acc: 5 }, normal: { sd: 3, acc: 8 }, poor: { sd: 6, acc: 16, jump: 0.02 } };

  /* A rider who speeds up, slows for corners and stops at the end, with realistic GPS error */
  function Rider(xy, o) {
    const r = o.random || Math.random, c = G.cum(xy), L = c[c.length - 1];
    let nx = gauss(r), ny = gauss(r);
    this.m = 0; this.v = 0; this.L = L; this.done = false; this.t = o.start || Date.now(); this.mph = o.mph; this.quality = o.quality || 'normal'; this.halt = false;
    this.step = dt => {
      let target = this.halt ? 0 : this.mph * G.MPH;
      for (let a = 0; a <= 12; a += 4) {
        const m = this.m + a; if (m > L) break;
        const bend = Math.abs(G.angDiff(G.dirAt(xy, c, Math.min(L, m + 5)), G.dirAt(xy, c, Math.max(0, m - 5)))) / 10;
        if (bend > 0.01) target = Math.min(target, Math.sqrt(3 / bend));
      }
      target = Math.min(target, Math.sqrt(2 * 1.2 * Math.max(0, L - this.m)) + 0.15);
      this.v += Math.max(-2 * dt, Math.min(1.2 * dt, target - this.v)); if (this.v < 0) this.v = 0;
      this.m = Math.min(L, this.m + this.v * dt); this.t += dt * 1000;
      if (this.m >= L - 0.3) { this.done = true; this.v = 0; }
      return this.fix(dt);
    };
    this.fix = dt => {
      const q = QUALITY[this.quality], k = Math.exp(-(dt || 1) / 20), g = Math.sqrt(1 - k * k);
      nx = nx * k + gauss(r) * g; ny = ny * k + gauss(r) * g;
      let p = G.at(xy, c, this.m), acc = q.acc;
      p = [p[0] + nx * q.sd, p[1] + ny * q.sd];
      if (q.jump && r() < q.jump) { p = [p[0] + 60 * gauss(r), p[1] + 60 * gauss(r)]; acc = 18; }
      const ll = F.from(p), h = G.dirAt(xy, c, this.m);
      return { t: Math.round(this.t), lng: ll[0], lat: ll[1], acc, spd: Math.max(0, this.v + 0.12 * gauss(r)), hdg: this.v > 0.5 ? (450 - (h * 180) / Math.PI) % 360 : null };
    };
  }

  function record(ride, seed, quality, reverse) {
    const xy = reverse ? ride.xy.slice().reverse() : ride.xy;
    const R = new Rider(xy, { mph: ride.limit, quality, random: rng(seed), start: 1700000000000 }), pts = [];
    for (let i = 0; i < 3; i++) { pts.push(R.fix(1)); R.t += 1000; }
    let guard = 0; while (!R.done && guard++ < 5000) pts.push(R.step(1));
    return pts;
  }

  /* Build the practice map the same way a real one gets built: noisy rides, cleaned and averaged */
  function build(radius) {
    const map = TM.store.EMPTY(), passes = [];
    RIDES.filter(r => !r.unmapped).forEach((r, i) => {
      const id = 'practice_' + i, p = [record(r, 100 + i, 'normal'), record(r, 200 + i, 'normal', !r.dir)];
      const a = G.cleanPass(p[0]), b = G.cleanPass(p[1]);
      const ids = p.map((points, k) => { const pid = 'practice_pass_' + i + '_' + k; passes.push({ id: pid, points }); return pid; });
      map.trails.push({ id, name: r.name, line: G.mergePass(a.line, b.line, 1, !r.dir), dir: r.dir || 'both', open: r.open !== false, limit: r.limit, passIds: ids, rides: 2, created: Date.now() });
    });
    let s = TM.net.suggest(map, radius), guard = 0;
    while (s.length > 2 && guard++ < 40) {
      const c = s[0];
      map.junctions = c.joinTo ? map.junctions.map(j => j.id === c.joinTo ? { ...j, members: c.members } : j) : map.junctions.concat({ id: 'practice_j' + guard, pos: c.pos, members: c.members });
      s = TM.net.suggest(map, radius);
    }
    [['Cabin', 'home', [150, -20], 'Made-up starting point'], ['Creek Bridge', 'bridge', [306, -20], ''], ['Lookout', 'view', [-326, 92], 'Best at sunset']].forEach((l, i) => map.landmarks.push({ id: 'practice_lm' + i, name: l[0], icon: l[1], pos: F.from(l[2]), note: l[3], photo: null, created: Date.now() }));
    const M2 = TM.lots.assign(map); M2.lots = TM.lots.make(M2, rng(5));
    return { map: M2, passes };
  }

  TM.practice = { RIDES, Rider, record, build, F, rng };
})();
