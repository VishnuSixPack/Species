/* SmarTuna · mini chat
   A small chat window docked bottom-right, next to the SmarTuna voice assistant. Loaded on every page by
   notifications.js. Also keeps the unread count on the "Messages" item of the top nav. Uses messages-core.js. */
(function(){
  if(window.__smtMini) return; window.__smtMini = true;
  if(!window.supabase) return;
  const FULL = window.SMT_MESSAGES_PAGE === true || !!document.querySelector('.msg-app') || /\/messages?(\.html)?$/i.test(location.pathname);

  /* unread badge on the top nav */
  window.SmtMsgBadge = function(n){
    document.querySelectorAll('a.nav-item[href*="messages"]').forEach(a => {
      let b = a.querySelector('.smt-nb'); if(!b){ b = document.createElement('span'); b.className = 'smt-nb'; a.appendChild(b); }
      b.textContent = n > 99 ? '99+' : n; b.hidden = !n;
    });
    const fb = document.getElementById('smtMiniCnt'); if(fb){ fb.textContent = n > 99 ? '99+' : n; fb.hidden = !n; }
  };
  /* the Messages nav item opens the Messages page */
  document.querySelectorAll('a[href="modules.html#messages"].nav-item').forEach(a => a.setAttribute('href', 'messages.html'));
  const st0 = document.createElement('style');
  st0.textContent = `.smt-nb{min-width:16px;height:16px;padding:0 5px;margin-left:4px;border-radius:999px;background:#f59e0b;color:#fff;font-family:Consolas,monospace;font-size:9.5px;display:inline-grid;place-items:center;line-height:1}.smt-nb[hidden]{display:none}`;
  document.head.appendChild(st0);

  function need(src){ return new Promise(ok => { if(window.SmtMsg) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ok; document.head.appendChild(s); }); }

  need('messages-core.js').then(async () => {
    if(!window.SmtMsg || FULL) return;   /* the Messages page runs its own UI and badge */
    const M = SmtMsg, esc = M.esc;
    const me = await M.init().catch(() => null); if(!me) return;
    let THREADS = [];
    const total = () => THREADS.reduce((t, x) => t + (x.unread || 0), 0);
    async function refresh(){ try{ THREADS = await M.inbox(); }catch(e){ THREADS = []; } SmtMsgBadge(total()); if(open && !CUR) paintList(); }

    const css = `
    .smi-fab{position:fixed;right:24px;bottom:24px;z-index:9990;width:54px;height:54px;border-radius:50%;border:0;background:#14161a;color:#fff;display:grid;place-items:center;cursor:pointer;box-shadow:0 12px 30px rgba(16,24,40,.25);transition:transform .25s cubic-bezier(.2,.8,.2,1),right .3s}
    .smi-fab:hover{transform:translateY(-2px) scale(1.04)}
    .smi-fab.twin:hover{filter:brightness(1.06)}
    .smi-fab svg{width:22px;height:22px}
    .smi-cnt{position:absolute;top:-3px;right:-3px;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#f59e0b;color:#fff;font-family:Consolas,monospace;font-size:10.5px;display:grid;place-items:center;border:2px solid #fff}
    .smi-cnt[hidden]{display:none}
    .smi-p{position:fixed;right:24px;bottom:90px;z-index:9991;width:380px;height:min(560px,calc(100vh - 120px));display:flex;flex-direction:column;background:#fff;border:1px solid #e6e8ec;border-radius:22px;box-shadow:0 30px 70px rgba(16,24,40,.22);overflow:hidden;
      font-family:Poppins,system-ui,sans-serif;font-weight:300;color:#14161a;transform-origin:bottom right;transform:scale(.92) translateY(10px);opacity:0;pointer-events:none;transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s}
    .smi-p.open{transform:none;opacity:1;pointer-events:auto}
    .smi-h{display:flex;align-items:center;gap:10px;padding:14px 14px 10px;border-bottom:1px solid #eef0f3}
    .smi-h .t{flex:1;min-width:0} .smi-h .t b{display:block;font-weight:400;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .smi-h .t small{display:block;font-size:11px;color:#6b7380;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .smi-ib{width:32px;height:32px;border:0;border-radius:10px;background:none;color:#6b7380;display:grid;place-items:center;cursor:pointer;flex:none;text-decoration:none}
    .smi-ib:hover{background:#f3f6fb;color:#14161a}
    .smi-ib svg{width:17px;height:17px}
    .smi-s{margin:10px 12px 4px;display:flex;align-items:center;gap:8px;height:36px;padding:0 12px;border:1px solid #e6e8ec;border-radius:999px;color:#9aa1ad}
    .smi-s input{flex:1;border:0;outline:0;font:inherit;font-size:12.5px;font-weight:300;background:none}
    .smi-l{flex:1;overflow:auto;padding:4px 6px 8px}
    .smi-th{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 8px;border-radius:14px;cursor:pointer}
    .smi-th:hover{background:#f6f8fb}
    .smi-th .n{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:400}
    .smi-th .p{font-size:12px;color:#6b7380;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .smi-th .p.ty{color:#1f9d6b}
    .smi-th .r{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
    .smi-th .tm{font-family:Consolas,monospace;font-size:10px;color:#9aa1ad}
    .smi-th .u{min-width:16px;height:16px;padding:0 5px;border-radius:999px;background:#f59e0b;color:#fff;font-family:Consolas,monospace;font-size:9.5px;display:grid;place-items:center}
    .smi-none{padding:30px 16px;text-align:center;color:#6b7380;font-size:12.5px}
    .smi-sc{flex:1;overflow:auto;padding:4px 12px 12px;background:linear-gradient(180deg,#f7f9fc,#f3f6fa)}
    .smi-sc .sm-col{max-width:88%} .smi-sc .sm-b{font-size:13px;padding:8px 12px} .smi-sc .sm-tiles .sm-tile b{font-size:13px} .smi-sc .sm-voice{min-width:0;width:230px} .smi-sc .sm-wave{overflow:hidden;min-width:0} .smi-sc .sm-wave i{flex:none} .smi-sc .sm-dur{flex:none}
    .smi-c{display:flex;align-items:flex-end;gap:4px;padding:8px 8px 10px;border-top:1px solid #eef0f3}
    .smi-c textarea{flex:1;border:1px solid #e6e8ec;border-radius:20px;background:#f7f9fc;resize:none;font:inherit;font-size:13px;font-weight:300;line-height:1.45;padding:8px 12px;max-height:100px;outline:0}
    .smi-c textarea:focus{border-color:#2f6fed;background:#fff}
    .smi-send{width:38px;height:38px;border:0;border-radius:50%;background:#14161a;color:#fff;display:grid;place-items:center;cursor:pointer;flex:none}
    .smi-send svg{width:16px;height:16px}
    .smi-rec{display:none;flex:1;align-items:center;gap:8px;height:38px;padding:0 10px;font-family:Consolas,monospace;font-size:12px;color:#6b7380}
    .smi-c.rec .smi-rec{display:flex} .smi-c.rec textarea,.smi-c.rec .smi-tool{display:none}
    .smi-rec i{width:9px;height:9px;border-radius:50%;background:#ef4444;animation:smip 1s infinite} @keyframes smip{50%{opacity:.3}}
    .smi-rec button{margin-left:auto;border:0;background:none;font:inherit;color:#6b7380;cursor:pointer}
    .smi-pend{font-size:11.5px;color:#2f6fed;padding:4px 14px 0}
    @media (max-width:520px){ .smi-p{right:8px;left:8px;width:auto;bottom:84px} }`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const S = (d, s) => M.svg(d, s || 18);
    const fab = document.createElement('button'); fab.className = 'smi-fab'; fab.title = 'Messages'; fab.setAttribute('aria-label', 'Messages');
    fab.innerHTML = S('<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.4A8 8 0 1121 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>', 22) + '<span class="smi-cnt" id="smtMiniCnt" hidden></span>';
    const pane = document.createElement('div'); pane.className = 'smi-p'; pane.setAttribute('role', 'dialog'); pane.setAttribute('aria-label', 'Messages');
    document.body.append(pane, fab);

    /* sit next to the voice assistant (or any other button docked bottom-right) and wear its look */
    const visible = el => { for(let n = el; n && n !== document.body; n = n.parentElement){ const cs = getComputedStyle(n); if(cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; } return true; };
    const painted = cs => (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') || cs.backgroundImage !== 'none' || (cs.boxShadow && cs.boxShadow !== 'none') || parseFloat(cs.borderTopWidth) > 0;
    const fixedUp = el => { for(let n = el; n && n !== document.body; n = n.parentElement){ if(getComputedStyle(n).position === 'fixed') return n; } return null; };
    /* the button really showing in the bottom-right corner (not hidden panels of the same widget) */
    function cornerButton(){
      const W = window.innerWidth, H = window.innerHeight;
      for(const [x, y] of [[W - 50, H - 50], [W - 40, H - 40], [W - 60, H - 60], [W - 34, H - 34]]){
        for(const el of document.elementsFromPoint(x, y)){
          if(el === fab || fab.contains(el) || pane.contains(el) || el === document.body || el === document.documentElement) continue;
          if(!fixedUp(el)) break;                                   /* page content: nothing docked here */
          let n = el;
          while(n && n !== document.body){
            const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
            if(r.width >= 28 && r.height >= 28 && r.width <= 120 && r.height <= 120 && painted(cs) && visible(n)
               && r.left > W * .6 && r.top > H * .6) return n;
            if(r.width > 160 || r.height > 160) break;
            n = n.parentElement;
          }
        }
      }
      return null;
    }
    function dress(src){
      const cs = getComputedStyle(src), r = src.getBoundingClientRect();
      const w = Math.round(r.width), h = Math.round(r.height);
      Object.assign(fab.style, { width:w + 'px', height:h + 'px', borderRadius:cs.borderRadius, backgroundColor:cs.backgroundColor, backgroundImage:cs.backgroundImage,
        color:cs.color, border:cs.border, boxShadow:cs.boxShadow, backdropFilter:cs.backdropFilter, webkitBackdropFilter:cs.webkitBackdropFilter });
      const ic = fab.querySelector('svg'); if(ic){ ic.style.width = ic.style.height = Math.round(Math.min(w, h) * .42) + 'px'; }
      fab.classList.add('twin');
      return r;
    }
    function dock(){
      fab.style.right = '24px'; fab.style.bottom = '24px';
      const btn = cornerButton();
      if(btn){
        const r = dress(btn), size = fab.getBoundingClientRect();
        fab.style.right = (window.innerWidth - r.left + 12) + 'px';
        fab.style.bottom = Math.max(8, Math.round(window.innerHeight - r.bottom + (r.height - size.height) / 2)) + 'px';
      }
      const fr = fab.getBoundingClientRect();
      pane.style.right = window.innerWidth > 520 ? fab.style.right : '';
      pane.style.bottom = window.innerWidth > 520 ? (window.innerHeight - fr.top + 12) + 'px' : '';
    }
    setTimeout(dock, 300); setTimeout(dock, 1500); setTimeout(dock, 4000); window.addEventListener('resize', dock);

    let open = false, CUR = null, MSGS = [], REC = null, PEND = [];
    fab.onclick = () => { open = !open; pane.classList.toggle('open', open); if(open){ CUR ? paintChat() : paintList(); refresh(); } };

    function paintList(){
      pane.innerHTML = `<div class="smi-h"><div class="t"><b>Messages</b><small>${esc(me.company || me.name)}</small></div>
          <a class="smi-ib" href="messages.html" title="Open Messages">${S('<path d="M14 4h6v6M20 4l-8 8M10 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-4"/>', 16)}</a>
          <button class="smi-ib" data-x title="Close">${S('<path d="M6 6l12 12M18 6L6 18"/>', 16)}</button></div>
        <label class="smi-s">${S('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 14)}<input placeholder="Search" id="smiQ"></label>
        <div class="smi-l" id="smiL"></div>`;
      const q = pane.querySelector('#smiQ'), L = pane.querySelector('#smiL');
      const draw = () => {
        const s = q.value.trim().toLowerCase(), rows = THREADS.filter(t => !s || [t.title, t.subtitle].some(v => String(v || '').toLowerCase().includes(s)));
        L.innerHTML = rows.length ? rows.map(t => { const ty = M.typingIn(t.id);
          return `<div class="smi-th" data-id="${t.id}">${M.avatar(t, 40, t.kind === 'direct' && M.online.has(t.other_id))}<div style="min-width:0"><div class="n">${esc(t.title || 'Conversation')}</div>
            <div class="p ${ty ? 'ty' : ''}">${t.status === 'pending' ? 'Message request' : ty ? 'typing…' : t.last_preview ? (t.last_mine ? 'You: ' : '') + esc(t.last_preview) : esc(t.subtitle || '')}</div></div>
            <div class="r"><span class="tm">${M.when(t.last_message_at)}</span>${t.unread ? `<span class="u">${t.unread}</span>` : ''}</div></div>`; }).join('')
          : `<div class="smi-none">${THREADS.length ? 'Nothing matches.' : 'No conversations yet.'}<br><a href="messages.html" style="color:#2f6fed">Start one in Messages</a></div>`;
      };
      q.oninput = draw; draw();
      L.onclick = e => { const r = e.target.closest('.smi-th'); if(r) openThread(r.dataset.id); };
      pane.querySelector('[data-x]').onclick = () => fab.click();
    }
    async function openThread(id){
      CUR = THREADS.find(t => t.id === id); if(!CUR) return;
      MSGS = []; PEND = [];
      if(CUR.status === 'pending'){ paintRequest(); return; }
      paintChat();
      try{ MSGS = await M.messages(id, null, CUR.cleared_at); }catch(e){}
      drawMsgs(); M.markRead(id).then(() => { CUR.unread = 0; SmtMsgBadge(total()); });
    }
    function paintRequest(){
      const t = CUR;
      pane.innerHTML = `<div class="smi-h"><button class="smi-ib" data-back title="Back">${S('<path d="M15 6l-6 6 6 6"/>')}</button><div class="t"><b>Message request</b></div>
          <button class="smi-ib" data-x title="Close">${S('<path d="M6 6l12 12M18 6L6 18"/>', 16)}</button></div>
        <div class="smi-sc" style="display:grid;place-items:center;text-align:center"><div style="padding:20px">${M.avatar(t, 56)}
          <div style="font-size:15px;margin:12px 0 4px">${esc(t.kind === 'group' ? (t.requested_by || 'Someone') + ' added you to ' + (t.title || 'a group') : (t.title || 'Someone') + ' wants to message you')}</div>
          <div style="font-size:12px;color:#6b7380;line-height:1.6;margin-bottom:16px">${esc(t.kind === 'direct' && t.subtitle ? 'From ' + t.subtitle + '. ' : '')}Their messages stay hidden until you accept.</div>
          <div style="display:flex;gap:8px;justify-content:center"><button data-no style="height:36px;padding:0 16px;border:1px solid #e6e8ec;border-radius:999px;background:#fff;font:inherit;cursor:pointer">Decline</button>
          <button data-yes style="height:36px;padding:0 16px;border:0;border-radius:999px;background:#14161a;color:#fff;font:inherit;cursor:pointer">Accept</button></div></div></div>`;
      pane.querySelector('[data-back]').onclick = () => { CUR = null; paintList(); };
      pane.querySelector('[data-x]').onclick = () => fab.click();
      pane.querySelector('[data-yes]').onclick = async () => { await M.respond(t.id, true); await refresh(); openThread(t.id); };
      pane.querySelector('[data-no]').onclick = async () => { await M.respond(t.id, false); CUR = null; await refresh(); paintList(); };
    }
    function paintChat(){
      const t = CUR, ty = M.typingIn(t.id), on = t.kind === 'direct' && M.online.has(t.other_id);
      pane.innerHTML = `<div class="smi-h"><button class="smi-ib" data-back title="Back">${S('<path d="M15 6l-6 6 6 6"/>')}</button>${M.avatar(t, 36, on)}
          <div class="t"><b>${esc(t.title || 'Conversation')}</b><small>${ty ? 'typing…' : on ? 'Online' : esc(t.subtitle || '')}</small></div>
          <a class="smi-ib" href="messages.html?t=${t.id}" title="Open in Messages">${S('<path d="M14 4h6v6M20 4l-8 8M10 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-4"/>', 16)}</a>
          <button class="smi-ib" data-x title="Close">${S('<path d="M6 6l12 12M18 6L6 18"/>', 16)}</button></div>
        <div class="smi-sc" id="smiSc"></div><div class="smi-pend" id="smiPend" hidden></div>
        <div class="smi-c" id="smiC">
          <button class="smi-ib smi-tool" data-att title="Attach photos or files">${S('<path d="M21 11l-8.6 8.6a5 5 0 01-7-7L14 4a3.3 3.3 0 014.7 4.7L10 17.4a1.7 1.7 0 01-2.4-2.4L15.5 7"/>')}</button>
          <textarea rows="1" id="smiT" placeholder="Write a message"></textarea>
          <div class="smi-rec"><i></i><span id="smiRt">0:00</span><button data-rx>Cancel</button></div>
          <button class="smi-ib smi-tool" data-mic title="Voice note">${S('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>')}</button>
          <button class="smi-send" data-send title="Send">${S('<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>')}</button>
          <input type="file" multiple hidden id="smiF"></div>`;
      pane.querySelector('[data-back]').onclick = () => { CUR = null; paintList(); };
      pane.querySelector('[data-x]').onclick = () => fab.click();
      const T = pane.querySelector('#smiT'), F = pane.querySelector('#smiF');
      T.oninput = () => { T.style.height = 'auto'; T.style.height = Math.min(100, T.scrollHeight) + 'px'; M.typing(CUR.id); };
      T.onkeydown = e => { if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); send(); } };
      pane.querySelector('[data-send]').onclick = () => REC ? stopRec(true) : send();
      pane.querySelector('[data-att]').onclick = () => F.click();
      F.onchange = () => { PEND.push(...F.files); F.value = ''; const p = pane.querySelector('#smiPend'); p.hidden = !PEND.length; p.textContent = PEND.length + ' file' + (PEND.length > 1 ? 's' : '') + ' ready to send'; };
      pane.querySelector('[data-mic]').onclick = startRec;
      pane.querySelector('[data-rx]').onclick = () => stopRec(false);
      drawMsgs(); setTimeout(() => T.focus(), 50);
    }
    function drawMsgs(){
      const sc = pane.querySelector('#smiSc'); if(!sc) return;
      let html = '', day = '', prev = null;
      MSGS.forEach((m, i) => {
        const d = new Date(m.created_at).toDateString(); if(d !== day){ html += `<div class="sm-day">${M.dayLabel(m.created_at)}</div>`; day = d; prev = null; }
        const nx = MSGS[i + 1], sameNext = nx && nx.sender_id === m.sender_id && new Date(nx.created_at) - new Date(m.created_at) < 300000;
        const samePrev = prev && prev.sender_id === m.sender_id && new Date(m.created_at) - new Date(prev.created_at) < 300000;
        html += M.bubble(m, { showName: CUR.kind !== 'direct' && !samePrev, tight: samePrev, time: !sameNext }); prev = m;
      });
      sc.innerHTML = html || '<div class="smi-none">No messages yet. Say hello.</div>';
      M.hydrate(sc); sc.scrollTop = sc.scrollHeight;
    }
    async function send(){
      const T = pane.querySelector('#smiT'), body = T.value.trim(); if(!body && !PEND.length) return;
      const files = PEND.splice(0); T.value = ''; T.style.height = 'auto'; const p = pane.querySelector('#smiPend'); if(p) p.hidden = true;
      try{ const atts = []; for(const f of files) atts.push(await M.upload(CUR.id, f));
        add(await M.send(CUR.id, { kind: atts.length ? 'file' : 'text', body, attachments:atts })); }
      catch(e){ alert('Could not send: ' + (e.message || e)); T.value = body; }
    }
    async function startRec(){
      if(!navigator.mediaDevices || !window.MediaRecorder) return alert('Voice notes need microphone access.');
      REC = M.recorder();
      try{ await REC.start((lv, t) => { const e = pane.querySelector('#smiRt'); if(e) e.textContent = M.fmtDur(t); }); }catch(e){ REC = null; return alert('Could not use the microphone.'); }
      pane.querySelector('#smiC').classList.add('rec');
    }
    async function stopRec(go){
      const r = REC; REC = null; pane.querySelector('#smiC')?.classList.remove('rec'); if(!r) return;
      if(!go){ r.cancel(); return; }
      const out = await r.stop(); if(out.duration < .6) return;
      try{ const f = new File([out.blob], 'voice-note.webm', { type:out.blob.type || 'audio/webm' });
        const a = await M.upload(CUR.id, f, { duration:+out.duration.toFixed(1), peaks:out.peaks }); add(await M.send(CUR.id, { kind:'voice', attachments:[a] })); }
      catch(e){ alert('Could not send the voice note: ' + (e.message || e)); }
    }
    function add(m){ if(CUR && m.thread_id === CUR.id && !MSGS.some(x => x.id === m.id)){ MSGS.push(m); drawMsgs(); } }

    M.on((ev, data) => {
      if(ev === 'message'){
        const t = THREADS.find(x => x.id === data.thread_id);
        if(CUR && data.thread_id === CUR.id && open){ add(data); if(data.sender_id !== me.id) M.markRead(CUR.id); }
        else if(t && data.sender_id !== me.id) t.unread = (t.unread || 0) + 1;
        if(t){ t.last_preview = data.body || (data.kind === 'voice' ? 'Voice note' : 'Attachment'); t.last_message_at = data.created_at; t.last_mine = data.sender_id === me.id; }
        else refresh();
        SmtMsgBadge(total()); if(open && !CUR) paintList();
      }
      if((ev === 'typing' || ev === 'presence') && open){ if(CUR){ const sm = pane.querySelector('.smi-h small'); const ty = M.typingIn(CUR.id); if(sm) sm.textContent = ty ? 'typing…' : (CUR.kind === 'direct' && M.online.has(CUR.other_id)) ? 'Online' : (CUR.subtitle || ''); } else paintList(); }
    });
    refresh(); setInterval(refresh, 60000);
  });
})();
