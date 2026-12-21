/* ═══════════════════════════════════════════════════════════════════
   SmarTuna · Site activity
   On a cold storage or warehouse page: "Stored here", every raw material and
   batch code kept there, with dates (from public.storage_stays).
   On a processing plant page: "Processed here", every processing step there
   (public.processing_runs with its inputs and batch codes).

   SiteActivity.mount(hostCard, { db, kind:'cold_storage'|'warehouse'|'processing_plant', id })
   ═══════════════════════════════════════════════════════════════════ */
(function(){
  if(window.SiteActivity) return;
  const CSS = `
  .sa{font-family:Poppins,system-ui,sans-serif;font-weight:300}
  .sa-seg{display:inline-flex;position:relative;background:var(--page,#f4f5f7);border-radius:999px;padding:3px;gap:0}
  .sa-seg button{position:relative;z-index:1;border:0;background:none;font:inherit;font-size:11.5px;font-weight:300;color:var(--muted,#6b7380);height:26px;padding:0 12px;border-radius:999px;cursor:pointer;transition:color .2s}
  .sa-seg button.on{color:var(--ink,#14161a)}
  .sa-seg .pill{position:absolute;top:3px;bottom:3px;left:0;background:#fff;border-radius:999px;box-shadow:0 1px 3px rgba(20,22,26,.12);transition:transform .3s cubic-bezier(.16,1,.3,1),width .3s cubic-bezier(.16,1,.3,1)}
  .sa-list{display:flex;flex-direction:column;margin-top:10px;max-height:420px;overflow:auto}
  .sa-r{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:10px 2px;border-bottom:1px solid var(--line,#eef0f3);text-decoration:none;color:inherit}
  .sa-r:last-child{border-bottom:0}
  a.sa-r:hover .sa-c{color:var(--accent,#2f6fed)}
  .sa-c{font-family:var(--mono,Consolas,monospace);font-size:12px;color:var(--ink,#14161a);transition:color .15s;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sa-s{font-size:11.5px;color:var(--muted,#6b7380);margin-top:2px}
  .sa-d{font-size:11.5px;color:var(--ink,#14161a);text-align:right;white-space:nowrap}
  .sa-d span{display:block;font-family:var(--mono,Consolas,monospace);font-size:10px;color:var(--faint,#9aa1ad)}
  .sa-d .now{color:#1f8a4c}
  .sa-e{font-size:12px;color:var(--muted,#6b7380);padding:10px 0}
  `;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = s => { if(!s) return ''; const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const kg = v => v == null || v === '' ? '' : Number(v).toLocaleString('en-GB', { maximumFractionDigits:2 }) + ' kg';
  function css(){ if(document.getElementById('sa-css')) return; const s = document.createElement('style'); s.id = 'sa-css'; s.textContent = CSS; document.head.appendChild(s); }

  async function mount(host, o){
    if(!host) return; css();
    const plant = o.kind === 'processing_plant';
    const title = plant ? 'Processed here' : 'Stored here';
    host.innerHTML = `<div class="card-h"><div class="card-t">${title}</div><span class="count" id="saCount"></span></div><div class="sa"><div class="sa-e">Loading…</div></div>`;
    const body = host.querySelector('.sa');
    try{
      let rows = [];
      if(plant){
        const { data:runs, error } = await o.db.from('processing_runs').select('*').eq('plant_kind', 'processing_plant').eq('plant_id', o.id).is('deleted_at', null).order('processing_date', { ascending:false });
        if(error) throw error;
        const ids = (runs || []).map(r => r.id);
        const [ins, outs] = ids.length ? await Promise.all([o.db.from('processing_inputs').select('*').in('run_id', ids), o.db.from('batch_codes').select('*').in('run_id', ids).order('line_no')]) : [{ data:[] }, { data:[] }];
        const rmIds = [...new Set((ins.data || []).map(x => x.raw_material_id).filter(Boolean))];
        const rms = rmIds.length ? ((await o.db.from('raw_materials').select('id,rm_ref,reference').in('id', rmIds)).data || []) : [];
        rows = (runs || []).map(r => {
          const i = (ins.data || []).filter(x => x.run_id === r.id).map(x => { const rm = rms.find(m => m.id === x.raw_material_id); return { code: rm ? (rm.rm_ref || rm.reference) : x.batch_code, rm:x.raw_material_id }; });
          const out = (outs.data || []).filter(x => x.run_id === r.id).map(x => x.code);
          const first = i.find(x => x.rm);
          return { open:false, date:r.processing_date, end:r.date_end,
            code: i.map(x => x.code).filter(Boolean).join(', ') + ' → ' + (out.join(', ') || '—'),
            sub: [r.process_type, r.quantity_in_kg != null ? kg(r.quantity_in_kg) + ' in' : '', r.quantity_out_kg != null ? kg(r.quantity_out_kg) + ' out' : ''].filter(Boolean).join(' · '),
            href: first ? 'raw-material-detail.html?id=' + encodeURIComponent(first.rm) : (out[0] ? 'supply-chain-map.html?lot=' + encodeURIComponent(out[0]) : null) };
        });
      }else{
        const { data:stays, error } = await o.db.from('storage_stays').select('*').eq('facility_kind', o.kind).eq('facility_id', o.id).order('date_in', { ascending:false });
        if(error) throw error;
        const rmIds = [...new Set((stays || []).map(x => x.raw_material_id).filter(Boolean))];
        const rms = rmIds.length ? ((await o.db.from('raw_materials').select('id,rm_ref,reference,species_name').in('id', rmIds)).data || []) : [];
        rows = (stays || []).map(s => { const rm = rms.find(m => m.id === s.raw_material_id);
          return { open:!s.date_out, date:s.date_in, end:s.date_out, code: rm ? (rm.rm_ref || rm.reference || 'Raw material') : (s.batch_lot || 'Lot'),
            sub: [rm ? 'Raw material' : 'Batch code', rm && rm.species_name, kg(s.quantity_kg), s.packages ? s.packages + ' packages' : '', s.temperature_c != null ? s.temperature_c + ' °C' : '', s.reference].filter(Boolean).join(' · '),
            href: rm ? 'raw-material-detail.html?id=' + encodeURIComponent(rm.id) : (s.batch_lot ? 'supply-chain-map.html?lot=' + encodeURIComponent(s.batch_lot) : null) }; });
      }
      const cnt = host.querySelector('#saCount'); if(cnt) cnt.textContent = rows.length || '';
      if(!rows.length){ body.innerHTML = `<div class="sa-e">${plant ? 'No processing steps recorded here yet. Add them from the raw material page, under Journey.' : 'Nothing recorded here yet. Add a stay from the raw material page, under Storage.'}</div>`; return; }
      const now = rows.filter(r => r.open).length;
      const seg = plant ? '' : `<div class="sa-seg"><span class="pill"></span><button class="on" data-f="all">All ${rows.length}</button><button data-f="now">Still here ${now}</button><button data-f="past">Left ${rows.length - now}</button></div>`;
      const item = r => `<${r.href ? `a href="${r.href}"` : 'div'} class="sa-r" data-open="${r.open ? 1 : 0}"><div><div class="sa-c">${esc(r.code)}</div><div class="sa-s">${esc(r.sub)}</div></div>
        <div class="sa-d">${fmt(r.date) || 'No date'}<span${r.open ? ' class="now"' : ''}>${plant ? (r.end ? 'to ' + fmt(r.end) : '') : (r.end ? 'out ' + fmt(r.end) : 'still here')}</span></div></${r.href ? 'a' : 'div'}>`;
      body.innerHTML = seg + `<div class="sa-list">${rows.map(item).join('')}</div>`;
      const sg = body.querySelector('.sa-seg');
      if(sg){
        const pill = () => { const on = sg.querySelector('.on'), p = sg.querySelector('.pill'); p.style.width = on.offsetWidth + 'px'; p.style.transform = `translateX(${on.offsetLeft}px)`; };
        requestAnimationFrame(pill);
        sg.onclick = e => { const b = e.target.closest('button'); if(!b) return; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); pill();
          body.querySelectorAll('.sa-r').forEach(r => { r.style.display = b.dataset.f === 'all' || (b.dataset.f === 'now') === (r.dataset.open === '1') ? '' : 'none'; }); };
      }
    }catch(e){
      body.innerHTML = `<div class="sa-e">${/does not exist|schema cache/i.test(e.message || '') ? (plant ? 'Run smartuna_patch_processing.sql to see processing steps here.' : 'Run smartuna_patch_storage_stays.sql to see stays here.') : 'Could not load: ' + esc(e.message || e)}</div>`;
    }
  }
  window.SiteActivity = { mount };
})();
