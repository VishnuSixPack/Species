/* SmarTuna · Track editor
   A track for one raw-material event (catch, transshipment, transport, unloading):
   draw it on the map, import a VMS / AIS export (GPX, KML, GeoJSON, CSV) or fetch the
   vessel's activity from Global Fishing Watch (through the gfw-track edge function).

   Stored on raw_material_catches.track as
     { v:1, source:'draw'|'gpx'|'kml'|'geojson'|'csv'|'gfw', label, points:[[lat,lng,time?,kind?,label?],…],
       vessel?:{name,flag,mmsi,imo}, fetched_at?, attribution? }

   TrackEditor.open({ title, track, readOnly, db, hints:{ query, from, to, center:[lat,lng] } })  → Promise<track|null|undefined>
     resolves with the new track, null when cleared, undefined when cancelled.
   TrackEditor.points(track) · TrackEditor.summary(track) · TrackEditor.parse(fileName, text) */
(function(){
  'use strict';
  const MAX_PTS = 2000;
  const KIND = {
    fishing:   { c:'#14a3a3', l:'Apparent fishing' },
    encounter: { c:'#e0902b', l:'Encounter' },
    port:      { c:'#2f6fed', l:'Port visit' },
    loitering: { c:'#8a63d2', l:'Loitering' },
    gap:       { c:'#8a93a3', l:'AIS off' }
  };
  const SRC = { draw:'Drawn by hand', gpx:'GPX file', kml:'KML file', geojson:'GeoJSON file', csv:'CSV file', gfw:'Global Fishing Watch' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const r5 = n => Math.round(n * 1e5) / 1e5;
  const okLL = (a, b) => isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0);

  /* ---------- the stored shape ---------- */
  function points(track){
    if(!track) return [];
    if(typeof track === 'string'){ try{ track = JSON.parse(track); }catch(e){ return []; } }
    const raw = Array.isArray(track) ? track : (track.points || []);
    return raw.map(p => Array.isArray(p) ? { lat:+p[0], lng:+p[1], t:p[2] || null, k:p[3] || null, l:p[4] || null }
                                         : { lat:+(p.lat ?? p.latitude), lng:+(p.lng ?? p.lon ?? p.longitude), t:p.t || p.time || null, k:p.k || p.kind || null, l:p.l || p.label || null })
              .filter(p => okLL(p.lat, p.lng));
  }
  function pack(pts, extra){
    return Object.assign({ v:1, points: pts.map(p => { const a = [r5(p.lat), r5(p.lng), p.t || null, p.k || null, p.l || null];
      while(a.length > 2 && a[a.length - 1] == null) a.pop(); return a; }) }, extra || {});
  }
  function km(pts){
    let d = 0; for(let i = 1; i < pts.length; i++){ const a = pts[i - 1], b = pts[i], R = 6371, rad = Math.PI / 180;
      const x = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
      d += 2 * R * Math.asin(Math.min(1, Math.sqrt(x))); }
    return d;
  }
  function dShort(t){ if(!t) return ''; const d = new Date(t); return isNaN(d) ? String(t).slice(0, 10) : d.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' }); }
  function summary(track){
    const pts = points(track); if(!pts.length) return '';
    const t = (typeof track === 'string' ? (()=>{ try{ return JSON.parse(track); }catch(e){ return {}; } })() : track) || {};
    const ts = pts.map(p => p.t).filter(Boolean).sort();
    return [pts.length + ' point' + (pts.length === 1 ? '' : 's'), Math.round(km(pts)).toLocaleString('en-GB') + ' km',
            SRC[t.source] || t.source || '', ts.length ? dShort(ts[0]) + (ts.length > 1 && ts[0].slice(0, 10) !== ts[ts.length - 1].slice(0, 10) ? ' – ' + dShort(ts[ts.length - 1]) : '') : '']
           .filter(Boolean).join(' · ');
  }

  /* Douglas–Peucker down to MAX_PTS; points that carry a kind (encounter, port visit…) are always kept */
  function simplify(pts, max){
    max = max || MAX_PTS; if(pts.length <= max) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    pts.forEach((p, i) => { if(p.k && p.k !== 'fishing') keep[i] = 1; });
    const dist = (p, a, b) => { const dx = b.lng - a.lng, dy = b.lat - a.lat, L2 = dx * dx + dy * dy;
      if(!L2) return Math.hypot(p.lng - a.lng, p.lat - a.lat);
      const u = Math.max(0, Math.min(1, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / L2));
      return Math.hypot(p.lng - (a.lng + u * dx), p.lat - (a.lat + u * dy)); };
    let eps = 0.0005;
    for(let round = 0; round < 30; round++){
      const k = keep.slice(), stack = [[0, pts.length - 1]];
      while(stack.length){ const [s, e] = stack.pop(); let m = -1, md = 0;
        for(let i = s + 1; i < e; i++){ const d = dist(pts[i], pts[s], pts[e]); if(d > md){ md = d; m = i; } }
        if(m > 0 && md > eps){ k[m] = 1; stack.push([s, m], [m, e]); } }
      const n = k.reduce((a, b) => a + b, 0);
      if(n <= max) return pts.filter((p, i) => k[i]);
      eps *= 1.8;
    }
    const step = Math.ceil(pts.length / max); return pts.filter((p, i) => keep[i] || i % step === 0);
  }

  /* ---------- file import ---------- */
  function num(s){
    if(s == null) return NaN; s = String(s).trim(); if(!s) return NaN;
    const dms = /^(-?\d+(?:\.\d+)?)[°\s]+(\d+(?:\.\d+)?)?['′\s]*(\d+(?:\.\d+)?)?["″\s]*([NSEW])?$/i.exec(s);
    if(dms && (dms[2] || dms[4])){ let v = +dms[1] + (+dms[2] || 0) / 60 + (+dms[3] || 0) / 3600; if(/[SW]/i.test(dms[4] || '')) v = -Math.abs(v); return v; }
    const m = /^(-?\d+(?:[.,]\d+)?)\s*([NSEW])?$/i.exec(s); if(!m) return NaN;
    let v = +m[1].replace(',', '.'); if(/[SW]/i.test(m[2] || '')) v = -Math.abs(v); return v;
  }
  function isoT(s){ if(!s) return null; const d = new Date(String(s).trim().replace(' ', 'T')); return isNaN(d) ? null : d.toISOString(); }
  function parseXml(text){ return new DOMParser().parseFromString(text, 'application/xml'); }
  function parseGPX(text){
    const x = parseXml(text), out = [];
    let nodes = [...x.getElementsByTagName('trkpt')]; if(!nodes.length) nodes = [...x.getElementsByTagName('rtept')]; if(!nodes.length) nodes = [...x.getElementsByTagName('wpt')];
    nodes.forEach(n => { const t = n.getElementsByTagName('time')[0], nm = n.getElementsByTagName('name')[0];
      out.push({ lat:+n.getAttribute('lat'), lng:+n.getAttribute('lon'), t:isoT(t && t.textContent), l: nm ? nm.textContent.trim() : null }); });
    return out;
  }
  function parseKML(text){
    const x = parseXml(text), out = [];
    const whens = [...x.getElementsByTagNameNS('*', 'when')], gx = [...x.getElementsByTagNameNS('*', 'coord')];
    if(gx.length){ gx.forEach((c, i) => { const [lng, lat] = c.textContent.trim().split(/\s+/).map(Number); out.push({ lat, lng, t:isoT(whens[i] && whens[i].textContent) }); }); return out; }
    [...x.getElementsByTagName('Placemark')].forEach(pm => {
      const ts = pm.getElementsByTagName('when')[0] || pm.getElementsByTagName('begin')[0], nm = pm.getElementsByTagName('name')[0];
      [...pm.getElementsByTagName('coordinates')].forEach(co => co.textContent.trim().split(/\s+/).forEach(tok => {
        const [lng, lat] = tok.split(',').map(Number); out.push({ lat, lng, t:isoT(ts && ts.textContent), l: nm ? nm.textContent.trim() : null }); }));
    });
    return out;
  }
  function parseGeoJSON(text){
    const g = JSON.parse(text), out = [];
    const feats = g.type === 'FeatureCollection' ? g.features : g.type === 'Feature' ? [g] : [{ geometry:g, properties:{} }];
    feats.forEach(f => {
      const gm = f.geometry || {}, pr = f.properties || {}, times = pr.coordTimes || pr.times || null;
      const t1 = pr.time || pr.timestamp || pr.datetime || pr.date || null;
      const push = (c, i) => out.push({ lat:+c[1], lng:+c[0], t:isoT((times && times[i]) || t1), l: pr.name || null });
      if(gm.type === 'Point') push(gm.coordinates, 0);
      else if(gm.type === 'LineString' || gm.type === 'MultiPoint') gm.coordinates.forEach(push);
      else if(gm.type === 'MultiLineString') gm.coordinates.forEach((ln, j) => ln.forEach((c, i) => out.push({ lat:+c[1], lng:+c[0], t:isoT(times && times[j] && times[j][i]) })));
    });
    return out;
  }
  function splitCSV(line, sep){
    const out = []; let cur = '', q = false;
    for(let i = 0; i < line.length; i++){ const ch = line[i];
      if(ch === '"'){ if(q && line[i + 1] === '"'){ cur += '"'; i++; } else q = !q; }
      else if(ch === sep && !q){ out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out.map(s => s.trim());
  }
  function parseCSV(text){
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    if(lines.length < 2) return [];
    const sep = [',', ';', '\t', '|'].map(s => [s, lines[0].split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
    const head = splitCSV(lines[0], sep).map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
    const find = names => head.findIndex(h => names.includes(h));
    const iLat = find(['lat', 'latitude', 'latdd', 'y', 'latdeg', 'latitudedd']);
    const iLng = find(['lon', 'lng', 'long', 'longitude', 'londd', 'x', 'londeg', 'longitudedd']);
    let iT = find(['time', 'timestamp', 'datetime', 'datetimeutc', 'timeutc', 'basedatetime', 'positiontime', 'date', 'utc', 'gpstime']);
    const iDate = find(['date']), iClock = find(['time', 'timeutc', 'hour']);
    const iName = find(['name', 'event', 'label', 'comment', 'remarks', 'activity']);
    if(iLat < 0 || iLng < 0) throw new Error('No latitude / longitude columns found. Name them "lat" and "lon" (or latitude / longitude).');
    return lines.slice(1).map(l => { const c = splitCSV(l, sep);
      const t = (iDate >= 0 && iClock >= 0 && iDate !== iClock) ? isoT(c[iDate] + 'T' + c[iClock]) : isoT(iT >= 0 ? c[iT] : null);
      return { lat:num(c[iLat]), lng:num(c[iLng]), t, l: iName >= 0 ? c[iName] || null : null }; });
  }
  function parse(name, text){
    const ext = (String(name).split('.').pop() || '').toLowerCase(), head = text.trim().slice(0, 400);
    let source, pts;
    if(ext === 'gpx' || /<gpx[\s>]/i.test(head)){ source = 'gpx'; pts = parseGPX(text); }
    else if(ext === 'kml' || /<kml[\s>]/i.test(head)){ source = 'kml'; pts = parseKML(text); }
    else if(ext === 'geojson' || ext === 'json' || /^[\[{]/.test(head)){ source = 'geojson'; pts = parseGeoJSON(text); }
    else { source = 'csv'; pts = parseCSV(text); }
    pts = pts.filter(p => okLL(p.lat, p.lng));
    if(pts.some(p => p.t)) pts.sort((a, b) => (a.t || '').localeCompare(b.t || ''));
    if(!pts.length) throw new Error('No positions found in this file.');
    return { source, points:pts };
  }

  /* ---------- Leaflet on demand ---------- */
  let leafletP = null;
  function leaflet(){
    if(window.L && window.L.map) return Promise.resolve(window.L);
    if(leafletP) return leafletP;
    leafletP = new Promise((res, rej) => {
      if(!document.querySelector('link[href*="leaflet"]')){ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l); }
      const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      s.onload = () => res(window.L); s.onerror = () => { leafletP = null; rej(new Error('The map library could not be loaded.')); };
      document.head.appendChild(s);
    });
    return leafletP;
  }

  /* ---------- styles ---------- */
  function css(){
    if(document.getElementById('te-css')) return;
    const st = document.createElement('style'); st.id = 'te-css';
    st.textContent = `
.te-back{position:fixed;inset:0;background:rgba(17,20,26,.42);z-index:4000;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Poppins,system-ui,sans-serif;font-weight:300}
.te-box{background:#fff;border-radius:20px;width:min(1080px,100%);max-height:calc(100vh - 48px);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(17,20,26,.28);color:#1d2230}
.te-hd{display:flex;align-items:center;gap:14px;padding:16px 20px;border-bottom:1px solid #eceef2}
.te-hd h3{margin:0;font-size:16px;font-weight:400;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.te-k{font-family:Consolas,ui-monospace,monospace;font-size:11px;color:#7a8291;letter-spacing:.02em}
.te-x{width:34px;height:34px;border-radius:50%;border:1px solid #e3e6eb;background:#fff;cursor:pointer;display:grid;place-items:center;color:#5b6372}
.te-x:hover{border-color:#2f6fed;color:#2f6fed}
.te-bd{display:grid;grid-template-columns:1fr 320px;min-height:0;flex:1}
.te-map{min-height:460px;height:100%;background:#e6ebf1}
.te-side{border-left:1px solid #eceef2;display:flex;flex-direction:column;min-height:0}
.te-pills{position:relative;display:grid;grid-template-columns:repeat(3,1fr);margin:14px 14px 4px;padding:4px;border-radius:999px;background:#f2f4f7}
.te-pills button{position:relative;z-index:1;border:0;background:none;font:inherit;font-size:12.5px;font-weight:400;padding:8px 0;border-radius:999px;color:#5b6372;cursor:pointer}
.te-pills button.on{color:#fff}
.te-pill-bg{position:absolute;top:4px;bottom:4px;left:4px;border-radius:999px;background:#2f6fed;box-shadow:0 6px 16px rgba(47,111,237,.25);transition:transform .25s ease,width .25s ease}
.te-pane{padding:12px 16px;overflow:auto;flex:1;font-size:12.5px;line-height:1.55;color:#4a5160}
.te-pane p{margin:0 0 10px}
.te-row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.te-btn{border:1px solid #e3e6eb;background:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:12.5px;font-weight:400;color:#1d2230;cursor:pointer;display:inline-flex;align-items:center;gap:7px}
.te-btn:hover{border-color:#2f6fed;color:#2f6fed}
.te-btn.primary{background:#2f6fed;border-color:#2f6fed;color:#fff;box-shadow:0 6px 16px rgba(47,111,237,.25)}
.te-btn.primary:hover{color:#fff;background:#2560d6}
.te-btn:disabled{opacity:.5;cursor:default}
.te-btn svg{width:15px;height:15px}
.te-fld{display:flex;flex-direction:column;gap:5px;margin:0 0 10px}
.te-fld input{width:100%;box-sizing:border-box;height:38px;border:1px solid #e3e6eb;border-radius:12px;padding:0 12px;font:inherit;font-size:13px;color:#1d2230;background:#fff;outline:none;min-width:0}
.te-fld input:focus{border-color:#2f6fed;box-shadow:0 0 0 3px rgba(47,111,237,.12)}
.te-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
.te-two input[type=date]{padding:0 8px;font-size:12.5px}
.te-drop{border:1px dashed #cfd5de;border-radius:14px;padding:18px 12px;text-align:center;cursor:pointer;color:#5b6372}
.te-drop.over,.te-drop:hover{border-color:#2f6fed;color:#2f6fed;background:#f5f8ff}
.te-chk{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px}
.te-chk label{display:inline-flex;align-items:center;gap:6px;border:1px solid #e3e6eb;border-radius:999px;padding:5px 10px;font-size:12px;cursor:pointer}
.te-chk input{accent-color:#2f6fed;margin:0}
.te-seg{position:relative;display:inline-grid;grid-template-columns:1fr 1fr;padding:3px;border-radius:999px;background:#f2f4f7;margin:2px 0 10px;width:100%;box-sizing:border-box}
.te-seg button{position:relative;z-index:1;border:0;background:none;font:inherit;font-size:12px;font-weight:400;padding:6px 0;border-radius:999px;color:#5b6372;cursor:pointer}
.te-seg button.on{color:#1d2230}
.te-seg-bg{position:absolute;top:3px;bottom:3px;left:3px;border-radius:999px;background:#fff;box-shadow:0 2px 8px rgba(17,20,26,.12);transition:transform .25s ease,width .25s ease}
.te-drawing .leaflet-grab,.te-drawing .leaflet-interactive{cursor:crosshair}
.te-drawing .leaflet-marker-icon{cursor:move}
.te-dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.te-note{font-size:11.5px;color:#7a8291;margin-top:8px}
.te-msg{border-radius:12px;padding:10px 12px;font-size:12px;margin:8px 0}
.te-msg.ok{background:#eef7f1;color:#256c43}.te-msg.bad{background:#fdeeee;color:#a12f2f}.te-msg.info{background:#f2f6fe;color:#2b4f99}
.te-cands{display:flex;flex-direction:column;gap:6px;margin:6px 0}
.te-cand{border:1px solid #e3e6eb;border-radius:12px;padding:8px 10px;cursor:pointer;background:#fff;text-align:left;font:inherit;font-size:12px;color:#1d2230}
.te-cand:hover,.te-cand.on{border-color:#2f6fed;background:#f5f8ff}
.te-ft{display:flex;align-items:center;gap:10px;padding:12px 20px;border-top:1px solid #eceef2}
.te-sum{flex:1;font-family:Consolas,ui-monospace,monospace;font-size:11.5px;color:#5b6372;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.te-legend{display:flex;flex-wrap:wrap;gap:10px;font-size:11.5px;color:#5b6372;margin-top:6px}
.te-legend span{display:inline-flex;align-items:center;gap:5px}
.te-vx{width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid #2f6fed;box-sizing:border-box;margin:-6px 0 0 -6px}
.te-vx.end{background:#2f6fed}
.te-map .leaflet-container{font-family:Poppins,system-ui,sans-serif}
@media (max-width:820px){.te-bd{grid-template-columns:1fr}.te-map{min-height:300px}.te-side{border-left:0;border-top:1px solid #eceef2}}`;
    document.head.appendChild(st);
  }
  const IC = {
    undo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    rev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4-4 4"/><path d="M3 7h18"/><path d="M7 21l-4-4 4-4"/><path d="M21 17H3"/></svg>',
    clear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
    file:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="width:22px;height:22px"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M12 18v-6"/><path d="M9 15l3-3 3 3"/></svg>',
    sat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4"/><path d="M19 5a10 10 0 0 1 0 14"/><path d="M5 19A10 10 0 0 1 5 5"/></svg>',
    fit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>',
    x:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  /* ---------- the modal ---------- */
  function open(opts){
    opts = opts || {};
    css();
    return new Promise(resolve => {
      const ro = !!opts.readOnly, hints = opts.hints || {};
      const first = typeof opts.track === 'string' ? (()=>{ try{ return JSON.parse(opts.track); }catch(e){ return null; } })() : opts.track;
      let pts = points(first), meta = first && first.points ? { source:first.source, label:first.label, vessel:first.vessel, fetched_at:first.fetched_at, attribution:first.attribution } : {};
      const hist = [];
      const back = document.createElement('div'); back.className = 'te-back';
      back.innerHTML = `<div class="te-box" role="dialog" aria-modal="true" aria-label="Track">
        <div class="te-hd"><div style="flex:1;min-width:0"><div class="te-k">${ro ? 'Track' : 'Event track'}</div><h3>${esc(opts.title || 'Track')}</h3></div>
          <button class="te-btn" data-a="fit" title="Fit the track">${IC.fit}Fit</button>
          <button class="te-x" data-a="close" title="Close">${IC.x}</button></div>
        <div class="te-bd"><div class="te-map"></div>
          <div class="te-side">
            ${ro ? '' : `<div class="te-pills"><span class="te-pill-bg"></span><button data-tab="draw" class="on">Draw</button><button data-tab="import">Import</button><button data-tab="fetch">VMS / AIS</button></div>`}
            <div class="te-pane"></div></div></div>
        <div class="te-ft"><div class="te-sum"></div>
          ${ro ? '<button class="te-btn" data-a="close">Close</button>' : '<button class="te-btn" data-a="clear">Remove track</button><button class="te-btn" data-a="close">Cancel</button><button class="te-btn primary" data-a="save">Save track</button>'}</div></div>`;
      document.body.appendChild(back);
      const $ = s => back.querySelector(s), pane = $('.te-pane');
      let drawMode = 'points', tab = ['draw','import','fetch'].includes(opts.tab) ? opts.tab : 'draw', map = null, layer = null, L = null;

      const done = v => { document.removeEventListener('keydown', onKey, true); if(map) map.remove(); back.remove(); resolve(v); };
      const onKey = e => { if(e.key === 'Escape'){ e.stopPropagation(); e.preventDefault(); done(undefined); } };
      document.addEventListener('keydown', onKey, true);
      back.addEventListener('mousedown', e => { if(e.target === back) back._down = true; });
      back.addEventListener('mouseup', e => { if(e.target === back && back._down) done(undefined); back._down = false; });

      const setSum = () => { $('.te-sum').textContent = pts.length ? summary(pack(pts, meta)) : (ro ? 'No track' : 'No track yet'); };
      const snap = () => { hist.push({ pts:pts.slice(), meta:Object.assign({}, meta) }); if(hist.length > 60) hist.shift(); };
      const fit = () => { if(!map) return;
        if(pts.length > 1) map.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lng])), { padding:[40, 40], maxZoom:9 });
        else if(pts.length === 1) map.setView([pts[0].lat, pts[0].lng], 7);
        else if(hints.center) map.setView(hints.center, 5); else map.setView([5, 100], 3); };

      function redraw(){
        if(!map) return; layer.clearLayers();
        if(pts.length > 1){
          L.polyline(pts.map(p => [p.lat, p.lng]), { color:'#fff', weight:6, opacity:.85 }).addTo(layer);
          L.polyline(pts.map(p => [p.lat, p.lng]), { color:'#2f6fed', weight:2.6 }).addTo(layer);
        }
        const editable = !ro && tab === 'draw' && drawMode === 'points' && pts.length <= 400;
        pts.forEach((p, i) => {
          const tip = [p.l || (p.k && KIND[p.k] && KIND[p.k].l), p.t ? dShort(p.t) : '', i === 0 ? 'Start' : i === pts.length - 1 ? 'End' : ''].filter(Boolean).join(' · ');
          if(editable){
            const m = L.marker([p.lat, p.lng], { draggable:true, keyboard:false,
              icon:L.divIcon({ className:'', html:`<div class="te-vx${i === 0 || i === pts.length - 1 ? ' end' : ''}"></div>`, iconSize:[0, 0] }) }).addTo(layer);
            if(tip) m.bindTooltip(esc(tip), { direction:'top', offset:[0, -6] });
            m.on('dragstart', () => snap());
            m.on('dragend', e => { const ll = e.target.getLatLng(); pts[i] = Object.assign({}, pts[i], { lat:ll.lat, lng:ll.lng }); meta.source = meta.source || 'draw'; redraw(); setSum(); });
            m.on('contextmenu', () => { snap(); pts.splice(i, 1); redraw(); setSum(); });
          } else if(p.k || i === 0 || i === pts.length - 1 || pts.length <= 12){
            const col = (p.k && KIND[p.k] && KIND[p.k].c) || '#2f6fed';
            const c = L.circleMarker([p.lat, p.lng], { radius: p.k && p.k !== 'fishing' ? 5 : 3.5, color:'#fff', weight:1.5, fillColor:col, fillOpacity:1 }).addTo(layer);
            if(tip) c.bindTooltip(esc(tip), { direction:'top', offset:[0, -4] });
          }
        });
      }

      function pills(){
        const bar = $('.te-pills'); if(!bar) return;
        bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
        const on = bar.querySelector('button.on'), bg = bar.querySelector('.te-pill-bg');
        bg.style.width = on.offsetWidth + 'px'; bg.style.transform = `translateX(${on.offsetLeft - 4}px)`;
      }
      const segBg = () => { const sg = pane.querySelector('.te-seg'); if(!sg) return; const on = sg.querySelector('button.on'), bg = sg.querySelector('.te-seg-bg');
        bg.style.width = on.offsetWidth + 'px'; bg.style.transform = `translateX(${on.offsetLeft - 3}px)`; };
      /* draw mode: panning stays on for point clicks, off for freehand; double-click zoom is off while drawing */
      const applyMode = () => { if(!map) return; const drawing = !ro && tab === 'draw';
        if(drawing && drawMode === 'free') map.dragging.disable(); else map.dragging.enable();
        if(drawing) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
        const el = $('.te-map'); el.style.cursor = drawing ? 'crosshair' : ''; el.classList.toggle('te-drawing', drawing); };
      const legend = () => `<div class="te-legend">${Object.entries(KIND).filter(([k]) => pts.some(p => p.k === k)).map(([k, v]) => `<span><i class="te-dot" style="background:${v.c}"></i>${v.l}</span>`).join('')}</div>`;

      function paneView(){
        if(ro){
          const v = meta.vessel;
          pane.innerHTML = pts.length ? `<p>${esc(SRC[meta.source] || meta.source || 'Track')}${meta.label ? ' · ' + esc(meta.label) : ''}</p>
            ${v ? `<p class="te-k">${esc([v.name, v.flag, v.mmsi && 'MMSI ' + v.mmsi, v.imo && 'IMO ' + v.imo].filter(Boolean).join(' · '))}</p>` : ''}
            ${legend()}
            ${meta.source === 'gfw' ? `<div class="te-note">Dated activity positions joined in time order, not a continuous AIS track. Vessel activity © Global Fishing Watch${meta.fetched_at ? ', fetched ' + dShort(meta.fetched_at) : ''}.</div>` : ''}`
            : '<p>No track was recorded for this event.</p>';
          return;
        }
        if(tab === 'draw'){
          pane.innerHTML = `<div class="te-seg"><span class="te-seg-bg"></span><button data-dm="points"${drawMode === 'points' ? ' class="on"' : ''}>Click points</button><button data-dm="free"${drawMode === 'free' ? ' class="on"' : ''}>Freehand</button></div>
            <p>${drawMode === 'points'
              ? 'Click the map to add each point of the route, in order. Drag a point to move it; right-click a point to remove it. Drag the empty map to move around.'
              : 'Hold the mouse button and drag to draw the route; let go to finish. Draw again to continue from the end. To move around the map, switch to Click points or use the + and − buttons.'}</p>
            <div class="te-row"><button class="te-btn" data-a="undo">${IC.undo}Undo</button><button class="te-btn" data-a="rev">${IC.rev}Reverse</button></div>
            ${pts.length > 400 ? '<div class="te-msg info">This track has too many points to move one by one. You can still add points, undo or reverse it.</div>' : ''}
            ${legend()}
            <div class="te-note">Draw the route the vessel or truck took, from the start of the event to its end.</div>`;
        } else if(tab === 'import'){
          pane.innerHTML = `<p>Import an export from your VMS or AIS provider.</p>
            <label class="te-drop">${IC.file}<div style="margin-top:6px">Choose a file or drop it here</div><div class="te-k" style="margin-top:4px">GPX · KML · GeoJSON · CSV</div>
              <input type="file" accept=".gpx,.kml,.geojson,.json,.csv,.txt,application/gpx+xml,application/vnd.google-earth.kml+xml,text/csv" hidden></label>
            <div class="te-note">A CSV needs a latitude and a longitude column (lat / lon); a time column is used when there is one. Long tracks are thinned to ${MAX_PTS.toLocaleString('en-GB')} points, keeping their shape.</div>
            <div class="te-out"></div>`;
          const inp = pane.querySelector('input'), drop = pane.querySelector('.te-drop');
          const take = f => { if(!f) return; if(f.size > 25 * 1024 * 1024){ out('bad', 'That file is larger than 25 MB.'); return; }
            const rd = new FileReader(); rd.onload = () => { try{
              const r = parse(f.name, String(rd.result)), n = r.points.length, s = simplify(r.points);
              snap(); pts = s; meta = { source:r.source, label:f.name }; redraw(); fit(); setSum();
              out('ok', `Imported ${n.toLocaleString('en-GB')} position${n === 1 ? '' : 's'} from ${esc(f.name)}${s.length < n ? ', thinned to ' + s.length.toLocaleString('en-GB') : ''}.`);
            }catch(err){ out('bad', esc(err.message || 'This file could not be read.')); } };
            rd.onerror = () => out('bad', 'This file could not be read.'); rd.readAsText(f); };
          inp.onchange = () => take(inp.files[0]);
          drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
          drop.addEventListener('dragleave', () => drop.classList.remove('over'));
          drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); });
        } else {
          pane.innerHTML = `<p>Fetch the vessel's activity from Global Fishing Watch, based on its AIS and public VMS data.</p>
            <div class="te-fld"><span class="te-k">Vessel · IMO, MMSI or name</span><input data-f="q" value="${esc(hints.query || '')}" placeholder="e.g. 9187512"></div>
            <div class="te-two"><div class="te-fld"><span class="te-k">From</span><input type="date" data-f="from" value="${esc((hints.from || '').slice(0, 10))}"></div>
              <div class="te-fld"><span class="te-k">To</span><input type="date" data-f="to" value="${esc((hints.to || hints.from || '').slice(0, 10))}"></div></div>
            <div class="te-chk">${['fishing', 'encounter', 'port', 'loitering'].map(k => `<label><input type="checkbox" data-k="${k}" checked><i class="te-dot" style="background:${KIND[k].c}"></i>${KIND[k].l}</label>`).join('')}</div>
            <div class="te-row"><button class="te-btn primary" data-a="gfw">${IC.sat}Fetch activity</button></div>
            <div class="te-out"></div>
            <div class="te-note">Global Fishing Watch shares dated positions of fishing, encounters, port visits and loitering, not every AIS ping. They are joined in time order. Vessel activity © Global Fishing Watch.</div>`;
        }
      }
      const out = (cls, html) => { const o = pane.querySelector('.te-out'); if(o) o.innerHTML = html ? `<div class="te-msg ${cls}">${html}</div>` : ''; };

      async function gfw(vesselIds){
        const q = (pane.querySelector('[data-f=q]').value || '').trim(), from = pane.querySelector('[data-f=from]').value, to = pane.querySelector('[data-f=to]').value || from;
        const kinds = [...pane.querySelectorAll('[data-k]:checked')].map(x => x.dataset.k);
        if(!q && !vesselIds){ out('bad', 'Enter the vessel\'s IMO, MMSI or name.'); return; }
        if(!from){ out('bad', 'Choose the dates the event ran.'); return; }
        if(to < from){ out('bad', 'The end date is before the start date.'); return; }
        if(!kinds.length){ out('bad', 'Choose at least one kind of activity.'); return; }
        if(!opts.db || !opts.db.functions){ out('bad', 'Not connected to the database.'); return; }
        const btn = pane.querySelector('[data-a=gfw]'); btn.disabled = true; out('info', 'Asking Global Fishing Watch…');
        try{
          const { data, error } = await opts.db.functions.invoke('gfw-track', { body:{ query:q, vessel_ids:vesselIds || null, start:from, end:to, kinds } });
          let res = data;
          if(error){
            let msg = error.message || 'The request failed.';
            try{ const j = error.context && typeof error.context.json === 'function' ? await error.context.json() : null; if(j && j.error) msg = j.error; }catch(e){}
            if(/not found|404|Failed to send|FunctionsFetchError/i.test(msg + ' ' + (error.name || ''))) msg = 'The Global Fishing Watch connection (the gfw-track function) is not set up yet. Ask your administrator to deploy it.';
            throw new Error(msg);
          }
          if(res && res.error) throw new Error(res.error);
          if(res.candidates && res.candidates.length > 1 && !vesselIds && !res.points){
            out('info', 'Several vessels match. Choose one:');
            const o = pane.querySelector('.te-out');
            o.insertAdjacentHTML('beforeend', `<div class="te-cands">${res.candidates.map((c, i) => `<button class="te-cand" data-i="${i}">${esc(c.name || 'Unnamed')}<div class="te-k">${esc([c.flag, c.mmsi && 'MMSI ' + c.mmsi, c.imo && 'IMO ' + c.imo, c.callsign && 'Call ' + c.callsign].filter(Boolean).join(' · '))}</div></button>`).join('')}</div>`);
            o.querySelectorAll('.te-cand').forEach(b => b.onclick = () => gfw(res.candidates[+b.dataset.i].ids));
            return;
          }
          const got = points({ points:res.points || [] });
          const v = res.vessel || {};
          if(!got.length){ out('info', `${esc(v.name || 'The vessel')} was found, but Global Fishing Watch has no ${kinds.length === 4 ? '' : 'matching '}activity for these dates.`); return; }
          const s = simplify(got);
          snap(); pts = s; meta = { source:'gfw', label:[v.name, (from === to ? from : from + ' – ' + to)].filter(Boolean).join(' · '), vessel:{ name:v.name || null, flag:v.flag || null, mmsi:v.mmsi || null, imo:v.imo || null },
            fetched_at:new Date().toISOString(), attribution:'Global Fishing Watch' };
          redraw(); fit(); setSum(); paneView();
          const cnt = res.counts || {};
          out('ok', `${esc(v.name || 'Vessel')}${v.flag ? ' · ' + esc(v.flag) : ''}: ${Object.entries(cnt).filter(([, n]) => n).map(([k, n]) => n + ' ' + ((KIND[k] && KIND[k].l) || k).toLowerCase()).join(', ') || got.length + ' positions'}.`);
        }catch(err){ out('bad', esc(err.message || 'The request failed.')); }
        finally{ const b = pane.querySelector('[data-a=gfw]'); if(b) b.disabled = false; }
      }

      back.addEventListener('click', e => {
        const t = e.target.closest('[data-tab],[data-dm],[data-a]'); if(!t) return;
        if(t.dataset.tab){ tab = t.dataset.tab; pills(); paneView(); redraw(); applyMode(); return; }
        if(t.dataset.dm){ drawMode = t.dataset.dm; paneView(); segBg(); redraw(); applyMode(); return; }
        const a = t.dataset.a;
        if(a === 'close') done(undefined);
        else if(a === 'fit') fit();
        else if(a === 'undo'){ const h = hist.pop(); if(h){ pts = h.pts; meta = h.meta; redraw(); setSum(); paneView(); } }
        else if(a === 'rev'){ if(pts.length > 1){ snap(); pts = pts.slice().reverse(); redraw(); setSum(); } }
        else if(a === 'clear'){ done(null); }
        else if(a === 'save'){ done(pts.length ? pack(pts, Object.assign({ source:meta.source || 'draw' }, meta.label ? { label:meta.label } : {}, meta.vessel ? { vessel:meta.vessel } : {}, meta.fetched_at ? { fetched_at:meta.fetched_at } : {}, meta.attribution ? { attribution:meta.attribution } : {})) : null); }
        else if(a === 'gfw') gfw();
      });

      paneView(); setSum(); requestAnimationFrame(pills);
      leaflet().then(Lf => {
        L = Lf;
        map = L.map($('.te-map'), { worldCopyJump:true, zoomControl:true, attributionControl:true });
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom:13, attribution:'Tiles © Esri, GEBCO, NOAA' }).addTo(map);
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom:13 }).addTo(map);
        layer = L.layerGroup().addTo(map);
        /* pointer handling of our own (not Leaflet's click event, which some browsers and trackpads swallow):
           a press and release that barely moves adds a point; in Freehand a drag draws a stroke */
        const el = $('.te-map'), wrapLng = lng => ((lng + 540) % 360) - 180;
        const onUi = t => t.closest('.leaflet-marker-icon,.leaflet-control,.leaflet-tooltip,.leaflet-popup');
        const llOf = e => map.mouseEventToLatLng(e);
        let down = null, stroke = null;
        const addPt = ll => { pts.push({ lat:ll.lat, lng:wrapLng(ll.lng) }); meta.source = meta.source && meta.source !== 'gfw' ? meta.source : 'draw'; };
        el.addEventListener('pointerdown', e => {
          if(ro || tab !== 'draw' || e.button !== 0 || onUi(e.target)) { down = null; return; }
          down = { x:e.clientX, y:e.clientY, t:Date.now() };
          if(drawMode === 'free'){ e.preventDefault(); snap(); stroke = { x:e.clientX, y:e.clientY }; addPt(llOf(e)); redraw(); setSum(); try{ el.setPointerCapture(e.pointerId); }catch(_){} }
        });
        el.addEventListener('pointermove', e => {
          if(!stroke) return;
          if(Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y) < 6) return;
          stroke = { x:e.clientX, y:e.clientY }; addPt(llOf(e));
          if(!stroke.raf) stroke.raf = requestAnimationFrame(() => { if(stroke) stroke.raf = 0; redraw(); setSum(); });
        });
        const end = e => {
          if(stroke){ stroke = null; try{ el.releasePointerCapture(e.pointerId); }catch(_){} redraw(); setSum(); down = null; return; }
          if(!down) return; const d = down; down = null;
          if(e.type !== 'pointerup' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || Date.now() - d.t > 800) return;
          snap(); addPt(llOf(e)); redraw(); setSum();
        };
        el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
        applyMode();
        setTimeout(() => { map.invalidateSize(); fit(); redraw(); segBg(); }, 30);
      }).catch(err => { $('.te-map').innerHTML = `<div style="padding:30px;color:#a12f2f">${esc(err.message)}</div>`; });
    });
  }

  window.TrackEditor = { open, points, summary, parse, simplify, pack, km, KIND, SRC };
})();
