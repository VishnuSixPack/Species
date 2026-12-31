/* SmarTuna · rm-track-map.js
   The raw material's whole journey on one map: each event in order, with
     · tracks saved on the event (drawn, imported, or from Global Fishing Watch)
     · ports of departure and landing, catch and transshipment positions
     · transport legs between their from and to places (port, cold store, warehouse, plant, organisation)
   Events with no position are still listed, marked "no location".

   RMTrackMap.render(hostEl, events, { db })      events: rows of raw_material_catches, in order
   Needs track-editor.js (for reading tracks). Loads Leaflet itself. */
(function(){
  const ACC = '#2f6fed';
  const COL = { catch:'#0e9384', port:ACC, tship:'#c4820c', move:'#6b7380', site:'#7a5af8', air:'#c4320a' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const ok = (a, b) => isFinite(a) && isFinite(b) && a !== null && b !== null && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(+a === 0 && +b === 0);
  const day = v => { if(!v) return ''; const d = new Date(String(v).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? String(v) : d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const range = (a, b) => a && b && String(a).slice(0, 10) !== String(b).slice(0, 10) ? day(a) + ' – ' + day(b) : day(a || b);
  const pts = t => window.TrackEditor ? TrackEditor.points(t) : [];
  const SITE = { cold_storage:'cold_storage_facilities', warehouse:'warehouse_facilities', processing_plant:'processing_plants' };
  const KIND_LABEL = { port:'Port', airport:'Airport', cold_storage:'Cold store', warehouse:'Warehouse', processing_plant:'Processing plant', company:'Organisation', org:'Organisation' };

  /* ---------- Leaflet, once ---------- */
  let LP = null;
  function leaflet(){
    if(window.L && window.L.map) return Promise.resolve(window.L);
    if(LP) return LP;
    LP = new Promise((res, rej) => {
      if(!document.querySelector('link[href*="leaflet"]')){ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l); }
      const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      s.onload = () => res(window.L); s.onerror = () => { LP = null; rej(new Error('The map could not be loaded.')); };
      document.head.appendChild(s);
    });
    return LP;
  }

  /* ---------- where the places are ---------- */
  async function places(db, events){
    const out = { port:new Map(), portName:new Map(), site:new Map() };
    if(!db) return out;
    const pIds = new Set(), pNames = new Set(), sIds = { cold_storage:new Set(), warehouse:new Set(), processing_plant:new Set(), company:new Set() };
    const uuid = v => /^[0-9a-f-]{36}$/i.test(String(v || ''));
    const end = (kind, id, name) => {
      if(kind === 'port' || kind === 'airport' || !kind){ if(uuid(id)) pIds.add(id); if(name) pNames.add(name); }
      else if(sIds[kind === 'org' ? 'company' : kind] && uuid(id)) sIds[kind === 'org' ? 'company' : kind].add(id);
    };
    events.forEach(e => {
      if(e.departure_port_id || e.departure_port_name) end('port', e.departure_port_id, e.departure_port_name);
      if(e.landing_port_id || e.landing_port_name) end('port', e.landing_port_id, e.landing_port_name);
      if(e.from_kind || e.from_id || e.from_name) end(e.from_kind, e.from_id, e.from_name);
      if(e.to_kind || e.to_id || e.to_name) end(e.to_kind, e.to_id, e.to_name);
    });
    const jobs = [];
    if(pIds.size) jobs.push(db.from('ports').select('id,main_port_name,country,latitude,longitude').in('id', [...pIds]).then(r => (r.data || []).forEach(p => out.port.set(p.id, p))));
    const names = [...pNames].filter(Boolean).slice(0, 40);
    if(names.length) jobs.push(db.from('ports').select('id,main_port_name,country,latitude,longitude')
      .or(names.map(n => `main_port_name.ilike.${String(n).replace(/[,()*]/g, ' ').trim()}`).join(','))
      .then(r => (r.data || []).forEach(p => out.portName.set(String(p.main_port_name).toLowerCase().trim(), p))));
    Object.entries(SITE).forEach(([k, t]) => { if(sIds[k].size) jobs.push(db.from(t).select('id,name,city,country,latitude,longitude').in('id', [...sIds[k]]).then(r => (r.data || []).forEach(f => out.site.set(k + ':' + f.id, f)))); });
    if(sIds.company.size) jobs.push(db.from('companies').select('*').in('id', [...sIds.company]).then(r => (r.data || []).forEach(f => out.site.set('company:' + f.id, f))));
    await Promise.all(jobs.map(j => j.then(null, () => null)));
    return out;
  }
  function at(P, kind, id, name){
    let p = null;
    if(kind === 'port' || kind === 'airport' || !kind){
      p = (id && P.port.get(id)) || (name && P.portName.get(String(name).toLowerCase().trim())) || null;
      if(p) return { lat:+p.latitude, lng:+p.longitude, name:p.main_port_name || name, kind:'port', ok:ok(+p.latitude, +p.longitude) };
    } else {
      p = P.site.get((kind === 'org' ? 'company' : kind) + ':' + id);
      if(p){ const la = +(p.latitude ?? p.lat), ln = +(p.longitude ?? p.lng ?? p.lon); return { lat:la, lng:ln, name:p.name || p.company_name || name, kind, ok:ok(la, ln) }; }
    }
    return name ? { name, kind:kind || 'port', ok:false } : null;
  }

  /* ---------- the journey as stops and lines ---------- */
  /* in date order; events without a date keep their place after the one before them */
  function byDate(events){
    const when = e => e.catch_date_from || e.departure_date || e.transfer_date || e.landing_date || e.transfer_date_to || null;
    let last = '';
    const keyed = events.map((e, i) => { const w = when(e); if(w) last = String(w).slice(0, 10); return { e, i, k:(w ? String(w).slice(0, 10) : last) || '' }; });
    return keyed.sort((a, b) => (a.k && b.k && a.k !== b.k ? (a.k < b.k ? -1 : 1) : a.i - b.i)).map(x => x.e);
  }
  function journey(events, P){
    events = byDate(events);
    const stops = [], lines = [];
    const add = (pos, o) => { const s = { ...o, lat:pos && pos.ok ? pos.lat : null, lng:pos && pos.ok ? pos.lng : null, has:!!(pos && pos.ok) }; stops.push(s); return s; };
    events.forEach((e, i) => {
      const k = e.event_type === 'Truck Transport' ? 'Transport' : (e.event_type || 'Event'), tr = pts(e.track);
      if(k === 'Catch'){
        const v = e.vessel_name || 'Vessel';
        const dep = (e.departure_port_id || e.departure_port_name) ? at(P, 'port', e.departure_port_id, e.departure_port_name) : null;
        if(dep) add(dep, { ev:i, kind:'port', title:'Departed ' + (dep.name || ''), sub:[v, day(e.departure_date)].filter(Boolean).join(' · ') });
        const here = ok(+e.latitude, +e.longitude) ? { lat:+e.latitude, lng:+e.longitude, ok:true } : tr.length ? { ...tr[Math.floor(tr.length / 2)], ok:true } : null;
        const c = add(here, { ev:i, kind:'catch', title:'Fishing · ' + v, sub:[range(e.catch_date_from, e.catch_date_to), e.fao_area ? 'FAO ' + e.fao_area : '', e.gear_type].filter(Boolean).join(' · '), note:here ? '' : 'no catch position or track' });
        const land = (e.landing_port_id || e.landing_port_name) ? at(P, 'port', e.landing_port_id, e.landing_port_name) : null;
        if(tr.length) lines.push({ ev:i, kind:'catch', pts:tr, label:'Track · ' + v, solid:true });
        else {                                    // no track: a dotted line through what we know
          const seq = [dep, c.has ? c : null, land].filter(x => x && (x.ok || x.has));
          if(seq.length > 1) lines.push({ ev:i, kind:'catch', pts:seq, label:'Trip · ' + v + ' (no track)', solid:false });
        }
        if(land) add(land, { ev:i, kind:'port', title:'Landed ' + (land.name || ''), sub:[v, day(e.landing_date)].filter(Boolean).join(' · ') });
      } else if(k === 'Transshipment' && !(e.from_name || e.to_name)){
        const here = ok(+e.latitude, +e.longitude) ? { lat:+e.latitude, lng:+e.longitude, ok:true } : tr.length ? { ...tr[tr.length - 1], ok:true } : null;
        add(here, { ev:i, kind:'tship', title:'Transshipment · ' + (e.carrier_vessel_name || e.transfer_to || 'carrier'), sub:[e.transship_where, day(e.transfer_date || e.landing_date)].filter(Boolean).join(' · '), note:here ? '' : 'no position' });
        if(tr.length) lines.push({ ev:i, kind:'tship', pts:tr, label:'Track · ' + (e.carrier_vessel_name || 'carrier'), solid:true });
      } else if(k === 'Transport' || k === 'Transshipment'){
        const a = at(P, e.from_kind, e.from_id, e.from_name), b = at(P, e.to_kind, e.to_id, e.to_name);
        const mode = e.transport_mode || (k === 'Transshipment' ? 'Sea' : 'Road'), air = /air/i.test(mode);
        const how = [mode, e.carrier_vessel_name || e.carrier_name || e.vessel_name, e.vehicle_no].filter(Boolean).join(' · ');
        if(a) add(a, { ev:i, kind:a.kind === 'port' ? 'port' : 'site', title:'From ' + (a.name || '?'), sub:[KIND_LABEL[a.kind] || '', day(e.transfer_date)].filter(Boolean).join(' · '), note:a.ok ? '' : 'no location for this place' });
        if(b) add(b, { ev:i, kind:b.kind === 'port' ? 'port' : 'site', title:'To ' + (b.name || '?'), sub:[KIND_LABEL[b.kind] || '', day(e.transfer_date_to || e.transfer_date)].filter(Boolean).join(' · '), note:b.ok ? '' : 'no location for this place' });
        if(tr.length) lines.push({ ev:i, kind:air ? 'air' : 'move', pts:tr, label:(k === 'Transshipment' ? 'Transshipment' : 'Transport') + ' · ' + how, solid:true });
        else if(a && b && a.ok && b.ok) lines.push({ ev:i, kind:air ? 'air' : 'move', pts:[a, b], label:(k === 'Transshipment' ? 'Transshipment' : 'Transport') + ' · ' + how + ' (no track)', solid:false, arc:air });
      } else if(k === 'Unloading'){
        const p = at(P, 'port', e.landing_port_id, e.landing_port_name);
        add(p, { ev:i, kind:'port', title:'Unloaded ' + ((p && p.name) || e.landing_port_name || ''), sub:day(e.landing_date), note:p && p.ok ? '' : 'no location for this port' });
      } else {
        const here = ok(+e.latitude, +e.longitude) ? { lat:+e.latitude, lng:+e.longitude, ok:true } : null;
        add(here, { ev:i, kind:'site', title:k, sub:day(e.transfer_date || e.landing_date), note:here ? '' : 'no position' });
        if(tr.length) lines.push({ ev:i, kind:'move', pts:tr, label:'Track · ' + k, solid:true });
      }
    });
    // the same place twice in a row (landed here, then transported from here) is one stop
    const merged = [];
    stops.forEach(s => {
      const p = merged[merged.length - 1];
      if(p && s.has && p.has && Math.abs(p.lat - s.lat) < 1e-4 && Math.abs(p.lng - s.lng) < 1e-4){
        const verb = (s.title.match(/^(From|To|Landed|Unloaded|Departed)\b/) || [])[1];
        p.title += verb === 'From' ? ', then onward' : verb === 'To' ? ', then back' : ' · ' + s.title;
        p.sub = [p.sub, s.sub].filter(Boolean).join(' / ');
      }
      else merged.push(s);
    });
    return { stops:merged, lines };
  }

  /* keep a line continuous across the 180° meridian (the Pacific) */
  function unwrap(list, ref){
    let prev = ref;
    return list.map(p => { let ln = p.lng; if(prev != null){ while(ln - prev > 180) ln -= 360; while(ln - prev < -180) ln += 360; } prev = ln; return [p.lat, ln]; });
  }
  function arc(a, b){                               // a gentle curve for air legs ([lat, lng] points)
    const n = 24, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = len * 0.18;
    const c = [(a[0] + b[0]) / 2 + (b[1] - a[1]) / len * h, (a[1] + b[1]) / 2 - (b[0] - a[0]) / len * h];   // control point, off to one side
    return Array.from({ length:n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
  }

  const CSS = `
  .rtm{display:grid;grid-template-columns:minmax(0,1fr) 290px;border:1px solid var(--line,#e6e8ec);border-radius:14px;overflow:hidden;height:480px;background:#fff}
  .rtm-map{position:relative;min-height:0;background:#dfe9f2}
  .rtm-map .leaflet-container{height:100%;font-family:Poppins,system-ui,sans-serif;background:#dfe9f2}
  .rtm-side{border-left:1px solid var(--line,#e6e8ec);overflow:auto;padding:6px 0}
  .rtm-st{display:grid;grid-template-columns:26px 1fr;gap:9px;padding:8px 14px;cursor:pointer;border-left:2px solid transparent}
  .rtm-st:hover{background:#f6f8fc}
  .rtm-st.on{background:#f1f5fe;border-left-color:${ACC}}
  .rtm-st.nl{cursor:default;opacity:.75}
  .rtm-n{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-family:Consolas,ui-monospace,monospace;font-size:10.5px;color:#fff;margin-top:1px}
  .rtm-n.nl{background:#fff!important;border:1px dashed #b3bac6;color:#9aa1ad}
  .rtm-t{font-size:12.5px;line-height:1.35}
  .rtm-s{font-family:Consolas,ui-monospace,monospace;font-size:10.5px;color:var(--muted,#6b7380);margin-top:2px}
  .rtm-x{font-size:10.5px;color:#b42318;margin-top:2px}
  .rtm-leg{position:absolute;left:10px;bottom:10px;z-index:500;background:rgba(255,255,255,.94);border:1px solid var(--line,#e6e8ec);border-radius:10px;padding:6px 10px;font-size:10.5px;display:flex;gap:12px;flex-wrap:wrap;max-width:calc(100% - 20px)}
  .rtm-leg span{display:inline-flex;align-items:center;gap:5px;color:#3f4552}
  .rtm-leg i{width:16px;height:0;border-top:2px solid}
  .rtm-leg i.d{border-top-style:dashed}
  .rtm-empty{display:grid;place-items:center;height:100%;color:var(--muted,#6b7380);font-size:13px;text-align:center;padding:20px}
  .rtm-pin{width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 6px rgba(16,24,40,.3);display:grid;place-items:center;color:#fff;font:10.5px Consolas,ui-monospace,monospace}
  .rtm-pin.on{transform:scale(1.25);box-shadow:0 0 0 4px rgba(47,111,237,.25),0 2px 6px rgba(16,24,40,.3)}
  .rtm-pop b{font-weight:400;display:block;font-size:12.5px}
  .rtm-pop small{font-family:Consolas,ui-monospace,monospace;font-size:10.5px;color:#6b7380}
  @media (max-width:820px){ .rtm{grid-template-columns:1fr;height:auto} .rtm-map{height:360px} .rtm-side{border-left:0;border-top:1px solid var(--line,#e6e8ec);max-height:260px} }`;

  let map = null, layers = null, cur = null;
  async function render(host, events, opt){
    opt = opt || {};
    if(!document.getElementById('rtm-css')){ const st = document.createElement('style'); st.id = 'rtm-css'; st.textContent = CSS; document.head.appendChild(st); }
    host.innerHTML = `<div class="rtm"><div class="rtm-map"><div class="rtm-empty">Loading the map…</div></div><div class="rtm-side"></div></div>`;
    const mapEl = host.querySelector('.rtm-map'), side = host.querySelector('.rtm-side');
    let P, J;
    try{ P = await places(opt.db, events || []); J = journey(events || [], P); }
    catch(e){ mapEl.innerHTML = `<div class="rtm-empty">${esc(e.message || e)}</div>`; return { stops:0 }; }
    const located = J.stops.filter(s => s.has);
    // the list
    let n = 0;
    side.innerHTML = J.stops.map((s, i) => { const num = s.has ? ++n : '·';
      return `<div class="rtm-st${s.has ? '' : ' nl'}" data-i="${i}"><span class="rtm-n${s.has ? '' : ' nl'}" style="background:${COL[s.kind] || ACC}">${num}</span>
        <div><div class="rtm-t">${esc(s.title)}</div>${s.sub ? `<div class="rtm-s">${esc(s.sub)}</div>` : ''}${s.note ? `<div class="rtm-x">${esc(s.note)}</div>` : ''}</div></div>`; }).join('') || '<div class="rtm-empty">No events yet</div>';
    if(!located.length && !J.lines.length){ mapEl.innerHTML = `<div class="rtm-empty">No event has a position or track yet.<br>Add ports, positions or tracks to the events to see the journey.</div>`; return { stops:J.stops.length, located:0 }; }
    let L;
    try{ L = await leaflet(); }catch(e){ mapEl.innerHTML = `<div class="rtm-empty">${esc(e.message)}</div>`; return { stops:J.stops.length }; }
    mapEl.innerHTML = '';
    if(map){ try{ map.remove(); }catch(e){} map = null; }
    map = L.map(mapEl, { worldCopyJump:false, zoomControl:true, attributionControl:true, scrollWheelZoom:false });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom:13, attribution:'Tiles © Esri, GEBCO, NOAA' }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom:13 }).addTo(map);
    map.on('click', () => map.scrollWheelZoom.enable()); map.on('mouseout', () => map.scrollWheelZoom.disable());
    layers = L.featureGroup().addTo(map);
    // one longitude frame for everything: start from the first point, keep each next point within 180° of the last
    let ref = null; const first = located[0] || (J.lines[0] && J.lines[0].pts[0]); if(first) ref = first.lng;
    const fix = p => { const [la, ln] = unwrap([p], ref)[0]; return [la, ln]; };
    J.lines.forEach(l => {
      const ll = unwrap(l.pts.map(p => ({ lat:+p.lat, lng:+p.lng })), ref);
      const path = l.arc && ll.length === 2 ? arc(ll[0], ll[1]) : ll;
      L.polyline(path, { color:COL[l.kind] || ACC, weight:l.solid ? 3 : 2, opacity:l.solid ? .9 : .7, dashArray:l.solid ? null : '6 7' }).bindTooltip(esc(l.label), { sticky:true }).addTo(layers);
      if(l.solid && ll.length > 1){ L.circleMarker(ll[0], { radius:3, color:COL[l.kind], weight:2, fillColor:'#fff', fillOpacity:1 }).addTo(layers); L.circleMarker(ll[ll.length - 1], { radius:3, color:COL[l.kind], weight:2, fillColor:COL[l.kind], fillOpacity:1 }).addTo(layers); }
    });
    const marks = new Map(); n = 0;
    J.stops.forEach((s, i) => {
      if(!s.has) return; const num = ++n, pos = fix(s);
      const m = L.marker(pos, { icon:L.divIcon({ className:'', html:`<div class="rtm-pin" style="background:${COL[s.kind] || ACC}">${num}</div>`, iconSize:[24, 24], iconAnchor:[12, 12] }), riseOnHover:true })
        .bindPopup(`<div class="rtm-pop"><b>${esc(s.title)}</b>${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</div>`).addTo(layers);
      m.on('click', () => pick(i)); marks.set(i, m);
    });
    function pick(i){
      side.querySelectorAll('.rtm-st').forEach(el => el.classList.toggle('on', +el.dataset.i === i));
      marks.forEach((m, k) => { const el = m.getElement && m.getElement(); el && el.firstChild && el.firstChild.classList.toggle('on', k === i); m.setZIndexOffset(k === i ? 1000 : 0); });
      const row = side.querySelector(`.rtm-st[data-i="${i}"]`); row && row.scrollIntoView({ block:'nearest' });
    }
    side.querySelectorAll('.rtm-st').forEach(el => el.addEventListener('click', () => {
      const i = +el.dataset.i, m = marks.get(i); if(!m) return;
      pick(i); map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 6), { duration:.6 }); m.openPopup();
    }));
    // legend: only what is on the map
    const used = new Set([...J.lines.map(l => l.kind + (l.solid ? '' : '-d')), ...located.map(s => 'p-' + s.kind)]);
    const leg = [['catch', 'Fishing track'], ['catch-d', 'Fishing trip (no track)'], ['tship', 'Transshipment'], ['move', 'Transport'], ['move-d', 'Transport (no track)'], ['air', 'Air'], ['air-d', 'Air (no track)']]
      .filter(([k]) => used.has(k)).map(([k, t]) => `<span><i class="${k.endsWith('-d') ? 'd' : ''}" style="border-top-color:${COL[k.replace('-d', '')]}"></i>${t}</span>`).join('');
    const pins = [['port', 'Port'], ['site', 'Site'], ['catch', 'Catch'], ['tship', 'Transshipment']].filter(([k]) => used.has('p-' + k))
      .map(([k, t]) => `<span><b style="width:9px;height:9px;border-radius:50%;background:${COL[k]};display:inline-block"></b>${t}</span>`).join('');
    if(leg || pins){ const lg = document.createElement('div'); lg.className = 'rtm-leg'; lg.innerHTML = leg + pins; mapEl.appendChild(lg); }
    // fit
    const b = layers.getBounds();
    if(b.isValid()) map.fitBounds(b.pad(0.15), { maxZoom:8 }); else map.setView([0, 150], 3);
    if(window.ResizeObserver){ const ro = new ResizeObserver(() => { map && map.invalidateSize(); }); ro.observe(mapEl); }
    cur = { stops:J.stops.length, located:located.length, lines:J.lines.length };
    return cur;
  }
  window.RMTrackMap = { render, _journey:journey };
})();
