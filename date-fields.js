/* SmarTuna · date fields, site-wide
   Loaded on every page by supabase-shared.js. Works with the three kinds of date field the site has:
     1. browser date inputs            <input type="date">
     2. the shipment / order picker    <div class="dp" data-path> <button class="trigger"> <div class="menu">   (calendarHTML)
     3. the raw material form picker   <div class="ctl has-chev" id> <input class="ctl-in" readonly> <div class="dp" id="…_dp">  (D, dPick, dRender)
   What it adds:
     - cut, copy and paste on any date field (Ctrl/Cmd + X, C, V), with dates read in most written forms:
       2026-10-25, 25/10/2026, 25-10-26, 25.10.2026, 25 Oct 2026, October 25, 2026, 20261025 …
     - in the calendar pop-ups: a box to type or paste a date, and a year picker (click the month title)
   The page's own code still sets the value, so its checks and saving work as before. */
(function () {
  'use strict';
  if (window.__smtDateFields) return; window.__smtDateFields = true;

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var isoOf = function (y, m, d) {        // m 1-12
    if (y < 100) y += y < 70 ? 2000 : 1900;
    if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1)) return null;
    if (d > new Date(y, m, 0).getDate()) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  };
  var monthNo = function (w) {
    w = String(w || '').toLowerCase().replace(/\./g, ''); if (w.length < 3) return 0;
    for (var i = 0; i < 12; i++) if (MONL[i].indexOf(w) === 0 || (w === 'sept' && i === 8)) return i + 1;
    return 0;
  };

  /* any written date → YYYY-MM-DD, or null. Numbers are read day first (25/10/2026) unless that cannot be a date. */
  function parse(text) {
    var s = String(text == null ? '' : text).trim().replace(/[\u200b\u00a0]/g, ' ').replace(/^["'(\[]+|["')\].,;]+$/g, '').trim();
    if (!s) return null;
    var m;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T\s].*)?$/.exec(s))) return isoOf(+m[1], +m[2], +m[3]);          // 2026-10-25, 2026/10/25, 2026-10-25T10:00
    if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return isoOf(+m[1], +m[2], +m[3]);                                       // 20261025
    if ((m = /^(\d{1,2})[-\/.\s](\d{1,2})[-\/.\s](\d{2}|\d{4})(?:[T\s,].*)?$/.exec(s))) {                                  // 25/10/2026, 10/25/2026
      var a = +m[1], b = +m[2], y = +m[3];
      return isoOf(y, b, a) || isoOf(y, a, b);
    }
    var t = s.replace(/,/g, ' ').replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/\s+/g, ' ').trim();
    if ((m = /^(?:[a-z]+ )?(\d{1,2})[ \-\/]([a-z.]+)[ \-\/](\d{2}|\d{4})$/i.exec(t)) && monthNo(m[2])) return isoOf(+m[3], monthNo(m[2]), +m[1]);   // 25 Oct 2026, Sat 25-Oct-26
    if ((m = /^(?:[a-z]+ )?([a-z.]+) (\d{1,2}) (\d{2}|\d{4})$/i.exec(t)) && monthNo(m[1])) return isoOf(+m[3], monthNo(m[1]), +m[2]);                // October 25 2026
    if ((m = /^(\d{4}) ([a-z.]+) (\d{1,2})$/i.exec(t)) && monthNo(m[2])) return isoOf(+m[1], monthNo(m[2]), +m[3]);                                   // 2026 Oct 25
    if (/^\d{1,2}[-\/.](\d{1,2})$/.test(s) || /^\d{1,2} [a-z]+$/i.test(t)) {                                              // 25/10 or 25 Oct: this year
      var p = s.split(/[-\/.\s]/), yr = new Date().getFullYear();
      var mo = /\d/.test(p[1]) ? +p[1] : monthNo(p[1]);
      return isoOf(yr, mo, +p[0]);
    }
    var d = new Date(s);                                                                                                    // anything else the browser reads
    return !isNaN(d) && /[a-z]/i.test(s) && /\d{4}/.test(s) ? isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate()) : null;
  }
  function fmt(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? (+p[2]) + ' ' + MON[+p[1] - 1] + ' ' + p[0] : String(iso); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  /* ---------- styles ---------- */
  var css = document.createElement('style'); css.id = 'smt-date-fields';
  css.textContent = [
    '.dfx-type{display:flex;align-items:center;gap:6px;margin:0 0 10px;position:relative}',
    '.dfx-in{flex:1;min-width:0;height:34px;box-sizing:border-box;border:1px solid #e3e6eb;border-radius:10px;padding:0 10px;font:inherit;font-family:Poppins,system-ui,sans-serif;font-size:13px;font-weight:300;color:#1d2230;background:#fff;outline:none}',
    '.dfx-in:focus{border-color:#2f6fed;box-shadow:0 0 0 3px rgba(47,111,237,.12)}',
    '.dfx-in.bad{border-color:#d64545;box-shadow:0 0 0 3px rgba(214,69,69,.12)}',
    '.dfx-hint{position:absolute;right:10px;top:50%;transform:translateY(-50%);font-family:Consolas,ui-monospace,monospace;font-size:10.5px;color:#7a8291;pointer-events:none;background:#fff;padding-left:6px}',
    '.dfx-hint.bad{color:#d64545}',
    '.cal-title,.dp-mo{cursor:pointer;border-radius:8px;transition:background .15s}',
    '.cal-title:hover,.dp-mo:hover{background:rgba(47,111,237,.08);color:#2f6fed}',
    '.dfx-panel{font-family:Poppins,system-ui,sans-serif;font-weight:300;min-width:236px}',
    '.dfx-head{display:flex;align-items:center;gap:6px;margin:0 0 10px}',
    '.dfx-head .dfx-lbl{flex:1;text-align:center;font-size:13.5px;font-weight:400;padding:5px 0;border-radius:8px;cursor:pointer;color:#1d2230}',
    '.dfx-head .dfx-lbl:hover{background:rgba(47,111,237,.08);color:#2f6fed}',
    '.dfx-head .dfx-lbl.plain{cursor:default}.dfx-head .dfx-lbl.plain:hover{background:none;color:#1d2230}',
    '.dfx-nav{width:28px;height:28px;border-radius:8px;border:1px solid #e3e6eb;background:#fff;display:grid;place-items:center;cursor:pointer;color:#1d2230;padding:0}',
    '.dfx-nav:hover{border-color:#2f6fed;color:#2f6fed}',
    '.dfx-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}',
    '.dfx-cell{height:36px;border:0;border-radius:10px;background:#f4f6f9;font:inherit;font-size:12.5px;font-weight:400;color:#1d2230;cursor:pointer;font-family:Poppins,system-ui,sans-serif}',
    '.dfx-cell:hover{background:rgba(47,111,237,.1);color:#2f6fed}',
    '.dfx-cell.now{box-shadow:inset 0 0 0 1px #2f6fed}',
    '.dfx-cell.on{background:#2f6fed;color:#fff}',
    '.dfx-back{display:block;margin:10px auto 0;border:0;background:none;font:inherit;font-size:12px;color:#5b6372;cursor:pointer;font-family:Poppins,system-ui,sans-serif}',
    '.dfx-back:hover{color:#2f6fed}',
    '.dfx-tip{position:fixed;z-index:99999;padding:6px 10px;border-radius:10px;background:#1d2230;color:#fff;font:300 12px Poppins,system-ui,sans-serif;pointer-events:none;box-shadow:0 8px 20px rgba(17,20,26,.2);transition:opacity .2s}',
    '.dfx-tip.bad{background:#a12f2f}'
  ].join('\n');
  (document.head || document.documentElement).appendChild(css);

  var tipT = null;
  function tip(el, msg, bad) {
    var t = document.querySelector('.dfx-tip') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'dfx-tip' }));
    t.textContent = msg; t.classList.toggle('bad', !!bad); t.style.opacity = '1';
    var r = (el && el.getBoundingClientRect) ? el.getBoundingClientRect() : { left: 20, bottom: 20 };
    t.style.left = Math.max(8, Math.min(r.left, innerWidth - 260)) + 'px';
    t.style.top = Math.min(r.bottom + 6, innerHeight - 40) + 'px';
    clearTimeout(tipT); tipT = setTimeout(function () { t.style.opacity = '0'; }, 2200);
  }

  /* ---------- the three kinds of field ---------- */
  function isNative(el) { return el && el.tagName === 'INPUT' && el.type === 'date'; }
  function famB(el) {                     // raw material form picker
    var c = el && el.closest && el.closest('.ctl.has-chev');
    if (!c || !c.id) return null;
    try { if (typeof D === 'undefined' || !D[c.id] || !('handler' in D[c.id]) || typeof dPick !== 'function') return null; } catch (e) { return null; }  // eslint-disable-line no-undef
    return c;
  }
  function famA(el) {                     // shipment / order picker
    var dp = el && el.closest && el.closest('.dp[data-path]');
    return dp && dp.querySelector('.menu') ? dp : null;
  }
  /* one field, whichever kind: { el, get(), set(iso|'') , label } */
  function field(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.classList && el.classList.contains('dfx-in')) return null;            // our own box: ordinary text
    if (isNative(el)) return {
      el: el, kind: 'native', get: function () { return el.value; },
      set: function (iso) {
        if (el.readOnly || el.disabled) { tip(el, 'This date cannot be changed here', true); return false; }
        if (iso && el.min && iso < el.min) { tip(el, 'Earliest allowed: ' + fmt(el.min), true); return false; }
        if (iso && el.max && iso > el.max) { tip(el, 'Latest allowed: ' + fmt(el.max), true); return false; }
        var proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        proto.set.call(el, iso || '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    };
    var b = famB(el);
    if (b) return {
      el: b, kind: 'rm', get: function () { return D[b.id].value || ''; },        // eslint-disable-line no-undef
      set: function (iso) {
        if (b.getAttribute('style') && /pointer-events:\s*none/.test(b.getAttribute('style'))) { tip(b, 'This date cannot be changed here', true); return false; }
        var st = D[b.id], before = st.value; dPick(b.id, iso || '');                     // eslint-disable-line no-undef
        if (iso && st.value === iso) { st.y = +iso.slice(0, 4); st.m = +iso.slice(5, 7) - 1; }       // the calendar opens on the new date
        return st.value !== before || !iso;
      }
    };
    var a = famA(el);
    if (a) return {
      el: a, kind: 'dp', get: function () {
        var t = a.querySelector('.trigger'); if (!t || !t.classList.contains('has')) return '';
        return parse(t.textContent) || '';
      },
      set: function (iso) {
        var t = a.querySelector('.trigger'); if (t && t.disabled) { tip(a, 'This date cannot be changed here', true); return false; }
        var menu = a.querySelector('.menu'), btn = document.createElement('button');
        btn.type = 'button'; btn.hidden = true;
        if (iso) btn.setAttribute('data-date', iso); else btn.setAttribute('data-dclear', '1');
        menu.appendChild(btn); btn.click(); if (btn.parentNode) btn.parentNode.removeChild(btn);
        return true;
      }
    };
    return null;
  }

  /* ---------- cut / copy / paste on the fields themselves ---------- */
  function target(e) {
    var a = document.activeElement, t = e.target;
    return field(t && t.nodeType === 1 ? t : null) || field(a);
  }
  document.addEventListener('copy', function (e) {
    var f = target(e); if (!f) return;
    var gs = window.getSelection ? window.getSelection() : null;
    if (gs && String(gs) && !(gs.anchorNode && f.el.contains(gs.anchorNode))) return;   // text selected elsewhere copies as usual
    var v = f.get(); if (!v) return;
    e.clipboardData.setData('text/plain', fmt(v)); e.preventDefault(); tip(f.el, 'Copied ' + fmt(v));
  }, true);
  document.addEventListener('cut', function (e) {
    var f = target(e); if (!f) return;
    var v = f.get(); if (!v) return;
    e.clipboardData.setData('text/plain', fmt(v)); e.preventDefault();
    if (f.set('')) tip(f.el, 'Cut ' + fmt(v));
  }, true);
  document.addEventListener('paste', function (e) {
    var f = target(e); if (!f) return;
    var text = (e.clipboardData || window.clipboardData).getData('text');
    e.preventDefault();
    var iso = parse(text);
    if (!iso) { tip(f.el, '"' + String(text).trim().slice(0, 30) + '" is not a date', true); return; }
    if (f.set(iso)) tip(f.el, 'Set to ' + fmt(iso));
  }, true);

  /* ---------- type-or-paste box inside the calendar pop-ups ---------- */
  var fine = window.matchMedia ? matchMedia('(pointer:fine)').matches : true;
  function addBox(host, f) {
    if (!host || host.querySelector(':scope > .dfx-type')) return;
    var row = document.createElement('div'); row.className = 'dfx-type';
    row.innerHTML = '<input class="dfx-in" type="text" autocomplete="off" spellcheck="false" placeholder="Type or paste a date" aria-label="Type or paste a date"><span class="dfx-hint"></span>';
    host.insertBefore(row, host.firstChild);
    var inp = row.querySelector('input'), hint = row.querySelector('.dfx-hint');
    var cur = f.get(); inp.value = cur ? fmt(cur) : '';
    var show = function () {
      var v = inp.value.trim(), iso = parse(v);
      inp.classList.remove('bad');
      hint.className = 'dfx-hint' + (v && !iso ? ' bad' : '');
      hint.textContent = !v ? (cur ? 'Enter to keep' : '') : iso ? (fmt(iso) === v ? 'Enter' : fmt(iso)) : 'not a date';
    };
    var apply = function () {
      var v = inp.value.trim();
      if (!v) { if (cur) f.set(''); return; }
      var iso = parse(v);
      if (!iso) { inp.classList.add('bad'); hint.className = 'dfx-hint bad'; hint.textContent = 'not a date'; return; }
      if (iso === cur) { inp.blur(); return f.set(iso); }
      f.set(iso);
    };
    inp.addEventListener('input', show);
    inp.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); apply(); }
    });
    inp.addEventListener('paste', function (e) {
      e.stopPropagation();
      var text = (e.clipboardData || window.clipboardData).getData('text'), iso = parse(text);
      if (iso) { e.preventDefault(); inp.value = fmt(iso); show(); f.set(iso); }
    });
    inp.addEventListener('cut', function (e) { e.stopPropagation(); setTimeout(function () { if (!inp.value.trim() && cur) f.set(''); }, 0); });
    inp.addEventListener('copy', function (e) { e.stopPropagation(); });
    show();
    if (fine) setTimeout(function () { if (document.contains(inp)) { inp.focus({ preventScroll: true }); inp.select(); } }, 0);
  }

  /* ---------- year picker ---------- */
  var svgL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
  var svgR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
  /* months of one year; the year label opens a grid of twelve years */
  function panel(host, st, onPick, onBack) {
    var nowY = new Date().getFullYear(), nowM = new Date().getMonth();
    var html;
    if (st.mode === 'years') {
      var start = st.y0;
      html = '<div class="dfx-panel" data-dfx="1"><div class="dfx-head"><button type="button" class="dfx-nav" data-dfx-y0="' + (start - 12) + '" aria-label="Earlier years">' + svgL + '</button>' +
        '<div class="dfx-lbl plain">' + start + ' – ' + (start + 11) + '</div>' +
        '<button type="button" class="dfx-nav" data-dfx-y0="' + (start + 12) + '" aria-label="Later years">' + svgR + '</button></div><div class="dfx-grid">';
      for (var y = start; y < start + 12; y++) html += '<button type="button" class="dfx-cell' + (y === st.y ? ' on' : '') + (y === nowY ? ' now' : '') + '" data-dfx-year="' + y + '">' + y + '</button>';
      html += '</div><button type="button" class="dfx-back" data-dfx-back="1">Back to the calendar</button></div>';
    } else {
      html = '<div class="dfx-panel" data-dfx="1"><div class="dfx-head"><button type="button" class="dfx-nav" data-dfx-ystep="-1" aria-label="Previous year">' + svgL + '</button>' +
        '<div class="dfx-lbl" data-dfx-years="1" title="Choose a year">' + st.y + '</div>' +
        '<button type="button" class="dfx-nav" data-dfx-ystep="1" aria-label="Next year">' + svgR + '</button></div><div class="dfx-grid">';
      for (var m = 0; m < 12; m++) html += '<button type="button" class="dfx-cell' + (m === st.m && st.y === st.selY ? ' on' : '') + (m === nowM && st.y === nowY ? ' now' : '') + '" data-dfx-month="' + m + '">' + MON[m] + '</button>';
      html += '</div><button type="button" class="dfx-back" data-dfx-back="1">Back to the calendar</button></div>';
    }
    host.innerHTML = html;
    host.__dfx = { st: st, onPick: onPick, onBack: onBack };
  }
  function openPanel(host, y, m, onPick, onBack) {
    panel(host, { mode: 'months', y: y, m: m, selY: y, y0: y - 6 }, onPick, onBack);
  }

  /* clicks: the month titles open the year picker; the picker's own buttons. Handled before the page sees them. */
  window.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    // inside our panel
    var host = t.closest('[data-dfx]') && t.closest('[data-dfx]').parentElement;
    if (host && host.__dfx) {
      e.stopPropagation(); e.preventDefault();
      var P = host.__dfx, st = P.st, b;
      if ((b = t.closest('[data-dfx-ystep]'))) { st.y += +b.getAttribute('data-dfx-ystep'); panel(host, st, P.onPick, P.onBack); }
      else if ((b = t.closest('[data-dfx-years]'))) { st.mode = 'years'; st.y0 = st.y - 6; panel(host, st, P.onPick, P.onBack); }
      else if ((b = t.closest('[data-dfx-y0]'))) { st.y0 = +b.getAttribute('data-dfx-y0'); panel(host, st, P.onPick, P.onBack); }
      else if ((b = t.closest('[data-dfx-year]'))) { st.y = +b.getAttribute('data-dfx-year'); st.mode = 'months'; panel(host, st, P.onPick, P.onBack); }
      else if ((b = t.closest('[data-dfx-month]'))) { host.__dfx = null; P.onPick(st.y, +b.getAttribute('data-dfx-month')); }
      else if (t.closest('[data-dfx-back]')) { host.__dfx = null; P.onBack(); }
      return;
    }
    // our type box: keep the page from treating the click as anything else
    if (t.closest('.dfx-type')) { e.stopPropagation(); return; }
    // shipment / order picker: the "October 2026" title
    var title = t.closest('.dp[data-path] .menu .cal-title');
    if (title) {
      e.stopPropagation(); e.preventDefault();
      var dp = title.closest('.dp'), menu = dp.querySelector('.menu');
      var v = (dp.dataset.view || today().slice(0, 7)).split('-').map(Number);
      var redraw = function () {             // the page redraws its calendar for dp.dataset.view
        var nav = document.createElement('button'); nav.type = 'button'; nav.className = 'calnav'; nav.setAttribute('data-step', '0'); nav.hidden = true;
        menu.appendChild(nav); nav.click(); if (nav.parentNode) nav.parentNode.removeChild(nav);
      };
      openPanel(menu, v[0], v[1] - 1, function (y, m) { dp.dataset.view = y + '-' + pad(m + 1); redraw(); }, redraw);
      return;
    }
    // raw material form picker: the "October 2026" title (and its year view title)
    var mo = t.closest('.dp-mo');
    if (mo) {
      var c = famB(mo); if (!c) return;
      e.stopPropagation(); e.preventDefault();
      var S = D[c.id], dpEl = document.getElementById(c.id + '_dp');            // eslint-disable-line no-undef
      openPanel(dpEl, S.y, S.m, function (y, m) { S.y = y; S.m = m; S.yearView = false; dRender(c.id); },   // eslint-disable-line no-undef
        function () { S.yearView = false; dRender(c.id); });                                                // eslint-disable-line no-undef
    }
  }, true);

  /* add the type-or-paste box whenever a calendar is drawn */
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    var heads = root.matches && root.matches('.cal-head, .dp-bar') ? [root] : root.querySelectorAll('.cal-head, .dp-bar');
    Array.prototype.forEach.call(heads, function (h) {
      var host = h.parentElement; if (!host || host.closest('[data-dfx]')) return;
      var f = field(host); if (!f) return;
      addBox(host, f);
    });
  }
  var mo = new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
      var n = list[i].addedNodes[j]; if (n.nodeType !== 1 || (n.classList && n.classList.contains('dfx-type'))) continue;
      if (n.classList && n.classList.contains('dfx-tip')) continue;
      scan(n);
    }
  });
  var start = function () { mo.observe(document.body, { childList: true, subtree: true }); scan(document.body); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  window.SmtDates = { parse: parse, format: fmt };
})();
