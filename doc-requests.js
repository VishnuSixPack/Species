/* SmarTuna · Document requests (used by the supply chain map's Verification view and the Evidence page)
   Needs smartuna_patch_doc_requests.sql. Every action goes through its database function.
     DocReq.forShipments(db, ids)  → Map(shipment_id → [request…])   (null when the patch is not installed)
     DocReq.inbox(db)               → open requests addressed to my organisation
     DocReq.ask(db, {shipmentId, ref, po, missing:[kind…], responsible})   the request form
     DocReq.share(db, req)          pick my documents to share with the requester
     DocReq.decline(db, req)        decline with a reason
     DocReq.remind(db, req) · DocReq.cancel(db, req)
     DocReq.preview(db, doc) · DocReq.download(db, doc)   a shared file (doc: {path, file, mime, type})
   Every modal resolves to true when something changed. */
(function(){
  'use strict';
  const KIND = { bl:'Bill of Lading', inv:'Invoice', pl:'Packing list' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const day = d => { if(!d) return ''; const x = new Date(String(d).length <= 10 ? d + 'T00:00:00' : d); return isNaN(x) ? '' : x.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
  const daysLeft = due => Math.round((new Date(due + 'T00:00:00') - new Date(iso(new Date()) + 'T00:00:00')) / 864e5);
  const errMsg = e => String((e && (e.message || e.error_description)) || e || 'Something went wrong').replace(/^.*?ERROR:\s*/, '');

  function css(){
    if(document.getElementById('dq-css')) return;
    const st = document.createElement('style'); st.id = 'dq-css';
    st.textContent = `
.dq-back{position:fixed;inset:0;background:rgba(17,20,26,.42);z-index:5000;display:flex;align-items:center;justify-content:center;padding:20px;font-family:Poppins,system-ui,sans-serif;font-weight:300}
.dq-box{background:#fff;color:#1d2230;border-radius:20px;width:min(460px,100%);max-height:calc(100vh - 40px);overflow:auto;box-shadow:0 30px 80px rgba(17,20,26,.28)}
.dq-box.wide{width:min(900px,100%);height:min(86vh,900px);display:flex;flex-direction:column;overflow:hidden}
.dq-h{display:flex;align-items:flex-start;gap:12px;padding:18px 20px 6px}
.dq-h h3{margin:0;font-size:17px;font-weight:400;flex:1}
.dq-h small{display:block;font-family:Consolas,ui-monospace,monospace;font-size:11px;color:#7a8291;margin-top:3px}
.dq-x{width:32px;height:32px;border-radius:50%;border:1px solid #e3e6eb;background:#fff;cursor:pointer;display:grid;place-items:center;color:#5b6372;flex:none}
.dq-x:hover{border-color:#2f6fed;color:#2f6fed}
.dq-b{padding:8px 20px 4px;font-size:13px;line-height:1.55}
.dq-k{font-family:Consolas,ui-monospace,monospace;font-size:11px;color:#7a8291;margin:12px 0 6px;display:block}
.dq-chk{display:flex;flex-direction:column;gap:6px}
.dq-chk label{display:flex;align-items:center;gap:10px;border:1px solid #e3e6eb;border-radius:12px;padding:9px 12px;cursor:pointer;font-size:13px}
.dq-chk label:hover{border-color:#2f6fed}
.dq-chk input{accent-color:#2f6fed;margin:0}
.dq-chk em{margin-left:auto;font-style:normal;font-family:Consolas,ui-monospace,monospace;font-size:10.5px;color:#1f9d63}
.dq-b textarea,.dq-b input[type=date]{width:100%;box-sizing:border-box;border:1px solid #e3e6eb;border-radius:12px;padding:9px 12px;font:inherit;font-size:13px;color:#1d2230;outline:none;background:#fff}
.dq-b textarea{min-height:70px;resize:vertical}
.dq-b textarea:focus,.dq-b input:focus{border-color:#2f6fed;box-shadow:0 0 0 3px rgba(47,111,237,.12)}
.dq-dates{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.dq-dates button{border:1px solid #e3e6eb;background:#fff;border-radius:999px;padding:5px 11px;font:inherit;font-size:12px;cursor:pointer;color:#1d2230}
.dq-dates button.on,.dq-dates button:hover{border-color:#2f6fed;color:#2f6fed}
.dq-f{display:flex;justify-content:flex-end;gap:8px;padding:14px 20px 18px}
.dq-btn{border:1px solid #e3e6eb;background:#fff;border-radius:999px;padding:9px 16px;font:inherit;font-size:13px;font-weight:400;cursor:pointer;color:#1d2230}
.dq-btn:hover{border-color:#2f6fed;color:#2f6fed}
.dq-btn.p{background:#2f6fed;border-color:#2f6fed;color:#fff;box-shadow:0 6px 16px rgba(47,111,237,.25)}
.dq-btn.p:hover{background:#2560d6;color:#fff}
.dq-btn:disabled{opacity:.5;cursor:default}
.dq-err{color:#a12f2f;background:#fdeeee;border-radius:12px;padding:8px 12px;font-size:12.5px;margin-top:10px}
.dq-err:empty{display:none}
.dq-doc{display:flex;align-items:center;gap:10px;border:1px solid #e3e6eb;border-radius:12px;padding:9px 12px;cursor:pointer;font-size:13px}
.dq-doc+.dq-doc{margin-top:6px}
.dq-doc:hover{border-color:#2f6fed}
.dq-doc span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dq-doc small{font-family:Consolas,ui-monospace,monospace;font-size:10.5px;color:#7a8291;white-space:nowrap}
.dq-doc input{accent-color:#2f6fed;margin:0}
.dq-empty{color:#7a8291;font-size:12.5px;padding:8px 0}
.dq-frame{flex:1;border:0;width:100%;background:#f2f4f7}
.dq-img{flex:1;overflow:auto;display:grid;place-items:center;background:#f2f4f7}
.dq-img img{max-width:100%;max-height:100%}
.dq-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#1d2230;color:#fff;padding:10px 16px;border-radius:999px;font:300 13px Poppins,system-ui,sans-serif;z-index:6000;box-shadow:0 10px 30px rgba(17,20,26,.25)}
.dq-toast.bad{background:#a12f2f}`;
    document.head.appendChild(st);
  }
  const X = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  function toast(msg, bad){
    css(); const t = document.createElement('div'); t.className = 'dq-toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }
  /* a modal: html body, returns {el, close(v), done:Promise} */
  function modal(title, sub, body, foot, wide){
    css();
    const back = document.createElement('div'); back.className = 'dq-back';
    back.innerHTML = `<div class="dq-box${wide ? ' wide' : ''}" role="dialog" aria-modal="true"><div class="dq-h"><div style="flex:1;min-width:0"><h3>${esc(title)}</h3>${sub ? `<small>${esc(sub)}</small>` : ''}</div><button class="dq-x" data-x aria-label="Close">${X}</button></div>${body}${foot ? `<div class="dq-f">${foot}</div>` : ''}</div>`;
    document.body.appendChild(back);
    let res; const done = new Promise(r => res = r);
    const close = v => { document.removeEventListener('keydown', key, true); back.remove(); res(v); };
    const key = e => { if(e.key === 'Escape'){ e.stopPropagation(); close(false); } };
    document.addEventListener('keydown', key, true);
    back.addEventListener('mousedown', e => { if(e.target === back) close(false); });
    back.querySelector('[data-x]').onclick = () => close(false);
    back.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => close(false));
    return { el:back, close, done };
  }

  async function forShipments(db, ids){
    if(!db || !ids || !ids.length) return new Map();
    const { data, error } = await db.rpc('smt_doc_requests_for', { p_ids: ids });
    if(error) return null;
    const m = new Map(); (data || []).forEach(r => { if(!m.has(r.shipment_id)) m.set(r.shipment_id, []); m.get(r.shipment_id).push(r); });
    return m;
  }
  async function inbox(db){
    const { data, error } = await db.rpc('smt_doc_requests_inbox');
    if(error) return null;
    return data || [];
  }

  /* the request form */
  function ask(db, o){
    const missing = (o.missing && o.missing.length ? o.missing : ['bl','inv','pl']);
    const all = (o.kinds || ['bl','inv','pl']);
    const M = modal('Request documents', `${o.ref || 'Shipment'}${o.po ? ' · order ' + o.po : ''} · from ${o.responsible || 'the exporter'}`,
      `<div class="dq-b">
        <span class="dq-k">Documents</span>
        <div class="dq-chk">${all.map(k => `<label><input type="checkbox" value="${k}"${missing.includes(k) ? ' checked' : ''}>${KIND[k]}${missing.includes(k) ? '' : '<em>already there</em>'}</label>`).join('')}</div>
        <span class="dq-k">Needed by (at most 14 days)</span>
        <input type="date" data-due value="${plus(7)}" min="${plus(0)}" max="${plus(14)}">
        <div class="dq-dates">${[[3,'3 days'],[7,'1 week'],[14,'2 weeks']].map(([n, l]) => `<button type="button" data-d="${n}"${n === 7 ? ' class="on"' : ''}>${l}</button>`).join('')}</div>
        <span class="dq-k">Note (optional)</span>
        <textarea data-note placeholder="e.g. Needed for customs clearance in Los Angeles"></textarea>
        <div class="dq-err" data-err></div>
      </div>`,
      `<button class="dq-btn" data-cancel>Cancel</button><button class="dq-btn p" data-send>Send request</button>`);
    const el = M.el, due = el.querySelector('[data-due]');
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { due.value = plus(+b.dataset.d); el.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b)); });
    due.oninput = () => el.querySelectorAll('[data-d]').forEach(x => x.classList.remove('on'));
    el.querySelector('[data-send]').onclick = async () => {
      const kinds = [...el.querySelectorAll('.dq-chk input:checked')].map(x => x.value), err = el.querySelector('[data-err]');
      if(!kinds.length){ err.textContent = 'Choose at least one document.'; return; }
      if(!due.value || due.value < plus(0) || due.value > plus(14)){ err.textContent = 'Choose a date within the next 14 days.'; return; }
      const b = el.querySelector('[data-send]'); b.disabled = true; err.textContent = '';
      const { error } = await db.rpc('smt_doc_request_create', { p_shipment:o.shipmentId, p_kinds:kinds, p_note:el.querySelector('[data-note]').value || null, p_due:due.value });
      if(error){ err.textContent = errMsg(error); b.disabled = false; return; }
      M.close(true); toast('Request sent to ' + (o.responsible || 'the exporter'));
    };
    return M.done;
  }

  /* share my documents with the requester */
  async function share(db, req){
    const M = modal('Share documents', `With ${req.requester_name || 'the requester'} · ${req.kinds.map(k => KIND[k]).join(', ')}`,
      `<div class="dq-b"><span class="dq-k">Your documents</span><div data-list><div class="dq-empty">Loading…</div></div>
        <div class="dq-empty" style="margin-top:8px">Only the files you tick are shared, and only with ${esc(req.requester_name || 'the requester')}. They can preview and download them.</div>
        <div class="dq-err" data-err></div></div>`,
      `<button class="dq-btn" data-cancel>Cancel</button><button class="dq-btn p" data-go disabled>Share</button>`);
    const el = M.el, list = el.querySelector('[data-list]'), go = el.querySelector('[data-go]');
    const { data, error } = await db.rpc('smt_doc_candidates', { p_request:req.id });
    if(error){ list.innerHTML = `<div class="dq-err">${esc(errMsg(error))}</div>`; return M.done; }
    if(!(data || []).length){ list.innerHTML = '<div class="dq-empty">No matching documents in your buckets yet. Upload them first.</div>'; return M.done; }
    list.innerHTML = data.map(d => `<label class="dq-doc"><input type="checkbox" value="${d.id}"${d.shared ? ' checked disabled' : ''}><span>${esc(d.file_name || d.doc_type)}</span><small>${esc(d.doc_type || '')}${d.bucket_ref ? ' · ' + esc(d.bucket_ref) : ''}${d.shared ? ' · shared' : ''}</small></label>`).join('');
    const upd = () => go.disabled = !el.querySelector('.dq-doc input:checked:not(:disabled)');
    el.querySelectorAll('.dq-doc input').forEach(i => i.onchange = upd);
    go.onclick = async () => {
      go.disabled = true; const err = el.querySelector('[data-err]'); err.textContent = '';
      for(const i of el.querySelectorAll('.dq-doc input:checked:not(:disabled)')){
        const { error } = await db.rpc('smt_doc_share', { p_request:req.id, p_document:i.value });
        if(error){ err.textContent = errMsg(error); go.disabled = false; return; }
      }
      M.close(true); toast('Shared with ' + (req.requester_name || 'the requester'));
    };
    return M.done;
  }

  function decline(db, req){
    const M = modal('Decline the request', `From ${req.requester_name || 'the requester'} · ${req.kinds.map(k => KIND[k]).join(', ')}`,
      `<div class="dq-b"><span class="dq-k">Reason (the requester sees it)</span><textarea data-r placeholder="e.g. Bulk cargo: no packing list is issued"></textarea><div class="dq-err" data-err></div></div>`,
      `<button class="dq-btn" data-cancel>Cancel</button><button class="dq-btn p" data-go>Decline</button>`);
    const el = M.el; el.querySelector('[data-r]').focus();
    el.querySelector('[data-go]').onclick = async () => {
      const r = el.querySelector('[data-r]').value.trim(), err = el.querySelector('[data-err]');
      if(!r){ err.textContent = 'Give a reason, so they know why.'; return; }
      const { error } = await db.rpc('smt_doc_request_decline', { p_id:req.id, p_reason:r });
      if(error){ err.textContent = errMsg(error); return; }
      M.close(true); toast('Request declined');
    };
    return M.done;
  }
  async function remind(db, req){
    const { error } = await db.rpc('smt_doc_request_remind', { p_id:req.id });
    if(error){ toast(errMsg(error), true); return false; }
    toast('Reminder sent to ' + (req.responsible_name || 'the exporter')); return true;
  }
  async function cancel(db, req){
    const { error } = await db.rpc('smt_doc_request_cancel', { p_id:req.id });
    if(error){ toast(errMsg(error), true); return false; }
    toast('Request cancelled'); return true;
  }

  /* a shared file: preview in SmarTuna, or download */
  async function url(db, doc, dl){
    if(!doc || !doc.path){ toast('This document has no file attached', true); return null; }
    const { data, error } = await db.storage.from('evidence').createSignedUrl(doc.path, 300, dl ? { download: doc.file || true } : undefined);
    if(error){ toast('Could not open the file: ' + errMsg(error), true); return null; }
    return data.signedUrl;
  }
  async function preview(db, doc){
    const u = await url(db, doc, false); if(!u) return;
    const img = /^image\//.test(doc.mime || '') || /\.(png|jpe?g|gif|webp)$/i.test(doc.file || '');
    const M = modal(doc.file || doc.type || 'Document', doc.type || '',
      img ? `<div class="dq-img"><img src="${esc(u)}" alt=""></div>` : `<iframe class="dq-frame" src="${esc(u)}" title="Document preview"></iframe>`,
      `<button class="dq-btn" data-dl>Download</button><button class="dq-btn" data-cancel>Close</button>`, true);
    M.el.querySelector('[data-dl]').onclick = () => download(db, doc);
    return M.done;
  }
  async function download(db, doc){
    const u = await url(db, doc, true); if(!u) return;
    const a = document.createElement('a'); a.href = u; a.download = doc.file || ''; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  }

  window.DocReq = { KIND, forShipments, inbox, ask, share, decline, remind, cancel, preview, download, toast, day, daysLeft, esc };
})();
