/* Trail Maps: the map picture. Uses the bundled MapLibre library. */
(function () {
  'use strict';
  const TM = (self.TM = self.TM || {}), G = TM.geo;
  const COL = {
    light: { land: '#e6eedb', trail: '#ffffff', edge: '#a89f8a', text: '#3d3a33', halo: '#ffffff', closed: '#c0392b', arrow: '#4a6fa5' },
    dark: { land: '#2b3a31', trail: '#a9b0a3', edge: '#141b17', text: '#e9ece6', halo: '#12171a', closed: '#ff7466', arrow: '#10202f' },
    sat: { land: '#20261f', trail: '#ffffff', edge: '#23301f', text: '#ffffff', halo: '#14190f', closed: '#ff7466', arrow: '#2a5aa0' }
  };
  const BLUE = '#1677e8', EMPTY = { type: 'FeatureCollection', features: [] };
  const FONT = ['-apple-system', 'Segoe UI', 'sans-serif'];
  const line = (coordinates, properties) => ({ type: 'Feature', properties: properties || {}, geometry: { type: 'LineString', coordinates } });
  const point = (coordinates, properties) => ({ type: 'Feature', properties: properties || {}, geometry: { type: 'Point', coordinates } });
  let map, ready, meMarker, puck = null, dark = false, sat = false, last = {};

  function wide(k) { return ['interpolate', ['exponential', 1.6], ['zoom'], 12, 1.6 * k, 15, 4 * k, 18, 11 * k, 21, 26 * k]; }

  function init(el) {
    const src = { satellite: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Vantor, Earthstar Geographics' } };
    for (const s of ['trails', 'joints', 'maybe', 'pick', 'live', 'cut', 'draft', 'stroke', 'acc', 'lm', 'lots', 'lotn', 'routes', 'dots', 'turn', 'turnhead']) src[s] = { type: 'geojson', data: EMPTY, tolerance: 0.1, maxzoom: 20 };
    const cap = { 'line-cap': 'round', 'line-join': 'round' }, open = ['==', ['get', 'open'], true];
    map = new maplibregl.Map({
      container: el, center: [0, 0], zoom: 2, maxZoom: 21, minZoom: 2, maxPitch: 60, attributionControl: false, fadeDuration: 100, pitchWithRotate: false,
      style: {
        version: 8, sources: src, layers: [
          { id: 'land', type: 'background', paint: {} },
          { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' } },
          { id: 'lots', type: 'fill', source: 'lots', minzoom: 13.5, paint: { 'fill-opacity': 0.55 } },
          { id: 'lot-edge', type: 'line', source: 'lots', minzoom: 13.5, paint: { 'line-width': 1.2, 'line-opacity': 0.8 } },
          { id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': BLUE, 'fill-opacity': 0.12 } },
          { id: 'pick-glow', type: 'line', source: 'pick', layout: cap, paint: { 'line-color': BLUE, 'line-opacity': 0.28, 'line-width': wide(2.6) } },
          { id: 'trail-edge', type: 'line', source: 'trails', layout: cap, paint: { 'line-width': wide(1.5) } },
          { id: 'trail', type: 'line', source: 'trails', filter: open, layout: cap, paint: { 'line-width': wide(1) } },
          { id: 'trail-closed', type: 'line', source: 'trails', filter: ['!', open], layout: { 'line-join': 'round' }, paint: { 'line-width': wide(0.8), 'line-dasharray': [1.6, 1.2] } },
          { id: 'route-other', type: 'line', source: 'routes', filter: ['!', ['get', 'on']], layout: cap, paint: { 'line-color': '#7fb0ea', 'line-width': wide(1.15) } },
          { id: 'route-edge', type: 'line', source: 'routes', filter: ['get', 'on'], layout: cap, paint: { 'line-color': '#0a4a9c', 'line-width': wide(1.5) } },
          { id: 'route-on', type: 'line', source: 'routes', filter: ['get', 'on'], layout: cap, paint: { 'line-color': BLUE, 'line-width': wide(1.15) } },
          { id: 'turn-edge', type: 'line', source: 'turn', layout: cap, paint: { 'line-color': '#0a3a7a', 'line-width': wide(1.15) } },
          { id: 'turn', type: 'line', source: 'turn', layout: cap, paint: { 'line-color': '#fff', 'line-width': wide(0.75) } },
          { id: 'turnhead', type: 'symbol', source: 'turnhead', layout: { 'icon-image': 'head', 'icon-size': ['interpolate', ['exponential', 1.6], ['zoom'], 15, 0.35, 18, 0.95, 21, 1.8], 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
          { id: 'dots', type: 'line', source: 'dots', layout: cap, paint: { 'line-color': BLUE, 'line-width': 5, 'line-dasharray': [0.01, 2] } },
          { id: 'pick', type: 'line', source: 'pick', layout: cap, paint: { 'line-color': BLUE, 'line-width': wide(1) } },
          { id: 'cut', type: 'line', source: 'cut', layout: cap, paint: { 'line-color': '#d93a2b', 'line-width': wide(1) } },
          { id: 'draft', type: 'line', source: 'draft', layout: cap, paint: { 'line-color': '#1c9c4b', 'line-width': wide(0.8) } },
          { id: 'live', type: 'line', source: 'live', layout: cap, paint: { 'line-color': '#e5352b', 'line-width': wide(0.8) } },
          { id: 'stroke', type: 'line', source: 'stroke', layout: cap, paint: { 'line-color': '#1c9c4b', 'line-width': 6, 'line-opacity': 0.7 } },
          { id: 'arrows', type: 'symbol', source: 'trails', filter: ['!=', ['get', 'dir'], 'both'], minzoom: 14, layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'icon-image': 'arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 18, 0.8], 'icon-rotate': ['case', ['==', ['get', 'dir'], 'reverse'], 180, 0], 'icon-allow-overlap': true, 'icon-keep-upright': false, 'icon-rotation-alignment': 'map' }, paint: {} },
          { id: 'joints', type: 'circle', source: 'joints', minzoom: 14.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14.5, 2.5, 18, 6.5], 'circle-color': '#ffffff', 'circle-stroke-color': '#5b6a78', 'circle-stroke-width': 2.5 } },
          { id: 'names', type: 'symbol', source: 'trails', minzoom: 13.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-offset': [0, 1.1], 'text-max-angle': 40 }, paint: { 'text-halo-width': 1.8 } },
          { id: 'lotn', type: 'symbol', source: 'lotn', minzoom: 16, layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 12 }, paint: { 'text-halo-width': 1.2 } },
          { id: 'lm', type: 'symbol', source: 'lm', minzoom: 11, layout: { 'icon-image': ['concat', 'lm-', ['get', 'icon']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 16, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-field': ['step', ['zoom'], '', 14, ['get', 'name']], 'text-font': FONT, 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-halo-width': 1.8 } },
          { id: 'maybe', type: 'circle', source: 'maybe', paint: { 'circle-radius': 13, 'circle-color': '#f08a00', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } },
          { id: 'maybe-q', type: 'symbol', source: 'maybe', layout: { 'text-field': '?', 'text-font': FONT, 'text-size': 17, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } }
        ]
      }
    });
    map.touchPitch.disable();
    map.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 90 }), 'top-left');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
    ready = new Promise(ok => map.once('load', () => { map.addImage('arrow', arrow(), { sdf: true, pixelRatio: 2 }); map.addImage('head', head(), { pixelRatio: 2 }); for (const k in ICONS) map.addImage('lm-' + k, badge(k), { pixelRatio: 3 }); paint(); ok(); }));
    return ready;
  }
  // Landmark pictures: original line drawings on a coloured disc
  const ICONS = {
    place: ['Place', '#5a6b7b', 'M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z'], home: ['Home', '#0b66d0', 'M4 12l8-7 8 7M6.5 10.5V19h11v-8.5M10.5 19v-5h3v5'],
    barn: ['Barn', '#a63a2b', 'M4 19v-8l3-4 5-2.5L17 7l3 4v8zM9 19v-6h6v6M9 13l6 6M15 13l-6 6'], gate: ['Gate', '#7a5a35', 'M5 5v14M19 5v14M5 8h14M5 12h14M5 16h14M5 16L19 8'],
    water: ['Water', '#0a7f9e', 'M12 4c3.5 4.5 5.5 7 5.5 10a5.5 5.5 0 01-11 0c0-3 2-5.5 5.5-10z'], bridge: ['Bridge', '#6a5b95', 'M3 10h18M3 18v-3c0-3 2-5 4.500-5M21 18v-3c0-3-2-5-4.500-5M8 18c0-5 8-5 8 0M3 7h18'],
    tree: ['Trees', '#2c7a45', 'M12 4l5.500 7h-3l4 5.500h-13L9.500 11h-3zM12 16.500V20'], fire: ['Campfire', '#c4560a', 'M12 4c1 3.500 4.500 5 4.500 8.500a4.500 4.500 0 01-9 0C7.500 10 10.500 8 12 4zM5 20l14-3M5 17l14 3'],
    view: ['View', '#3f6e8c', 'M3 18l6-10 4 6 2.500-3.500L21 18z'], hazard: ['Hazard', '#c02a20', 'M12 5L3.500 19h17zM12 10v4.500M12 16.800v.1'],
    bench: ['Rest spot', '#8a6d1f', 'M4 9h16M4 13h16M6.500 13v6M17.500 13v6M6 9V6M18 9V6'], charge: ['Charging', '#1c8a5a', 'M13 4l-7 9h5l-1 7 7-9h-5z']
  };
  function badge(k) {
    const c = document.createElement('canvas'); c.width = c.height = 102; const x = c.getContext('2d'); x.scale(3, 3);
    x.beginPath(); x.arc(17, 17, 14.5, 0, 7); x.fillStyle = ICONS[k][1]; x.fill(); x.lineWidth = 2.2; x.strokeStyle = '#fff'; x.stroke();
    x.translate(17 - 9.6, 17 - 9.6); x.scale(0.8, 0.8); x.lineWidth = 2.1; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(ICONS[k][2]));
    return x.getImageData(0, 0, 102, 102);
  }
  function arrow() {
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
    x.lineWidth = 9; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#000';
    x.beginPath(); x.moveTo(16, 10); x.lineTo(32, 24); x.lineTo(16, 38); x.stroke();
    return x.getImageData(0, 0, 48, 48);
  }
  function head() { // the point of the white turn arrow
    const c = document.createElement('canvas'); c.width = c.height = 80; const x = c.getContext('2d'); x.lineJoin = 'round'; x.lineWidth = 7; x.strokeStyle = '#0a3a7a'; x.fillStyle = '#fff';
    x.beginPath(); x.moveTo(40, 8); x.lineTo(70, 56); x.lineTo(10, 56); x.closePath(); x.stroke(); x.fill(); return x.getImageData(0, 0, 80, 80);
  }
  function paint() {
    const c = sat ? COL.sat : dark ? COL.dark : COL.light, P = (l, k, v) => map.setPaintProperty(l, k, v);
    map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none');
    P('land', 'background-color', c.land);
    P('trail', 'line-color', c.trail);
    P('trail-edge', 'line-color', ['case', ['get', 'island'], '#f08a00', c.edge]);
    P('trail-closed', 'line-color', c.closed);
    P('arrows', 'icon-color', c.arrow);
    P('names', 'text-color', c.text); P('names', 'text-halo-color', c.halo); P('lm', 'text-color', c.text); P('lots', 'fill-color', sat ? '#e8dcb0' : dark ? '#3f5145' : '#d3dcc0'); P('lots', 'fill-opacity', sat ? 0.3 : 0.75); P('lot-edge', 'line-color', sat ? '#fff' : dark ? '#6d8373' : '#a3b08c'); P('lotn', 'text-color', c.text); P('lotn', 'text-halo-color', c.halo); P('lm', 'text-halo-color', c.halo);
  }
  const set = (id, features) => { last[id] = features; map.getSource(id).setData({ type: 'FeatureCollection', features }); };

  TM.map = {
    init, get gl() { return map; }, last, ICONS,
    theme(isDark, isSat) { dark = isDark; sat = isSat; if (map && map.getLayer('land') && map.hasImage('arrow')) paint(); },
    draw(m, lay, islands, sugg) {
      set('trails', m.trails.filter(t => lay.full[t.id]).map(t => line(lay.full[t.id], { id: t.id, name: t.name, open: !!t.open, dir: t.dir, island: islands.includes(t.id) })));
      set('joints', m.junctions.map(j => point(j.pos, { id: j.id })));
      set('maybe', sugg.map(s => point(s.pos, { id: s.id })));
      this.places(m.landmarks); this.lots(m.lots);
    },
    places(l, hide) { set('lm', l.filter(x => x.id !== hide).map(x => point(x.pos, { id: x.id, name: x.name, icon: ICONS[x.icon] ? x.icon : 'place' }))); },
    lots(l) {
      l = TM.store.settings.lots ? l : [];
      set('lots', l.map(x => ({ type: 'Feature', properties: { id: x.id }, geometry: { type: 'Polygon', coordinates: [x.rect.concat([x.rect[0]])] } })));
      set('lotn', l.map(x => point(x.pos, { id: x.id, n: x.name || String(x.num) })));
    },
    routes(list, sel, dots) { set('routes', (list || []).map((r, i) => line(r.line, { id: 'r' + i, on: i === sel })).filter(f => f.geometry.coordinates.length > 1)); set('dots', (dots || []).map(l => line(l))); },
    // Navigation: the bend coming up, my arrow, and the tilted view that follows it
    turn(l) {
      if (!l || l.length < 2) { if (last.turn && last.turn.length) { set('turn', []); set('turnhead', []); } return; }
      const f = G.frame(l[0]), q = l.map(f.to), b = q[q.length - 1], a = G.at(q, G.cum(q), Math.max(0, G.lengthOf(q) - 5));
      set('turn', [line(l)]); set('turnhead', [point(l[l.length - 1], { rot: 90 - Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI })]);
    },
    puck(pos, deg) {
      if (!pos) { if (puck) puck.remove(); puck = null; return; }
      if (!puck) { const e = document.createElement('div'); e.className = 'puck'; e.setAttribute('aria-label', 'My location'); e.innerHTML = '<svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="28" fill="#fff"/><circle cx="30" cy="30" r="24.5" fill="#1677e8"/><path d="M30 12l13 32-13-7-13 7z" fill="#fff"/></svg>'; puck = new maplibregl.Marker({ element: e, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(pos).addTo(map); }
      puck.setLngLat(pos); puck.setRotation(deg);
    },
    navPad() { const p = this.pad(), top = document.getElementById('top').getBoundingClientRect().bottom, bot = innerHeight - document.getElementById('sheet').getBoundingClientRect().top, room = innerHeight - top - bot; return { top: Math.round(top + room * 0.42), bottom: Math.round(Math.min(bot, innerHeight * 0.5)), left: innerWidth >= 700 ? 400 : 0, right: 0 }; },
    drive(center, bearing, zoom, padding) { map.jumpTo({ center, bearing, zoom, pitch: 50, padding }); },
    flat() { map.jumpTo({ center: map.unproject([innerWidth / 2, innerHeight / 2]), bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); },
    pin(pos) {
      const e = document.createElement('div'); e.className = 'pin'; e.setAttribute('aria-label', 'Dropped pin');
      e.innerHTML = '<svg viewBox="0 0 44 56"><ellipse cx="22" cy="52" rx="7" ry="2.500" fill="rgba(0,0,0,.3)"/><path d="M22 51C20 40 6 34 6 20a16 16 0 0132 0c0 14-14 20-16 31z" fill="#d92f25" stroke="#fff" stroke-width="2.500"/><circle cx="22" cy="20" r="6" fill="#fff"/></svg>';
      return new maplibregl.Marker({ element: e, anchor: 'bottom', offset: [0, 4] }).setLngLat(pos).addTo(map);
    },
    // Slide the map only if the spot is hidden behind a panel
    reveal(pos) {
      const p = this.pad(), q = map.project(pos);
      if (q.x < 25 || q.x > innerWidth - 25 || q.y < p.top || q.y > innerHeight - p.bottom - 10) this.go(pos, map.getZoom(), 350);
    },
    pick(lines) { set('pick', (lines || []).map(l => line(l))); },
    live(l) { set('live', l && l.length > 1 ? [line(l)] : []); },
    cut(lines) { set('cut', (lines || []).filter(l => l.length > 1).map(l => line(l))); },
    draft(l) { set('draft', l && l.length > 1 ? [line(l)] : []); },
    stroke(l) { set('stroke', l && l.length > 1 ? [line(l)] : []); },
    me(p, moving) {
      if (!p) { if (meMarker) meMarker.remove(); meMarker = null; set('acc', []); return; }
      if (!meMarker) {
        const e = document.createElement('div'); e.className = 'me'; e.innerHTML = '<i></i>'; e.setAttribute('aria-label', 'My location');
        meMarker = new maplibregl.Marker({ element: e, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([p.lng, p.lat]).addTo(map);
      }
      meMarker.setLngLat([p.lng, p.lat]);
      const go = p.hdg != null && moving; meMarker.getElement().classList.toggle('go', !!go);
      if (go) meMarker.setRotation(p.hdg);
      if (p.acc > 4) {
        const f = G.frame([p.lng, p.lat]), r = [];
        for (let i = 0; i <= 40; i++) r.push(f.from([p.acc * Math.cos(i * Math.PI / 20), p.acc * Math.sin(i * Math.PI / 20)]));
        set('acc', [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [r] } }]);
      } else set('acc', []);
    },
    marker(pos, cls, text, onMove, onEnd) {
      const e = document.createElement('div'); e.className = 'mk ' + cls; e.innerHTML = '<b></b>'; e.firstChild.textContent = text || '';
      const m = new maplibregl.Marker({ element: e, draggable: !!onMove }).setLngLat(pos).addTo(map);
      if (onMove) { const g = () => { const l = m.getLngLat(); return [l.lng, l.lat]; }; m.on('drag', () => onMove(g())); m.on('dragend', () => (onEnd || onMove)(g())); }
      return m;
    },
    // Nearest thing under a finger
    hit(pt, layers, r) {
      const f = map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers });
      let best = null, bd = Infinity;
      for (const x of f) {
        const g = x.geometry, segs = g.type === 'Point' ? [[g.coordinates, g.coordinates]] : (g.type === 'LineString' ? [g.coordinates] : g.coordinates).flatMap(l => l.slice(1).map((q, i) => [l[i], q]));
        for (const [a, b] of segs) { const A = map.project(a), B = map.project(b), d = G.segProject([pt.x, pt.y], [A.x, A.y], [B.x, B.y]).d; if (d < bd && (g.type !== 'Point' || d <= r)) { bd = d; best = x.properties.id; } }
      }
      return best;
    },
    // Keep things clear of the sheet and the top bar
    pad() {
      const s = document.getElementById('sheet').getBoundingClientRect(), t = document.getElementById('top').getBoundingClientRect(), H = innerHeight;
      const top = Math.min(H * 0.3, Math.max(60, t.bottom + 20)), tall = parseFloat(document.getElementById('sheet').style.height) || H - s.top; // where the panel will be once it stops sliding
      return { top, bottom: Math.min(H - top - 110, tall + 20), left: 35, right: 75 };
    },
    fit(lines, maxZoom, quick) {
      const b = G.bounds(lines); if (!b) return;
      map.fitBounds(b, { padding: this.pad(), maxZoom: maxZoom || 18.5, duration: quick ? 0 : 500, bearing: map.getBearing() });
    },
    go(pos, zoom, ms) { const p = this.pad(); map.easeTo({ center: pos, zoom: zoom || Math.max(map.getZoom(), 17), offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], duration: ms == null ? 500 : ms }); },
    perPx() { const c = map.getCenter(); const a = map.project(c), b = map.unproject([a.x + 100, a.y]); return G.distLL([c.lng, c.lat], [b.lng, b.lat]) / 100; }
  };
})();
