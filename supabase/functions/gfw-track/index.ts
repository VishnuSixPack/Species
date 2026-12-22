// SmarTuna · gfw-track
// Fetches a vessel's dated activity (apparent fishing, encounters, port visits, loitering)
// from the Global Fishing Watch API v3 and returns it as track points for a raw-material event.
// The GFW token stays here, as the secret GFW_TOKEN; it is never sent to the browser.
// Only signed-in SmarTuna users can call it.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const GFW = 'https://gateway.api.globalfishingwatch.org/v3';
const IDENTITY = 'public-global-vessel-identity:latest';
const DATASET = {
  fishing:   'public-global-fishing-events:latest',
  encounter: 'public-global-encounters-events:latest',
  port:      'public-global-port-visits-events:latest',
  loitering: 'public-global-loitering-events:latest',
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const plusDay = s => new Date(Date.parse(s) + 86400000).toISOString().slice(0, 10);

async function gfwGet(path, token) {
  const r = await fetch(GFW + path, { headers: { Authorization: 'Bearer ' + token } });
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch (_) { /* not JSON */ }
  if (!r.ok) {
    const msg = (body && (body.message || body.error || (body.messages && body.messages.join('; ')))) || text.slice(0, 200) || ('HTTP ' + r.status);
    const e = new Error(r.status === 401 || r.status === 403 ? 'Global Fishing Watch refused the token (check GFW_TOKEN).' : 'Global Fishing Watch: ' + msg);
    e.status = r.status; throw e;
  }
  return body || {};
}

// one search result → a candidate vessel (its identities over time share one entry)
function candidate(e) {
  const sr = e.selfReportedInfo || [], reg = e.registryInfo || [], c = e.combinedSourcesInfo || [];
  const latest = [...sr].sort((a, b) => String(b.transmissionDateTo || '').localeCompare(String(a.transmissionDateTo || '')))[0] || {};
  const r0 = reg[0] || {};
  return {
    ids: [...new Set([...sr.map(s => s.id), ...c.map(x => x.vesselId)].filter(Boolean))],
    name: r0.shipname || latest.shipname || latest.nShipname || null,
    flag: r0.flag || latest.flag || null,
    mmsi: latest.ssvid || r0.ssvid || null,
    imo: r0.imo || latest.imo || null,
    callsign: r0.callsign || latest.callsign || null,
  };
}

function label(kind, e) {
  if (kind === 'encounter') { const v = (e.encounter && e.encounter.vessel) || {}; return 'Encounter with ' + (v.name || v.ssvid || 'another vessel'); }
  if (kind === 'port') {
    const pv = e.port_visit || e.portVisit || {};
    const a = pv.intermediateAnchorage || pv.startAnchorage || pv.endAnchorage || {};
    return 'Port visit' + (a.name ? ' · ' + a.name + (a.flag ? ' (' + a.flag + ')' : '') : '');
  }
  if (kind === 'loitering') return 'Loitering';
  return 'Apparent fishing';
}

export async function handle(req, env, auth) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const token = env('GFW_TOKEN');
  if (!token) return json({ error: 'The Global Fishing Watch token is not set (secret GFW_TOKEN).' }, 500);
  if (!(await auth(req))) return json({ error: 'Sign in to fetch vessel activity.' }, 401);

  let b; try { b = await req.json(); } catch (_) { return json({ error: 'Bad request.' }, 400); }
  const q = String(b.query || '').trim().slice(0, 80);
  const start = b.start, end = b.end || b.start;
  if (!isDate(start) || !isDate(end)) return json({ error: 'Give the dates as YYYY-MM-DD.' }, 400);
  if (end < start) return json({ error: 'The end date is before the start date.' }, 400);
  if ((Date.parse(end) - Date.parse(start)) / 86400000 > 366) return json({ error: 'Choose at most one year at a time.' }, 400);
  const kinds = (Array.isArray(b.kinds) && b.kinds.length ? b.kinds : Object.keys(DATASET)).filter(k => DATASET[k]);
  let ids = Array.isArray(b.vessel_ids) ? b.vessel_ids.filter(x => typeof x === 'string' && /^[0-9a-f-]{20,50}$/i.test(x)).slice(0, 20) : [];

  try {
    let vessel = null, candidates = [];
    if (!ids.length) {
      if (!q) return json({ error: 'Enter the vessel\'s IMO, MMSI or name.' }, 400);
      const digits = q.replace(/^IMO\s*/i, '').replace(/\s/g, '');
      const qs = new URLSearchParams({ query: /^\d{7,9}$/.test(digits) ? digits : q, 'datasets[0]': IDENTITY, limit: '8' });
      const s = await gfwGet('/vessels/search?' + qs.toString(), token);
      candidates = (s.entries || []).map(candidate).filter(c => c.ids.length);
      if (!candidates.length) return json({ error: 'Global Fishing Watch has no vessel matching "' + q + '".' }, 404);
      // an exact IMO / MMSI match wins; otherwise several matches go back to the user to choose
      const exact = candidates.filter(c => c.imo === digits || c.mmsi === digits);
      if (exact.length === 1) vessel = exact[0];
      else if (candidates.length === 1) vessel = candidates[0];
      else return json({ candidates });
      ids = vessel.ids;
    } else {
      vessel = { ids, name: b.name || null };
      try {
        const qs = new URLSearchParams({ 'datasets[0]': IDENTITY }); ids.forEach((id, i) => qs.set('ids[' + i + ']', id));
        const v = await gfwGet('/vessels?' + qs.toString(), token);
        if (v.entries && v.entries[0]) vessel = { ...candidate(v.entries[0]), ids };
      } catch (_) { /* identity details are optional */ }
    }

    const points = [], counts = {};
    for (const kind of kinds) {
      counts[kind] = 0;
      let offset = 0;
      for (let page = 0; page < 6; page++) {
        const qs = new URLSearchParams({ 'datasets[0]': DATASET[kind], 'start-date': start, 'end-date': plusDay(end), limit: '500', offset: String(offset) });
        ids.forEach((id, i) => qs.set('vessels[' + i + ']', id));
        let r;
        try { r = await gfwGet('/events?' + qs.toString(), token); }
        catch (e) { if (e.status === 401 || e.status === 403) throw e; break; } // a dataset this token cannot read is skipped
        for (const e of r.entries || []) {
          const p = e.position || {};
          if (typeof p.lat !== 'number' || typeof p.lon !== 'number') continue;
          points.push([+p.lat.toFixed(5), +p.lon.toFixed(5), e.start || null, kind, label(kind, e)]);
          counts[kind]++;
        }
        if (r.nextOffset == null || !(r.entries || []).length) break;
        offset = r.nextOffset;
      }
    }
    points.sort((a, b) => String(a[2] || '').localeCompare(String(b[2] || '')));
    return json({ vessel: { name: vessel.name, flag: vessel.flag, mmsi: vessel.mmsi, imo: vessel.imo, ids },
                  points, counts, source: 'gfw', attribution: 'Global Fishing Watch' });
  } catch (e) {
    return json({ error: e.message || 'Global Fishing Watch could not be reached.' }, e.status === 401 || e.status === 403 ? 502 : 502);
  }
}

// a request counts only with a valid SmarTuna sign-in
async function signedIn(req) {
  const h = req.headers.get('Authorization') || '';
  const jwt = h.replace(/^Bearer\s+/i, '');
  if (!jwt) return false;
  const sb = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
  const { data, error } = await sb.auth.getUser(jwt);
  return !error && !!(data && data.user);
}

if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve(req => handle(req, k => Deno.env.get(k), signedIn));
