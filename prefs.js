/* SmarTuna · prefs.js — the signed-in user's units and formats, for any page
   <script src="prefs.js"></script>   (after supabase-js)

   SmtPrefs.get()                    → { weight_unit:'kg'|'lb'|'t', date_format, number_format, timezone }  (cached, instant)
   SmtPrefs.load(db)                 → reads the profile once per page and refreshes the cache; returns the same object
   SmtPrefs.weight(kg, { dp })       → "18,000 kg" / "39,683 lb" / "18 t"   (input is always kilograms)
   SmtPrefs.number(n, dp)            → "1,234.5" / "1.234,5" / "1 234,5"
   SmtPrefs.date(value)              → "25/12/2026", "12/25/2026", "2026-12-25" or "25 Dec 2026"
   SmtPrefs.set(partial)             → used by the profile page after saving
   A page that hasn't been switched over keeps its own formats; nothing changes until it calls these. */
(function(){
  if (window.SmtPrefs) return;
  const KEY = 'smt-prefs', DEF = { weight_unit:'kg', date_format:'DD Mon YYYY', number_format:'1,234.5', timezone:'' };
  let cur = DEF;
  try { cur = Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {} };

  const SEP = { '1,234.5':[',', '.'], '1.234,5':['.', ','], '1 234,5':['\u202f', ','] };
  function number(n, dp){
    if (n == null || n === '' || !isFinite(+n)) return '';
    const [g, d] = SEP[cur.number_format] || SEP['1,234.5'];
    const s = (+n).toFixed(dp == null ? ((+n) % 1 ? 2 : 0) : dp).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    const [i, f] = s.split('.');
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, g) + (f ? d + f : '');
  }
  const FACTOR = { kg:1, lb:2.2046226218, t:0.001 };
  function weight(kg, o){
    if (kg == null || kg === '' || !isFinite(+kg)) return '';
    const u = FACTOR[cur.weight_unit] ? cur.weight_unit : 'kg', v = (+kg) * FACTOR[u];
    const dp = o && o.dp != null ? o.dp : u === 't' ? (Math.abs(v) < 10 ? 3 : Math.abs(v) < 1000 ? 2 : 1) : (Math.abs(v - Math.round(v)) >= 0.05 ? 1 : 0);
    return number(v, dp) + ' ' + u;
  }
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function date(v){
    if (!v) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v)); let y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else { const x = new Date(v); if (isNaN(x)) return String(v); y = x.getFullYear(); mo = x.getMonth() + 1; d = x.getDate(); }
    const p = n => String(n).padStart(2, '0');
    switch (cur.date_format) {
      case 'DD/MM/YYYY': return `${p(d)}/${p(mo)}/${y}`;
      case 'MM/DD/YYYY': return `${p(mo)}/${p(d)}/${y}`;
      case 'YYYY-MM-DD': return `${y}-${p(mo)}-${p(d)}`;
      default:           return `${p(d)} ${MON[mo - 1]} ${y}`;
    }
  }
  let loading = null;
  function load(db){
    if (loading) return loading;
    loading = (async () => {
      try {
        const { data: { session } } = await db.auth.getSession(); if (!session) return cur;
        const { data } = await db.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
        if (data) set({ weight_unit:data.weight_unit || DEF.weight_unit, date_format:data.date_format || DEF.date_format,
                        number_format:data.number_format || DEF.number_format, timezone:data.timezone || '' });
      } catch (e) {}
      return cur;
    })();
    return loading;
  }
  function set(p){ cur = Object.assign({}, cur, p || {}); save(); return cur; }
  window.SmtPrefs = { get:() => cur, load, set, weight, number, date, DEF };
})();
