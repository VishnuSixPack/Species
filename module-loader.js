/* =====================================================================
   SmarTuna · module loader  (module-loader.js)
   launchModule(url, name, logo, label, theme) shows a loader while the
   module opens. Each module has its own:
     · Carbon Calculator — a footprint ring that closes stage by stage
     · MSC Fisheries     — a trace line from fishery to product
     · ASC Farms         — a pond that fills with water
     · anything else     — a quiet pulse
   The loader starts on the page you click from and finishes on the
   module page itself (include this file at the top of <body> there),
   so it covers the real loading, not a timer.
   ===================================================================== */
(function(){
  if (window.__smtModuleLoader) return;
  window.__smtModuleLoader = true;

  var KEY = 'smt_module_loading';
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function kindOf(url, theme){
    url = String(url || '').toLowerCase();
    if (/carbon/.test(url) || theme === 'green') return 'carbon';
    if (/fishery|msc/.test(url)) return 'msc';
    if (/asc-farm/.test(url)) return 'asc';
    return 'plain';
  }

  var STEPS = {
    carbon: ['Transport', 'Packaging', 'Processing'],
    msc:    ['Fishery', 'Vessel', 'Lot', 'Product'],
    asc:    ['Farms', 'Sites', 'Audits'],
    plain:  ['Opening']
  };
  var STATUS = {
    carbon: ['Loading emission factors', 'Reading transport legs', 'Reading packaging', 'Reading processing', 'Ready'],
    msc:    ['Opening the MSC register', 'Checking fisheries', 'Matching vessels', 'Linking lots', 'Ready'],
    asc:    ['Opening the ASC register', 'Loading farms', 'Mapping sites', 'Reading audits', 'Ready'],
    plain:  ['Opening', 'Opening', 'Opening', 'Opening', 'Ready']
  };

  /* ---------- styles ---------- */
  var CSS = [
    '.mld{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#f6f7f9;font-family:Poppins,system-ui,sans-serif;font-weight:300;color:#14161a;opacity:0;transition:opacity .45s cubic-bezier(.16,1,.3,1)}',
    '.mld.on{opacity:1}',
    '.mld.out{opacity:0;pointer-events:none}',
    '.mld *{box-sizing:border-box;font-weight:300}',
    '.mld::before{content:"";position:absolute;width:70vmax;height:70vmax;border-radius:50%;left:50%;top:50%;transform:translate(-50%,-50%);background:radial-gradient(circle,var(--mld-glow) 0%,rgba(255,255,255,0) 60%);animation:mldBreath 4s ease-in-out infinite}',
    '@keyframes mldBreath{50%{transform:translate(-50%,-50%) scale(1.08)}}',
    '.mld-c{position:relative;display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center;padding:20px;animation:mldUp .7s cubic-bezier(.16,1,.3,1) both}',
    '@keyframes mldUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}',
    '.mld-name{font-size:clamp(22px,2.4vw,30px);letter-spacing:-.02em;line-height:1.2;margin:0}',
    '.mld-st{font-family:Consolas,"SFMono-Regular",Menlo,monospace;font-size:12px;color:#6b7380;min-height:1.4em;letter-spacing:.02em}',
    '.mld-pct{font-family:Consolas,"SFMono-Regular",Menlo,monospace;font-size:11px;color:#9aa1ad;margin-top:-14px}',
    '.mld-logo{width:46px;height:46px;object-fit:contain}',
    '.mld-ic{width:46px;height:46px;display:grid;place-items:center;color:var(--mld-c)}',
    '.mld-ic svg{width:30px;height:30px}',

    /* carbon: three arcs close the ring, one per stage */
    '.mld-carbon{position:relative;width:200px;height:200px}',
    '.mld-carbon svg.r{position:absolute;inset:0;transform:rotate(-90deg)}',
    '.mld-carbon circle{fill:none;stroke-width:6;stroke-linecap:round}',
    '.mld-carbon .tr{stroke:#e3e8ef;stroke-width:6}',
    '.mld-carbon .a{stroke-dasharray:0 600;transition:stroke-dasharray .7s cubic-bezier(.65,0,.35,1)}',
    '.mld-carbon .mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}',
    '.mld-carbon .co2{font-size:34px;letter-spacing:-.03em;line-height:1}',
    '.mld-carbon .co2 sub{font-size:.45em;vertical-align:baseline;position:relative;top:.25em}',
    '.mld-carbon .u{font-family:Consolas,monospace;font-size:10.5px;color:#9aa1ad}',
    '.mld-carbon .leaf{position:absolute;top:28px;left:50%;width:18px;height:18px;margin-left:-9px;color:#1fae64;animation:mldLeaf 3s ease-in-out infinite}',
    '@keyframes mldLeaf{50%{transform:translateY(-3px) rotate(-8deg)}}',
    '.mld-legend{display:flex;gap:16px;font-family:Consolas,monospace;font-size:11px;color:#9aa1ad}',
    '.mld-legend span{display:flex;align-items:center;gap:6px;transition:color .3s}',
    '.mld-legend i{width:8px;height:8px;border-radius:50%;background:#dfe4ec;transition:background .3s,transform .3s}',
    '.mld-legend span.on{color:#14161a}',
    '.mld-legend span.on i{background:var(--dot);transform:scale(1.2)}',

    /* msc: a trace from fishery to product */
    '.mld-trace{position:relative;display:flex;align-items:flex-start;justify-content:space-between;width:min(520px,82vw)}',
    '.mld-trace .ln{position:absolute;left:24px;right:24px;top:23px;height:2px;background:#e3e8ef;border-radius:2px;overflow:hidden}',
    '.mld-trace .ln i{display:block;height:100%;width:0;background:var(--mld-c);transition:width .6s cubic-bezier(.65,0,.35,1)}',
    '.mld-node{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;width:48px}',
    '.mld-node .d{width:48px;height:48px;border-radius:50%;background:#fff;border:1.5px solid #dfe4ec;display:grid;place-items:center;color:#b3bac6;transition:border-color .35s,color .35s,background .35s,transform .45s cubic-bezier(.34,1.56,.64,1),box-shadow .35s}',
    '.mld-node .d svg{width:20px;height:20px}',
    '.mld-node .t{font-family:Consolas,monospace;font-size:11px;color:#9aa1ad;transition:color .3s;white-space:nowrap}',
    '.mld-node.on .d{border-color:var(--mld-c);color:var(--mld-c);transform:scale(1.08);box-shadow:0 0 0 6px var(--mld-glow)}',
    '.mld-node.on .t{color:#14161a}',
    '.mld-node.done .d{background:var(--mld-c);border-color:var(--mld-c);color:#fff}',
    '.mld-node .d .ok{display:none}',
    '.mld-node.final .d .ic{display:none}',
    '.mld-node.final .d .ok{display:block}',
    '.mld-node.final .d .ok polyline{stroke-dasharray:24;stroke-dashoffset:24;animation:mldTick .45s cubic-bezier(.16,1,.3,1) .1s forwards}',
    '@keyframes mldTick{to{stroke-dashoffset:0}}',

    /* asc: a pond filling with water */
    '.mld-pond{position:relative;width:190px;height:190px;border-radius:50%;background:#fff;border:1.5px solid #d9e7ee;overflow:hidden;box-shadow:inset 0 0 0 8px #fff,0 18px 40px -18px rgba(0,120,150,.35)}',
    '.mld-pond .w{position:absolute;left:0;right:0;bottom:0;height:0;transition:height .8s cubic-bezier(.65,0,.35,1)}',
    '.mld-pond .w svg{position:absolute;left:0;top:-14px;width:200%;height:16px}',
    '.mld-pond .w .w1{animation:mldWave 3.2s linear infinite}',
    '.mld-pond .w .w2{animation:mldWave 5s linear infinite reverse;opacity:.55;top:-10px}',
    '@keyframes mldWave{to{transform:translateX(-50%)}}',
    '.mld-pond .w .fill{position:absolute;inset:0;background:linear-gradient(180deg,#38b2c9,#1d7fa6)}',
    '.mld-pond .mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;z-index:2}',
    '.mld-pond .mid .mld-logo{width:64px;height:64px;filter:drop-shadow(0 2px 6px rgba(255,255,255,.7))}',
    '.mld-pond .bub{position:absolute;bottom:-10px;width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.7);z-index:1;animation:mldBub 2.6s ease-in infinite}',
    '@keyframes mldBub{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(-120px);opacity:0}}',

    /* plain */
    '.mld-pulse{position:relative;width:96px;height:96px;display:grid;place-items:center}',
    '.mld-pulse::before,.mld-pulse::after{content:"";position:absolute;inset:0;border-radius:50%;border:1.5px solid var(--mld-c);animation:mldPulse 1.8s cubic-bezier(.16,1,.3,1) infinite}',
    '.mld-pulse::after{animation-delay:.9s}',
    '@keyframes mldPulse{from{transform:scale(.55);opacity:.9}to{transform:scale(1.25);opacity:0}}',
    '.mld-bar{width:180px;height:2px;border-radius:2px;background:#e3e8ef;overflow:hidden}',
    '.mld-bar i{display:block;height:100%;width:0;background:var(--mld-c);transition:width .5s cubic-bezier(.65,0,.35,1)}',
    '@media (prefers-reduced-motion:reduce){.mld,.mld *{animation:none!important;transition:none!important}}'
  ].join('\n');

  function ensureCss(){
    if (document.getElementById('mldCss')) return;
    var s = document.createElement('style'); s.id = 'mldCss'; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  var ICON = {
    fishery: '<path d="M2 16c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0"/><path d="M2 20c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0"/><path d="M7 11c2-3 5-4 8-3 2 .7 3.5 1.8 4 3-1 1.4-2.6 2.4-4.5 2.7"/><circle cx="15.5" cy="10" r=".6" fill="currentColor"/>',
    vessel:  '<path d="M2 20c2 1.2 4 1.2 6 0s4-1.2 6 0 4 1.2 6 0"/><path d="M4 16.5 5 11h14l1 5.5"/><path d="M9 11V6.5h6V11"/>',
    lot:     '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    product: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    ok:      '<polyline points="20 6 9 17 4 12"/>',
    leaf:    '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19 13 11"/>',
    spark:   '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'
  };
  var svg = function(p, cls){ return '<svg class="' + (cls||'') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; };
  var esc = function(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };

  var THEME = {
    carbon: {c:'#1fae64', glow:'rgba(31,174,100,.10)'},
    msc:    {c:'#2f6fed', glow:'rgba(47,111,237,.10)'},
    asc:    {c:'#1d8fb0', glow:'rgba(29,143,176,.10)'},
    plain:  {c:'#2f6fed', glow:'rgba(47,111,237,.08)'}
  };
  var ARCS = [['#2f6fed', 0], ['#1d8fb0', 1], ['#1fae64', 2]];   /* transport, packaging, processing */
  var CIRC = 2 * Math.PI * 88;

  function centre(kind, logo){
    var img = logo ? '<img class="mld-logo" src="' + esc(logo) + '" alt="" onerror="this.remove()">' : '';
    if (kind === 'carbon') {
      return '<div class="mld-carbon"><svg class="r" viewBox="0 0 200 200"><circle class="tr" cx="100" cy="100" r="88"/>'
        + ARCS.map(function(a){ return '<circle class="a" data-a="' + a[1] + '" cx="100" cy="100" r="88" stroke="' + a[0] + '"/>'; }).join('')
        + '</svg><span class="leaf">' + svg(ICON.leaf) + '</span><div class="mid"><div class="co2">CO<sub>2</sub>e</div><div class="u" data-pct>0%</div></div></div>'
        + '<div class="mld-legend">' + STEPS.carbon.map(function(s, i){ return '<span data-s="' + i + '" style="--dot:' + ARCS[i][0] + '"><i></i>' + s + '</span>'; }).join('') + '</div>';
    }
    if (kind === 'msc') {
      var ic = [ICON.fishery, ICON.vessel, ICON.lot, ICON.product];
      return img + '<div class="mld-trace"><div class="ln"><i></i></div>'
        + STEPS.msc.map(function(s, i){ return '<div class="mld-node" data-s="' + i + '"><div class="d">' + svg(ic[i], 'ic') + svg(ICON.ok, 'ok') + '</div><div class="t">' + s + '</div></div>'; }).join('')
        + '</div>';
    }
    if (kind === 'asc') {
      var wave = function(cls, col){ return '<svg class="' + cls + '" viewBox="0 0 400 16" preserveAspectRatio="none"><path d="M0 8 Q25 0 50 8 T100 8 T150 8 T200 8 T250 8 T300 8 T350 8 T400 8 V16 H0Z" fill="' + col + '"/></svg>'; };
      return '<div class="mld-pond"><div class="w">' + wave('w2', '#7fd0df') + wave('w1', '#38b2c9') + '<div class="fill"></div></div>'
        + [18, 42, 66, 30, 56].map(function(x, i){ return '<span class="bub" style="left:' + x + '%;animation-delay:' + (i*.45) + 's;' + (i%2?'width:4px;height:4px':'') + '"></span>'; }).join('')
        + '<div class="mid">' + (img || '<span class="mld-ic">' + svg(ICON.fishery) + '</span>') + '<span class="u mld-pct" data-pct style="margin:0">0%</span></div></div>';
    }
    return '<div class="mld-pulse">' + (img || '<span class="mld-ic">' + svg(ICON.spark) + '</span>') + '</div><div class="mld-bar"><i></i></div>';
  }

  function build(kind, name, logo){
    ensureCss();
    var old = document.getElementById('mld'); if (old) old.remove();
    var t = THEME[kind];
    var el = document.createElement('div');
    el.id = 'mld'; el.className = 'mld is-' + kind; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.style.setProperty('--mld-c', t.c); el.style.setProperty('--mld-glow', t.glow);
    el.innerHTML = '<div class="mld-c">' + centre(kind, logo) + '<h2 class="mld-name">' + esc(name) + '</h2><div class="mld-st" data-st>' + esc(STATUS[kind][0]) + '</div></div>';
    (document.body || document.documentElement).appendChild(el);
    return el;
  }

  /* draw the loader at a given progress (0–100) */
  function paint(el, kind, p){
    var st = el.querySelector('[data-st]'), pc = el.querySelectorAll('[data-pct]');
    for (var k = 0; k < pc.length; k++) pc[k].textContent = Math.round(p) + '%';
    var msgs = STATUS[kind];
    st.textContent = msgs[p >= 100 ? 4 : Math.min(3, 1 + Math.floor(p / 34))];
    if (kind === 'carbon') {
      var seg = CIRC / 3, gap = 6;
      el.querySelectorAll('.a').forEach(function(a){
        var i = +a.dataset.a, f = Math.max(0, Math.min(1, (p - i*33.3) / 33.3));
        a.style.strokeDasharray = Math.max(0, f*seg - gap) + ' ' + CIRC;
        a.style.strokeDashoffset = -(i*seg);
      });
      el.querySelectorAll('.mld-legend span').forEach(function(s){ s.classList.toggle('on', p > (+s.dataset.s)*33.3 + 2); });
    } else if (kind === 'msc') {
      var n = STEPS.msc.length, reached = Math.min(n-1, Math.floor(p / (100/(n-1)) + .001));
      el.querySelector('.ln i').style.width = Math.min(100, p) + '%';
      el.querySelectorAll('.mld-node').forEach(function(nd){
        var i = +nd.dataset.s;
        nd.classList.toggle('on', i <= reached);
        nd.classList.toggle('done', i < reached || p >= 100);
        nd.classList.toggle('final', p >= 100 && i === n-1);
      });
    } else if (kind === 'asc') {
      el.querySelector('.w').style.height = (8 + p*.86) + '%';
    } else {
      var b = el.querySelector('.mld-bar i'); if (b) b.style.width = p + '%';
    }
  }

  function tween(el, kind, from, to, ms){
    return new Promise(function(res){
      if (REDUCED) { paint(el, kind, to); return res(); }
      var t0 = performance.now();
      (function step(now){
        var k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
        paint(el, kind, from + (to - from) * e);
        if (k < 1) requestAnimationFrame(step); else res();
      })(t0);
    });
  }

  /* ---------- leaving: click in the nav ---------- */
  var busy = false;
  window.launchModule = function(url, name, logo, label, theme){
    if (busy) return; busy = true;
    var kind = kindOf(url, theme);
    if (kind === 'msc' && !logo) logo = 'MSC_ecolabel.png';
    if (REDUCED) { location.href = url; return; }
    var el = build(kind, name || 'Opening module', logo);
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ el.classList.add('on'); }); });
    paint(el, kind, 0);
    tween(el, kind, 0, 62, 1100).then(function(){
      try { sessionStorage.setItem(KEY, JSON.stringify({kind:kind, name:name||'', logo:logo||'', url:url, p:62, t:Date.now()})); } catch(e) {}
      location.href = url;
    });
  };
  /* coming back with the browser's back button: don't leave the loader on screen */
  window.addEventListener('pageshow', function(e){ if (e.persisted) { busy = false; var el = document.getElementById('mld'); if (el) el.remove(); } });

  /* ---------- arriving: finish on the module page ---------- */
  var raw = null;
  try { raw = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch(e) {}
  var here = location.pathname.split('/').pop().toLowerCase();
  if (raw && Date.now() - raw.t < 15000 && String(raw.url).split('?')[0].toLowerCase() === here && !REDUCED) {
    var el = build(raw.kind, raw.name, raw.logo);
    el.style.transition = 'none'; el.classList.add('on'); paint(el, raw.kind, raw.p);
    requestAnimationFrame(function(){ el.style.transition = ''; });
    var t0 = Date.now(), p = raw.p;
    /* creep forward while the page loads its data, then finish */
    var creep = setInterval(function(){ p = Math.min(92, p + (92 - p) * .08); paint(el, raw.kind, p); }, 120);
    var done = function(){
      clearInterval(creep);
      var wait = Math.max(0, 500 - (Date.now() - t0));
      setTimeout(function(){
        tween(el, raw.kind, p, 100, 450).then(function(){
          setTimeout(function(){ el.classList.add('out'); setTimeout(function(){ el.remove(); }, 500); }, raw.kind === 'msc' ? 450 : 250);
        });
      }, wait);
    };
    /* page loaded and its first data requests are quiet (at most 6 s) */
    var started = 0, finished = 0, of = window.fetch;
    if (of) window.fetch = function(){ started++; return of.apply(this, arguments).finally(function(){ finished++; }); };
    var quiet = 0, hard = setTimeout(function(){ clearInterval(watch); done(); }, 6000);
    var watch = setInterval(function(){
      var busyNow = started > finished || document.readyState !== 'complete';
      if (busyNow) quiet = 0; else if (!quiet) quiet = Date.now();
      if (quiet && Date.now() - quiet > 300) { clearInterval(watch); clearTimeout(hard); done(); }
    }, 100);
  }
})();
