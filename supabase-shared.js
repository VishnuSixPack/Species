/* SmarTuna · one Supabase client per page.
   Pages, notifications.js and the mini chat each call supabase.createClient(); without this every call
   starts its own auth client on the same storage key ("Multiple GoTrueClient instances detected").
   Load right after supabase-js: the same project URL + key always gets the same client back. */
(function () {
  var s = window.supabase;
  if (!s || !s.createClient || s.__smtShared) return;
  var make = s.createClient, cache = {};
  s.createClient = function (url, key, opts) {
    if (opts && (opts.accessToken || (opts.auth && opts.auth.storageKey))) return make.apply(this, arguments);  // deliberately separate clients
    var id = String(url) + '|' + String(key);
    if (!cache[id]) cache[id] = window._sharedSupabase || make.call(this, url, key, opts);
    if (!window._sharedSupabase) window._sharedSupabase = cache[id];
    return cache[id];
  };
  s.__smtShared = true;
})();

/* site-wide date fields: cut / copy / paste and a year picker on every date field (date-fields.js, same folder) */
(function () {
  if (window.__smtDateFields || document.querySelector('script[src*="date-fields.js"]')) return;
  var me = document.currentScript && document.currentScript.src, s = document.createElement('script');
  s.src = me ? me.replace(/supabase-shared\.js(\?.*)?$/, 'date-fields.js') : 'date-fields.js';
  (document.head || document.documentElement).appendChild(s);
})();

/* coming back with the browser's Back or Forward button can show the page as it was when you left it;
   reload it so names and figures changed in the meantime (on another page) are shown as they are now */
window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });
