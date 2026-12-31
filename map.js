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
  let map, ready, meMarker, dark = false, sat = false, last = {};

  function wide(k) { return ['interpolate', ['exponential', 1.6], ['zoom'], 12, 1.6 * k, 15, 4 * k, 18, 11 * k, 21, 26 * k]; }

  function init(el) {
    const src = { satellite: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Vantor, Earthstar Geographics' } };
    for (const s of ['trails', 'joints', 'maybe', 'pick', 'live', 'cut', 'draft', 'stroke', 'acc']) src[s] = { type: 'geojson', data: EMPTY, tolerance: 0.1, maxzoom: 20 };
    const cap = { 'line-cap': 'round', 'line-join': 'round' }, open = ['==', ['get', 'open'], true];
    map = new maplibregl.Map({
      container: el, center: [0, 0], zoom: 2, maxZoom: 21, minZoom: 2, maxPitch: 60, attributionControl: false, fadeDuration: 100, pitchWithRotate: false,
      style: {
        version: 8, sources: src, layers: [
          { id: 'land', type: 'background', paint: {} },
          { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' } },
          { id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': BLUE, 'fill-opacity': 0.12 } },
          { id: 'pick-glow', type: 'line', source: 'pick', layout: cap, paint: { 'line-color': BLUE, 'line-opacity': 0.28, 'line-width': wide(2.6) } },
          { id: 'trail-edge', type: 'line', source: 'trails', layout: cap, paint: { 'line-width': wide(1.5) } },
          { id: 'trail', type: 'line', source: 'trails', filter: open, layout: cap, paint: { 'line-width': wide(1) } },
          { id: 'trail-closed', type: 'line', source: 'trails', filter: ['!', open], layout: { 'line-join': 'round' }, paint: { 'line-width': wide(0.8), 'line-dasharray': [1.6, 1.2] } },
          { id: 'pick', type: 'line', source: 'pick', layout: cap, paint: { 'line-color': BLUE, 'line-width': wide(1) } },
          { id: 'cut', type: 'line', source: 'cut', layout: cap, paint: { 'line-color': '#d93a2b', 'line-width': wide(1) } },
          { id: 'draft', type: 'line', source: 'draft', layout: cap, paint: { 'line-color': '#1c9c4b', 'line-width': wide(0.8) } },
          { id: 'live', type: 'line', source: 'live', layout: cap, paint: { 'line-color': '#e5352b', 'line-width': wide(0.8) } },
          { id: 'stroke', type: 'line', source: 'stroke', layout: cap, paint: { 'line-color': '#1c9c4b', 'line-width': 6, 'line-opacity': 0.7 } },
          { id: 'arrows', type: 'symbol', source: 'trails', filter: ['!=', ['get', 'dir'], 'both'], minzoom: 14, layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'icon-image': 'arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 18, 0.8], 'icon-rotate': ['case', ['==', ['get', 'dir'], 'reverse'], 180, 0], 'icon-allow-overlap': true, 'icon-keep-upright': false, 'icon-rotation-alignment': 'map' }, paint: {} },
          { id: 'joints', type: 'circle', source: 'joints', minzoom: 14.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14.5, 2.5, 18, 6.5], 'circle-color': '#ffffff', 'circle-stroke-color': '#5b6a78', 'circle-stroke-width': 2.5 } },
          { id: 'names', type: 'symbol', source: 'trails', minzoom: 13.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 14, 'text-offset': [0, 1.1], 'text-max-angle': 40 }, paint: { 'text-halo-width': 1.8 } },
          { id: 'maybe', type: 'circle', source: 'maybe', paint: { 'circle-radius': 13, 'circle-color': '#f08a00', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } },
          { id: 'maybe-q', type: 'symbol', source: 'maybe', layout: { 'text-field': '?', 'text-font': FONT, 'text-size': 17, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } }
        ]
      }
    });
    map.touchPitch.disable();
    map.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 90 }), 'top-left');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
    ready = new Promise(ok => map.once('load', () => { map.addImage('arrow', arrow(), { sdf: true, pixelRatio: 2 }); paint(); ok(); }));
    return ready;
  }
  function arrow() {
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
    x.lineWidth = 9; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#000';
    x.beginPath(); x.moveTo(16, 10); x.lineTo(32, 24); x.lineTo(16, 38); x.stroke();
    return x.getImageData(0, 0, 48, 48);
  }
  function paint() {
    const c = sat ? COL.sat : dark ? COL.dark : COL.light, P = (l, k, v) => map.setPaintProperty(l, k, v);
    map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none');
    P('land', 'background-color', c.land);
    P('trail', 'line-color', c.trail);
    P('trail-edge', 'line-color', ['case', ['get', 'island'], '#f08a00', c.edge]);
    P('trail-closed', 'line-color', c.closed);
    P('arrows', 'icon-color', c.arrow);
    P('names', 'text-color', c.text); P('names', 'text-halo-color', c.halo);
  }
  const set = (id, features) => { last[id] = features; map.getSource(id).setData({ type: 'FeatureCollection', features }); };

  TM.map = {
    init, get gl() { return map; }, last,
    theme(isDark, isSat) { dark = isDark; sat = isSat; if (map && map.getLayer('land') && map.hasImage('arrow')) paint(); },
    draw(m, lay, islands, sugg) {
      set('trails', m.trails.filter(t => lay.full[t.id]).map(t => line(lay.full[t.id], { id: t.id, name: t.name, open: !!t.open, dir: t.dir, island: islands.includes(t.id) })));
      set('joints', m.junctions.map(j => point(j.pos, { id: j.id })));
      set('maybe', sugg.map(s => point(s.pos, { id: s.id })));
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
        for (const [a, b] of segs) { const A = map.project(a), B = map.project(b), d = G.segProject([pt.x, pt.y], [A.x, A.y], [B.x, B.y]).d; if (d < bd) { bd = d; best = x.properties.id; } }
      }
      return best;
    },
    // Keep things clear of the sheet and the top bar
    pad() {
      const s = document.getElementById('sheet').getBoundingClientRect(), t = document.getElementById('top').getBoundingClientRect(), H = innerHeight;
      return { top: Math.min(H * 0.3, Math.max(60, t.bottom + 20)), bottom: Math.min(H * 0.58, H - s.top + 25), left: 35, right: 75 };
    },
    fit(lines, maxZoom, quick) {
      const b = G.bounds(lines); if (!b) return;
      map.fitBounds(b, { padding: this.pad(), maxZoom: maxZoom || 18.5, duration: quick ? 0 : 500, bearing: map.getBearing() });
    },
    go(pos, zoom, ms) { const p = this.pad(); map.easeTo({ center: pos, zoom: zoom || Math.max(map.getZoom(), 17), offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], duration: ms == null ? 500 : ms }); },
    perPx() { const c = map.getCenter(); const a = map.project(c), b = map.unproject([a.x + 100, a.y]); return G.distLL([c.lng, c.lat], [b.lng, b.lat]) / 100; }
  };
})();
