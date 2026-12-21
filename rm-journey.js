/* ═══════════════════════════════════════════════════════════════════
   SmarTuna · Raw material journey
   Everything that happened to a raw material and the batch codes made from it,
   in date order:  Received → Stored → Sent → Processed → Sent → Processed …

   RmJourney.mount(hostElement, { db, rm })     rm = the raw_materials row
   Reads   raw_materials, storage_stays, shipment_batches, shipments,
           processing_runs, processing_inputs, batch_codes, smartuna.v_sites
   Writes  processing_runs, processing_inputs, batch_codes (Add processing),
           storage_stays.date_out (the "set date out" fix)
   Needs   smartuna_patch_processing.sql
   ═══════════════════════════════════════════════════════════════════ */
(function(){
  if(window.RmJourney) return;

  const CSS = `
  .jr{font-family:Poppins,system-ui,sans-serif;font-weight:300;color:var(--ink,#14161a)}
  .jr *{box-sizing:border-box}
  .jr-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px}
  .jr-kpis{display:flex;gap:10px;flex-wrap:wrap;flex:1;min-width:0}
  .jr-k{border:1px solid var(--line,#e6e8ec);border-radius:14px;padding:10px 14px;min-width:120px;background:var(--white,#fff)}
  .jr-k span{display:block;font-family:var(--mono,Consolas,monospace);font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--faint,#9aa1ad)}
  .jr-k b{display:block;font-weight:400;font-size:15px;margin-top:2px}
  .jr-k.warn b{color:#b45309}
  .jr-btn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 16px;border-radius:999px;border:1px solid var(--line,#e6e8ec);background:var(--white,#fff);color:var(--ink,#14161a);font:inherit;font-size:12.5px;font-weight:300;cursor:pointer;transition:all .2s;text-decoration:none;white-space:nowrap}
  .jr-btn:hover{border-color:var(--accent,#2f6fed);color:var(--accent,#2f6fed)}
  .jr-btn.pri{background:var(--accent,#2f6fed);border-color:var(--accent,#2f6fed);color:#fff}
  .jr-btn.pri:hover{filter:brightness(1.07);color:#fff}
  .jr-btn.sm{height:28px;padding:0 11px;font-size:11.5px}
  .jr-btn.del{color:#c53030}.jr-btn.del:hover{border-color:#f5c9c6;background:#fdeceb;color:#c53030}
  .jr-btn svg{width:14px;height:14px}
  .jr-warns{border:1px solid #f6dfb3;background:#fffaf0;border-radius:14px;padding:6px 14px;margin-bottom:16px}
  .jr-w{display:flex;gap:10px;align-items:flex-start;padding:8px 0;font-size:12.5px;color:#7c4a03;border-bottom:1px dashed #f3d9a6}
  .jr-w:last-child{border-bottom:0}
  .jr-w svg{width:16px;height:16px;flex:none;margin-top:1px;color:#d97706}
  .jr-w .jr-btn{margin-left:auto;flex:none}
  .jr-tl{position:relative;padding-left:4px}
  .jr-ev{display:grid;grid-template-columns:42px 108px minmax(0,1fr) auto;gap:14px;align-items:start;padding:12px 0;position:relative;animation:jrIn .35s cubic-bezier(.16,1,.3,1) both}
  @keyframes jrIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  .jr-ev:not(:last-child)::before{content:"";position:absolute;left:19px;top:52px;bottom:-12px;width:1px;background:var(--line,#e6e8ec)}
  .jr-ic{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;background:var(--low-bg,#edf3fe);color:var(--accent,#2f6fed);position:relative;z-index:1}
  .jr-ic svg{width:18px;height:18px}
  .jr-ic.stored{background:#e6f4fb;color:#0e86b8}.jr-ic.stored.warehouse{background:#fdf4e3;color:#b7791f}
  .jr-ic.processed{background:#fce7f3;color:#9d174d}
  .jr-ic.received{background:#e8f6ee;color:#1f8a4c}
  .jr-ic.delivered{background:#ede9fe;color:#5b21b6}
  .jr-ic.gap{background:#fff;border:1px dashed #e0a43a;color:#d97706}
  .jr-dt{font-size:12.5px;padding-top:3px}
  .jr-dt span{display:block;font-family:var(--mono,Consolas,monospace);font-size:10.5px;color:var(--faint,#9aa1ad);margin-top:1px}
  .jr-bd{min-width:0;padding-top:1px}
  .jr-kd{font-family:var(--mono,Consolas,monospace);font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint,#9aa1ad)}
  .jr-tt{font-size:14px;font-weight:400;margin-top:1px}
  .jr-tt a{color:inherit;text-decoration:none}.jr-tt a:hover{color:var(--accent,#2f6fed)}
  .jr-sb{font-size:12.5px;color:var(--muted,#6b7380);margin-top:2px}
  .jr-ev.gap .jr-tt{color:#a15c07}
  .jr-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .jr-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;border:1px solid var(--line,#e6e8ec);background:var(--white,#fff);font-family:var(--mono,Consolas,monospace);font-size:11px;color:var(--ink,#14161a)}
  .jr-chip.in{background:var(--page,#f6f7f9)}
  .jr-chip button,.jr-chip a{border:0;background:none;padding:0;color:var(--faint,#9aa1ad);cursor:pointer;display:grid;place-items:center;text-decoration:none}
  .jr-chip button:hover,.jr-chip a:hover{color:var(--accent,#2f6fed)}
  .jr-chip svg{width:12px;height:12px}
  .jr-arrow{color:var(--faint,#9aa1ad);font-size:12px;align-self:center}
  .jr-act{display:flex;gap:6px;padding-top:4px}
  .jr-empty{padding:16px;border:1px dashed var(--line,#e6e8ec);border-radius:14px;color:var(--muted,#6b7380);font-size:12.5px}
  .jr-tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:var(--page,#f6f7f9);font-family:var(--mono,Consolas,monospace);font-size:10px;color:var(--muted,#6b7380);vertical-align:2px}
  /* modal */
  .jr-mask{position:fixed;inset:0;background:rgba(20,22,26,.38);backdrop-filter:blur(3px);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:5vh 16px;overflow:auto;animation:jrFade .2s ease}
  @keyframes jrFade{from{opacity:0}to{opacity:1}}
  .jr-mod{width:min(860px,100%);background:var(--white,#fff);border-radius:22px;box-shadow:0 30px 80px rgba(20,22,26,.25);font-family:Poppins,system-ui,sans-serif;font-weight:300;color:var(--ink,#14161a);animation:jrIn .3s cubic-bezier(.16,1,.3,1) both}
  .jr-mh{display:flex;align-items:center;gap:12px;padding:20px 24px 14px;border-bottom:1px solid var(--line,#e6e8ec)}
  .jr-mh h3{margin:0;font-size:17px;font-weight:400;flex:1}
  .jr-x{width:34px;height:34px;border-radius:11px;border:1px solid var(--line,#e6e8ec);background:#fff;display:grid;place-items:center;cursor:pointer;color:var(--muted,#6b7380)}
  .jr-x:hover{color:var(--ink,#14161a)}
  .jr-mb{padding:18px 24px;display:flex;flex-direction:column;gap:18px}
  .jr-sec{font-family:var(--mono,Consolas,monospace);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint,#9aa1ad);display:flex;align-items:center;gap:8px}
  .jr-sec small{font-family:Poppins,system-ui,sans-serif;text-transform:none;letter-spacing:0;font-size:11.5px;color:var(--muted,#6b7380)}
  .jr-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
  .jr-f{display:flex;flex-direction:column;gap:5px;min-width:0}
  .jr-f.s2{grid-column:span 2}.jr-f.s4{grid-column:1/-1}
  .jr-f label{font-family:var(--mono,Consolas,monospace);font-size:10.5px;color:var(--muted,#6b7380)}
  .jr-in{height:38px;border:1px solid var(--line,#e6e8ec);border-radius:11px;padding:0 12px;font:inherit;font-size:13px;font-weight:300;color:var(--ink,#14161a);background:#fff;width:100%;outline:none;transition:border-color .15s,box-shadow .15s}
  .jr-in:focus{border-color:var(--accent,#2f6fed);box-shadow:0 0 0 3px rgba(47,111,237,.12)}
  textarea.jr-in{height:70px;padding:9px 12px;resize:vertical}
  .jr-rows{display:flex;flex-direction:column;gap:8px}
  .jr-r{display:grid;gap:8px;align-items:center}
  .jr-r.i{grid-template-columns:minmax(0,2fr) minmax(0,1fr) 34px}
  .jr-r.o{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,1.6fr) 34px}
  .jr-rm{width:34px;height:34px;border-radius:10px;border:1px solid transparent;background:none;color:var(--faint,#9aa1ad);cursor:pointer;display:grid;place-items:center}
  .jr-rm:hover{color:#c53030;background:#fdeceb;border-color:#f5c9c6}
  .jr-rh{display:grid;gap:8px;font-family:var(--mono,Consolas,monospace);font-size:10px;color:var(--faint,#9aa1ad);padding:0 2px}
  .jr-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .jr-gen{display:flex;gap:6px;align-items:center;border:1px dashed var(--accent-line,#cddcf8);border-radius:999px;padding:3px 4px 3px 12px;font-size:12px;color:var(--muted,#6b7380)}
  .jr-gen input{height:28px;border:1px solid var(--line,#e6e8ec);border-radius:999px;padding:0 10px;font:inherit;font-size:12px;width:150px;outline:none}
  .jr-gen input.n{width:52px}
  .jr-bal{font-size:12px;color:var(--muted,#6b7380)}
  .jr-bal.bad{color:#b45309}
  .jr-mf{display:flex;align-items:center;gap:10px;padding:14px 24px 20px;border-top:1px solid var(--line,#e6e8ec)}
  .jr-err{color:#c53030;font-size:12.5px;flex:1}
  .jr-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#14161a;color:#fff;font-family:Poppins,system-ui,sans-serif;font-weight:300;font-size:13px;padding:10px 18px;border-radius:999px;z-index:9500;animation:jrIn .25s both}
  .jr-toast.bad{background:#c53030}
  @media(max-width:760px){.jr-ev{grid-template-columns:42px minmax(0,1fr)}.jr-dt{grid-column:2}.jr-bd{grid-column:2}.jr-act{grid-column:2}.jr-g{grid-template-columns:1fr 1fr}.jr-r.o{grid-template-columns:1fr 1fr}}
  `;
  const SV = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    received: SV('<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>'),
    cold_storage: SV('<path d="M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18"/><path d="M9 3.5 12 6l3-2.5M9 20.5 12 18l3 2.5"/>'),
    warehouse: SV('<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/>'),
    Sea: SV('<path d="M2 20c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0"/><path d="M4 16.5 5 11h14l1 5.5"/><path d="M9 11V6.5h6V11"/>'),
    Air: SV('<path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>'),
    Road: SV('<rect x="1" y="6" width="14" height="10" rx="1"/><path d="M15 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'),
    Rail: SV('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M9 21l-2-4M15 21l2-4"/>'),
    processed: SV('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
    gap: SV('<path d="M5 12h2M10 12h2M15 12h2"/><path d="M19 9l3 3-3 3"/>'),
    delivered: SV('<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M15 15h6M18 12l3 3-3 3"/>'),
    warn: SV('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
    plus: SV('<path d="M12 5v14M5 12h14"/>'),
    edit: SV('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
    map: SV('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'),
    x: SV('<path d="M6 6l12 12M18 6 6 18"/>'),
    trash: SV('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'),
  };
  const PROCESS_TYPES = ['Thawing','Peeling and cleaning','Gutting','Loining','Precooking','Filleting','Steaking','Canning','Freezing','Glazing','Grading','Packing','Repacking','Smoking','Other'];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').trim().toLowerCase();
  const safe = s => String(s || '').replace(/[,()*%"\\]/g, '').trim();
  const num = v => v === '' || v == null || isNaN(+v) ? null : +v;
  const kg = v => v == null || v === '' ? '' : Number(v).toLocaleString('en-GB', { maximumFractionDigits:2 }) + ' kg';
  const fmt = s => { if(!s) return ''; const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const day = s => s ? String(s).slice(0, 10) : '';
  const pluralU = (n, u) => { u = String(u || '').trim().toLowerCase().replace(/s$/, ''); if(!u || u === 'kg' || Math.abs(n) === 1) return u; if(/(x|ch|sh)$/.test(u)) return u + 'es'; return u + 's'; };
  const placeKey = p => p ? norm(String(p.name || '').split(' · ')[0]) : '';
  const SITE_LBL = { processing_plant:'Processing plant', cold_storage:'Cold storage', warehouse:'Warehouse', other:'Other' };

  function injectCss(){ if(document.getElementById('jr-css')) return; const s = document.createElement('style'); s.id = 'jr-css'; s.textContent = CSS; document.head.appendChild(s); }
  function toast(m, bad){ const t = document.createElement('div'); t.className = 'jr-toast' + (bad ? ' bad' : ''); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 3200); }
  const ors = (cols, codes) => codes.map(safe).filter(Boolean).flatMap(c => cols.map(k => `${k}.ilike.${c}`)).join(',');

  async function myOrg(db){
    try{
      const { data:{ session } } = await db.auth.getSession(); const uid = session && session.user && session.user.id; if(!uid) return null;
      const { data:p } = await db.from('profiles').select('company_id').eq('id', uid).maybeSingle();
      if(p && p.company_id) return p.company_id;
      const { data:m } = await db.from('company_members').select('company_id,status').eq('user_id', uid);
      const a = (m || []).find(x => (x.status || 'active') === 'active'); return a ? a.company_id : null;
    }catch(e){ return null; }
  }

  /* ───────────── load the whole journey ───────────── */
  async function load(db, rm){
    const J = { rm, codes:new Map(), runs:new Map(), inputs:[], outputs:[], lots:new Map(), ships:new Map(), stays:new Map(), sites:[], missing:false };
    const rootCode = rm.rm_ref || rm.reference || 'Raw material';
    J.root = rootCode;
    J.codes.set(norm(rootCode), { code:rootCode, root:true });
    const addCode = (c, info) => { const k = norm(c); if(!k || J.codes.has(k)) return false; J.codes.set(k, { code:String(c).trim(), ...info }); return true; };

    let frontier = [rootCode], first = true;
    for(let depth = 0; depth < 10 && (frontier.length || first); depth++){
      const next = [];
      // processing steps that used the raw material (first round) or one of the new codes
      let ins = [];
      try{
        if(first){ const { data, error } = await db.from('processing_inputs').select('*').eq('raw_material_id', rm.id); if(error) throw error; ins.push(...(data || [])); }
        if(frontier.length){ const { data, error } = await db.from('processing_inputs').select('*').or(ors(['batch_code'], frontier)); if(error) throw error; ins.push(...(data || [])); }
      }catch(e){ if(/does not exist|schema cache|relation/i.test(e.message || '')) J.missing = true; ins = []; }
      ins = ins.filter(x => !J.inputs.some(y => y.id === x.id));
      J.inputs.push(...ins);
      const runIds = [...new Set(ins.map(x => x.run_id))].filter(id => !J.runs.has(id));
      if(runIds.length){
        const { data:runs } = await db.from('processing_runs').select('*').in('id', runIds).is('deleted_at', null);
        (runs || []).forEach(r => J.runs.set(r.id, r));
        const { data:outs } = await db.from('batch_codes').select('*').in('run_id', runIds).order('line_no');
        (outs || []).filter(o => J.runs.has(o.run_id)).forEach(o => { J.outputs.push(o); if(addCode(o.code, { run:o.run_id })) next.push(o.code); });
        // inputs of these steps that come from other places (another raw material, other codes) are shown, not followed
        const { data:allIns } = await db.from('processing_inputs').select('*').in('run_id', runIds);
        (allIns || []).forEach(x => { if(!J.inputs.some(y => y.id === x.id)) J.inputs.push(x); });
      }
      // shipment lot lines: made from the raw material, or from one of the codes (older records, before processing steps existed)
      let lots = [];
      try{
        if(first){ const { data } = await db.from('shipment_batches').select('*').eq('raw_material_id', rm.id); lots.push(...(data || [])); }
        if(frontier.length){ const { data } = await db.from('shipment_batches').select('*').or(ors(['batch_lot', 'raw_material_ref'], frontier)); lots.push(...(data || [])); }
      }catch(e){}
      lots.forEach(b => {
        if(J.lots.has(b.id)) return; J.lots.set(b.id, b);
        const made = b.raw_material_id === rm.id || (b.raw_material_ref && J.codes.has(norm(b.raw_material_ref)));
        if(made && b.batch_lot && addCode(b.batch_lot, { lot:b.id, from: b.raw_material_id === rm.id ? rootCode : b.raw_material_ref })) next.push(b.batch_lot);
      });
      frontier = next; first = false;
    }
    // shipments carrying these lots
    const sids = [...new Set([...J.lots.values()].map(b => b.shipment_id).filter(Boolean))];
    if(sids.length){ const { data } = await db.from('shipments').select('*').in('id', sids).is('deleted_at', null); (data || []).forEach(s => J.ships.set(s.id, s)); }
    // storage stays of the raw material and of every code
    try{
      const { data:a } = await db.from('storage_stays').select('*').eq('raw_material_id', rm.id); (a || []).forEach(x => J.stays.set(x.id, x));
      const codes = [...J.codes.values()].map(c => c.code);
      if(codes.length){ const { data:b } = await db.from('storage_stays').select('*').or(ors(['batch_lot'], codes)); (b || []).forEach(x => J.stays.set(x.id, x)); }
    }catch(e){}
    // Transport events recorded on the raw material itself (point A to point B)
    J.moves = [];
    try{ const { data } = await db.from('raw_material_catches').select('*').eq('raw_material_id', rm.id).in('event_type', ['Transport', 'Truck Transport']).order('line_no'); J.moves = data || []; }catch(e){}
    // deliveries out of stock (smartuna_patch_stock.sql): of the raw material itself or of any code made from it
    J.deliveries = [];
    try{
      const codes = [...J.codes.values()].map(c => c.code), got = new Map();
      const a = await db.from('stock_moves').select('*').eq('direction', 'out').is('deleted_at', null).eq('raw_material_id', rm.id);
      (a.data || []).forEach(m => got.set(m.id, m));
      if(codes.length){ const b = await db.from('stock_moves').select('*').eq('direction', 'out').is('deleted_at', null).or(ors(['lot_code'], codes)); (b.data || []).forEach(m => got.set(m.id, m)); }
      J.deliveries = [...got.values()];
    }catch(e){}
    try{ const { data } = await db.schema('smartuna').from('v_sites').select('*').order('name'); J.sites = data || []; }catch(e){ J.sites = []; }
    return J;
  }

  /* ───────────── events, in date order ───────────── */
  function siteName(J, kind, id, fallback){ const s = id && J.sites.find(x => x.id === id && (!kind || x.kind === kind)); return s ? s.name : (fallback || ''); }
  function events(J){
    const rm = J.rm, ev = [];
    const subjOf = code => J.codes.get(norm(code)) ? J.codes.get(norm(code)).code : code;
    if(rm.received_date || rm.quantity_kg) ev.push({ kind:'received', date:day(rm.received_date), subjects:[J.root], title:'Received ' + J.root,
      sub:[rm.supplier_name, rm.origin_country, kg(rm.quantity_kg)].filter(Boolean).join(' · ') });
    for(const s of J.stays.values()){
      const subj = s.raw_material_id === rm.id ? J.root : subjOf(s.batch_lot);
      ev.push({ kind:'stored', fac:s.facility_kind, stay:s, date:day(s.date_in), end:day(s.date_out), subjects:[subj],
        place:{ name:s.facility_name, kind:s.facility_kind, id:s.facility_id },
        title:'Stored at ' + (s.facility_name || (s.facility_kind === 'warehouse' ? 'a warehouse' : 'a cold storage')),
        sub:[s.facility_kind === 'warehouse' ? 'Warehouse' : 'Cold storage', kg(s.quantity_kg), s.packages ? s.packages + ' packages' : '', s.temperature_c != null ? s.temperature_c + ' °C' : '', s.reference].filter(Boolean).join(' · '),
        href:s.facility_id ? (s.facility_kind === 'warehouse' ? 'warehouse-detail.html' : 'cold-storage-detail.html') + '?id=' + encodeURIComponent(s.facility_id) : null });
    }
    const outsOf = id => J.outputs.filter(o => o.run_id === id);
    const madeByRun = new Set(J.outputs.map(o => norm(o.code)));
    for(const r of J.runs.values()){
      const ins = J.inputs.filter(x => x.run_id === r.id).sort((a, b) => (a.line_no || 0) - (b.line_no || 0));
      const inCodes = ins.map(x => x.raw_material_id ? (x.raw_material_id === rm.id ? J.root : 'Other raw material') : x.batch_code);
      const plant = r.plant_name || siteName(J, r.plant_kind, r.plant_id);
      ev.push({ kind:'processed', run:r, ins, outs:outsOf(r.id), date:day(r.processing_date), end:day(r.date_end), subjects:inCodes, made:outsOf(r.id).map(o => o.code),
        place: plant ? { name:plant, kind:r.plant_kind, id:r.plant_id } : null,
        title:(r.process_type || 'Processed') + (plant ? ' at ' + plant : ''),
        sub:[r.ref, r.quantity_in_kg != null ? kg(r.quantity_in_kg) + ' in' : '', r.quantity_out_kg != null ? kg(r.quantity_out_kg) + ' out' : '',
             r.quantity_in_kg && r.quantity_out_kg ? 'yield ' + Math.round(r.quantity_out_kg / r.quantity_in_kg * 100) + '%' : ''].filter(Boolean).join(' · '),
        href:r.plant_kind === 'processing_plant' && r.plant_id ? 'processing-plant-detail.html?id=' + encodeURIComponent(r.plant_id) : null });
    }
    // processing that is only implied by a shipment lot line (older records): "made from" with a processing date
    const implied = new Map();
    for(const b of J.lots.values()){
      const from = b.raw_material_id === rm.id ? J.root : (b.raw_material_ref && J.codes.has(norm(b.raw_material_ref)) ? subjOf(b.raw_material_ref) : null);
      if(!from || !b.batch_lot || norm(b.batch_lot) === norm(from) || madeByRun.has(norm(b.batch_lot))) continue;
      const k = norm(from) + '>' + norm(b.batch_lot); if(implied.has(k)) continue;
      const s = J.ships.get(b.shipment_id);
      implied.set(k, { kind:'processed', implied:true, lotRow:b, date:day(b.processing_date) || day(s && (s.departure_date || s.shipment_date)), subjects:[from], made:[b.batch_lot],
        place:null, title:'Processed into ' + b.batch_lot, sub:'Recorded on a shipment lot line' + (s && s.shipment_ref ? ' (' + s.shipment_ref + ')' : '') + '. No processing step yet.' });
    }
    ev.push(...implied.values());
    for(const s of J.ships.values()){
      const lots = [...J.lots.values()].filter(b => b.shipment_id === s.id);
      const subjects = [...new Set(lots.map(b => b.batch_lot && J.codes.has(norm(b.batch_lot)) ? subjOf(b.batch_lot) : (b.raw_material_id === rm.id ? J.root : null)).filter(Boolean))];
      const from = siteName(J, s.origin_site_kind, s.origin_site_id, s.origin_name), to = siteName(J, s.destination_site_kind, s.destination_site_id, s.destination_name);
      ev.push({ kind:'sent', ship:s, mode:s.transport_mode || 'Sea', lots, date:day(s.departure_date || s.shipment_date), end:day(s.arrival_date), subjects,
        from: from ? { name:from, kind:s.origin_site_kind, id:s.origin_site_id } : null, place: to ? { name:to, kind:s.destination_site_kind, id:s.destination_site_id } : null,
        title:'Sent' + (from || to ? ' · ' + [from || '?', to || '?'].join(' → ') : ''),
        sub:[s.shipment_ref, s.transport_mode, s.status, [s.exporter_name, s.importer_name].filter(Boolean).join(' → ')].filter(Boolean).join(' · '),
        href:'shipment-detail.html?id=' + encodeURIComponent(s.id) });
    }
    // Transport events on the raw material: a move with no shipment record of its own
    for(const m of (J.moves || [])){
      const mode = m.transport_mode || 'Truck', page = { cold_storage:'cold-storage-detail.html', warehouse:'warehouse-detail.html', processing_plant:'processing-plant-detail.html' };
      ev.push({ kind:'sent', move:m, mode: /air/i.test(mode) ? 'Air' : /rail/i.test(mode) ? 'Rail' : /^sea$/i.test(mode) ? 'Sea' : 'Road', lots:[], date:day(m.transfer_date), end:day(m.transfer_date_to), subjects:[J.root],
        from: m.from_name ? { name:m.from_name, kind:m.from_kind, id:m.from_id } : null, place: m.to_name ? { name:m.to_name, kind:m.to_kind, id:m.to_id } : null,
        title:'Transport · ' + mode + (m.from_name || m.to_name ? ' · ' + [m.from_name || '?', m.to_name || '?'].join(' → ') : ''),
        sub:[m.carrier_name, m.vehicle_no, m.document_no, m.quantity_kg ? kg(m.quantity_kg) : ''].filter(Boolean).join(' · ') || 'Recorded on the raw material',
        href: page[m.to_kind] && m.to_id ? page[m.to_kind] + '?id=' + encodeURIComponent(m.to_id) : null });
    }
    // deliveries from a site's stock, one row per lot, site and recipient
    const groups = new Map();
    for(const m of (J.deliveries || [])){
      const code = m.lot_code && J.codes.has(norm(m.lot_code)) ? subjOf(m.lot_code) : J.root;
      const k = [m.site_id, norm(code), m.party_kind, m.party_id || norm(m.party_name)].join('|');
      const g = groups.get(k) || { code, m, list:[] }; g.list.push(m); groups.set(k, g);
    }
    for(const g of groups.values()){
      const L = g.list.sort((a, b) => String(a.move_date).localeCompare(String(b.move_date))), m = g.m;
      const tot = L.reduce((t, x) => t + (+x.base_qty || 0), 0), u = m.base_unit || m.unit || '';
      const kgT = L.reduce((t, x) => t + (x.kg != null ? +x.kg : 0), 0);
      const units = tot.toLocaleString('en-GB', { maximumFractionDigits:2 }) + ' ' + pluralU(tot, u);
      const page = { cold_storage:'cold-storage-detail.html', warehouse:'warehouse-detail.html', processing_plant:'processing-plant-detail.html' }[m.party_kind];
      ev.push({ kind:'delivered', date:day(L[0].move_date), end: L.length > 1 ? day(L[L.length - 1].move_date) : '', subjects:[g.code],
        from: m.site_name ? { name:m.site_name, kind:m.site_kind, id:m.site_id } : null,
        title:`Delivered to ${m.party_name || '—'}${m.site_name ? ' from ' + m.site_name : ''}`,
        sub:[L.length + (L.length === 1 ? ' delivery' : ' deliveries'), units, kgT ? kg(kgT) : '', L.map(x => x.reference).filter(Boolean).slice(0, 4).join(', ') + (L.filter(x => x.reference).length > 4 ? ' …' : '')].filter(Boolean).join(' · '),
        href: page && m.party_id ? page + '?id=' + encodeURIComponent(m.party_id) : (m.party_kind === 'company' && m.party_id ? 'organisation.html?id=' + encodeURIComponent(m.party_id) : null) });
    }
    const pri = { received:0, stored:1, processed:2, sent:3, delivered:4 };
    const rank = x => x.move ? 1.5 : pri[x.kind];   // a transport on the processing day brings the raw material to the plant first
    ev.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || rank(a) - rank(b));
    // keep each code after the step that made it, whatever the dates say
    for(let g = 0; g < 40; g++){
      let moved = false;
      for(let i = 0; i < ev.length && !moved; i++){
        const x = ev[i]; if(x.kind !== 'processed') continue;
        const j = ev.findIndex((y, n) => n < i && y !== x && y.kind !== 'received' && y.subjects.some(c => (x.made || []).some(m => norm(m) === norm(c)) && !x.subjects.some(q => norm(q) === norm(c))));
        if(j >= 0){ ev.splice(i, 1); ev.splice(j, 0, x); moved = true; }
      }
      if(!moved) break;
    }
    // moves with no shipment: where each code was last, against where the next step happens
    const at = new Map(), out = [], seen = new Set();
    const gap = (code, a, b, date) => { const k = placeKey(a) + '>' + placeKey(b); if(seen.has(k)) return; seen.add(k);
      out.push({ kind:'gap', date, subjects:[code], a, b, title:'Moved from ' + a.name + ' to ' + b.name, sub:'No shipment recorded between these two places' }); };
    for(const x of ev){
      if(x.kind === 'stored'){ x.subjects.forEach(c => { const p = at.get(norm(c)); if(p && x.place && placeKey(p) !== placeKey(x.place)) gap(c, p, x.place, x.date); at.set(norm(c), x.place); }); }
      else if(x.kind === 'delivered'){ x.subjects.forEach(c => { const p = at.get(norm(c)); if(p && x.from && placeKey(p) !== placeKey(x.from)) gap(c, p, x.from, x.date); }); }
      else if(x.kind === 'sent'){ x.subjects.forEach(c => { const p = at.get(norm(c)); if(p && x.from && placeKey(p) !== placeKey(x.from)) gap(c, p, x.from, x.date); if(x.place) at.set(norm(c), x.place); }); }
      else if(x.kind === 'processed'){
        x.subjects.forEach(c => { const p = at.get(norm(c)); if(p && x.place && placeKey(p) !== placeKey(x.place)) gap(c, p, x.place, x.date); });
        (x.made || []).forEach(c => { const p = x.place || x.subjects.map(q => at.get(norm(q))).find(Boolean); if(p) at.set(norm(c), p); });
        if(x.place) x.subjects.forEach(c => at.set(norm(c), x.place));
      }
      out.push(x);
    }
    return out;
  }

  /* ───────────── date and quantity checks ───────────── */
  function checks(J, ev){
    const W = [], rm = J.rm, rec = day(rm.received_date);
    const same = (a, b) => norm(a) === norm(b);
    for(const x of ev){
      if(x.kind === 'processed' && !x.implied && x.date){
        if(rec && x.subjects.some(c => same(c, J.root)) && x.date < rec) W.push({ t:`${x.title} on ${fmt(x.date)}, before ${J.root} was received (${fmt(rec)}).` });
        const inbound = ev.find(y => y.kind === 'sent' && y.ship && y.end && y.end > x.date && y.place && x.place && placeKey(y.place) === placeKey(x.place) && y.subjects.some(c => x.subjects.some(q => same(q, c))));
        if(inbound) W.push({ t:`${x.title} on ${fmt(x.date)}, but ${inbound.ship.shipment_ref || 'the shipment'} only arrives there on ${fmt(inbound.end)}.` });
      }
      if(x.kind === 'stored' && rec && x.subjects.some(c => same(c, J.root)) && x.date && x.date < rec)
        W.push({ t:`${J.root} is stored at ${x.place.name} from ${fmt(x.date)}, before it was received (${fmt(rec)}).` });
    }
    const stays = ev.filter(x => x.kind === 'stored');
    for(const s of stays){
      const subj = s.subjects[0];
      // sent while still stored
      ev.filter(y => y.kind === 'sent' && y.date && y.subjects.some(c => same(c, subj))).forEach(y => {
        if(s.date && s.end && y.date > s.date && y.date < s.end)
          W.push({ t:`${y.ship ? (y.ship.shipment_ref || 'A shipment') : 'A transport'} leaves on ${fmt(y.date)}, while ${subj} is recorded at ${s.place.name} until ${fmt(s.end)}.` });
      });
      // processed somewhere else while still stored here
      ev.filter(y => y.kind === 'processed' && !y.implied && y.date && y.place && placeKey(y.place) !== placeKey(s.place) && y.subjects.some(c => same(c, subj))).forEach(y => {
        if(s.date && s.end && y.date >= s.date && y.date < s.end)
          W.push({ t:`${y.title} on ${fmt(y.date)}, while ${subj} is recorded at ${s.place.name} until ${fmt(s.end)}.` });
      });
      // overlapping stays
      stays.filter(o => o !== s && o.stay.id > s.stay.id && same(o.subjects[0], subj) && s.date && o.date).forEach(o => {
        const sEnd = s.end || '9999', oEnd = o.end || '9999';
        if(s.date < oEnd && o.date < sEnd) W.push({ t:`${subj} is in two places at once: ${s.place.name} (${fmt(s.date)}${s.end ? ' to ' + fmt(s.end) : ', no date out'}) and ${o.place.name} (${fmt(o.date)}${o.end ? ' to ' + fmt(o.end) : ', no date out'}).` });
      });
      // open stay with a later step
      if(!s.end && s.date){
        const nx = ev.find(y => y !== s && y.kind !== 'gap' && y.date && y.date >= s.date && y.subjects.some(c => same(c, subj)) && y.kind !== 'received');
        if(nx) W.push({ t:`${subj} has no date out at ${s.place.name}. The next step is on ${fmt(nx.date)}.`, fix:{ stay:s.stay.id, date:nx.date } });
      }
    }
    // quantity
    const usedKg = J.inputs.filter(x => x.raw_material_id === rm.id && J.runs.has(x.run_id)).reduce((t, x) => t + (+x.quantity_kg || 0), 0);
    if(rm.quantity_kg && usedKg > +rm.quantity_kg + 0.001) W.push({ t:`Processing steps use ${kg(usedKg)} of ${J.root}, more than the ${kg(rm.quantity_kg)} received.` });
    ev.filter(x => x.kind === 'processed' && x.implied).forEach(x => W.push({ t:`${x.made[0]} was made from ${x.subjects[0]}, but only a shipment lot line says so. Add the processing step to record where and when.`, add:{ from:x.subjects[0], to:x.made[0], date:x.date } }));
    return { W, usedKg };
  }

  /* ───────────── render ───────────── */
  function mount(host, opt){
    injectCss();
    const st = { db:opt.db, rm:opt.rm, J:null, host };
    host.innerHTML = `<div class="jr"><div class="jr-empty">Loading the journey…</div></div>`;
    refresh(st);
    return { refresh:() => refresh(st), addProcessing:(pre) => openModal(st, null, pre) };
  }
  async function refresh(st){
    try{ st.J = await load(st.db, st.rm); paint(st); }
    catch(e){ console.error(e); st.host.innerHTML = `<div class="jr"><div class="jr-empty">The journey could not be loaded: ${esc(e.message || e)}</div></div>`; }
  }
  function chip(code, cls){
    return `<span class="jr-chip ${cls || ''}">${esc(code)}<button type="button" data-jr="from" data-code="${esc(code)}" title="Add processing from ${esc(code)}">${IC.plus}</button><a href="supply-chain-map.html?lot=${encodeURIComponent(code)}" title="Trace ${esc(code)} on the supply chain map">${IC.map}</a></span>`;
  }
  function paint(st){
    const J = st.J, ev = events(J), { W, usedKg } = checks(J, ev), rm = J.rm;
    st.ev = ev;
    const codes = [...J.codes.values()].filter(c => !c.root);
    const rq = +rm.quantity_kg || 0, left = rq ? rq - usedKg : null;
    const kpis = `<div class="jr-kpis">
      <div class="jr-k"><span>Received</span><b>${rq ? kg(rq) : '—'}</b></div>
      <div class="jr-k"><span>Processed</span><b>${usedKg ? kg(usedKg) : '—'}</b></div>
      <div class="jr-k${left != null && left < 0 ? ' warn' : ''}"><span>Not yet processed</span><b>${left != null ? kg(left) : '—'}</b></div>
      <div class="jr-k"><span>Batch codes</span><b>${codes.length}</b></div></div>`;
    const warns = W.length ? `<div class="jr-warns">${W.map((w, i) => `<div class="jr-w">${IC.warn}<div>${esc(w.t)}</div>${w.fix ? `<button class="jr-btn sm" data-jr="fix" data-i="${i}">Set date out to ${esc(fmt(w.fix.date))}</button>` : ''}${w.add ? `<button class="jr-btn sm" data-jr="addimp" data-i="${i}">Add processing step</button>` : ''}</div>`).join('')}</div>` : '';
    const row = x => {
      const ic = x.kind === 'stored' ? IC[x.fac] || IC.cold_storage : x.kind === 'sent' ? IC[x.mode] || IC.Road : IC[x.kind];
      const kd = { received:'Received', stored:'Stored', sent:'Sent', delivered:'Delivered from stock', processed:x.implied ? 'Processed (from a lot line)' : 'Processed', gap:'Not recorded' }[x.kind];
      const dates = x.date ? `${fmt(x.date)}${x.end && x.end !== x.date ? `<span>to ${fmt(x.end)}</span>` : (x.kind === 'stored' ? '<span>no date out</span>' : '')}` : '<span>no date</span>';
      let chips = '';
      if(x.kind === 'processed') chips = `<div class="jr-chips">${x.subjects.map(c => `<span class="jr-chip in">${esc(c)}</span>`).join('')}<span class="jr-arrow">→</span>${(x.made || []).map(c => chip(c)).join('') || '<span class="jr-sb">no batch codes</span>'}</div>`;
      else if(x.kind === 'sent' || x.kind === 'stored' || x.kind === 'delivered') chips = x.subjects.length ? `<div class="jr-chips">${x.subjects.map(c => chip(c, 'in')).join('')}</div>` : '';
      const act = x.kind === 'processed' && !x.implied ? `<div class="jr-act"><button class="jr-btn sm" data-jr="edit" data-id="${esc(x.run.id)}">${IC.edit}Edit</button></div>`
        : x.kind === 'gap' ? `<div class="jr-act"><a class="jr-btn sm" href="shipment-form.html">${IC.plus}Add shipment</a></div>`
        : x.implied ? `<div class="jr-act"><button class="jr-btn sm" data-jr="addimp2" data-from="${esc(x.subjects[0])}" data-to="${esc(x.made[0])}" data-date="${esc(x.date || '')}">${IC.plus}Add step</button></div>` : '<div></div>';
      const tt = x.href ? `<a href="${x.href}">${esc(x.title)}</a>` : esc(x.title);
      return `<div class="jr-ev ${x.kind}"><div class="jr-ic ${x.kind} ${x.fac || ''}">${ic}</div><div class="jr-dt">${dates}</div>
        <div class="jr-bd"><div class="jr-kd">${kd}</div><div class="jr-tt">${tt}</div>${x.sub ? `<div class="jr-sb">${esc(x.sub)}</div>` : ''}${chips}</div>${act}</div>`;
    };
    const miss = J.missing ? `<div class="jr-warns"><div class="jr-w">${IC.warn}<div>Processing steps are not set up yet. Run smartuna_patch_processing.sql in Supabase to add them.</div></div></div>` : '';
    st.host.innerHTML = `<div class="jr">${miss}<div class="jr-top">${kpis}
      <button class="jr-btn pri" data-jr="add">${IC.plus}Add processing</button>
      <a class="jr-btn" href="supply-chain-map.html?lot=${encodeURIComponent(J.root)}">${IC.map}Map</a></div>
      ${warns}<div class="jr-tl">${ev.length ? ev.map(row).join('') : '<div class="jr-empty">Nothing recorded yet. Add where it was stored, the shipments that sent it, and each processing step.</div>'}</div></div>`;
    st.W = W;
    st.host.querySelectorAll('[data-jr]').forEach(b => b.onclick = e => {
      e.preventDefault(); const k = b.dataset.jr;
      if(k === 'add') openModal(st, null, {});
      else if(k === 'from') openModal(st, null, { from:b.dataset.code });
      else if(k === 'edit') openModal(st, b.dataset.id, {});
      else if(k === 'fix') fixStay(st, W[+b.dataset.i].fix);
      else if(k === 'addimp'){ const a = W[+b.dataset.i].add; openModal(st, null, { from:a.from, to:a.to, date:a.date }); }
      else if(k === 'addimp2') openModal(st, null, { from:b.dataset.from, to:b.dataset.to, date:b.dataset.date });
    });
  }
  async function fixStay(st, f){
    const { error } = await st.db.from('storage_stays').update({ date_out:f.date }).eq('id', f.stay);
    if(error) return toast('Could not save: ' + error.message, true);
    toast('Date out set'); refresh(st);
  }

  /* ───────────── add / edit a processing step ───────────── */
  function openModal(st, runId, pre){
    const J = st.J; if(!J) return;
    const run = runId ? J.runs.get(runId) : null;
    const known = [...J.codes.values()].map(c => c.code);
    const M = {
      process_type: run ? run.process_type || '' : '', processing_date: run ? day(run.processing_date) : (pre.date || ''), date_end: run ? day(run.date_end) : '',
      plant: run ? (run.plant_name || siteName(J, run.plant_kind, run.plant_id)) : '', plant_kind: run ? run.plant_kind : null, plant_id: run ? run.plant_id : null,
      ref: run ? run.ref || '' : '', notes: run ? run.notes || '' : '',
      ins: run ? J.inputs.filter(x => x.run_id === run.id).sort((a, b) => (a.line_no || 0) - (b.line_no || 0)).map(x => ({ code: x.raw_material_id === J.rm.id ? J.root : (x.batch_code || ''), rmId:x.raw_material_id, kg: x.quantity_kg ?? '' }))
               : [{ code: pre.from || J.root, kg:'' }],
      outs: run ? J.outputs.filter(o => o.run_id === run.id).map(o => ({ code:o.code, kg:o.quantity_kg ?? '', packages:o.packages ?? '', form:o.product_form || '' }))
                : (pre.to ? [{ code:pre.to, kg:'', packages:'', form:'' }] : [{ code:'', kg:'', packages:'', form:'' }]),
    };
    const siteLbl = s => `${s.name} · ${SITE_LBL[s.kind] || 'Site'}`;
    const sites = J.sites.filter(s => String(s.status || 'Active').toLowerCase() !== 'inactive');
    if(M.plant_id){ const s = sites.find(x => x.id === M.plant_id); if(s) M.plant = siteLbl(s); }
    const mask = document.createElement('div'); mask.className = 'jr-mask';
    const yr = (M.processing_date || new Date().toISOString()).slice(0, 4);
    mask.innerHTML = `<div class="jr-mod" role="dialog" aria-modal="true" aria-label="Processing step">
      <div class="jr-mh"><h3>${run ? 'Edit processing step' : 'Add processing step'}</h3><button class="jr-x" data-m="close" aria-label="Close">${IC.x}</button></div>
      <div class="jr-mb">
        <div class="jr-g">
          <div class="jr-f s2"><label>What was done</label><input class="jr-in" id="jrType" placeholder="e.g. Peeling and cleaning" value="${esc(M.process_type)}"></div>
          <div class="jr-f"><label>Processing date</label><input class="jr-in" type="date" id="jrDate" value="${esc(M.processing_date)}"></div>
          <div class="jr-f"><label>End date (optional)</label><input class="jr-in" type="date" id="jrEnd" value="${esc(M.date_end)}"></div>
          <div class="jr-f s2"><label>Where (processing plant or site)</label><input class="jr-in" id="jrPlant" placeholder="Search your sites, or type a name" value="${esc(M.plant)}"></div>
          <div class="jr-f"><label>Reference (optional)</label><input class="jr-in" id="jrRef" placeholder="e.g. PR-2026-0004" value="${esc(M.ref)}"></div>
        </div>
        <div><div class="jr-sec">Went in <small>The raw material, or batch codes from an earlier step</small></div>
          <div class="jr-rh" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr) 34px;margin:8px 0 4px"><span>Raw material or batch code</span><span>Kg</span><span></span></div>
          <div class="jr-rows" id="jrIns"></div>
          <div class="jr-tools" style="margin-top:8px"><button class="jr-btn sm" data-m="addIn">${IC.plus}Add input</button><span class="jr-bal" id="jrBal"></span></div></div>
        <div><div class="jr-sec">Came out <small>New batch codes, or keep the same code</small></div>
          <div class="jr-rh" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,1.6fr) 34px;margin:8px 0 4px"><span>Batch code</span><span>Kg</span><span>Packages</span><span>Product form</span><span></span></div>
          <div class="jr-rows" id="jrOuts"></div>
          <div class="jr-tools" style="margin-top:8px">
            <button class="jr-btn sm" data-m="addOut">${IC.plus}Add batch code</button>
            <button class="jr-btn sm" data-m="same">Keep the same code</button>
            <span class="jr-gen">Number them <input id="jrPre" value="PL-${yr}-BT-" aria-label="Code prefix"><input class="n" id="jrN" type="number" min="1" max="200" value="3" aria-label="How many"><button class="jr-btn sm" data-m="gen">Make codes</button></span>
          </div></div>
        <div class="jr-f s4"><label>Notes (optional)</label><textarea class="jr-in" id="jrNotes" placeholder="What happened in this step">${esc(M.notes)}</textarea></div>
      </div>
      <div class="jr-mf"><span class="jr-err" id="jrErr"></span>${run ? `<button class="jr-btn del" data-m="del">${IC.trash}Delete step</button>` : ''}<button class="jr-btn" data-m="close">Cancel</button><button class="jr-btn pri" data-m="save">Save step</button></div>
    </div>`;
    document.body.appendChild(mask);
    const $m = s => mask.querySelector(s);
    const sync = () => {
      M.process_type = $m('#jrType').value; M.processing_date = $m('#jrDate').value; M.date_end = $m('#jrEnd').value; M.plant = $m('#jrPlant').value;
      M.ref = $m('#jrRef').value; M.notes = $m('#jrNotes').value;
      M.ins = [...mask.querySelectorAll('#jrIns .jr-r')].map((r, i) => ({ ...M.ins[i], code:r.querySelector('[data-k=code]').value, kg:r.querySelector('[data-k=kg]').value }));
      M.outs = [...mask.querySelectorAll('#jrOuts .jr-r')].map(r => ({ code:r.querySelector('[data-k=code]').value, kg:r.querySelector('[data-k=kg]').value, packages:r.querySelector('[data-k=pk]').value, form:r.querySelector('[data-k=form]').value }));
    };
    const bal = () => {
      const i = M.ins.reduce((t, x) => t + (+x.kg || 0), 0), o = M.outs.reduce((t, x) => t + (+x.kg || 0), 0), b = $m('#jrBal');
      b.className = 'jr-bal' + (i && o > i ? ' bad' : '');
      b.textContent = i || o ? `${kg(i) || '0 kg'} in · ${kg(o) || '0 kg'} out${i && o ? ' · yield ' + Math.round(o / i * 100) + '%' : ''}${i && o > i ? ' · more out than in' : ''}` : '';
    };
    const paintRows = () => {
      $m('#jrIns').innerHTML = M.ins.map((x, i) => `<div class="jr-r i"><input class="jr-in" data-k="code" placeholder="${esc(J.root)}" value="${esc(x.code)}" aria-label="Input ${i + 1}"><input class="jr-in" data-k="kg" type="number" step="any" min="0" placeholder="Kg" value="${esc(x.kg)}" aria-label="Kg in"><button class="jr-rm" data-m="rmIn" data-i="${i}" aria-label="Remove input">${IC.x}</button></div>`).join('');
      $m('#jrOuts').innerHTML = M.outs.map((x, i) => `<div class="jr-r o"><input class="jr-in" data-k="code" placeholder="e.g. PL-${yr}-BT-001" value="${esc(x.code)}" aria-label="Batch code ${i + 1}"><input class="jr-in" data-k="kg" type="number" step="any" min="0" placeholder="Kg" value="${esc(x.kg)}" aria-label="Kg out"><input class="jr-in" data-k="pk" type="number" min="0" placeholder="0" value="${esc(x.packages)}" aria-label="Packages"><input class="jr-in" data-k="form" placeholder="e.g. Peeled and cleaned, frozen" value="${esc(x.form)}" aria-label="Product form"><button class="jr-rm" data-m="rmOut" data-i="${i}" aria-label="Remove batch code">${IC.x}</button></div>`).join('');
      mask.querySelectorAll('#jrIns [data-k=code]').forEach(inp => SmtCombo(inp, { free:true, minWidth:260, items:() => known.map(c => ({ value:c, label:c, tag: norm(c) === norm(J.root) ? 'Raw material' : 'Batch code' })) }));
      bal();
    };
    paintRows();
    SmtCombo($m('#jrType'), { free:true, minWidth:240, items:() => PROCESS_TYPES.map(t => ({ value:t, label:t })) });
    SmtCombo($m('#jrPlant'), { free:true, minWidth:380, groups:[['processing_plant','Plants'], ['cold_storage','Cold storages'], ['warehouse','Warehouses']],
      items:() => sites.map(s => ({ value:siteLbl(s), label:s.name, tag:SITE_LBL[s.kind] || 'Site', group:s.kind, sub:[s.owner_name ? 'Owned by ' + s.owner_name : '', s.city, s.country].filter(Boolean).join(' · ') })) });
    mask.addEventListener('input', e => { if(e.target.closest('.jr-r')){ sync(); bal(); } });
    const close = () => { mask.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if(e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    mask.addEventListener('mousedown', e => { if(e.target === mask) close(); });
    mask.addEventListener('click', async e => {
      const b = e.target.closest('[data-m]'); if(!b) return; const k = b.dataset.m;
      if(k === 'close') return close();
      sync();
      if(k === 'addIn'){ M.ins.push({ code:'', kg:'' }); paintRows(); }
      else if(k === 'rmIn'){ M.ins.splice(+b.dataset.i, 1); if(!M.ins.length) M.ins.push({ code:'', kg:'' }); paintRows(); }
      else if(k === 'addOut'){ M.outs.push({ code:'', kg:'', packages:'', form:'' }); paintRows(); }
      else if(k === 'rmOut'){ M.outs.splice(+b.dataset.i, 1); if(!M.outs.length) M.outs.push({ code:'', kg:'', packages:'', form:'' }); paintRows(); }
      else if(k === 'same'){ const c = (M.ins.find(x => x.code.trim()) || {}).code; if(!c) return; M.outs = M.outs.filter(x => x.code.trim()); if(!M.outs.some(x => norm(x.code) === norm(c))) M.outs.push({ code:c.trim(), kg:'', packages:'', form:'' }); paintRows(); }
      else if(k === 'gen'){
        const p = $m('#jrPre').value.trim(), n = Math.max(1, Math.min(200, parseInt($m('#jrN').value, 10) || 1));
        const used = new Set(M.outs.map(x => norm(x.code))); M.outs = M.outs.filter(x => x.code.trim());
        let i = 1, added = 0; while(added < n && i < 1000){ const c = p + String(i).padStart(3, '0'); if(!used.has(norm(c))){ M.outs.push({ code:c, kg:'', packages:'', form:'' }); added++; } i++; }
        paintRows();
      }
      else if(k === 'del'){ if(!confirm('Delete this processing step and its batch codes?')) return;
        const { error } = await st.db.from('processing_runs').update({ deleted_at:new Date().toISOString() }).eq('id', run.id);
        if(error) return ($m('#jrErr').textContent = 'Could not delete: ' + error.message);
        close(); toast('Processing step deleted'); refresh(st); }
      else if(k === 'save') save();
    });
    async function save(){
      const err = m => { $m('#jrErr').textContent = m; };
      const ins = M.ins.filter(x => x.code.trim()), outs = M.outs.filter(x => x.code.trim());
      if(!M.processing_date) return err('Add the processing date.');
      if(!ins.length) return err('Add what went in: the raw material or a batch code.');
      if(!outs.length) return err('Add at least one batch code that came out, or keep the same code.');
      const dup = outs.map(x => norm(x.code)).find((c, i, a) => a.indexOf(c) !== i); if(dup) return err('The batch code ' + dup.toUpperCase() + ' is listed twice.');
      if(M.date_end && M.date_end < M.processing_date) return err('The end date is before the processing date.');
      const site = sites.find(s => siteLbl(s) === M.plant.trim());
      const qin = ins.reduce((t, x) => t + (+x.kg || 0), 0), qout = outs.reduce((t, x) => t + (+x.kg || 0), 0);
      const rec = { process_type:M.process_type.trim() || null, processing_date:M.processing_date, date_end:M.date_end || null,
        plant_kind: site ? site.kind : (M.plant.trim() ? 'other' : null), plant_id: site ? site.id : null, plant_name: site ? site.name : (M.plant.trim() || null),
        country: site ? site.country || null : null, ref:M.ref.trim() || null, notes:M.notes.trim() || null,
        quantity_in_kg: ins.some(x => num(x.kg) != null) ? qin : null, quantity_out_kg: outs.some(x => num(x.kg) != null) ? qout : null };
      const btn = $m('[data-m=save]'); btn.disabled = true; btn.textContent = 'Saving…';
      try{
        let id = run && run.id;
        if(id){ const { error } = await st.db.from('processing_runs').update(rec).eq('id', id); if(error) throw error;
          const d1 = await st.db.from('processing_inputs').delete().eq('run_id', id); if(d1.error) throw d1.error;
          const d2 = await st.db.from('batch_codes').delete().eq('run_id', id); if(d2.error) throw d2.error; }
        else{ rec.organisation_id = J.rm.organisation_id || await myOrg(st.db);
          const { data, error } = await st.db.from('processing_runs').insert(rec).select('id'); if(error) throw error; id = data[0].id; }
        const inRows = ins.map((x, i) => { const isRm = norm(x.code) === norm(J.root);
          return { run_id:id, line_no:i + 1, raw_material_id: isRm ? J.rm.id : (x.rmId && !isRm ? x.rmId : null), batch_code: isRm ? null : x.code.trim(), quantity_kg:num(x.kg) }; });
        const r1 = await st.db.from('processing_inputs').insert(inRows); if(r1.error) throw r1.error;
        const outRows = outs.map((x, i) => ({ run_id:id, line_no:i + 1, code:x.code.trim(), quantity_kg:num(x.kg), packages: num(x.packages) != null ? Math.round(num(x.packages)) : null, product_form:x.form.trim() || null }));
        const r2 = await st.db.from('batch_codes').insert(outRows); if(r2.error) throw r2.error;
        close(); toast(run ? 'Processing step saved' : 'Processing step added'); refresh(st);
      }catch(e){
        btn.disabled = false; btn.textContent = 'Save step';
        err(/does not exist|schema cache/i.test(e.message || '') ? 'Processing steps are not set up yet. Run smartuna_patch_processing.sql first.' : 'Could not save: ' + (e.message || e));
      }
    }
    setTimeout(() => $m(pre.from || run ? '#jrType' : '#jrType').focus(), 50);
  }

  /* ───── house picker: replaces the browser's own suggestion lists (datalist) ─────
     SmtCombo(input, { items:()=>[{value,label,sub,tag,group}], groups:[[key,label]], free:true, onPick(item) }) */
  if(!window.SmtCombo){
    const CCSS = `
    .smc{position:fixed;z-index:9700;background:#fff;border:1px solid var(--line,#e6e8ec);border-radius:16px;box-shadow:0 18px 48px rgba(20,22,26,.16);font-family:Poppins,system-ui,sans-serif;font-weight:300;color:var(--ink,#14161a);overflow:hidden;animation:smcIn .18s cubic-bezier(.16,1,.3,1) both}
    @keyframes smcIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
    .smc-g{display:flex;gap:4px;padding:8px 8px 6px;border-bottom:1px solid var(--line,#eef0f3);overflow-x:auto;scrollbar-width:none}
    .smc-g button{border:0;background:none;font:inherit;font-size:11.5px;font-weight:300;color:var(--muted,#6b7380);height:26px;padding:0 10px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
    .smc-g button:hover{color:var(--ink,#14161a)}
    .smc-g button.on{background:var(--low-bg,#edf3fe);color:var(--accent,#2f6fed)}
    .smc-l{max-height:280px;overflow:auto;padding:6px}
    .smc-i{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:8px 10px;border-radius:11px;cursor:pointer}
    .smc-i.on{background:var(--low-bg,#edf3fe)}
    .smc-i .n{font-size:13px;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .smc-i .n mark{background:none;color:var(--accent,#2f6fed)}
    .smc-i .t{font-family:var(--mono,Consolas,monospace);font-size:10px;color:var(--muted,#6b7380);background:var(--page,#f4f5f7);border-radius:999px;padding:2px 8px;white-space:nowrap}
    .smc-i .s{grid-column:1/-1;font-size:11.5px;color:var(--muted,#6b7380);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .smc-e{padding:12px 10px;font-size:12px;color:var(--muted,#6b7380)}
    .smc-f{font-size:12.5px;color:var(--accent,#2f6fed)}`;
    const st = document.createElement('style'); st.textContent = CCSS; document.head.appendChild(st);
    const escC = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const hl = (t, q) => { const s = escC(t); if(!q) return s; const i = String(t).toLowerCase().indexOf(q); return i < 0 ? s : escC(String(t).slice(0, i)) + '<mark>' + escC(String(t).slice(i, i + q.length)) + '</mark>' + escC(String(t).slice(i + q.length)); };
    window.SmtCombo = function(input, o){
      if(!input || input._smc) return; input._smc = true;
      input.setAttribute('autocomplete', 'off'); input.removeAttribute('list');
      input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-autocomplete', 'list');
      let box = null, grp = 'all', act = 0, shown = [], typed = false;
      const place = () => { if(!box) return; const r = input.getBoundingClientRect(), w = Math.max(r.width, o.minWidth || 260);
        const below = window.innerHeight - r.bottom, up = below < 240 && r.top > below;
        box.style.left = Math.min(r.left, window.innerWidth - w - 8) + 'px'; box.style.width = w + 'px';
        if(up){ box.style.top = ''; box.style.bottom = (window.innerHeight - r.top + 6) + 'px'; } else { box.style.bottom = ''; box.style.top = (r.bottom + 6) + 'px'; } };
      const close = () => { if(box){ box.remove(); box = null; input.setAttribute('aria-expanded', 'false'); window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); } };
      const pick = it => { input.value = it.value; input._pick = it.raw || it; input.dispatchEvent(new Event('input', { bubbles:true })); input.dispatchEvent(new Event('change', { bubbles:true })); close(); o.onPick && o.onPick(it); };
      const paint = () => {
        const q = typed ? input.value.trim().toLowerCase() : '', all = (typeof o.items === 'function' ? o.items() : o.items) || [];
        shown = all.filter(it => (grp === 'all' || it.group === grp) && (!q || q.split(/\s+/).every(w => [it.label || it.value, it.sub, it.tag].some(x => String(x || '').toLowerCase().includes(w))))).slice(0, 200);
        if(act >= shown.length) act = 0;
        const free = o.free && q && !all.some(it => String(it.value).toLowerCase() === q);
        const groups = o.groups ? `<div class="smc-g">${[['all','All'], ...o.groups].map(([k, l]) => `<button type="button" data-g="${k}" class="${k === grp ? 'on' : ''}">${escC(l)}</button>`).join('')}</div>` : '';
        box.innerHTML = groups + `<div class="smc-l" role="listbox">${shown.map((it, i) => `<div class="smc-i${i === act ? ' on' : ''}" role="option" aria-selected="${i === act}" data-i="${i}"><span class="n">${hl(it.label || it.value, q)}</span>${it.tag ? `<span class="t">${escC(it.tag)}</span>` : ''}${it.sub ? `<span class="s">${escC(it.sub)}</span>` : ''}</div>`).join('')}
          ${!shown.length ? `<div class="smc-e">${free ? '' : (o.empty || 'No matches')}</div>` : ''}${free ? `<div class="smc-i" data-free="1"><span class="n smc-f">Use “${escC(input.value.trim())}”</span></div>` : ''}</div>`;
        box.querySelector('.smc-i.on')?.scrollIntoView({ block:'nearest' });
      };
      const open = () => { if(box){ paint(); return; } box = document.createElement('div'); box.className = 'smc'; document.body.appendChild(box);
        input.setAttribute('aria-expanded', 'true'); place(); paint(); window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
        box.addEventListener('mousedown', e => { e.preventDefault(); const g = e.target.closest('[data-g]'); if(g){ grp = g.dataset.g; act = 0; paint(); return; }
          const f = e.target.closest('[data-free]'); if(f){ close(); input._pick = null; o.onPick && o.onPick(null); return; }
          const r = e.target.closest('[data-i]'); if(r) pick(shown[+r.dataset.i]); });
        box.addEventListener('mousemove', e => { const r = e.target.closest('[data-i]'); if(r && +r.dataset.i !== act){ act = +r.dataset.i; box.querySelectorAll('.smc-i').forEach((x, i) => x.classList.toggle('on', x.dataset.i == act)); } }); };
      input._smcRefresh = () => { if(box) paint(); };
      input.addEventListener('click', () => { if(!box){ typed = false; open(); } });
      input.addEventListener('input', e => { if(!e.isTrusted) return; typed = true; input._pick = null; act = 0; open(); });
      input.addEventListener('blur', () => setTimeout(close, 120));
      input.addEventListener('keydown', e => {
        if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); if(!box) open(); act = Math.max(0, Math.min(shown.length - 1, act + (e.key === 'ArrowDown' ? 1 : -1))); paint(); }
        else if(e.key === 'Enter' && box){ if(shown[act]){ e.preventDefault(); pick(shown[act]); } else close(); }
        else if(e.key === 'Escape' && box){ e.preventDefault(); e.stopPropagation(); close(); }
        else if(e.key === 'Tab') close();
      }, true);
    };
  }

  window.RmJourney = { mount, load, events, checks };
})();
