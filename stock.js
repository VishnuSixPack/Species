/* ═══════════════════════════════════════════════════════════════════
   SmarTuna · Stock at a site (cold storage, warehouse, processing plant)
   Lots held at the site with their balance, stock in, deliveries out, adjustments,
   and what is on its way in (shipments arriving here, storage stays, deliveries
   from other sites, batch codes made here).

   SiteStock.mount(cardElement, { db, kind:'cold_storage'|'warehouse'|'processing_plant', id, name })
   Needs smartuna_patch_stock.sql.

   Units: every lot counts in one base unit (can, carton, bag, piece, kg …). It can have
   pack sizes (1 carton = 24 cans, 1 pallet = 60 cartons) and a kg per unit. Movements are
   entered in any of these and stored in base units, so the balance shows in all of them.
   ═══════════════════════════════════════════════════════════════════ */
(function(){
  if(window.SiteStock) return;
  const CSS = `
  .st{font-family:Poppins,system-ui,sans-serif;font-weight:300;color:var(--ink,#14161a)}
  .st *{box-sizing:border-box}
  .st-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 14px}
  .st-seg{display:inline-flex;position:relative;background:var(--page,#f4f5f7);border-radius:999px;padding:3px}
  .st-seg button{position:relative;z-index:1;border:0;background:none;font:inherit;font-size:12px;font-weight:300;color:var(--muted,#6b7380);height:30px;padding:0 14px;border-radius:999px;cursor:pointer;transition:color .2s;white-space:nowrap}
  .st-seg button.on{color:var(--ink,#14161a)}
  .st-seg button .n{font-family:var(--mono,Consolas,monospace);font-size:10.5px;margin-left:5px;color:var(--faint,#9aa1ad)}
  .st-seg button .n.hot{color:#fff;background:var(--accent,#2f6fed);border-radius:999px;padding:1px 6px}
  .st-seg .pill{position:absolute;top:3px;bottom:3px;left:0;background:#fff;border-radius:999px;box-shadow:0 1px 3px rgba(20,22,26,.12);transition:transform .3s cubic-bezier(.16,1,.3,1),width .3s cubic-bezier(.16,1,.3,1)}
  .st-sp{flex:1}
  .st-q{height:34px;border:1px solid var(--line,#e6e8ec);border-radius:999px;padding:0 14px;font:inherit;font-size:12.5px;font-weight:300;width:200px;outline:none}
  .st-q:focus{border-color:var(--accent,#2f6fed)}
  .st-btn{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 15px;border-radius:999px;border:1px solid var(--line,#e6e8ec);background:#fff;color:var(--ink,#14161a);font:inherit;font-size:12.5px;font-weight:300;cursor:pointer;transition:all .2s;white-space:nowrap;text-decoration:none}
  .st-btn:hover{border-color:var(--accent,#2f6fed);color:var(--accent,#2f6fed)}
  .st-btn.pri{background:var(--accent,#2f6fed);border-color:var(--accent,#2f6fed);color:#fff}.st-btn.pri:hover{filter:brightness(1.07);color:#fff}
  .st-btn.sm{height:28px;padding:0 11px;font-size:11.5px}
  .st-btn.ghost{border-color:transparent;background:none}.st-btn.ghost:hover{border-color:var(--line,#e6e8ec)}
  .st-btn svg{width:14px;height:14px}
  .st-btn:disabled{opacity:.5;cursor:default}
  .st-list{display:flex;flex-direction:column;gap:8px;max-height:560px;overflow:auto;padding-right:2px}
  .st-lot{border:1px solid var(--line,#e6e8ec);border-radius:16px;background:#fff;animation:stIn .35s cubic-bezier(.16,1,.3,1) both}
  @keyframes stIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  .st-row{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1.4fr) minmax(0,1.3fr) auto;gap:14px;align-items:center;padding:12px 14px}
  .st-code{font-family:var(--mono,Consolas,monospace);font-size:12.5px}
  .st-code a{color:inherit;text-decoration:none}.st-code a:hover{color:var(--accent,#2f6fed)}
  .st-sub{font-size:11.5px;color:var(--muted,#6b7380);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .st-bal{font-size:15px;font-weight:400}
  .st-bal.zero{color:var(--faint,#9aa1ad)}
  .st-bal small{display:block;font-size:11px;font-weight:300;color:var(--muted,#6b7380);margin-top:1px}
  .st-meter{height:4px;border-radius:4px;background:var(--page,#f0f2f5);margin-top:6px;overflow:hidden}
  .st-meter i{display:block;height:100%;background:var(--accent,#2f6fed);border-radius:4px;transition:width .5s cubic-bezier(.16,1,.3,1)}
  .st-last{font-size:11.5px;color:var(--muted,#6b7380)}
  .st-last b{font-weight:400;color:var(--ink,#14161a);display:block;font-size:12px}
  .st-act{display:flex;gap:6px;align-items:center}
  .st-led{border-top:1px solid var(--line,#eef0f3);padding:6px 14px 12px}
  .st-led table{width:100%;border-collapse:collapse;font-size:12px}
  .st-led th{font-family:var(--mono,Consolas,monospace);font-size:10px;font-weight:400;color:var(--faint,#9aa1ad);text-align:left;padding:8px 6px;text-transform:uppercase;letter-spacing:.05em}
  .st-led td{padding:8px 6px;border-top:1px solid var(--line,#f1f2f4);vertical-align:top}
  .st-led td.n{text-align:right;font-family:var(--mono,Consolas,monospace);font-size:11.5px;white-space:nowrap}
  .st-led .in{color:#1f8a4c}.st-led .out{color:#b4235a}.st-led .adj{color:#a15c07}
  .st-led .x{border:0;background:none;color:var(--faint,#9aa1ad);cursor:pointer;padding:2px;border-radius:6px}.st-led .x:hover{color:#c53030;background:#fdeceb}
  .st-inc{display:grid;grid-template-columns:38px minmax(0,1fr) auto;gap:12px;align-items:center;padding:11px 14px;border:1px dashed var(--accent-line,#cddcf8);border-radius:16px;background:#fbfcff}
  .st-inc .ic{width:36px;height:36px;border-radius:12px;display:grid;place-items:center;background:var(--low-bg,#edf3fe);color:var(--accent,#2f6fed)}
  .st-inc .ic svg{width:17px;height:17px}
  .st-inc .t{font-size:13px;font-weight:400}.st-inc .s{font-size:11.5px;color:var(--muted,#6b7380);margin-top:1px}
  .st-empty{padding:18px;border:1px dashed var(--line,#e6e8ec);border-radius:16px;color:var(--muted,#6b7380);font-size:12.5px;text-align:center}
  .st-warn{display:flex;gap:10px;align-items:center;padding:10px 14px;border:1px solid #f6dfb3;background:#fffaf0;border-radius:14px;color:#7c4a03;font-size:12.5px;margin-bottom:12px}
  .st-tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:var(--page,#f4f5f7);font-family:var(--mono,Consolas,monospace);font-size:10px;color:var(--muted,#6b7380);vertical-align:1px}
  .st-tag.done{background:#e8f6ee;color:#1f8a4c}
  /* modal */
  .st-mask{position:fixed;inset:0;background:rgba(20,22,26,.38);backdrop-filter:blur(3px);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px;overflow:auto;animation:stFade .2s ease}
  @keyframes stFade{from{opacity:0}to{opacity:1}}
  .st-mod{width:min(720px,100%);background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(20,22,26,.25);font-family:Poppins,system-ui,sans-serif;font-weight:300;color:var(--ink,#14161a);animation:stIn .3s cubic-bezier(.16,1,.3,1) both}
  .st-mh{display:flex;align-items:center;gap:12px;padding:20px 24px 14px;border-bottom:1px solid var(--line,#e6e8ec)}
  .st-mh h3{margin:0;font-size:17px;font-weight:400;flex:1}.st-mh h3 small{display:block;font-family:var(--mono,Consolas,monospace);font-size:11px;color:var(--muted,#6b7380);margin-top:2px}
  .st-x{width:34px;height:34px;border-radius:11px;border:1px solid var(--line,#e6e8ec);background:#fff;display:grid;place-items:center;cursor:pointer;color:var(--muted,#6b7380)}
  .st-mb{padding:18px 24px;display:flex;flex-direction:column;gap:16px}
  .st-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
  .st-f{display:flex;flex-direction:column;gap:5px;min-width:0}.st-f.s2{grid-column:span 2}.st-f.s3{grid-column:span 3}.st-f.s4{grid-column:1/-1}
  .st-f label{font-family:var(--mono,Consolas,monospace);font-size:10.5px;color:var(--muted,#6b7380)}
  .st-in{height:38px;border:1px solid var(--line,#e6e8ec);border-radius:11px;padding:0 12px;font:inherit;font-size:13px;font-weight:300;color:var(--ink,#14161a);background:#fff;width:100%;outline:none;transition:border-color .15s,box-shadow .15s}
  .st-in:focus{border-color:var(--accent,#2f6fed);box-shadow:0 0 0 3px rgba(47,111,237,.12)}
  select.st-in{appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239aa1ad' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;padding-right:30px}
  textarea.st-in{height:62px;padding:9px 12px;resize:vertical}
  .st-sec{font-family:var(--mono,Consolas,monospace);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint,#9aa1ad);display:flex;gap:8px;align-items:center}
  .st-sec small{font-family:Poppins,system-ui,sans-serif;text-transform:none;letter-spacing:0;font-size:11.5px;color:var(--muted,#6b7380)}
  .st-pk{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr) auto 34px;gap:8px;align-items:center;font-size:12.5px;color:var(--muted,#6b7380)}
  .st-rm{width:34px;height:34px;border-radius:10px;border:1px solid transparent;background:none;color:var(--faint,#9aa1ad);cursor:pointer;display:grid;place-items:center}
  .st-rm:hover{color:#c53030;background:#fdeceb;border-color:#f5c9c6}
  .st-prev{font-size:12.5px;color:var(--muted,#6b7380);padding:10px 12px;border-radius:12px;background:var(--page,#f6f7f9)}
  .st-prev.bad{background:#fdeceb;color:#c53030}
  .st-mf{display:flex;align-items:center;gap:10px;padding:14px 24px 20px;border-top:1px solid var(--line,#e6e8ec)}
  .st-err{color:#c53030;font-size:12.5px;flex:1}
  .st-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#14161a;color:#fff;font-family:Poppins,system-ui,sans-serif;font-weight:300;font-size:13px;padding:10px 18px;border-radius:999px;z-index:9500;animation:stIn .25s both}
  .st-toast.bad{background:#c53030}
  @media(max-width:900px){.st-row{grid-template-columns:1fr 1fr}.st-act{grid-column:1/-1}.st-g{grid-template-columns:1fr 1fr}.st-q{width:100%}}
  `;
  const SV = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    plus: SV('<path d="M12 5v14M5 12h14"/>'), out: SV('<path d="M5 12h12"/><path d="M13 6l6 6-6 6"/>'), adj: SV('<path d="M4 7h10M4 17h6"/><circle cx="17" cy="7" r="3"/><circle cx="13" cy="17" r="3"/>'),
    hist: SV('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'), x: SV('<path d="M6 6l12 12M18 6 6 18"/>'),
    ship: SV('<rect x="1" y="6" width="14" height="10" rx="1"/><path d="M15 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'),
    box: SV('<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>'), gear: SV('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
    snow: SV('<path d="M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18"/>'), trash: SV('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'),
    warn: SV('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
  };
  const UNITS = ['can','carton','case','box','bag','pouch','jar','piece','tray','block','pack','pallet','drum','kg'];
  const KIND_LBL = { company:'Organisation', cold_storage:'Cold storage', warehouse:'Warehouse', processing_plant:'Processing plant', other:'Other' };
  const SITE_PAGE = { cold_storage:'cold-storage-detail.html', warehouse:'warehouse-detail.html', processing_plant:'processing-plant-detail.html' };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').trim().toLowerCase();
  const num = v => v === '' || v == null || isNaN(+v) ? null : +v;
  const today = () => new Date().toISOString().slice(0, 10);
  const fmt = s => { if(!s) return ''; const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const nf = (v, d) => Number(v).toLocaleString('en-GB', { maximumFractionDigits: d == null ? 2 : d });
  const sing = u => { const s = String(u || '').trim().toLowerCase(); if(['kg','mt','kgs'].includes(s)) return s === 'kgs' ? 'kg' : s; if(/(ss|us)$/.test(s)) return s; if(/ies$/.test(s)) return s.slice(0, -3) + 'y'; if(/(x|ch|sh)es$/.test(s)) return s.slice(0, -2); return s.replace(/s$/, ''); };
  const plural = (n, u) => { u = sing(u); if(u === 'kg' || u === 'mt' || Math.abs(n) === 1) return u; if(/y$/.test(u) && !/[aeiou]y$/.test(u)) return u.slice(0, -1) + 'ies'; if(/(x|ch|sh|s)$/.test(u)) return u + 'es'; return u + 's'; };
  const q = (n, u) => `${nf(n)} ${plural(n, u)}`;
  function css(){ if(document.getElementById('st-css')) return; const s = document.createElement('style'); s.id = 'st-css'; s.textContent = CSS; document.head.appendChild(s); }
  function toast(m, bad){ const t = document.createElement('div'); t.className = 'st-toast' + (bad ? ' bad' : ''); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 3400); }

  /* units of a lot: [{unit, per}] where per = base units in one of it */
  function unitsOf(l){
    const base = sing(l.base_unit || 'kg'), out = [{ unit:base, per:1 }];
    (Array.isArray(l.packs) ? l.packs : []).forEach(p => { if(p && p.unit && +p.per > 0 && sing(p.unit) !== base) out.push({ unit:sing(p.unit), per:+p.per }); });
    if(base !== 'kg' && +l.kg_per_unit > 0) out.push({ unit:'kg', per:1 / +l.kg_per_unit });
    return out;
  }
  const kgOf = (l, base) => sing(l.base_unit) === 'kg' ? base : (+l.kg_per_unit > 0 ? base * +l.kg_per_unit : null);
  function balText(l, base){
    const b = sing(l.base_unit || 'kg'), parts = [];
    const packs = unitsOf(l).filter(u => u.unit !== b && u.unit !== 'kg').sort((x, y) => y.per - x.per);
    if(packs.length && base > 0){
      const p = packs[0], whole = Math.floor(base / p.per + 1e-9), rest = Math.round((base - whole * p.per) * 1000) / 1000;
      if(whole) parts.push(q(whole, p.unit) + (rest ? ' + ' + q(rest, b) : ''));
    }
    const kg = kgOf(l, base); if(kg != null && b !== 'kg') parts.push(nf(kg) + ' kg');
    return parts.join(' · ');
  }

  async function partyDir(db){
    let rows = [];
    try{ const r = await db.schema('smartuna').from('v_party_directory').select('kind,id,name,country,owner_name').order('name'); if(r.error) throw r.error; rows = r.data || []; }
    catch(e){ try{ const r = await db.schema('smartuna').from('v_party_directory').select('kind,id,name,country').order('name'); rows = r.data || []; }
      catch(e2){ const r = await db.from('companies').select('id,company_name,country').order('company_name'); rows = (r.data || []).map(c => ({ kind:'company', id:c.id, name:c.company_name, country:c.country })); } }
    const count = {}; rows.forEach(r => { const k = norm(r.name); count[k] = (count[k] || 0) + 1; });
    return rows.map(r => ({ ...r, label: `${r.name} · ${KIND_LBL[r.kind] || 'Organisation'}${count[norm(r.name)] > 1 && r.country ? ' · ' + r.country : ''}` }));
  }

  /* ───────────── load ───────────── */
  async function load(st){
    const { db, kind, id } = st;
    const { data:lots, error } = await db.from('stock_lots').select('*').eq('site_kind', kind).eq('site_id', id).is('deleted_at', null).order('created_at', { ascending:false });
    if(error) throw error;
    const ids = (lots || []).map(l => l.id);
    let moves = [];
    for(let i = 0; i < ids.length; i += 150){ const { data } = await db.from('stock_moves').select('*').in('lot_id', ids.slice(i, i + 150)).is('deleted_at', null).order('move_date').order('created_at'); moves.push(...(data || [])); }
    st.lots = (lots || []).map(l => {
      const mv = moves.filter(m => m.lot_id === l.id);
      const signed = m => m.direction === 'out' ? -m.base_qty : m.direction === 'in' ? +m.base_qty : +m.base_qty;
      const inQ = mv.filter(m => m.direction === 'in').reduce((t, m) => t + +m.base_qty, 0);
      const bal = Math.round(mv.reduce((t, m) => t + signed(m), 0) * 1000) / 1000;
      return { ...l, moves:mv, inQ, bal, lastOut: [...mv].reverse().find(m => m.direction === 'out') };
    });
    // on its way in
    const inc = [];
    const has = (sk, sid, code) => st.lots.some(l => l.source_kind === sk && l.source_id === sid && (!code || norm(l.lot_code) === norm(code)));
    /* shipments that arrive here or name this site as "Deliver to"; the function also shows shipments made by other organisations */
    try{
      let rows = null;
      try{ const r = await db.rpc('smt_stock_incoming', { p_kind:kind, p_id:id }); if(r.error) throw r.error; rows = r.data || []; }
      catch(e){
        // smartuna_patch_stock_incoming.sql not run yet: read what this user can see
        const sel = 'id,shipment_ref,arrival_date,destination_delivery_date,origin_name,destination_name,exporter_name';
        const qs = [db.from('shipments').select(sel).eq('destination_site_kind', kind).eq('destination_site_id', id).is('deleted_at', null),
                    db.from('shipments').select(sel).eq('delivery_location_kind', kind).eq('delivery_location_id', id).is('deleted_at', null)];
        const res = await Promise.all(qs.map(q => q.then(r => r, () => ({ data:[] }))));
        const ships = [...new Map(res.flatMap(r => r.data || []).map(x => [x.id, x])).values()];
        const viaOf = sid => (res[1].data || []).some(x => x.id === sid) ? 'delivery' : 'arrival';
        rows = [];
        if(ships.length){
          const sids = ships.map(x => x.id);
          const [{ data:its }, { data:bs }] = await Promise.all([db.from('shipment_items').select('*').in('shipment_id', sids), db.from('shipment_batches').select('*').in('shipment_id', sids)]);
          (its || []).forEach(it => { const sh = ships.find(x => x.id === it.shipment_id), lb = (bs || []).filter(b => b.shipment_item_id === it.id);
            (lb.length ? lb : [null]).forEach(b => rows.push({ shipment_id:sh.id, shipment_ref:sh.shipment_ref, via:viaOf(sh.id), origin_name:sh.origin_name, destination_name:sh.destination_name,
              arrival_date:sh.arrival_date, delivery_date:sh.destination_delivery_date, exporter_name:sh.exporter_name, item_id:it.id, product_name:it.product_name, package_type:it.package_type,
              number_of_packages:it.number_of_packages, net_weight_kg:it.net_weight_kg, batch_id:b && b.id, batch_lot:b && b.batch_lot, packages:b ? b.packages : it.number_of_packages, raw_material_id:b && b.raw_material_id })); });
        }
      }
      rows.forEach(r => {
        const code = r.batch_lot || r.shipment_ref; if(!code || has('shipment', r.shipment_id, code)) return;
        const unit = sing(r.package_type || 'carton'), pk = +r.packages || null;
        const kpu = +r.net_weight_kg > 0 && +r.number_of_packages > 0 ? +r.net_weight_kg / +r.number_of_packages : null;
        const deliv = r.via === 'delivery', when = deliv ? (r.delivery_date || r.arrival_date) : r.arrival_date;
        const from = deliv ? (r.destination_name || r.origin_name) : r.origin_name;
        inc.push({ type:'shipment', icon:'ship', title:`${r.batch_lot || r.product_name || 'Goods'} on ${r.shipment_ref || 'a shipment'}`,
          sub:[deliv ? 'Delivered here' : 'Arrives here', from ? 'from ' + from : '', when ? fmt(when) : '', pk ? q(pk, unit) : '', r.exporter_name].filter(Boolean).join(' · '),
          pre:{ lot_code:code, product_name:r.product_name || '', raw_material_id:r.raw_material_id || null, base_unit:unit, kg_per_unit:kpu, packs:[], qty:pk || '', unit,
                date: when || today(), source_kind:'shipment', source_id:r.shipment_id, source_ref:r.shipment_ref, received_from: from || '' } });
      });
    }catch(e){}
    if(kind !== 'processing_plant'){
      try{
        const { data:stays } = await db.from('storage_stays').select('*').eq('facility_kind', kind).eq('facility_id', id);
        const rmIds = [...new Set((stays || []).map(s => s.raw_material_id).filter(Boolean))];
        const rms = rmIds.length ? ((await db.from('raw_materials').select('id,rm_ref,reference,species_name').in('id', rmIds)).data || []) : [];
        (stays || []).forEach(s => { if(has('stay', s.id)) return; const rm = rms.find(r => r.id === s.raw_material_id);
          const code = s.batch_lot || (rm && (rm.rm_ref || rm.reference)) || 'Lot';
          const unit = s.packages ? 'carton' : 'kg', qty = s.packages || s.quantity_kg || '';
          inc.push({ type:'stay', icon:'snow', title:`${code} stored here`, sub:[fmt(s.date_in), s.quantity_kg ? nf(s.quantity_kg) + ' kg' : '', s.packages ? s.packages + ' packages' : ''].filter(Boolean).join(' · '),
            pre:{ lot_code:code, product_name: rm ? rm.species_name : '', raw_material_id:s.raw_material_id || null, base_unit:unit, kg_per_unit: s.packages && s.quantity_kg ? s.quantity_kg / s.packages : null, packs:[], qty, unit, date:s.date_in || today(), source_kind:'stay', source_id:s.id, source_ref:s.reference || '', received_from:'' } });
        });
      }catch(e){}
    }else{
      try{
        const { data:runs } = await db.from('processing_runs').select('*').eq('plant_kind', 'processing_plant').eq('plant_id', id).is('deleted_at', null);
        const rids = (runs || []).map(r => r.id);
        const { data:outs } = rids.length ? await db.from('batch_codes').select('*').in('run_id', rids) : { data:[] };
        (outs || []).forEach(o => { if(has('processing', o.id)) return; const r = runs.find(x => x.id === o.run_id);
          const unit = o.packages ? 'carton' : 'kg';
          inc.push({ type:'processing', icon:'gear', title:`${o.code} made here`, sub:[r.process_type, fmt(r.processing_date), o.quantity_kg ? nf(o.quantity_kg) + ' kg' : '', o.packages ? o.packages + ' packages' : ''].filter(Boolean).join(' · '),
            pre:{ lot_code:o.code, product_name:o.product_form || '', raw_material_id:null, base_unit:unit, kg_per_unit: o.packages && o.quantity_kg ? o.quantity_kg / o.packages : null, packs:[], qty:o.packages || o.quantity_kg || '', unit, date:r.processing_date || today(), source_kind:'processing', source_id:o.id, source_ref:r.ref || '', received_from:'' } });
        });
      }catch(e){}
    }
    try{
      const { data:dl } = await db.from('stock_moves').select('*').eq('direction', 'out').eq('party_kind', kind).eq('party_id', id).is('deleted_at', null).order('move_date');
      (dl || []).forEach(m => { if(has('delivery', m.id)) return;
        inc.push({ type:'delivery', icon:'box', title:`${m.lot_code || 'Lot'} from ${m.site_name || 'another site'}`, sub:[fmt(m.move_date), q(+m.qty, m.unit), m.reference].filter(Boolean).join(' · '),
          pre:{ lot_code:m.lot_code || '', product_name:m.product_name || '', raw_material_id:m.raw_material_id || null, base_unit:m.base_unit || m.unit, kg_per_unit:m.kg_per_unit, packs:m.packs || [], qty:+m.base_qty, unit:sing(m.base_unit || m.unit), date:m.move_date, source_kind:'delivery', source_id:m.id, source_ref:m.reference || '', received_from:m.site_name || '' } });
      });
    }catch(e){}
    st.incoming = inc;
  }

  /* ───────────── render ───────────── */
  function mount(card, o){
    if(!card) return; css();
    const st = { db:o.db, kind:o.kind, id:o.id, name:o.name || '', card, view:'stock', open:new Set(), filter:'' };
    card.innerHTML = `<div class="card-h"><div class="card-t">Stock</div><span class="count" id="stCount"></span></div><div class="st"><div class="st-empty">Loading stock…</div></div>`;
    refresh(st);
    return { refresh:() => refresh(st) };
  }
  async function refresh(st){
    const body = st.card.querySelector('.st');
    try{ await load(st); paint(st); }
    catch(e){
      body.innerHTML = `<div class="st-empty">${/does not exist|schema cache/i.test(e.message || '') ? 'Stock is not set up yet. Run smartuna_patch_stock.sql in Supabase, then reload.' : 'Could not load the stock: ' + esc(e.message || e)}</div>`;
    }
  }
  function paint(st){
    const body = st.card.querySelector('.st');
    const inStock = st.lots.filter(l => l.bal > 0), f = norm(st.filter);
    const cnt = st.card.querySelector('#stCount'); if(cnt) cnt.textContent = inStock.length ? inStock.length + ' in stock' : '';
    const pick = st.view === 'stock' ? inStock : st.view === 'all' ? st.lots : [];
    const shown = pick.filter(l => !f || [l.lot_code, l.product_name, l.received_from].some(x => norm(x).includes(f)));
    const neg = st.lots.filter(l => l.bal < 0);
    const kgTot = inStock.reduce((t, l) => { const k = kgOf(l, l.bal); return k != null ? t + k : t; }, 0);
    body.innerHTML = `
      <div class="st-bar"><div class="st-seg"><span class="pill"></span>
        <button data-v="stock" class="${st.view === 'stock' ? 'on' : ''}">In stock<span class="n">${inStock.length}</span></button>
        <button data-v="all" class="${st.view === 'all' ? 'on' : ''}">All lots<span class="n">${st.lots.length}</span></button>
        <button data-v="inc" class="${st.view === 'inc' ? 'on' : ''}">Incoming<span class="n${st.incoming.length ? ' hot' : ''}">${st.incoming.length}</span></button></div>
        ${kgTot ? `<span class="st-tag">${nf(kgTot, 0)} kg here</span>` : ''}
        <span class="st-sp"></span>
        ${st.view !== 'inc' ? `<input class="st-q" placeholder="Search lots" value="${esc(st.filter)}" aria-label="Search lots">` : ''}
        <button class="st-btn pri" data-a="new">${IC.plus}Stock in</button></div>
      ${neg.length ? `<div class="st-warn">${IC.warn.replace('<svg', '<svg width="16" height="16"')}More has gone out than came in for ${neg.map(l => esc(l.lot_code)).join(', ')}. Check the movements or add an adjustment.</div>` : ''}
      ${st.view === 'inc' ? incHTML(st) : `<div class="st-list">${shown.length ? shown.map(l => lotHTML(st, l)).join('') : `<div class="st-empty">${st.view === 'stock' ? (st.lots.length ? 'Nothing in stock right now.' : 'No stock recorded here yet.') + (st.incoming.length ? ' ' + st.incoming.length + ' incoming to take in.' : ' Use Stock in to add a lot.') : 'No lots match.'}</div>`}</div>`}`;
    const seg = body.querySelector('.st-seg'), pill = () => { const on = seg.querySelector('.on'), p = seg.querySelector('.pill'); if(on){ p.style.width = on.offsetWidth + 'px'; p.style.transform = `translateX(${on.offsetLeft - 3}px)`; } };
    requestAnimationFrame(pill);
    seg.onclick = e => { const b = e.target.closest('button'); if(!b) return; st.view = b.dataset.v; paint(st); };
    const qi = body.querySelector('.st-q'); if(qi) qi.oninput = () => { st.filter = qi.value; const pos = qi.selectionStart; paint(st); const n = st.card.querySelector('.st-q'); n.focus(); n.setSelectionRange(pos, pos); };
    body.querySelectorAll('[data-a]').forEach(b => b.onclick = e => {
      e.preventDefault(); const a = b.dataset.a, lot = st.lots.find(l => l.id === b.dataset.id);
      if(a === 'new') lotModal(st, {});
      else if(a === 'take') lotModal(st, st.incoming[+b.dataset.i].pre);
      else if(a === 'out') moveModal(st, lot, 'out');
      else if(a === 'in') moveModal(st, lot, 'in');
      else if(a === 'adj') moveModal(st, lot, 'adjust');
      else if(a === 'edit') lotModal(st, null, lot);
      else if(a === 'hist'){ st.open.has(lot.id) ? st.open.delete(lot.id) : st.open.add(lot.id); paint(st); }
      else if(a === 'del') delMove(st, b.dataset.m);
    });
  }
  function lotHTML(st, l){
    const u = sing(l.base_unit), pct = l.inQ > 0 ? Math.max(0, Math.min(100, l.bal / l.inQ * 100)) : 0, lo = l.lastOut;
    const ext = balText(l, l.bal);
    const codeLink = `supply-chain-map.html?lot=${encodeURIComponent(l.lot_code)}`;
    return `<div class="st-lot"><div class="st-row">
      <div><div class="st-code"><a href="${codeLink}" title="Trace on the supply chain map">${esc(l.lot_code)}</a>${l.bal <= 0 ? '<span class="st-tag done">Out of stock</span>' : ''}</div>
        <div class="st-sub">${esc([l.product_name, l.received_from ? 'from ' + l.received_from : '', l.source_ref].filter(Boolean).join(' · ') || 'Lot')}</div></div>
      <div><div class="st-bal${l.bal <= 0 ? ' zero' : ''}">${q(l.bal, u)}<small>${esc(ext || 'of ' + q(l.inQ, u) + ' in')}</small></div><div class="st-meter"><i style="width:${pct}%"></i></div></div>
      <div class="st-last">${lo ? `<b>${esc(q(+lo.qty, lo.unit))} to ${esc(lo.party_name || '—')}</b>${fmt(lo.move_date)}${lo.reference ? ' · ' + esc(lo.reference) : ''}` : 'No deliveries yet'}</div>
      <div class="st-act"><button class="st-btn sm pri" data-a="out" data-id="${l.id}" ${l.bal <= 0 ? 'disabled' : ''}>${IC.out}Deliver</button>
        <button class="st-btn sm ghost" data-a="in" data-id="${l.id}" title="More of this lot came in">${IC.plus}In</button>
        <button class="st-btn sm ghost" data-a="adj" data-id="${l.id}" title="Correct the balance">${IC.adj}</button>
        <button class="st-btn sm ghost" data-a="hist" data-id="${l.id}" title="Movements" aria-expanded="${st.open.has(l.id)}">${IC.hist}</button></div></div>
      ${st.open.has(l.id) ? ledgerHTML(l) : ''}</div>`;
  }
  function ledgerHTML(l){
    let run = 0; const u = sing(l.base_unit);
    const rows = l.moves.map(m => { run += m.direction === 'out' ? -m.base_qty : +m.base_qty; run = Math.round(run * 1000) / 1000;
      const cls = m.direction === 'in' ? 'in' : m.direction === 'out' ? 'out' : 'adj', sign = m.direction === 'out' ? '−' : (m.direction === 'adjust' && m.base_qty < 0 ? '−' : '+');
      const who = m.direction === 'out' ? (m.party_kind && SITE_PAGE[m.party_kind] && m.party_id ? `<a href="${SITE_PAGE[m.party_kind]}?id=${encodeURIComponent(m.party_id)}">${esc(m.party_name)}</a>` : esc(m.party_name || '—')) + (m.party_kind && m.party_kind !== 'other' ? ` <span class="st-tag">${KIND_LBL[m.party_kind]}</span>` : '') : esc(m.direction === 'in' ? (l.received_from || 'Stock in') : 'Adjustment');
      const qtxt = m.unit && sing(m.unit) !== u ? `${esc(q(Math.abs(+m.qty), m.unit))} <span style="color:var(--faint,#9aa1ad)">(${nf(Math.abs(m.base_qty))})</span>` : esc(nf(Math.abs(m.base_qty)));
      return `<tr><td>${fmt(m.move_date)}</td><td class="${cls}">${m.direction === 'in' ? 'In' : m.direction === 'out' ? 'Delivery' : 'Adjustment'}</td><td class="n ${cls}">${sign}${qtxt}</td>
        <td>${who}${m.notes ? `<div class="st-sub">${esc(m.notes)}</div>` : ''}</td><td>${esc([m.reference, m.vehicle].filter(Boolean).join(' · '))}</td><td class="n">${nf(run)}</td>
        <td><button class="x" data-a="del" data-m="${m.id}" title="Remove this movement" aria-label="Remove movement">${IC.trash.replace('<svg', '<svg width="13" height="13"')}</button></td></tr>`; }).join('');
    return `<div class="st-led"><table><thead><tr><th>Date</th><th>Movement</th><th style="text-align:right">Qty (${esc(plural(2, u))})</th><th>To / from</th><th>Reference</th><th style="text-align:right">Balance</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="7">No movements.</td></tr>'}</tbody></table>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="st-btn sm ghost" data-a="edit" data-id="${l.id}">Lot details and units</button></div></div>`;
  }
  function incHTML(st){
    if(!st.incoming.length) return `<div class="st-empty">Nothing waiting. Shipments arriving here, storage stays, deliveries from other sites${st.kind === 'processing_plant' ? ' and batch codes made here' : ''} show up here to take into stock.</div>`;
    return `<div class="st-list">${st.incoming.map((x, i) => `<div class="st-inc"><span class="ic">${IC[x.icon]}</span><div><div class="t">${esc(x.title)}</div><div class="s">${esc(x.sub)}</div></div><button class="st-btn sm pri" data-a="take" data-i="${i}">Take into stock</button></div>`).join('')}</div>`;
  }

  /* ───────────── modals ───────────── */
  function modal(title, sub, inner, foot){
    const m = document.createElement('div'); m.className = 'st-mask';
    m.innerHTML = `<div class="st-mod" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="st-mh"><h3>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</h3><button class="st-x" data-c aria-label="Close">${IC.x}</button></div><div class="st-mb">${inner}</div><div class="st-mf"><span class="st-err"></span>${foot}</div></div>`;
    document.body.appendChild(m);
    const close = () => { m.remove(); document.removeEventListener('keydown', key); };
    const key = e => { if(e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    m.addEventListener('mousedown', e => { if(e.target === m) close(); });
    m.querySelectorAll('[data-c]').forEach(b => b.onclick = close);
    return { el:m, close, $:s => m.querySelector(s), err:t => { m.querySelector('.st-err').textContent = t || ''; } };
  }

  /* a lot: stock in (new, or taken from an incoming item), or its details and units */
  function lotModal(st, pre, lot){
    const L = lot || {};
    const v = k => esc(lot ? (L[k] ?? '') : (pre[k] ?? ''));
    let packs = (lot ? L.packs : pre.packs) || [];
    if(!Array.isArray(packs)) packs = [];
    const baseNow = sing(lot ? L.base_unit : (pre.base_unit || pre.unit || 'carton'));
    const M = modal(lot ? 'Lot details and units' : (pre.source_kind ? 'Take into stock' : 'Stock in'), st.name, `
      <div class="st-g">
        <div class="st-f s2"><label>Lot or batch code</label><input class="st-in" id="sLot" value="${v('lot_code')}" placeholder="e.g. CAN-2026-014"></div>
        <div class="st-f s2"><label>Product</label><input class="st-in" id="sProd" value="${v('product_name')}" placeholder="e.g. Tuna chunks in brine, 185 g"></div>
        ${lot ? '' : `<div class="st-f"><label>Date in</label><input class="st-in" type="date" id="sDate" value="${esc(pre.date || today())}"></div>
        <div class="st-f"><label>Quantity in</label><input class="st-in" type="number" step="any" min="0" id="sQty" value="${esc(pre.qty ?? '')}" placeholder="10000"></div>`}
        <div class="st-f"><label>Counted in</label><input class="st-in" id="sUnit" value="${esc(baseNow)}" placeholder="can"></div>
        <div class="st-f"><label>Kg per <span id="sUL">${esc(baseNow)}</span> (optional)</label><input class="st-in" type="number" step="any" min="0" id="sKg" value="${esc((lot ? L.kg_per_unit : pre.kg_per_unit) ?? '')}" placeholder="e.g. 0.185"></div>
        <div class="st-f s2"><label>Came from (optional)</label><input class="st-in" id="sFrom" value="${v('received_from')}" placeholder="e.g. Cochin Port, SH-0231"></div>
        <div class="st-f s2"><label>Reference (optional)</label><input class="st-in" id="sRef" value="${v('source_ref')}" placeholder="Receipt or GRN number"></div>
      </div>
      <div><div class="st-sec">Pack sizes <small>Optional. Lets you enter deliveries in cartons or pallets.</small></div><div id="sPacks" style="display:flex;flex-direction:column;gap:8px;margin-top:8px"></div>
        <button class="st-btn sm" id="sAddPk" style="margin-top:8px">${IC.plus}Add pack size</button></div>
      <div class="st-prev" id="sPrev"></div>
      <div class="st-f s4"><label>Notes (optional)</label><textarea class="st-in" id="sNotes">${v('notes')}</textarea></div>`,
      `<button class="st-btn" data-c>Cancel</button><button class="st-btn pri" id="sSave">${lot ? 'Save' : 'Add to stock'}</button>`);
    const $ = M.$;
    const unitItems = () => UNITS.map(u => ({ value:u, label:u, sub: u === 'kg' ? 'Weight' : '' }));
    SmtCombo($('#sUnit'), { items:unitItems, free:true, minWidth:200 });
    const paintPacks = () => {
      const b = sing($('#sUnit').value || 'unit'); $('#sUL').textContent = b;
      $('#sPacks').innerHTML = packs.map((p, i) => `<div class="st-pk">1 <input class="st-in" data-p="unit" data-i="${i}" value="${esc(p.unit || '')}" placeholder="carton"> = <input class="st-in" type="number" step="any" min="0" data-p="per" data-i="${i}" value="${esc(p.per ?? '')}" placeholder="24"> <span>${esc(plural(2, b))}</span><button class="st-rm" data-rm="${i}" aria-label="Remove pack size">${IC.x}</button></div>`).join('');
      M.el.querySelectorAll('[data-p=unit]').forEach(inp => SmtCombo(inp, { items:unitItems, free:true, minWidth:200 }));
      prev();
    };
    const cur = () => ({ base_unit: sing($('#sUnit').value || ''), kg_per_unit: num($('#sKg').value), packs: packs.filter(p => p.unit && +p.per > 0).map(p => ({ unit:sing(p.unit), per:+p.per })) });
    const prev = () => { const c = cur(), qv = $('#sQty') ? num($('#sQty').value) : (lot ? lot.bal : null), el = $('#sPrev');
      if(!c.base_unit || qv == null){ el.style.display = 'none'; return; } el.style.display = '';
      const ext = balText(c, qv); el.textContent = (lot ? 'Balance: ' : 'Stock in: ') + q(qv, c.base_unit) + (ext ? ' · ' + ext : ''); };
    paintPacks();
    M.el.addEventListener('input', e => { const i = e.target.dataset.i; if(i != null){ packs[+i][e.target.dataset.p] = e.target.value; } if(e.target.id === 'sUnit') paintPacks(); else prev(); });
    M.el.addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if(r){ packs.splice(+r.dataset.rm, 1); paintPacks(); } });
    $('#sAddPk').onclick = () => { packs.push({ unit:'', per:'' }); paintPacks(); M.el.querySelector(`[data-p=unit][data-i="${packs.length - 1}"]`).focus(); };
    $('#sSave').onclick = async () => {
      const c = cur(), code = $('#sLot').value.trim();
      if(!code) return M.err('Add the lot or batch code.');
      if(!c.base_unit) return M.err('Say what the stock is counted in, e.g. can, carton or kg.');
      const qty = lot ? null : num($('#sQty').value);
      if(!lot && !(qty > 0)) return M.err('Add the quantity that came in.');
      const rec = { lot_code:code, product_name:$('#sProd').value.trim() || null, base_unit:c.base_unit, kg_per_unit:c.kg_per_unit, packs:c.packs,
        received_from:$('#sFrom').value.trim() || null, source_ref:$('#sRef').value.trim() || null, notes:$('#sNotes').value.trim() || null };
      const btn = $('#sSave'); btn.disabled = true;
      try{
        if(lot){
          const { error } = await st.db.from('stock_lots').update(rec).eq('id', lot.id); if(error) throw error;
          if(sing(lot.base_unit) !== c.base_unit && lot.moves.length) toast('Units changed. Earlier movements keep their base quantity.');
        }else{
          Object.assign(rec, { site_kind:st.kind, site_id:st.id, site_name:st.name || null, raw_material_id:pre.raw_material_id || null, source_kind:pre.source_kind || 'manual', source_id:pre.source_id || null });
          const { data, error } = await st.db.from('stock_lots').insert(rec).select('id'); if(error) throw error;
          const r2 = await st.db.from('stock_moves').insert({ lot_id:data[0].id, direction:'in', move_date:$('#sDate').value || today(), qty, unit:c.base_unit, base_qty:qty, kg:kgOf(c, qty),
            reference:rec.source_ref, notes:pre.source_kind === 'delivery' ? 'Received from ' + (pre.received_from || 'another site') : null,
            lot_code:code, product_name:rec.product_name, base_unit:c.base_unit, kg_per_unit:c.kg_per_unit, packs:c.packs, raw_material_id:rec.raw_material_id, site_kind:st.kind, site_id:st.id, site_name:st.name || null });
          if(r2.error) throw r2.error;
          st.view = 'stock';
        }
        M.close(); toast(lot ? 'Lot saved' : 'Added to stock'); refresh(st);
      }catch(e){ btn.disabled = false; M.err(/does not exist|schema cache/i.test(e.message || '') ? 'Run smartuna_patch_stock.sql in Supabase first.' : 'Could not save: ' + (e.message || e)); }
    };
    setTimeout(() => (lot ? $('#sProd') : (pre.lot_code ? $('#sQty') : $('#sLot'))).focus(), 50);
  }

  /* a movement: delivery out, more in, or an adjustment */
  async function moveModal(st, lot, dir){
    const us = unitsOf(lot), base = sing(lot.base_unit), last = lot.lastOut;
    const lastOfAny = st.lots.flatMap(l => l.moves).filter(m => m.direction === 'out').sort((a, b) => String(b.move_date).localeCompare(String(a.move_date)))[0];
    const party = dir === 'out' ? (last || lastOfAny) : null;
    const title = dir === 'out' ? 'Deliver' : dir === 'in' ? 'More stock in' : 'Adjust the balance';
    const defUnit = dir === 'out' && last ? sing(last.unit) : base;
    const M = modal(title, `${lot.lot_code} · ${q(lot.bal, base)} in stock`, `
      <div class="st-g">
        <div class="st-f"><label>Date</label><input class="st-in" type="date" id="mDate" value="${today()}"></div>
        <div class="st-f"><label>${dir === 'adjust' ? 'Change (+ or −)' : 'Quantity'}</label><input class="st-in" type="number" step="any" ${dir === 'adjust' ? '' : 'min="0"'} id="mQty" placeholder="${dir === 'adjust' ? '-12' : '250'}"></div>
        <div class="st-f"><label>Unit</label><select class="st-in" id="mUnit">${us.map(u => `<option value="${esc(u.unit)}" ${u.unit === defUnit ? 'selected' : ''}>${esc(plural(2, u.unit))}${u.per !== 1 && u.unit !== 'kg' ? ` (${nf(u.per)} ${esc(plural(u.per, base))})` : ''}</option>`).join('')}</select></div>
        <div class="st-f"><label>${dir === 'out' ? 'Delivery note' : 'Reference'} (optional)</label><input class="st-in" id="mRef" placeholder="${dir === 'out' ? 'e.g. DN-0042' : 'e.g. GRN-118'}"></div>
        ${dir === 'out' ? `<div class="st-f s3"><label>Delivered to</label><input class="st-in" id="mTo" placeholder="Search organisations, cold storages, warehouses, plants" value="${esc(party && party.party_name ? party.party_name : '')}"></div>
        <div class="st-f"><label>Vehicle (optional)</label><input class="st-in" id="mVeh" placeholder="e.g. KL-07-AB-1234"></div>` : ''}
        <div class="st-f s4"><label>Notes (optional)</label><textarea class="st-in" id="mNotes" placeholder="${dir === 'adjust' ? 'Why: count difference, damaged cans …' : ''}"></textarea></div>
      </div><div class="st-prev" id="mPrev"></div>`,
      `<button class="st-btn" data-c>Cancel</button><button class="st-btn pri" id="mSave">${dir === 'out' ? 'Save delivery' : 'Save'}</button>`);
    const $ = M.$;
    let parties = [];
    if(dir === 'out'){
      const to = $('#mTo');
      if(party && party.party_name) to._pick = { kind:party.party_kind, id:party.party_id, name:party.party_name };
      SmtCombo(to, { minWidth:380, free:true, empty:'No matches. Keep typing to use the name as written.',
        groups:[['company','Organisations'], ['cold_storage','Cold storages'], ['warehouse','Warehouses'], ['processing_plant','Plants']],
        items:() => parties.map(x => ({ value:x.name, label:x.name, tag:KIND_LBL[x.kind] || 'Organisation', group:x.kind,
          sub:[x.owner_name && norm(x.owner_name) !== norm(x.name) ? 'Owned by ' + x.owner_name : '', x.country].filter(Boolean).join(' · '), raw:x })) });
      partyDir(st.db).then(p => { parties = p.filter(x => !(x.kind === st.kind && x.id === st.id)); to._smcRefresh && to._smcRefresh(); });
    }
    const toBase = () => { const qv = num($('#mQty').value), u = us.find(x => x.unit === $('#mUnit').value) || us[0]; return qv == null ? null : Math.round(qv * u.per * 1e6) / 1e6; };
    const prev = () => { const b = toBase(), el = $('#mPrev'); if(b == null){ el.style.display = 'none'; return; } el.style.display = '';
      const after = Math.round((dir === 'out' ? lot.bal - b : lot.bal + b) * 1000) / 1000;
      el.className = 'st-prev' + (after < 0 ? ' bad' : '');
      el.textContent = `${dir === 'out' ? 'Delivers' : dir === 'in' ? 'Adds' : 'Changes by'} ${q(Math.abs(b), base)}${kgOf(lot, Math.abs(b)) != null && base !== 'kg' ? ' (' + nf(kgOf(lot, Math.abs(b))) + ' kg)' : ''}. Leaves ${q(after, base)}${after < 0 ? ': more than is in stock' : ''}.`; };
    prev(); M.el.addEventListener('input', prev); $('#mUnit').onchange = prev;
    $('#mSave').onclick = async () => {
      const b = toBase(), qv = num($('#mQty').value), unit = $('#mUnit').value;
      if(b == null || (dir !== 'adjust' && !(b > 0)) || b === 0) return M.err('Add the quantity.');
      if(dir === 'out' && b > lot.bal + 1e-9) return M.err(`Only ${q(lot.bal, base)} in stock. Deliver less, or record more stock in first.`);
      if(dir === 'adjust' && lot.bal + b < -1e-9) return M.err('That would take the balance below zero.');
      const rec = { lot_id:lot.id, direction:dir, move_date:$('#mDate').value || today(), qty:Math.abs(qv), unit, base_qty: dir === 'adjust' ? b : Math.abs(b), kg: kgOf(lot, b),
        reference:$('#mRef').value.trim() || null, notes:$('#mNotes').value.trim() || null,
        lot_code:lot.lot_code, product_name:lot.product_name, base_unit:base, kg_per_unit:lot.kg_per_unit, packs:lot.packs, raw_material_id:lot.raw_material_id, site_kind:st.kind, site_id:st.id, site_name:st.name || lot.site_name || null };
      if(dir === 'adjust') rec.qty = qv;
      if(dir === 'out'){
        const t = $('#mTo').value.trim(); if(!t) return M.err('Pick who it was delivered to.');
        const pk = $('#mTo')._pick, byName = parties.filter(x => norm(x.name) === norm(t));
        const p = pk && norm(pk.name) === norm(t) ? pk : (byName.length === 1 ? byName[0] : null);
        if(p && p.kind !== 'other' && p.id) Object.assign(rec, { party_kind:p.kind, party_id:p.id, party_name:p.name });
        else Object.assign(rec, { party_kind:'other', party_id:null, party_name:t });
        rec.vehicle = $('#mVeh').value.trim() || null;
      }
      const btn = $('#mSave'); btn.disabled = true;
      try{
        const { error } = await st.db.from('stock_moves').insert(rec); if(error) throw error;
        const after = Math.round((dir === 'out' ? lot.bal - b : lot.bal + b) * 1000) / 1000;
        // the lot came from a storage stay: when it is all gone, close the stay on that date
        if(after <= 0 && lot.source_kind === 'stay' && lot.source_id){ try{ await st.db.from('storage_stays').update({ date_out:rec.move_date }).eq('id', lot.source_id).is('date_out', null); }catch(e){} }
        M.close(); toast(dir === 'out' ? `Delivered ${q(Math.abs(qv), unit)} to ${rec.party_name}` : 'Saved'); refresh(st);
      }catch(e){ btn.disabled = false; M.err('Could not save: ' + (e.message || e)); }
    };
    setTimeout(() => $('#mQty').focus(), 50);
  }
  async function delMove(st, id){
    if(!confirm('Remove this movement? The balance is worked out again without it.')) return;
    const { error } = await st.db.from('stock_moves').update({ deleted_at:new Date().toISOString() }).eq('id', id);
    if(error) return toast('Could not remove: ' + error.message, true);
    toast('Movement removed'); refresh(st);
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

  window.SiteStock = { mount, unitsOf, balText, plural, sing };
})();
