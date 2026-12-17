/* SmarTuna · Messages core
   Data layer, live updates and message rendering shared by messages.html and the mini chat (messages-mini.js).
   Tables and functions come from smartuna_patch_messages.sql. */
/* GIF search uses GIPHY. Paste your GIPHY API key here (developers.giphy.com, free) to turn it on;
   without one, the GIF tab offers uploading a GIF from the computer instead. */
window.SMT_GIPHY_KEY = window.SMT_GIPHY_KEY || '';

(function(){
  if(window.SmtMsg) return;
  const URL_ = 'https://enbdaajcromxmhgcverp.supabase.co', KEY_ = 'sb_publishable_NxQj3wE3UqijQVwwUNCfxg_f2uFLRz5';
  const sb = () => window._sharedSupabase || (window._sharedSupabase = supabase.createClient(URL_, KEY_));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const hhmm = d => d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
  function when(iso){
    if(!iso) return ''; const d = new Date(iso), n = new Date();
    if(d.toDateString() === n.toDateString()) return hhmm(d);
    const y = new Date(n); y.setDate(n.getDate() - 1); if(d.toDateString() === y.toDateString()) return 'Yesterday';
    if(n - d < 6 * 864e5) return d.toLocaleDateString('en-GB', { weekday:'short' });
    return `${d.getDate()} ${MON[d.getMonth()]}`;
  }
  function dayLabel(iso){
    const d = new Date(iso), n = new Date();
    if(d.toDateString() === n.toDateString()) return 'Today';
    const y = new Date(n); y.setDate(n.getDate() - 1); if(d.toDateString() === y.toDateString()) return 'Yesterday';
    return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
  }
  const initials = n => String(n || '?').replace(/@.*$/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('') || '?';
  const PALETTE = ['#2f6fed','#0e86b8','#7c5cd6','#1f9d6b','#c27a12','#d1497a','#4b5563'];
  const colorOf = (key, c) => c || PALETTE[[...String(key || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % PALETTE.length];
  const KIND_IC = {
    org:   '<path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 21v-5h6v5M9 10h.01M15 10h.01M9 13h.01M15 13h.01"/>',
    team:  '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.2c2.8.3 5 2.6 5 5.8"/>',
    group: '<circle cx="12" cy="8" r="3.2"/><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/>'
  };
  const svg = (d, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  function avatar(t, size = 40, online){
    const k = t.kind || 'direct', dot = online ? '<i class="sm-on"></i>' : '';
    if(k !== 'direct' && KIND_IC[k]) return `<span class="sm-av sm-av-${k}" style="width:${size}px;height:${size}px">${svg(KIND_IC[k], size * .45)}${dot}</span>`;
    const name = t.title || t.name || '?';
    if(t.photo_url) return `<span class="sm-av" style="width:${size}px;height:${size}px"><img src="${esc(t.photo_url)}" alt="">${dot}</span>`;
    return `<span class="sm-av" style="width:${size}px;height:${size}px;background:${colorOf(t.other_id || t.id || name, t.color)};font-size:${Math.round(size * .32)}px">${esc(initials(name))}${dot}</span>`;
  }

  /* jsonb columns can arrive as text from some clients: always hand out arrays / objects */
  const js = (v, d) => { if(v == null) return d; if(typeof v === 'string'){ try{ return JSON.parse(v); }catch(e){ return d; } } return v; };
  const norm = m => m ? Object.assign(m, { attachments: Array.isArray(js(m.attachments, [])) ? js(m.attachments, []) : [], card: js(m.card, null) }) : m;

  /* ---------- state ---------- */
  const S = { me:null, orgs:[], online:new Set(), listeners:new Set(), typing:new Map(), ch:null, pres:null };
  function emit(ev, data){ S.listeners.forEach(fn => { try{ fn(ev, data); }catch(e){ console.error(e); } }); }

  async function init(){
    if(S.me) return S.me;
    const { data:{ session } } = await sb().auth.getSession();
    if(!session) return null;
    const u = session.user;
    const { data:p } = await sb().from('profiles').select('first_name,last_name,email,company_id,photo_url,avatar_color').eq('id', u.id).maybeSingle();
    const name = [p?.first_name, p?.last_name].filter(Boolean).join(' ') || p?.email || u.email || 'Me';
    const ids = new Set(); if(p?.company_id) ids.add(p.company_id);
    try{ const { data:m } = await sb().from('company_members').select('company_id,status').eq('user_id', u.id); (m || []).forEach(x => { if((x.status || 'active') === 'active') ids.add(x.company_id); }); }catch(e){}
    let orgs = [];
    if(ids.size){ const { data:c } = await sb().from('companies').select('id,company_name').in('id', [...ids]); orgs = (c || []).map(x => ({ id:x.id, name:x.company_name })); }
    S.me = { id:u.id, name, photo_url:p?.photo_url || null, color:p?.avatar_color || null, company:orgs[0]?.name || '', company_id:p?.company_id || orgs[0]?.id || null };
    S.orgs = orgs;
    live();
    return S.me;
  }

  /* ---------- live: new messages, presence, typing ---------- */
  function live(){
    try{
      S.ch = sb().channel('smt-msg-' + S.me.id)
        .on('postgres_changes', { event:'INSERT', schema:'public', table:'msg_messages' }, p => emit('message', norm(p.new)))
        .on('postgres_changes', { event:'UPDATE', schema:'public', table:'msg_messages' }, p => emit('update', norm(p.new)))
        .subscribe();
      S.pres = sb().channel('smt-presence', { config:{ presence:{ key:S.me.id } } });
      S.pres.on('presence', { event:'sync' }, () => { S.online = new Set(Object.keys(S.pres.presenceState())); emit('presence', S.online); })
            .on('broadcast', { event:'typing' }, ({ payload }) => {
              if(!payload || payload.user === S.me.id) return;
              const k = payload.thread; clearTimeout((S.typing.get(k) || {}).t);
              S.typing.set(k, { name:payload.name, t:setTimeout(() => { S.typing.delete(k); emit('typing', k); }, 3500) }); emit('typing', k);
            })
            .subscribe(st => { if(st === 'SUBSCRIBED') S.pres.track({ at:Date.now() }); });
    }catch(e){ console.warn('Live updates unavailable', e); }
  }
  let _tt = 0;
  function typing(thread){ const n = Date.now(); if(n - _tt < 1500 || !S.pres) return; _tt = n; try{ S.pres.send({ type:'broadcast', event:'typing', payload:{ thread, user:S.me.id, name:S.me.name } }); }catch(e){} }

  /* ---------- data ---------- */
  const rpc = async (fn, args) => { const { data, error } = await sb().rpc(fn, args || {}); if(error) throw error; return data; };
  const inbox = () => rpc('msg_inbox');
  const people = q => rpc('msg_people', { p_q:q || '' });
  const orgList = q => rpc('msg_orgs', { p_q:q || '' });
  const direct = uid => rpc('msg_direct', { p_user:uid });
  const orgThread = (mine, other) => rpc('msg_org', { p_my_org:mine, p_other_org:other });
  const team = org => rpc('msg_team', { p_org:org });
  const group = (title, ids) => rpc('msg_group', { p_title:title, p_users:ids });
  const markRead = t => rpc('msg_mark_read', { p_thread:t }).catch(() => {});
  const pin = (t, on) => rpc('msg_pin', { p_thread:t, p_on:on });
  const respond = (t, yes) => rpc('msg_respond', { p_thread:t, p_accept:!!yes });
  const clear = t => rpc('msg_clear', { p_thread:t });
  const setBg = (t, bg) => rpc('msg_set_bg', { p_thread:t, p_bg:bg || '' });
  const threadPeople = t => rpc('msg_thread_people', { p_thread:t });
  async function messages(thread, before, since){
    let q = sb().from('msg_messages').select('*').eq('thread_id', thread).order('created_at', { ascending:false }).limit(60);
    if(before) q = q.lt('created_at', before);
    if(since) q = q.gt('created_at', since);
    const { data, error } = await q; if(error) throw error; return (data || []).map(norm).reverse();
  }
  async function send(thread, m){
    const row = { thread_id:thread, sender_id:S.me.id, sender_name:S.me.name, sender_company:S.me.company || null,
                  kind:m.kind || 'text', body:m.body || null, attachments:m.attachments || [], card:m.card || null, reply_to:m.reply_to || null };
    const { data, error } = await sb().from('msg_messages').insert(row).select('*').single();
    if(error) throw error; return norm(data);
  }
  const remove = id => sb().from('msg_messages').update({ deleted_at:new Date().toISOString(), body:null, attachments:[], card:null }).eq('id', id);

  /* ---------- files ---------- */
  async function upload(thread, file, extra){
    const safe = String(file.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `${thread}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}-${safe}`;
    const { error } = await sb().storage.from('messages').upload(path, file, { contentType:file.type || 'application/octet-stream', upsert:false });
    if(error) throw error;
    const a = { path, name:file.name || safe, type:file.type || '', size:file.size || 0, ...(extra || {}) };
    if(/^image\//.test(a.type)){ try{ const d = await imgSize(file); a.w = d.w; a.h = d.h; }catch(e){} }
    return a;
  }
  const imgSize = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => { ok({ w:i.naturalWidth, h:i.naturalHeight }); URL.revokeObjectURL(i.src); }; i.onerror = no; i.src = URL.createObjectURL(f); });
  const URLS = new Map();
  async function signAll(paths){
    const need = [...new Set(paths)].filter(p => p && !URLS.has(p));
    if(need.length){
      const { data } = await sb().storage.from('messages').createSignedUrls(need, 3600);
      (data || []).forEach(x => { if(x.signedUrl || x.signedURL) URLS.set(x.path, x.signedUrl || x.signedURL); });
    }
    return URLS;
  }
  /* fill <img data-sm-src> / <audio data-sm-src> / <a data-sm-href> inside an element with signed URLs */
  async function hydrate(root){
    const els = [...root.querySelectorAll('[data-sm-src],[data-sm-href]')];
    if(!els.length) return;
    await signAll(els.map(e => e.dataset.smSrc || e.dataset.smHref));
    els.forEach(e => {
      const p = e.dataset.smSrc || e.dataset.smHref, u = URLS.get(p); if(!u) return;
      if(e.dataset.smSrc){ e.src = u; delete e.dataset.smSrc; } else { e.href = u; delete e.dataset.smHref; }
    });
  }

  /* ---------- voice notes ---------- */
  function recorder(){
    let mr, chunks = [], ctx, an, peaks = [], tick, t0, stream;
    return {
      async start(onLevel){
        stream = await navigator.mediaDevices.getUserMedia({ audio:true });
        mr = new MediaRecorder(stream); chunks = []; peaks = []; t0 = Date.now();
        mr.ondataavailable = e => e.data.size && chunks.push(e.data); mr.start();
        ctx = new (window.AudioContext || window.webkitAudioContext)(); an = ctx.createAnalyser(); an.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Uint8Array(an.fftSize);
        tick = setInterval(() => { an.getByteTimeDomainData(buf); let s = 0; for(const v of buf) s += (v - 128) ** 2; const r = Math.min(1, Math.sqrt(s / buf.length) / 40); peaks.push(r); onLevel && onLevel(r, (Date.now() - t0) / 1000); }, 90);
      },
      stop(){ return new Promise(ok => {
        clearInterval(tick);
        mr.onstop = () => { stream.getTracks().forEach(t => t.stop()); try{ ctx.close(); }catch(e){}
          const blob = new Blob(chunks, { type:mr.mimeType || 'audio/webm' });
          const n = 44, step = Math.max(1, peaks.length / n), out = [];
          for(let i = 0; i < n; i++){ const sl = peaks.slice(Math.floor(i * step), Math.floor((i + 1) * step) || undefined); out.push(+(Math.max(.08, sl.length ? Math.max(...sl) : .08)).toFixed(2)); }
          ok({ blob, duration:(Date.now() - t0) / 1000, peaks:out });
        };
        mr.stop();
      }); },
      cancel(){ clearInterval(tick); try{ mr.onstop = null; mr.stop(); }catch(e){} stream && stream.getTracks().forEach(t => t.stop()); try{ ctx.close(); }catch(e){} }
    };
  }
  const fmtDur = s => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  let PLAYING = null;
  document.addEventListener('click', async e => {
    const b = e.target.closest('.sm-voice .sm-play'); if(!b) return;
    const box = b.closest('.sm-voice'), au = box.querySelector('audio');
    if(au.dataset.smSrc) await hydrate(box);
    if(PLAYING && PLAYING !== au){ PLAYING.pause(); }
    if(au.paused){ au.play(); PLAYING = au; } else au.pause();
  });
  document.addEventListener('play', e => { if(e.target.closest && e.target.closest('.sm-voice')) e.target.closest('.sm-voice').classList.add('on'); }, true);
  document.addEventListener('pause', e => { if(e.target.closest && e.target.closest('.sm-voice')) e.target.closest('.sm-voice').classList.remove('on'); }, true);
  document.addEventListener('timeupdate', e => {
    const box = e.target.closest && e.target.closest('.sm-voice'); if(!box) return;
    const a = e.target, d = a.duration && isFinite(a.duration) ? a.duration : +box.dataset.dur || 1, pct = a.currentTime / d;
    box.querySelectorAll('.sm-wave i').forEach((b, i, all) => b.classList.toggle('p', i / all.length <= pct));
    box.querySelector('.sm-dur').textContent = fmtDur(a.currentTime || 0);
  }, true);
  document.addEventListener('ended', e => { const box = e.target.closest && e.target.closest('.sm-voice'); if(box){ box.querySelectorAll('.sm-wave i').forEach(b => b.classList.remove('p')); box.querySelector('.sm-dur').textContent = fmtDur(+box.dataset.dur); } }, true);

  /* ---------- SmarTuna record cards ---------- */
  const CARD_TYPES = { shipment:'Shipment', lot:'Lot', raw_material:'Raw material', master_order:'Master order' };
  const fd = iso => { if(!iso) return ''; const d = new Date(String(iso).slice(0, 10) + 'T00:00:00'); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const fnum = n => n == null || n === '' ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits:2 });
  async function cardSearch(q, type){
    q = String(q || '').trim().replace(/[,()*%]/g, ''); const out = [];
    const like = `%${q}%`;
    const want = t => !type || type === t;
    const jobs = [];
    if(want('shipment')) jobs.push(sb().from('shipments').select('id,shipment_ref,transport_mode,origin_name,destination_name,departure_date,departure_planned,status,exporter_name,importer_name')
      .is('deleted_at', null).or(q ? `shipment_ref.ilike.${like},origin_name.ilike.${like},destination_name.ilike.${like}` : 'id.not.is.null').order('created_at', { ascending:false }).limit(8)
      .then(({ data }) => (data || []).forEach(s => out.push({ type:'shipment', id:s.id, title:s.shipment_ref || 'Shipment', subtitle:[s.origin_name, s.destination_name].filter(Boolean).join(' → '),
        href:'shipment-detail.html?id=' + s.id, stats:[{ l:'Mode', v:s.transport_mode || '—' }, { l:'Departure', v:fd(s.departure_date || s.departure_planned) || '—' }, { l:'Status', v:s.status || '—' }] }))));
    if(want('lot')) jobs.push(sb().from('shipment_batches').select('id,batch_lot,packages,processing_date,expiry_date,raw_material_ref')
      .or(q ? `batch_lot.ilike.${like}` : 'id.not.is.null').order('id').limit(8)
      .then(({ data }) => (data || []).filter(b => b.batch_lot).forEach(b => out.push({ type:'lot', id:b.id, title:'Lot ' + b.batch_lot, subtitle:b.raw_material_ref ? 'From ' + b.raw_material_ref : '',
        href:'supply-chain-map.html?lot=' + encodeURIComponent(b.batch_lot), stats:[{ l:'Packages', v:fnum(b.packages) || '—' }, { l:'Processed', v:fd(b.processing_date) || '—' }, { l:'Expiry', v:fd(b.expiry_date) || '—' }] }))));
    if(want('raw_material')) jobs.push(sb().from('raw_materials').select('id,rm_ref,name,supplier_name,origin_country,received_date,quantity_kg')
      .is('deleted_at', null).or(q ? `rm_ref.ilike.${like},name.ilike.${like},supplier_name.ilike.${like}` : 'id.not.is.null').order('received_date', { ascending:false }).limit(8)
      .then(({ data }) => (data || []).forEach(r => out.push({ type:'raw_material', id:r.id, title:r.rm_ref || r.name || 'Raw material', subtitle:[r.name, r.supplier_name].filter(Boolean).join(' · '),
        href:'raw-material-detail.html?id=' + r.id, stats:[{ l:'Quantity', v:r.quantity_kg != null ? fnum(r.quantity_kg) + ' kg' : '—' }, { l:'Received', v:fd(r.received_date) || '—' }, { l:'Origin', v:r.origin_country || '—' }] }))));
    if(want('master_order')) jobs.push(sb().schema('smartuna').from('v_master_list').select('id,ref_id,master_no,external_reference,product,order_quantity,quantity_unit,allocated_pct,buyer')
      .or(q ? `master_no.ilike.${like},external_reference.ilike.${like},product.ilike.${like}` : 'id.not.is.null').order('ref_id', { ascending:false }).limit(8)
      .then(({ data }) => (data || []).forEach(m => out.push({ type:'master_order', id:m.id, title:(m.external_reference || m.master_no), subtitle:[m.product, m.buyer ? 'to ' + m.buyer : ''].filter(Boolean).join(' · '),
        href:'order-detail.html?order=' + m.ref_id, stats:[{ l:'Quantity', v:`${fnum(m.order_quantity)} ${m.quantity_unit || ''}`.trim() }, { l:'Allocated', v:(m.allocated_pct ?? 0) + '%' }, { l:'Ref', v:String(m.ref_id) }] }))).catch(() => {}));
    await Promise.all(jobs.map(j => Promise.resolve(j).catch(() => {})));
    return out;
  }

  /* ---------- stickers (drawn in house, no outside service) ---------- */
  const STK = {
    thumbs:['Thumbs up','<circle cx="60" cy="60" r="54" fill="#e8f0fe"/><path d="M38 58h12v34H38z" fill="#2f6fed"/><path d="M50 60l14-26c3-6 12-4 12 3v15h16c6 0 10 5 9 11l-5 22c-1 5-5 8-10 8H50z" fill="#ffd166" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M38 58h12v34H38z" fill="none" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/>'],
    thanks:['Thank you','<rect x="8" y="26" width="104" height="68" rx="22" fill="#2f6fed"/><path d="M38 94l-6 16 20-16" fill="#2f6fed"/><text x="60" y="68" text-anchor="middle" font-family="Poppins,Arial" font-size="19" fill="#fff">Thank you</text><circle cx="98" cy="30" r="10" fill="#ff7a90"/><path d="M93 29c0-3 4-4 5-1 1-3 5-2 5 1 0 3-5 6-5 6s-5-3-5-6z" fill="#fff"/>'],
    hello:['Hello','<circle cx="60" cy="60" r="54" fill="#fff4d6"/><path d="M44 86c-8-10-9-24-3-36l8-14c2-4 8-2 7 2l-4 14 14-30c2-4 8-3 7 2l-9 26 16-27c2-4 8-2 7 2l-12 28 13-18c3-3 8-1 6 3l-12 24c-6 12-24 19-38 24z" fill="#ffd166" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M22 40c-3-5-2-11 2-15M98 82c4 2 8 1 11-2" stroke="#f5a524" stroke-width="4" stroke-linecap="round" fill="none"/>'],
    heart:['Heart','<path d="M60 102S14 74 14 44c0-14 11-24 24-24 9 0 17 5 22 13 5-8 13-13 22-13 13 0 24 10 24 24 0 30-46 58-46 58z" fill="#ff5c7a" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M34 38c2-5 7-8 12-8" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".7"/>'],
    party:['Celebrate','<path d="M22 102l20-58 36 36z" fill="#ffd166" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M33 72l14 14M28 86l8 8" stroke="#ff5c7a" stroke-width="5" stroke-linecap="round"/><circle cx="76" cy="26" r="6" fill="#2f6fed"/><circle cx="98" cy="46" r="5" fill="#ff5c7a"/><circle cx="92" cy="18" r="4" fill="#1f9d6b"/><path d="M58 38c4-10 0-18-6-22M84 64c10-4 18 0 22 6" stroke="#7c5cd6" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M102 82l4 8 8 2-8 3-3 8-3-8-8-3 8-2z" fill="#f5a524"/>'],
    tuna:['Tuna','<circle cx="60" cy="60" r="54" fill="#e6f4fb"/><path d="M14 62c14-20 40-28 64-22 10 2 18 8 24 14l8-12v40l-8-12c-6 6-14 12-24 14-24 6-50-2-64-22z" fill="#2c4a6e" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M18 64c18 10 44 14 70 6" stroke="#a9c7e8" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M52 40l10-14 8 16M50 82l8 12 8-12" fill="#ffd166" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><circle cx="30" cy="58" r="4" fill="#fff"/><circle cx="30" cy="58" r="2" fill="#14161a"/>'],
    ship:['Shipped','<circle cx="60" cy="60" r="54" fill="#e8f0fe"/><rect x="30" y="38" width="16" height="14" fill="#ff7a90" stroke="#14161a" stroke-width="2.5"/><rect x="48" y="38" width="16" height="14" fill="#ffd166" stroke="#14161a" stroke-width="2.5"/><rect x="66" y="38" width="16" height="14" fill="#1f9d6b" stroke="#14161a" stroke-width="2.5"/><rect x="84" y="30" width="10" height="22" fill="#fff" stroke="#14161a" stroke-width="2.5"/><path d="M18 52h88l-12 26H28z" fill="#2f6fed" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M10 88c8 6 16 6 24 0s16-6 24 0 16 6 24 0 16-6 24 0" stroke="#2f6fed" stroke-width="4" fill="none" stroke-linecap="round"/>'],
    plane:['On the way','<circle cx="60" cy="60" r="54" fill="#f1ecfb"/><path d="M20 66l70-34c8-4 14 4 8 10L72 66l6 30-8 4-14-24-16 10 2 12-6 3-8-16-16-6z" fill="#fff" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><path d="M14 92c10-4 22-4 30 2" stroke="#7c5cd6" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="2 8"/>'],
    truck:['Delivered','<circle cx="60" cy="60" r="54" fill="#fff4d6"/><rect x="14" y="40" width="58" height="36" rx="4" fill="#f5a524" stroke="#14161a" stroke-width="3"/><path d="M72 50h18l14 14v12H72z" fill="#fff" stroke="#14161a" stroke-width="3" stroke-linejoin="round"/><circle cx="34" cy="80" r="9" fill="#14161a"/><circle cx="34" cy="80" r="3" fill="#fff"/><circle cx="88" cy="80" r="9" fill="#14161a"/><circle cx="88" cy="80" r="3" fill="#fff"/><path d="M28 58l8 8 16-16" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'],
    approved:['Approved','<circle cx="60" cy="60" r="50" fill="#fff" stroke="#1f9d6b" stroke-width="6" stroke-dasharray="6 5"/><circle cx="60" cy="60" r="38" fill="#e6f6ee" stroke="#1f9d6b" stroke-width="3"/><text x="60" y="58" text-anchor="middle" font-family="Poppins,Arial" font-size="15" fill="#1f9d6b" letter-spacing="1">APPROVED</text><path d="M44 68l10 9 22-20" stroke="#1f9d6b" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'],
    frozen:['Keep frozen','<circle cx="60" cy="60" r="54" fill="#e6f4fb"/><g stroke="#0e86b8" stroke-width="6" stroke-linecap="round"><path d="M60 18v84M24 39l72 42M24 81l72-42"/></g><g stroke="#0e86b8" stroke-width="4" stroke-linecap="round" fill="none"><path d="M52 24l8 8 8-8M52 96l8-8 8 8M24 52l11-3-3-11M96 68l-11 3 3 11M24 68l11 3-3 11M96 52l-11-3 3-11"/></g><circle cx="60" cy="60" r="8" fill="#fff" stroke="#0e86b8" stroke-width="4"/>'],
    coffee:['Coffee break','<circle cx="60" cy="60" r="54" fill="#fdf0e6"/><path d="M28 50h52v22c0 14-11 24-26 24S28 86 28 72z" fill="#fff" stroke="#14161a" stroke-width="3"/><path d="M80 56h6c7 0 11 5 10 11-1 7-7 10-14 10h-4" fill="none" stroke="#14161a" stroke-width="3"/><path d="M32 52h44v8H32z" fill="#8a5a35"/><path d="M44 40c-4-6 4-8 0-16M56 40c-4-6 4-8 0-16M68 40c-4-6 4-8 0-16" stroke="#b9a18c" stroke-width="3" fill="none" stroke-linecap="round"/>']
  };
  const stickerSvg = (id, size) => STK[id] ? `<svg viewBox="0 0 120 120" width="${size || 120}" height="${size || 120}" role="img" aria-label="${STK[id][0]}">${STK[id][1]}</svg>` : '';

  /* ---------- GIFs: GIPHY when a key is set (window.SMT_GIPHY_KEY in messages-core.js or the page) ---------- */
  const GIPHY_KEY = () => window.SMT_GIPHY_KEY || '';
  async function gifSearch(q){
    if(!GIPHY_KEY()) return null;
    const u = q ? `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY()}&q=${encodeURIComponent(q)}&limit=24&rating=g`
                : `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_KEY()}&limit=24&rating=g`;
    const r = await fetch(u); if(!r.ok) throw new Error('GIF search is not available right now');
    const j = await r.json();
    return (j.data || []).map(g => ({ id:g.id, title:g.title || 'GIF', url:g.images?.fixed_height?.url || g.images?.original?.url,
      preview:g.images?.fixed_height_small?.url || g.images?.fixed_height?.url, w:+(g.images?.fixed_height?.width || 200), h:+(g.images?.fixed_height?.height || 200) }));
  }

  /* ---------- chat backgrounds ---------- */
  const BGS = {
    '':     ['Default', 'linear-gradient(180deg,#f7f9fc,#f3f6fa)'],
    plain:  ['Plain', '#ffffff'],
    sky:    ['Sky', 'linear-gradient(160deg,#eaf2ff 0%,#f7fbff 60%,#e9f6ff 100%)'],
    mint:   ['Mint', 'linear-gradient(160deg,#e9f8f1,#f6fbf8)'],
    sand:   ['Sand', 'linear-gradient(160deg,#fbf3e6,#fffaf2)'],
    lilac:  ['Lilac', 'linear-gradient(160deg,#f1ecfb,#faf8fe)'],
    waves:  ['Waves', "#f3f7fd url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='40'%3E%3Cpath d='M0 20c20-12 40-12 60 0s40 12 60 0' fill='none' stroke='%23dbe6f7' stroke-width='2'/%3E%3C/svg%3E\")"],
    fish:   ['Fish', "#f6f9fc url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='90'%3E%3Cg fill='none' stroke='%23dde5f0' stroke-width='2'%3E%3Cpath d='M12 30c8-8 20-8 28 0-8 8-20 8-28 0zM40 30l7-6v12z'/%3E%3Cpath d='M52 72c8-8 20-8 28 0-8 8-20 8-28 0zM80 72l7-6v12z'/%3E%3C/g%3E%3C/svg%3E\")"],
    dots:   ['Dots', "#f8fafc url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='22' height='22'%3E%3Ccircle cx='2' cy='2' r='1.4' fill='%23d6dde8'/%3E%3C/svg%3E\")"],
    night:  ['Night', 'linear-gradient(160deg,#1b2230,#11151d)']
  };

  /* ---------- rendering ---------- */
  const FILE_IC = '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>';
  const CARD_IC = { shipment:'<path d="M3 17h18l-2 3H5z"/><path d="M5 17V9h10l3 4v4"/><path d="M9 9V5h4"/>', lot:'<path d="M20 7l-8-4-8 4 8 4z"/><path d="M4 7v10l8 4 8-4V7"/><path d="M12 11v10"/>',
                    raw_material:'<path d="M2 12c3-5 9-7 15-4l5-3v14l-5-3c-6 3-12 1-15-4z"/><circle cx="16" cy="11" r="1"/>', master_order:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>' };
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`).replace(/\n/g, '<br>');
  function bubble(m, o){
    o = o || {};
    const mine = m.sender_id === S.me.id;
    if(m.deleted_at) return `<div class="sm-msg ${mine ? 'me' : ''}" data-id="${m.id}"><div class="sm-b sm-del">Message deleted</div></div>`;
    if(m.kind === 'system') return `<div class="sm-sys">${esc(m.body)}</div>`;
    if(m.kind === 'sticker' || m.kind === 'gif'){
      const g = (m.attachments || [])[0] || {};
      const art = m.kind === 'sticker' ? `<span class="sm-stk">${stickerSvg(m.body, 132)}</span>`
        : `<a class="sm-gif" href="${esc(g.url || '#')}" target="_blank" rel="noopener"><img src="${esc(g.url || '')}" alt="${esc(g.name || 'GIF')}" loading="lazy" style="aspect-ratio:${g.w && g.h ? g.w + '/' + g.h : 'auto'}"><span>GIF</span></a>`;
      const mineS = m.sender_id === S.me.id;
      const whoS = !mineS && o.showName ? `<div class="sm-who">${esc(m.sender_name || 'Someone')}</div>` : '';
      const sideS = !mineS && o.avatar ? `<span class="sm-side">${o.avatar}</span>` : (!mineS && o.gap ? '<span class="sm-side"></span>' : '');
      return `<div class="sm-msg ${mineS ? 'me' : ''} ${o.tight ? 'tight' : ''}" data-id="${m.id}">${sideS}<div class="sm-col">${whoS}${art}${o.time !== false ? `<div class="sm-time">${hhmm(new Date(m.created_at))}</div>` : ''}</div></div>`;
    }
    const imgs = (m.attachments || []).filter(a => /^image\//.test(a.type)), files = (m.attachments || []).filter(a => !/^image\//.test(a.type) && !/^audio\//.test(a.type));
    const voice = (m.attachments || []).find(a => /^audio\//.test(a.type));
    let inner = '';
    if(m.body && m.kind !== 'voice') inner += `<div class="sm-t">${linkify(m.body)}</div>`;
    if(m.card){
      const c = m.card;
      inner += `<a class="sm-card" href="${esc(c.href || '#')}" target="_top">
        <div class="sm-card-h"><span class="sm-card-ic">${svg(CARD_IC[c.type] || FILE_IC, 15)}</span><span><b>${esc(c.title)}</b><small>${esc(CARD_TYPES[c.type] || 'Record')}${c.subtitle ? ' · ' + esc(c.subtitle) : ''}</small></span></div>
        <div class="sm-tiles">${(c.stats || []).slice(0, 3).map(s => `<div class="sm-tile"><span>${esc(s.l)}</span><b>${esc(s.v)}</b></div>`).join('')}</div></a>`;
    }
    if(imgs.length){
      const show = imgs.slice(0, 3), more = imgs.length - 3;
      inner += `<div class="sm-pics n${Math.min(3, imgs.length)}">${show.map((a, i) => `<a class="sm-pic" data-sm-href="${esc(a.path)}" target="_blank" rel="noopener"><img data-sm-src="${esc(a.path)}" alt="${esc(a.name)}" loading="lazy">${i === 2 && more > 0 ? `<span class="sm-more">${more}+</span>` : ''}</a>`).join('')}</div>`;
    }
    if(files.length) inner += files.map(a => `<a class="sm-file" data-sm-href="${esc(a.path)}" target="_blank" rel="noopener">${svg(FILE_IC, 18)}<span><b>${esc(a.name)}</b><small>${esc((a.name.split('.').pop() || '').toUpperCase())} · ${kb(a.size || 0)}</small></span></a>`).join('');
    if(voice){
      const peaks = voice.peaks && voice.peaks.length ? voice.peaks : Array.from({ length:44 }, (_, i) => .25 + .5 * Math.abs(Math.sin(i * 1.7)));
      inner += `<div class="sm-voice" data-dur="${voice.duration || 0}"><button type="button" class="sm-play" aria-label="Play voice note">${svg('<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>', 14)}${svg('<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/>', 14)}</button>
        <span class="sm-wave">${peaks.map(p => `<i style="height:${Math.round(4 + p * 22)}px"></i>`).join('')}</span><span class="sm-dur">${fmtDur(voice.duration)}</span><audio preload="none" data-sm-src="${esc(voice.path)}"></audio></div>`;
    }
    const who = !mine && o.showName ? `<div class="sm-who">${esc(m.sender_name || 'Someone')}${m.sender_company ? ' · ' + esc(m.sender_company) : ''}</div>` : '';
    const ticks = mine ? `<span class="sm-tick ${o.read ? 'r' : ''}">${svg('<path d="M2 13l4 4L16 7"/>' + (o.read ? '<path d="M9 16l1 1L22 7"/>' : ''), 13)}</span>` : '';
    const side = !mine && o.avatar ? `<span class="sm-side">${o.avatar}</span>` : (!mine && o.gap ? '<span class="sm-side"></span>' : '');
    return `<div class="sm-msg ${mine ? 'me' : ''} ${o.tight ? 'tight' : ''}" data-id="${m.id}">${side}<div class="sm-col">${who}<div class="sm-b ${m.card || imgs.length ? 'rich' : ''}">${inner}</div>
      ${o.time !== false ? `<div class="sm-time">${hhmm(new Date(m.created_at))}${m.edited_at ? ' · edited' : ''}${ticks}</div>` : ''}</div></div>`;
  }

  const CSS = `
  .sm-av{position:relative;display:inline-grid;place-items:center;border-radius:50%;color:#fff;flex:none;background:#2f6fed;font-family:Poppins,sans-serif;font-weight:400}
  .sm-av img{width:100%;height:100%;object-fit:cover;border-radius:50%}
  .sm-av-org{background:#e8f0fe;color:#2f6fed} .sm-av-team{background:#e6f6ee;color:#1f9d6b} .sm-av-group{background:#f1ecfb;color:#7c5cd6}
  .sm-on{position:absolute;right:0;bottom:0;width:27%;height:27%;min-width:8px;min-height:8px;border-radius:50%;background:#22c55e;border:2px solid #fff}
  .sm-msg{display:flex;gap:8px;align-items:flex-end;margin:10px 0 0;max-width:100%}
  .sm-msg.tight{margin-top:3px}
  .sm-msg.me{justify-content:flex-end}
  .sm-side{width:30px;flex:none;align-self:flex-start}
  .sm-col{display:flex;flex-direction:column;max-width:min(76%,560px);min-width:0}
  .sm-msg.me .sm-col{align-items:flex-end}
  .sm-who{font-family:Consolas,monospace;font-size:10.5px;color:#9aa1ad;margin:0 0 3px 4px}
  .sm-b{background:#14161a;color:#fff;border-radius:18px 18px 18px 6px;padding:10px 14px;font-size:13.5px;font-weight:300;line-height:1.5;overflow-wrap:anywhere;min-width:0}
  .sm-msg.me .sm-b{background:#fff;color:#14161a;border:1px solid #e6e8ec;border-radius:18px 18px 6px 18px}
  .sm-b.rich{padding:8px}
  .sm-b.rich .sm-t{padding:2px 6px 8px}
  .sm-b a{color:inherit;text-decoration:underline}
  .sm-del{background:transparent!important;color:#9aa1ad!important;border:1px dashed #d6dbe3!important;font-style:italic}
  .sm-time{font-family:Consolas,monospace;font-size:10px;color:#9aa1ad;margin:4px 6px 0;display:flex;align-items:center;gap:4px}
  .sm-tick{color:#b3bac6;display:inline-flex} .sm-tick.r{color:#2f6fed}
  .sm-sys{text-align:center;font-family:Consolas,monospace;font-size:10.5px;color:#9aa1ad;margin:12px 0}
  .sm-day{display:flex;align-items:center;gap:10px;margin:18px 0 6px;font-family:Consolas,monospace;font-size:10.5px;color:#9aa1ad}
  .sm-day::before,.sm-day::after{content:"";flex:1;height:1px;background:#e6e8ec}
  .sm-card{display:block;text-decoration:none!important;color:inherit}
  .sm-card-h{display:flex;gap:10px;align-items:center;padding:4px 6px 8px}
  .sm-card-h b{display:block;font-weight:400;font-size:13.5px} .sm-card-h small{display:block;font-size:11.5px;opacity:.65}
  .sm-card-ic{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:rgba(255,255,255,.12);flex:none}
  .sm-msg.me .sm-card-ic{background:#f3f7ff;color:#2f6fed}
  .sm-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
  .sm-tile{background:#fff;color:#14161a;border-radius:12px;padding:10px 11px;min-width:0}
  .sm-msg.me .sm-tile{background:#f6f8fb}
  .sm-tile span{display:block;font-size:11px;color:#6b7380;font-weight:300}
  .sm-tile b{display:block;font-weight:400;font-size:15px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sm-pics{display:grid;gap:4px;grid-template-columns:repeat(3,minmax(0,1fr));width:min(420px,100%)}
  .sm-pics.n1{grid-template-columns:1fr;width:min(300px,100%)} .sm-pics.n2{grid-template-columns:1fr 1fr;width:min(340px,100%)}
  .sm-pic{position:relative;display:block;aspect-ratio:1/1;border-radius:12px;overflow:hidden;background:#2a2d33}
  .sm-pics.n1 .sm-pic{aspect-ratio:4/3}
  .sm-pic img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}
  .sm-pic:hover img{transform:scale(1.04)}
  .sm-more{position:absolute;inset:0;display:grid;place-items:center;background:rgba(20,22,26,.5);color:#fff;font-size:20px;text-decoration:none}
  .sm-file{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.1);text-decoration:none!important;margin-top:4px;min-width:220px}
  .sm-msg.me .sm-file{background:#f6f8fb}
  .sm-file b{display:block;font-weight:400;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px}
  .sm-file small{display:block;font-family:Consolas,monospace;font-size:10px;opacity:.6}
  .sm-voice{display:flex;align-items:center;gap:10px;min-width:230px}
  .sm-play{width:32px;height:32px;border-radius:50%;border:0;background:#fff;color:#14161a;display:grid;place-items:center;cursor:pointer;flex:none}
  .sm-msg.me .sm-play{background:#14161a;color:#fff}
  .sm-play svg:last-child{display:none} .sm-voice.on .sm-play svg:first-child{display:none} .sm-voice.on .sm-play svg:last-child{display:block}
  .sm-wave{display:flex;align-items:center;gap:2px;flex:1;height:28px}
  .sm-wave i{width:3px;border-radius:2px;background:currentColor;opacity:.35;transition:opacity .15s}
  .sm-wave i.p{opacity:1}
  .sm-dur{font-family:Consolas,monospace;font-size:11px;opacity:.75;min-width:30px;text-align:right}
  .sm-stk{display:block;width:132px;height:132px;filter:drop-shadow(0 6px 14px rgba(16,24,40,.12));animation:smpop .35s cubic-bezier(.2,.8,.2,1)}
  .sm-stk svg{width:100%;height:100%}
  @keyframes smpop{from{transform:scale(.7);opacity:0}}
  .sm-gif{position:relative;display:block;max-width:260px;border-radius:16px;overflow:hidden;background:#e9edf3}
  .sm-gif img{display:block;width:100%;height:auto;max-height:260px;object-fit:cover}
  .sm-gif span{position:absolute;left:8px;bottom:8px;font-family:Consolas,monospace;font-size:9.5px;color:#fff;background:rgba(20,22,26,.55);border-radius:6px;padding:1px 6px}
  .sm-typing{display:inline-flex;gap:3px;align-items:center}
  .sm-typing i{width:5px;height:5px;border-radius:50%;background:currentColor;opacity:.4;animation:smdot 1s infinite}
  .sm-typing i:nth-child(2){animation-delay:.15s} .sm-typing i:nth-child(3){animation-delay:.3s}
  @keyframes smdot{50%{opacity:1;transform:translateY(-2px)}}
  `;
  (function(){ const st = document.createElement('style'); st.id = 'smtmsg-css'; st.textContent = CSS; document.head.appendChild(st); })();

  window.SmtMsg = { sb, esc, when, dayLabel, hhmm, initials, colorOf, avatar, svg, init, get me(){ return S.me; }, get orgs(){ return S.orgs; }, get online(){ return S.online; },
    typingIn: t => S.typing.get(t), on:fn => (S.listeners.add(fn), () => S.listeners.delete(fn)),
    inbox, people, orgList, direct, orgThread, team, group, markRead, pin, respond, clear, setBg, threadPeople, messages, send, remove, typing,
    STK, stickerSvg, gifSearch, BGS, get gifReady(){ return !!GIPHY_KEY(); },
    upload, signAll, hydrate, recorder, fmtDur, cardSearch, CARD_TYPES, CARD_IC, bubble };
})();
