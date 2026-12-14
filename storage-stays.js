/* ═══════════════════════════════════════════════════════════════════
   SmarTuna · Storage stays
   Where goods were kept at a cold storage or warehouse, and when.

   StorageStays.mount(hostElement, {
     db,                                  // supabase client
     subject: { raw_material_id }         // a raw material, before processing
           or { batch_lot, shipment_batch_id },   // a batch / lot, after processing
     stage: 'before_processing' | 'after_processing',
     readonly: false,                     // optional
     onChange: rows => {}                 // optional
   })
   Needs public.storage_stays (smartuna_patch_storage_stays.sql).
   ═══════════════════════════════════════════════════════════════════ */
(function(){
  if(window.StorageStays) return;

  const CSS = `
  .ss{font-family:Poppins,system-ui,sans-serif}
  .ss-row{display:grid;grid-template-columns:40px minmax(0,1.6fr) minmax(0,1.3fr) minmax(0,1fr) auto;gap:14px;align-items:center;padding:12px 14px;border:1px solid var(--line,#e6e8ec);border-radius:14px;background:var(--white,#fff);margin-bottom:8px;animation:ssIn .35s cubic-bezier(.16,1,.3,1) both}
  @keyframes ssIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  .ss-ic{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:#e6f4fb;color:#0e86b8}
  .ss-ic.warehouse{background:#fdf4e3;color:#b7791f}
  .ss-nm{min-width:0}
  .ss-nm a,.ss-nm b{display:block;font-size:13.5px;font-weight:400;color:var(--ink,#14161a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-decoration:none}
  .ss-nm a:hover{color:var(--accent,#2f6fed)}
  .ss-nm span{display:block;font-family:var(--mono,Consolas,monospace);font-size:10.5px;color:var(--faint,#9aa1ad);margin-top:1px}
  .ss-dt{font-size:12.5px;font-weight:300;color:var(--ink,#14161a)}
  .ss-dt span{display:block;font-family:var(--mono,Consolas,monospace);font-size:10.5px;color:var(--faint,#9aa1ad)}
  .ss-q{font-size:12.5px;font-weight:300;color:var(--muted,#6b7380)}
  .ss-act{display:flex;gap:4px}
  .ss-ib{width:30px;height:30px;border-radius:9px;border:1px solid transparent;background:none;color:var(--muted,#6b7380);display:grid;place-items:center;cursor:pointer;transition:all .15s}
  .ss-ib:hover{border-color:var(--line,#e6e8ec);background:#fff;color:var(--accent,#2f6fed)}
  .ss-ib.del:hover{color:#d64545;border-color:#f5c9c6;background:#fdeceb}
  .ss-empty{display:flex;align-items:center;gap:10px;padding:14px;border:1px dashed var(--line,#e6e8ec);border-radius:14px;color:var(--muted,#6b7380);font-size:12.5px;font-weight:300;margin-bottom:8px}
  .ss-add{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border:1px dashed var(--accent-line,#cddcf8);border-radius:999px;background:none;color:var(--accent,#2f6fed);font:inherit;font-size:12.5px;font-weight:300;cursor:pointer;transition:background .2s}
  .ss-add:hover{background:var(--low-bg,#edf3fe)}
  .ss-ed{border:1px solid var(--accent-line,#cddcf8);background:#fbfcff;border-radius:16px;padding:14px;margin-bottom:8px;animation:ssIn .3s cubic-bezier(.16,1,.3,1) both}
  .ss-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
  .ss-f{display:flex;flex-direction:column;gap:5px;min-width:0;position:relative}
  .ss-f.w2{grid-column:span 2} .ss-f.w4{grid-column:1/-1}
  .ss-f>span{font-family:var(--mono,Consolas,monospace);font-size:10.5px;color:var(--faint,#9aa1ad)}
  .ss-in{height:38px;border:1px solid var(--line,#e6e8ec);border-radius:10px;padding:0 11px;font:inherit;font-size:13px;font-weight:300;background:#fff;color:var(--ink,#14161a);outline:0;width:100%;box-sizing:border-box}
  .ss-in:focus{border-color:var(--accent,#2f6fed);box-shadow:0 0 0 4px rgba(47,111,237,.10)}
  .ss-in.bad{border-color:#d64545}
  .ss-seg{position:relative;display:inline-flex;border:1px solid var(--line,#e6e8ec);border-radius:999px;padding:3px;background:#fff;height:38px;box-sizing:border-box}
  .ss-seg button{position:relative;z-index:1;border:0;background:none;font:inherit;font-size:12.5px;font-weight:300;color:var(--muted,#6b7380);padding:0 13px;border-radius:999px;cursor:pointer;transition:color .25s;display:inline-flex;align-items:center;gap:6px}
  .ss-seg button.on{color:#fff}
  .ss-seg i{position:absolute;top:3px;bottom:3px;left:3px;border-radius:999px;background:var(--accent,#2f6fed);transition:transform .3s cubic-bezier(.16,1,.3,1),width .3s cubic-bezier(.16,1,.3,1)}
  .ss-dd{position:absolute;left:0;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid var(--line,#e6e8ec);border-radius:12px;box-shadow:0 14px 34px rgba(16,24,40,.12);max-height:220px;overflow:auto;z-index:50;padding:4px}
  .ss-dd div{padding:8px 10px;border-radius:8px;font-size:13px;font-weight:300;cursor:pointer;display:flex;justify-content:space-between;gap:8px}
  .ss-dd div:hover,.ss-dd div.act{background:var(--page,#f6f7f9)}
  .ss-dd div small{color:var(--faint,#9aa1ad);font-size:11px;white-space:nowrap}
  .ss-dd .none{color:var(--muted,#6b7380);cursor:default}
  .ss-foot{display:flex;align-items:center;gap:8px;margin-top:12px}
  .ss-foot .sp{flex:1}
  .ss-err{font-size:12px;color:#d64545}
  .ss-btn{height:34px;padding:0 15px;border-radius:999px;border:1px solid var(--line,#e6e8ec);background:#fff;font:inherit;font-size:12.5px;font-weight:300;cursor:pointer;color:var(--ink,#14161a)}
  .ss-btn:hover{border-color:var(--accent,#2f6fed);color:var(--accent,#2f6fed)}
  .ss-btn.pri{background:var(--accent,#2f6fed);border-color:var(--accent,#2f6fed);color:#fff}
  .ss-btn.pri:hover{color:#fff;background:#2560d6}
  .ss-btn:disabled{opacity:.55;cursor:default}
  .ss-note{font-size:12px;color:var(--muted,#6b7380);font-weight:300}
  @media (max-width:760px){ .ss-row{grid-template-columns:40px minmax(0,1fr) auto} .ss-dt,.ss-q{display:none} .ss-grid{grid-template-columns:1fr 1fr} .ss-f.w2{grid-column:1/-1} }`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const SV = (d, s) => `<svg width="${s||16}" height="${s||16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const PATH = { cold_storage:'<path d="M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18"/><path d="M9 3.5 12 6l3-2.5M9 20.5 12 18l3 2.5"/>',
                 warehouse:'<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/>' };
  const IC = {
    cold_storage: SV(PATH.cold_storage, 18), warehouse: SV(PATH.warehouse, 18),
    edit: SV('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>', 15),
    del: SV('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', 15),
    plus: SV('<path d="M12 5v14M5 12h14"/>', 14),
  };
  const KIND = { cold_storage:{ label:'Cold storage', page:'cold-storage-detail.html', table:'cold_storage_facilities' },
                 warehouse:{ label:'Warehouse', page:'warehouse-detail.html', table:'warehouse_facilities' } };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fd = s => { if(!s) return ''; const d = new Date(s); return isNaN(d) ? s : d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const days = (a, b) => { if(!a || !b) return null; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n >= 0 ? n : null; };

  const facCache = new Map();
  async function facilities(db, kind){
    if(facCache.has(kind)) return facCache.get(kind);
    const p = (async () => {
      let rows = [];
      try{
        const { data, error } = await db.from(KIND[kind].table).select('id,name,city,country,status').order('name');
        if(error) throw error;
        rows = (data || []).filter(r => String(r.status || 'active').toLowerCase() !== 'inactive');
      }catch(e){
        try{ const { data } = await db.schema('smartuna').from('v_party_directory').select('id,name,country').eq('kind', kind).order('name'); rows = data || []; }catch(e2){}
      }
      return rows;
    })();
    facCache.set(kind, p); return p;
  }
  let orgP = null;
  function myOrg(db){
    if(orgP) return orgP;
    orgP = (async () => {
      try{
        const { data:{ session } } = await db.auth.getSession(); if(!session) return null;
        const { data:p } = await db.from('profiles').select('*').eq('id', session.user.id).single();
        let org = p && (p.company_id || p.organisation_id);
        if(!org){ const { data:m } = await db.from('company_members').select('company_id').eq('user_id', session.user.id).eq('status', 'active').limit(1); org = m && m[0] && m[0].company_id; }
        return org || null;
      }catch(e){ return null; }
    })();
    return orgP;
  }

  function mount(host, o){
    const db = o.db, sub = o.subject || {}, stage = o.stage || (sub.raw_material_id ? 'before_processing' : 'after_processing');
    let rows = [], editing = null, missing = false;
    host.classList.add('ss');

    async function load(){
      if(!db){ rows = []; return paint(); }
      let q = db.from('storage_stays').select('*').eq('stage', stage).order('date_in', { ascending:true, nullsFirst:false });
      q = sub.raw_material_id ? q.eq('raw_material_id', sub.raw_material_id) : q.ilike('batch_lot', String(sub.batch_lot || '').replace(/[%*]/g, ''));
      const { data, error } = await q;
      if(error){ missing = /does not exist|schema cache|Could not find/i.test(error.message || ''); rows = []; if(!missing) console.warn('[storage]', error.message); }
      else rows = data || [];
      paint(); o.onChange && o.onChange(rows);
    }

    function rowHTML(r){
      const k = KIND[r.facility_kind] || KIND.cold_storage, n = days(r.date_in, r.date_out);
      const name = r.facility_id ? `<a href="${k.page}?id=${encodeURIComponent(r.facility_id)}">${esc(r.facility_name)}</a>` : `<b>${esc(r.facility_name)}</b>`;
      const qty = [r.quantity_kg != null ? Number(r.quantity_kg).toLocaleString('en-GB') + ' kg' : '', r.packages ? r.packages + ' pkgs' : '', r.temperature_c != null ? r.temperature_c + ' °C' : ''].filter(Boolean).join(' · ');
      return `<div class="ss-row" data-id="${r.id}">
        <div class="ss-ic ${r.facility_kind}">${IC[r.facility_kind] || IC.cold_storage}</div>
        <div class="ss-nm">${name}<span>${esc(k.label.toUpperCase())}${r.reference ? ' · ' + esc(r.reference) : ''}</span></div>
        <div class="ss-dt">${esc(fd(r.date_in) || '—')} → ${esc(r.date_out ? fd(r.date_out) : (r.date_in ? 'still there' : '—'))}<span>${n != null ? n + ' day' + (n === 1 ? '' : 's') : ''}</span></div>
        <div class="ss-q">${esc(qty || '—')}</div>
        <div class="ss-act">${o.readonly ? '' : `<button type="button" class="ss-ib" data-ed title="Edit">${IC.edit}</button><button type="button" class="ss-ib del" data-del title="Remove">${IC.del}</button>`}</div>
      </div>`;
    }
    function paint(){
      if(missing){ host.innerHTML = `<div class="ss-empty">Storage needs the database update smartuna_patch_storage_stays.sql.</div>`; return; }
      const list = rows.filter(r => !editing || editing.id !== r.id).map(rowHTML).join('');
      const what = sub.raw_material_id ? 'this raw material' : 'lot ' + esc(sub.batch_lot || '');
      host.innerHTML = (rows.length ? '' : (editing ? '' : `<div class="ss-empty">${IC.cold_storage}Not recorded at a cold storage or warehouse.</div>`)) + list
        + (editing ? editorHTML(editing) : (o.readonly ? '' : `<button type="button" class="ss-add" data-add>${IC.plus}Add cold storage / warehouse</button>`));
      if(editing) wireEditor();
      host.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => { editing = { ...rows.find(r => r.id === b.closest('.ss-row').dataset.id) }; paint(); });
      host.querySelectorAll('[data-del]').forEach(b => b.onclick = () => remove(b.closest('.ss-row').dataset.id));
      const a = host.querySelector('[data-add]'); if(a) a.onclick = () => { editing = { facility_kind:'cold_storage', stage }; paint(); host.querySelector('[data-fac]').focus(); };
      host.title = 'Where ' + what + ' was kept';
    }
    function editorHTML(e){
      const v = k => e[k] == null ? '' : esc(e[k]);
      return `<div class="ss-ed">
        <div class="ss-grid">
          <div class="ss-f w2"><span>TYPE</span><div class="ss-seg" data-seg><i></i>
            <button type="button" data-k="cold_storage" class="${e.facility_kind === 'cold_storage' ? 'on' : ''}">${SV(PATH.cold_storage, 14)}Cold storage</button>
            <button type="button" data-k="warehouse" class="${e.facility_kind === 'warehouse' ? 'on' : ''}">${SV(PATH.warehouse, 14)}Warehouse</button></div></div>
          <div class="ss-f w2"><span>FACILITY *</span><input class="ss-in" data-fac value="${v('facility_name')}" placeholder="Search ${e.facility_kind === 'warehouse' ? 'warehouses' : 'cold storages'}" autocomplete="off"><div class="ss-dd" data-dd hidden></div></div>
          <div class="ss-f"><span>DATE IN</span><input class="ss-in" type="date" data-k2="date_in" value="${v('date_in')}"></div>
          <div class="ss-f"><span>DATE OUT</span><input class="ss-in" type="date" data-k2="date_out" value="${v('date_out')}"></div>
          <div class="ss-f"><span>QUANTITY (KG)</span><input class="ss-in" type="number" min="0" step="any" data-k2="quantity_kg" value="${v('quantity_kg')}"></div>
          <div class="ss-f"><span>PACKAGES</span><input class="ss-in" type="number" min="0" step="1" data-k2="packages" value="${v('packages')}"></div>
          <div class="ss-f"><span>TEMPERATURE (°C)</span><input class="ss-in" type="number" step="any" data-k2="temperature_c" value="${v('temperature_c')}" placeholder="-18"></div>
          <div class="ss-f"><span>RECEIPT / REF</span><input class="ss-in" data-k2="reference" value="${v('reference')}" placeholder="Warehouse receipt no."></div>
          <div class="ss-f w2"><span>NOTES</span><input class="ss-in" data-k2="notes" value="${v('notes')}"></div>
        </div>
        <div class="ss-foot"><span class="ss-err" data-err></span><span class="sp"></span>
          <button type="button" class="ss-btn" data-cancel>Cancel</button><button type="button" class="ss-btn pri" data-save>Save</button></div>
      </div>`;
    }
    function wireEditor(){
      const ed = host.querySelector('.ss-ed'), seg = ed.querySelector('[data-seg]'), fac = ed.querySelector('[data-fac]'), dd = ed.querySelector('[data-dd]');
      const glide = () => { const on = seg.querySelector('button.on'), i = seg.querySelector('i'); if(on){ i.style.width = on.offsetWidth + 'px'; i.style.transform = `translateX(${on.offsetLeft - 3}px)`; } };
      requestAnimationFrame(glide);
      seg.onclick = ev => { const b = ev.target.closest('button'); if(!b || b.dataset.k === editing.facility_kind) return;
        editing.facility_kind = b.dataset.k; editing.facility_id = null; editing.facility_name = ''; fac.value = '';
        seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); glide();
        fac.placeholder = 'Search ' + (b.dataset.k === 'warehouse' ? 'warehouses' : 'cold storages'); fac.focus(); showDD(); };
      let act = -1, list = [];
      async function showDD(){
        const all = await facilities(db, editing.facility_kind), q = fac.value.trim().toLowerCase();
        list = all.filter(f => !q || String(f.name).toLowerCase().includes(q)).slice(0, 40); act = -1;
        dd.innerHTML = list.length ? list.map((f, i) => `<div data-i="${i}">${esc(f.name)}<small>${esc([f.city, f.country].filter(Boolean).join(', '))}</small></div>`).join('')
          : `<div class="none">No ${KIND[editing.facility_kind].label.toLowerCase()} matches. Add it in Atlas first.</div>`;
        dd.hidden = false;
      }
      const pick = f => { editing.facility_id = f.id; editing.facility_name = f.name; fac.value = f.name; fac.classList.remove('bad'); dd.hidden = true; };
      fac.onfocus = showDD; fac.oninput = () => { editing.facility_id = null; editing.facility_name = fac.value; showDD(); };
      fac.onkeydown = ev => {
        const els = [...dd.querySelectorAll('[data-i]')];
        if(ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){ ev.preventDefault(); if(!els.length) return; act = (act + (ev.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length; els.forEach((x, i) => x.classList.toggle('act', i === act)); }
        else if(ev.key === 'Enter'){ ev.preventDefault(); if(act >= 0 && list[act]) pick(list[act]); }
        else if(ev.key === 'Escape') dd.hidden = true;
      };
      dd.onmousedown = ev => { const d = ev.target.closest('[data-i]'); if(d){ ev.preventDefault(); pick(list[+d.dataset.i]); } };
      fac.onblur = () => setTimeout(() => dd.hidden = true, 120);
      ed.querySelectorAll('[data-k2]').forEach(inp => inp.oninput = () => { editing[inp.dataset.k2] = inp.value; });
      ed.querySelector('[data-cancel]').onclick = () => { editing = null; paint(); };
      ed.querySelector('[data-save]').onclick = save;
    }
    async function save(){
      const ed = host.querySelector('.ss-ed'), err = ed.querySelector('[data-err]'), btn = ed.querySelector('[data-save]');
      const e = editing, num = v => v === '' || v == null ? null : Number(v);
      if(!String(e.facility_name || '').trim()){ err.textContent = 'Pick the facility.'; ed.querySelector('[data-fac]').classList.add('bad'); return; }
      if(e.date_in && e.date_out && e.date_out < e.date_in){ err.textContent = 'Date out is before date in.'; return; }
      const rec = { stage, facility_kind:e.facility_kind, facility_id:e.facility_id || null, facility_name:String(e.facility_name).trim(),
        date_in:e.date_in || null, date_out:e.date_out || null, quantity_kg:num(e.quantity_kg), packages:num(e.packages), temperature_c:num(e.temperature_c),
        reference:e.reference || null, notes:e.notes || null,
        raw_material_id:sub.raw_material_id || null, batch_lot:sub.batch_lot || null, shipment_batch_id:sub.shipment_batch_id || null };
      btn.disabled = true; err.textContent = '';
      let res;
      if(e.id) res = await db.from('storage_stays').update(rec).eq('id', e.id).select();
      else { rec.organisation_id = await myOrg(db); res = await db.from('storage_stays').insert(rec).select(); }
      btn.disabled = false;
      if(res.error){ err.textContent = /row-level|permission/i.test(res.error.message) ? 'You do not have access to save this.' : res.error.message; return; }
      if(!res.data || !res.data.length){ err.textContent = 'Nothing was saved. Check that your profile is linked to a company.'; return; }
      editing = null; await load();
    }
    async function remove(id){
      const r = rows.find(x => x.id === id); if(!r) return;
      if(!confirm(`Remove the stay at ${r.facility_name}?`)) return;
      const { error } = await db.from('storage_stays').delete().eq('id', id);
      if(error){ alert(error.message); return; }
      await load();
    }
    host.innerHTML = '<div class="ss-note">Loading storage…</div>';
    load();
    return { reload:load };
  }

  window.StorageStays = { mount };
})();
