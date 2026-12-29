/* Aquaculture calculation engine. Pure functions, no DOM. */
const Calc = (() => {
  const GWP = {
    'R-12': 10900, 'R-22': 1810, 'R-134a': 1430, 'R-404A': 3922, 'R-407C': 1774,
    'R-410A': 2088, 'R-513A': 630, 'R-717 (NH3)': 0, 'NaCl brine': 0, 'Not available': 0
  };

  const defaultSD = () => ({
    juvenile: { psEF: 3.206, psFuel: 0.85 },
    towing: { truckEF: 0.0000542 },
    feed: {
      efGen: 0.70, refrigKwh: 0.203, efGrid: 0.50, efWater: 0.541, transEF: 0.00001,
      pellet: [
        { name: 'Fishmeal', pct: 30, ef: 1.34 },
        { name: 'Fish oil', pct: 15, ef: 1.67 },
        { name: 'Soybean meal', pct: 25, ef: 0.64 },
        { name: 'Wheat / cereals', pct: 20, ef: 1.38 },
        { name: 'Additives', pct: 10, ef: 1.42 }
      ]
    },
    farming: { kwhPerKg: 0.50, efElec: 0.51, fuelLPerKg: 0.10, efDiesel: 2.64, co2PerTFuel: 3206 },
    harvest: { dieselEF: 3.206, fuelLPerKg: 0.05, efDiesel: 2.64, kwhPerKg: 0.03, efElec: 0.51, refrigPerKg: 0.10 },
    landing: { ef: 0.0000542 },
    agg: { kwhPerKg: 0.12, efElec: 0.4999, lPerKg: 1.0, efWater: 0.541, leakPerKg: 0.00007 },
    trans: {
      sashimi: { kwh: 0.11, efElec: 0.50, coolKwh: 0.449, efCool: 0.50, waterL: 5, efWater: 0.14, fuelL: 0.52, efDiesel: 2.64 },
      canned: { kwh: 0.11, efElec: 0.50, coolKwh: 0.449, efCool: 0.50, waterL: 5, efWater: 0.14, fuelL: 0.52, efDiesel: 2.64 },
      // Pellet processing (per kg of feed): electricity 0.14 kWh, refrigeration 0.30 kWh, both at 0.50. No water or fuel in the sheet.
      pellet: { kwh: 0.14, efElec: 0.50, coolKwh: 0.30, efCool: 0.50, waterL: 0, efWater: 0.14, fuelL: 0, efDiesel: 2.64 }
    },
    storage: { kwhPerKg: 0.12, efElec: 0.490 },
    dispatch: { reef: 0.01681, dry: 0.0129, reefShare: 0.9, dryShare: 0.1, air: 0.68, teu: 4578, gw20: 30.4, gw40: 34 }
  });

  const defaultState = () => ({
    feedType: 'bait', farmType: 'bait',
    // Selection = which options are counted in the stage total. The type / mode above only decides which fields are on screen.
    sel: { feed: { bait: true, pellet: false }, farming: { bait: true, pellet: false }, dispatch: { sea: true, air: false } },
    fcr: { bait: 15, pellet: 5 },
    juvenile: { mode: 'ranching', weight: { v: 900, u: 'mt' }, fuelL: 368 },
    towing: {
      mode: 'tow', weight: { v: 100 / 3 / 0.95, u: 'mt' }, mortality: 5,
      fuelL: 1000, distKm: 0
    },
    feed: {
      bait: { elecKwh: 0, coolKwh: 0, waterL: 0, fuelL: 368, distKm: 0 },
      pellet: { elecKwh: 0, coolKwh: 0, waterL: 0, fuelL: 0, distKm: 75 }
    },
    farming: {
      bait: { fuelTPerMT: 0.18 },
      pellet: { fuelTPerMT: 0.18 }
    },
    harvest: { growth: 3, fuelLPerMT: 0.012, qty: { v: 100, u: 'mt' } },
    landing: { weight: null, distKm: 60 },
    agg: { weight: null, refrigerant: 'R-404A', fuelL: 0, distKm: 0 },
    trans: [
      { product: 'canned', weight: null, yieldPct: 40 },
      { product: 'canned', weight: { v: 0, u: 'kg' }, yieldPct: 40 }
    ],
    storage: [{ weight: null }],
    dispatch: {
      mode: 'sea', weight: null, distKm: 9143,
      aircraftMT: 250, airKm: 7000
    }
  });

  const kg = (q) => (q && q.u === 'mt' ? q.v * 1000 : q ? q.v : 0) || 0;
  const num = (x) => (Number.isFinite(+x) ? +x : 0);

  function compute(S, SD) {
    const dieselL = SD.juvenile.psEF * SD.juvenile.psFuel;
    const out = { stages: {} };

    // Biomass chain
    const wKg = kg(S.towing.weight);
    // Yield = Total Harvest quantity / Growth Multiplier (both from Harvesting)
    const harvestKg = kg(S.harvest.qty);
    const yieldKg = num(S.harvest.growth) ? harvestKg / num(S.harvest.growth) : 0;
    const gainKg = harvestKg - yieldKg;
    const feedMT = { bait: gainKg * S.fcr.bait / 1000, pellet: gainKg * S.fcr.pellet / 1000 };
    Object.assign(out, { towWeightKg: wKg, yieldKg, harvestKg, gainKg, feedMT });
    const tf = S.feedType, tm = S.farmType || S.feedType;
    // Add up the selected options of a stage: Total = sum of totals, Emission per 1KG = sum of per-1KG values.
    const combine = (byKey, sel, view, names) => {
      const keys = Object.keys(byKey).filter((k) => sel && sel[k]);
      const use = keys.length ? keys : [view], multi = use.length > 1;
      const v = byKey[view] || byKey[use[0]];
      return Object.assign({}, v, {
        total: use.reduce((a, k) => a + byKey[k].total, 0), perKg: use.reduce((a, k) => a + byKey[k].perKg, 0),
        parts: use.flatMap((k) => byKey[k].parts.map((x) => ({ label: multi && x.label.toLowerCase().indexOf(names[k].toLowerCase()) !== 0 ? names[k] + ' · ' + x.label : x.label, value: x.value }))),
        byKey, use, multi, names
      });
    };

    // 1 Juvenile sourcing
    {
      const wMT = kg(S.juvenile.weight) / 1000;
      const fuelEm = num(S.juvenile.fuelL) * dieselL;
      const total = fuelEm * wMT;
      const basis = wMT * 1000;
      out.stages.juvenile = {
        total, basis, perKg: basis ? total / basis : 0, fuelEm,
        parts: [{ label: 'Fuel (diesel)', value: total }]
      };
    }

    // 2 Towing to cage
    {
      const T = S.towing;
      // Well boat and Truck screens are not designed yet, so they add no emission. The weight and yield still flow downstream.
      // TTL CO2e = Weight or Quantity (MT) x Fuel consumption x No. of cages
      const live = T.mode === 'tow';
      const total = live ? (wKg / 1000) * num(T.fuelL) * num(T.cages) : 0;
      out.stages.towing = {
        total, basis: wKg, perKg: wKg ? total / wKg : 0,
        parts: [{ label: 'Fuel', value: total }]
      };
    }

    // 3 Feed sourcing: TTL CO2e = feed production line + feed MT x fuel (L per MT) x PS emission factor x PS fuel conversion
    {
      const feedFor = (t) => {
      const F = S.feed[t], fcr = S.fcr[t], fMT = feedMT[t], fKg = fMT * 1000;
      let refrig;
      if (t === 'pellet') {
        // Pellet: Refrigeration energy = CF of Refrigeration (Source Data, Transformation > Pellet processing) x feed quantity (MT) x 1000
        refrig = num(S.fcr.pellet) * SD.trans.pellet.coolKwh * SD.trans.pellet.efCool * fMT * 1000;
      } else {
        // Bait: Refrigeration energy = CF for Refrigeration x feed quantity (MT) x 1000, where CF = FCR x 0.70 x 0.203
        refrig = fcr * SD.feed.efGen * SD.feed.refrigKwh * fMT * 1000;
      }
      const fuel = fMT * num(F.fuelL) * dieselL;
      // Transport = feed weight (kg) x distance (km) x transport emission factor (Source Data, Feed sourcing)
      const transport = fKg * num(F.distKm) * SD.feed.transEF;
      // Electricity consumption = feed quantity (MT) x CF of Electricity (Source Data, Transformation > Pellet processing) x 1000
      const cfElec = num(S.fcr.pellet) * SD.trans.pellet.kwh * SD.trans.pellet.efElec;
      const elec = fMT * cfElec * 1000;
      // Excel: Bait total = Refrigeration + Fuel (electricity is shown but not added). Pellet total includes electricity.
      const total = refrig + fuel + transport + (t === 'pellet' ? elec : 0);
      return {
        total, basis: fKg, perKg: fKg ? total / fKg : 0,
        refrig, elec, fuel, transport,
        parts: [{ label: 'Refrigeration energy', value: refrig }, { label: 'Fuel', value: fuel }, { label: 'Electricity', value: elec }, { label: 'Transport', value: transport }]
      };
      };
      out.stages.feed = combine({ bait: feedFor('bait'), pellet: feedFor('pellet') }, S.sel.feed, tf, { bait: 'Bait fish', pellet: 'Pellet' });
    }

    // 4 Farming
    {
      const farmFor = (t) => {
      const A = S.farming[t], P = SD.farming;
      const elec = P.kwhPerKg * P.efElec * gainKg;
      const misc = P.fuelLPerKg * P.efDiesel * gainKg;
      // Feed transport fuel uses the factor from Source Data (3.206 t CO2e per t of fuel = 3206 kg CO2e/t), for both Bait and Pellet.
      const transport = feedMT[t] * num(A.fuelTPerMT) * P.co2PerTFuel;
      const total = elec + misc + transport;
      return {
        total, basis: gainKg, perKg: gainKg ? total / gainKg : 0, elec, misc, transport,
        parts: [{ label: 'Electricity', value: elec }, { label: 'Misc fuel', value: misc }, { label: 'Feed transport fuel', value: transport }]
      };
      };
      out.stages.farming = combine({ bait: farmFor('bait'), pellet: farmFor('pellet') }, S.sel.farming, tm, { bait: 'Bait fish', pellet: 'Pellet' });
    }

    // 5 Harvest
    {
      const P = SD.harvest, hMT = harvestKg / 1000;
      const fuel = num(S.harvest.fuelLPerMT) * hMT * P.dieselEF;
      const misc = P.fuelLPerKg * P.efDiesel * harvestKg;
      const elec = P.kwhPerKg * P.efElec * harvestKg;
      const refrig = P.refrigPerKg * harvestKg;
      const total = fuel + misc + elec + refrig;
      out.stages.harvest = {
        total, basis: harvestKg, perKg: harvestKg ? total / harvestKg : 0, fuel, misc, elec, refrig,
        parts: [{ label: 'Fuel', value: fuel }, { label: 'Misc fuel', value: misc }, { label: 'Electricity', value: elec }, { label: 'Refrigeration', value: refrig }]
      };
    }

    // 6 Landing
    const landKg = S.landing.weight ? kg(S.landing.weight) : harvestKg;
    {
      // Emissions = Weight or quantity x Distance x Emission factor (truck transport, Source Data)
      const em = landKg * num(S.landing.distKm) * SD.landing.ef;
      const total = em;
      out.stages.landing = {
        total, basis: landKg, perKg: landKg ? total / landKg : 0, weightKg: landKg,
        parts: [{ label: 'Truck transport', value: em }]
      };
    }

    // 7 Aggregation / Disaggregation
    const aggKg = S.agg.weight ? kg(S.agg.weight) : landKg;
    {
      const P = SD.agg;
      const elec = aggKg * P.kwhPerKg * P.efElec;
      const water = aggKg * P.lPerKg * P.efWater;
      const refrig = aggKg * P.leakPerKg * (GWP[S.agg.refrigerant] || 0);
      const fuel = num(S.agg.fuelL) * dieselL;
      const transport = aggKg * num(S.agg.distKm) * SD.towing.truckEF;
      const total = elec + water + refrig + fuel + transport;
      out.stages.agg = {
        total, basis: aggKg, perKg: aggKg ? total / aggKg : 0, weightKg: aggKg, elec, water, refrig,
        parts: [{ label: 'Electricity', value: elec }, { label: 'Water', value: water }, { label: 'Refrigerant leakage', value: refrig },
          { label: 'Fuel', value: fuel }, { label: 'Transport', value: transport }]
      };
    }

    // 8 Transformation (events)
    {
      const events = S.trans.map((e, i) => {
        const raw = e.weight ? kg(e.weight) : (i === 0 ? aggKg : 0);
        const P = SD.trans[e.product];
        const fq = e.product === 'pellet' ? num(S.fcr.pellet) : 1;   // Pellet: quantity of feed needed per kg
        const elec = fq * P.kwh * P.efElec, cool = fq * P.coolKwh * P.efCool, water = P.waterL * P.efWater, fuel = P.fuelL * P.efDiesel;
        const perKgRaw = elec + cool + water + fuel;
        // Yield = Weight or quantity x (yield % / 100). Each line = CF (Source Data) x Yield.
        const y = raw * num(e.yieldPct) / 100;
        return { raw, yieldKg: y, perKgRaw, total: perKgRaw * y, elec: elec * y, cool: cool * y, water: water * y, fuel: fuel * y };
      });
      const total = events.reduce((a, e) => a + e.total, 0);
      const basis = events.reduce((a, e) => a + e.raw, 0);
      const yieldKgT = events.reduce((a, e) => a + e.yieldKg, 0);
      const sum = (k) => events.reduce((a, e) => a + e[k], 0);
      out.stages.trans = {
        // Emission per 1 kg = "Total Transformation" from Source Data (kg CO2e per kg raw), not Total / Weight.
        // With several events it is the raw-weight-weighted average (a single event gives the Source Data value exactly).
        total, basis, perKg: basis ? events.reduce((a, e) => a + e.perKgRaw * e.raw, 0) / basis : (events[0] ? events[0].perKgRaw : 0), events, yieldKg: yieldKgT,
        parts: [{ label: 'Electricity', value: sum('elec') }, { label: 'Refrigeration', value: sum('cool') }, { label: 'Water', value: sum('water') }, { label: 'Fuel', value: sum('fuel') }]
      };
    }
    const transYield = out.stages.trans.yieldKg;

    // 9 Storage (events)
    {
      const events = S.storage.map((e, i) => {
        const w = e.weight ? kg(e.weight) : (i === 0 ? transYield : 0);
        return { weightKg: w, total: w * SD.storage.kwhPerKg * SD.storage.efElec };
      });
      const total = events.reduce((a, e) => a + e.total, 0);
      const basis = events.reduce((a, e) => a + e.weightKg, 0);
      out.stages.storage = { total, basis, perKg: basis ? total / basis : 0, events, weightKg: basis, parts: [{ label: 'Electricity', value: total }] };
    }

    // 10 Product dispatch
    {
      const D = S.dispatch, P = SD.dispatch;
      const yKg = D.weight ? kg(D.weight) : out.stages.storage.weightKg;
      // Weight or Quantity = TEU x 90% x Twenty ft FCL GW;  Weight or Quantity (Ref) = TEU x 10% x Forty ft FCL GW   (MT)
      const wReef = num(P.teu) * P.reefShare * num(P.gw20), wDry = num(P.teu) * P.dryShare * num(P.gw40);
      // TTL = Weight x Distance x Reefer container factor + Weight (Ref) x Distance x Dry container factor
      const sea = wReef * num(D.distKm) * P.reef + wDry * num(D.distKm) * P.dry;
      const air = num(D.aircraftMT) * num(D.airKm) * P.air;
      // Per kg = (Yield weight from Transformation / 1000 x Distance x factor) / Yield weight.
      // Sea factor = Reefer + Refrigerated container factor; Air factor = Aircraft factor with the Air distance.
      const perKgOf = (f) => (yKg ? (yKg / 1000 * f) / yKg : 0);
      const byMode = {
        sea: { total: sea, basis: yKg, perKg: perKgOf(num(D.distKm) * (P.reef + P.dry)), parts: [{ label: 'Sea freight', value: sea }] },
        air: { total: air, basis: yKg, perKg: perKgOf(num(D.airKm) * P.air), parts: [{ label: 'Air freight', value: air }] }
      };
      out.stages.dispatch = Object.assign(combine(byMode, S.sel.dispatch, D.mode, { sea: 'Sea', air: 'Air' }), { sea, air, wReef, wDry, weightKg: yKg });
    }

    const order = ['juvenile', 'towing', 'feed', 'farming', 'harvest', 'landing', 'agg', 'trans', 'storage', 'dispatch'];
    out.order = order;
    out.sum = order.reduce((a, k) => a + out.stages[k].total, 0);
    // Total carbon footprint = addition of Emission per 1KG of every stage (all CTEs).
    out.headline = order.reduce((a, k) => a + out.stages[k].perKg, 0);
    order.forEach((k) => { out.stages[k].perHarvestKg = harvestKg ? out.stages[k].total / harvestKg : 0; });
    return out;
  }

  return { GWP, defaultSD, defaultState, compute, kg };
})();
if (typeof module !== 'undefined') module.exports = Calc;
/* Core: state, helpers, field renderer, outputs, events */
const S = Calc.defaultState();
const SD = Calc.defaultSD();
const M = {};                       // text / select / date fields that do not feed the maths
const UI = { more: {}, stage: 'juvenile', view: 'stage', ev: { trans: 0, storage: 0 }, modal: false, sdTab: 'juvenile', sdSub: {} };
let R = Calc.compute(S, SD);

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const roman = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n] || String(n + 1);

function fmt(n, d = 2) {
  n = +n; if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a > 0 && a < 0.001) return n.toExponential(2);
  if (a < 0.01 && a > 0) d = Math.max(d, 4);
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

const ICON = {
  leaf: '<path d="M5 19c0-8 4-13 14-14 0 9-4 14-12 14"/><path d="M5 19c2-5 5-8 9-10"/>',
  back: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
  note: '<path d="M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M14 3v5h5M8.5 12.5h7M8.5 16h5"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M8 20v-6h8v6"/>',
  chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-8"/><path d="M22 20H2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
  reset: '<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16"/><path d="M9 3v4"/><path d="M15 3v4"/>'
};
const ic = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

/* path helpers (S tree). {ft} = active feed type, {ev:x} = active event index of stage x */
function resolve(p) {
  return p.replace('{ft}', UI.stage === 'farming' ? S.farmType : S.feedType).replace(/\{ev:(\w+)\}/g, (_, k) => UI.ev[k]);
}
function getP(p) { return resolve(p).split('.').reduce((o, k) => (o == null ? o : o[k]), S); }
function setP(p, v) {
  const ks = resolve(p).split('.'); const last = ks.pop();
  const o = ks.reduce((a, k) => a[k], S); o[last] = v;
}

/* linked quantities (kg) pulled from upstream stages */
const LINK = {
  landing: () => R.harvestKg,
  agg: () => R.stages.landing.weightKg,
  trans: () => (UI.ev.trans === 0 ? R.stages.agg.weightKg : 0),
  storage: () => (UI.ev.storage === 0 ? R.stages.trans.yieldKg : 0),
  dispatch: () => R.stages.storage.weightKg
};

/* computed read-only outputs: key -> string */
const OUT = {};
function out(k, f) { OUT[k] = f; }

function tipHTML(t) { return t ? `<span class="tip" tabindex="0">${ic('info')}<span class="tipbox" role="tooltip">${esc(t)}</span></span>` : ''; }
function lab(f, id) {
  return `<label class="lab" for="${id}">${esc(f.label)}${f.req ? '<b class="req">*</b>' : ''}${tipHTML(f.tip)}</label>`;
}

function fieldHTML(stage, f) {
  const key = f.key || `${stage}.${f.id}`;
  const id = f.key ? key.replace(/\./g, '-') : `${stage}-${f.id}`;
  let body = '';
  if (f.t === 'text' || f.t === 'date' || f.t === 'select' || f.t === 'mnum') {
    if (!f.p && M[key] === undefined) M[key] = f.def ?? '';
  }
  switch (f.t) {
    case 'text':
      body = `<input class="in" id="${id}" type="text" data-m="${key}" value="${esc(M[key])}" placeholder="${esc(f.ph || '')}" ${f.dis ? 'disabled' : ''}>`; break;
    case 'date':
      body = `<input class="in" id="${id}" type="date" data-m="${key}" value="${esc(M[key])}">`; break;
    case 'dt': {
      const d = M[key + '.d'] ?? (M[key + '.d'] = ''), t = M[key + '.t'] ?? (M[key + '.t'] = '');
      body = `<div class="dtm"><input class="in" id="${id}" type="date" data-m="${key}.d" value="${esc(d)}" aria-label="${esc(f.label)} date"><input class="in tm" type="time" data-m="${key}.t" value="${esc(t)}" aria-label="${esc(f.label)} time"></div>`; break;
    }
    case 'mnum':
      body = `<div class="inp"><input class="in" id="${id}" type="number" step="any" min="0" data-m="${key}" value="${esc(M[key])}" placeholder="${esc(f.ph || '')}">${f.unit ? `<span class="unit">${esc(f.unit)}</span>` : ''}</div>`; break;
    case 'range': {
      const a = M[key + '.0'] ?? (M[key + '.0'] = f.def?.[0] ?? ''), b = M[key + '.1'] ?? (M[key + '.1'] = f.def?.[1] ?? '');
      body = `<div class="range"><input class="in" id="${id}" type="date" data-m="${key}.0" value="${esc(a)}" aria-label="${esc(f.label)} start"><span>to</span><input class="in" type="date" data-m="${key}.1" value="${esc(b)}" aria-label="${esc(f.label)} end"></div>`; break;
    }
    case 'select': {
      const cur = f.p ? getP(f.p) : M[key];
      body = `<div class="sel"><select class="in" id="${id}" ${f.p ? `data-p="${f.p}" data-num="${f.num ? 1 : 0}"` : `data-m="${key}"`}>${(f.ph ? `<option value="">${esc(f.ph)}</option>` : '')}${f.opts.map((o) => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select></div>`; break;
    }
    case 'num': {
      const v = getP(f.p);
      body = `<div class="inp"><input class="in" id="${id}" type="number" step="${f.step || 'any'}" min="${f.min ?? 0}" data-p="${f.p}" value="${v}">${f.unit ? `<span class="unit">${esc(f.unit)}</span>` : ''}</div>`; break;
    }
    case 'qty': {
      const q = getP(f.p);
      const linked = f.link && !q;
      const val = linked ? LINK[f.link]() : q.v, u = linked ? 'kg' : q.u;
      body = `<div class="qty ${linked ? 'linked' : ''}"><input class="in" id="${id}" type="number" step="any" min="0" data-q="${f.p}" ${f.link ? `data-link="${f.link}"` : ''} value="${+(+val).toFixed(4)}"><div class="sel"><select class="in" data-qu="${f.p}" ${f.link ? `data-link="${f.link}"` : ''} aria-label="${esc(f.label)} unit">${['kg', 'mt'].map((x) => `<option value="${x}" ${u === x ? 'selected' : ''}>${x.toUpperCase()}</option>`).join('')}</select></div></div>${f.link ? `<button type="button" class="chip-link" data-reset="${f.p}" ${linked ? 'hidden' : ''}>${ic('reset')} Reset to ${esc(f.linkLabel)}</button><span class="chip-note" ${linked ? '' : 'hidden'}>${ic('link')} Linked to ${esc(f.linkLabel)}</span>` : ''}`; break;
    }
    case 'calc':
      body = `<div class="ro"><span data-out="${f.out}">${OUT[f.out] ? OUT[f.out]() : ''}</span>${f.unit ? `<em>${esc(f.unit)}</em>` : ''}</div>`; break;
    case 'chips': {
      const arr = (M[key] ??= [...(f.def || [])]);
      body = `<div class="chips" data-chips="${key}">${arr.map((c) => `<span class="chip">${esc(c)}<button type="button" data-rm="${esc(c)}" aria-label="Remove ${esc(c)}">${ic('x')}</button></span>`).join('')}<select class="chip-add" aria-label="Add ${esc(f.label)}"><option value="">+ Add</option>${f.opts.filter((o) => !arr.includes(o)).map((o) => `<option>${esc(o)}</option>`).join('')}</select></div>`; break;
    }
    case 'note':
      return `<div class="fnote ${f.span ? 'span' : ''}">${f.html}</div>`;
  }
  return `<div class="fld t-${f.t}">${lab(f, id)}${body}</div>`;
}

/* every titled section is a collapsible card. Sections with sec.count start closed and show how many fields are filled */
const secKey = (stage, sec) => `${stage}:${sec.title}`;
function secKeys(stage, sec) { return sec.fields.filter((f) => f.t !== 'note' && f.t !== 'calc').map((f) => (f.t === 'dt' ? 'dt:' : '') + (f.key || `${stage}.${f.id}`)).join('|'); }
function secCount(el) {
  const ks = el.dataset.keys.split('|').filter(Boolean); let n = 0;
  ks.forEach((k) => { if (k.startsWith('dt:')) { k = k.slice(3); if (M[k + '.d'] || M[k + '.t']) n++; } else if (M[k]) n++; });
  return n ? `${n} of ${ks.length} filled` : 'Not filled';
}
function sectionHTML(stage, sec) {
  const body = `<div class="fields">${sec.fields.map((f) => fieldHTML(stage, f)).join('')}</div>`;
  if (!sec.title) return `<section class="sec">${body}</section>`;
  const key = secKey(stage, sec), open = UI.more[key] ?? !sec.closed;
  const d = `<details class="sec sec-c" data-sec="${esc(key)}" ${sec.count ? `data-keys="${esc(secKeys(stage, sec))}"` : ''} ${open ? 'open' : ''}>`;
  const tmp = d + `<summary><span class="mt">${esc(sec.title)}</span><span class="mcount" data-mcount></span>${ic('chev', 'mchev')}</summary>${body}</details>`;
  return tmp;
}

function moreHTML(st) {
  const secs = st.more ? st.more() : []; if (!secs.length) return '';
  return `<div class="mgrid">${secs.map((sec) => sectionHTML(st.id, { closed: true, count: true, ...sec })).join('')}</div>`;
}
function updateMore() {
  $$('details.sec-c[data-keys]').forEach((d) => { const el = $('[data-mcount]', d), t = secCount(d); if (el && el.textContent !== t) el.textContent = t; });
}

/* refresh every computed element in place (keeps focus and caret) */
function refresh() {
  R = Calc.compute(S, SD);
  $$('[data-out]').forEach((el) => { const f = OUT[el.dataset.out]; if (f) el.textContent = f(); });
  $$('[data-link]').forEach((el) => {
    if (el.tagName !== 'INPUT' || el === document.activeElement) return;
    const q = getP(el.dataset.q);
    if (!q) el.value = +(+LINK[el.dataset.link]()).toFixed(4);
  });
  updateBars(); updateRail(); updateBadge();
  if (UI.modal) updateModalComputed();
  if (UI.view === 'report') renderReport();
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* unit conversion keeps the physical quantity */
function convertQty(path, newU) {
  const q = getP(path); if (!q || q.u === newU) return;
  q.v = newU === 'mt' ? q.v / 1000 : q.v * 1000; q.u = newU;
}

function bindEvents(root) {
  root.addEventListener('input', () => setTimeout(updateMore, 0)); root.addEventListener('change', () => setTimeout(updateMore, 0));
  root.addEventListener('toggle', (e) => { const d = e.target; if (d.matches?.('details.sec-c')) UI.more[d.dataset.sec] = d.open; }, true);
  /* smooth expand / collapse: a native <details> jumps, so the click is taken over and the card's height is
     animated between its closed and open size while the fields fade and slide. Reduced motion keeps the native toggle. */
  root.addEventListener('click', (e) => {
    const sum = e.target.closest?.('details.sec-c > summary'); if (!sum) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !sum.parentElement.animate) return;
    e.preventDefault();
    const d = sum.parentElement;
    if (d._anim) { d._anim.cancel(); (d._bodies || []).forEach((b) => b.getAnimations().forEach((a) => a.cancel())); }
    const opening = !d.open || d.classList.contains('is-closing');
    const chrome = d.offsetHeight - d.clientHeight, startH = d.getBoundingClientRect().height;
    d.classList.remove('is-closing', 'is-opening'); d.style.overflow = 'hidden';
    if (opening) { d.open = true; d.classList.add('is-opening'); } else d.classList.add('is-closing');
    const endH = opening ? d.scrollHeight + chrome : sum.getBoundingClientRect().height + chrome;
    UI.more[d.dataset.sec] = opening;
    const bodies = d._bodies = [...d.querySelectorAll(':scope > .fields')], dur = opening ? 460 : 340;
    bodies.forEach((b) => b.animate(opening ? [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: dur * .8, easing: 'ease-out', fill: 'both' }));
    const a = d._anim = d.animate([{ height: startH + 'px' }, { height: endH + 'px' }], { duration: dur, easing: opening ? 'cubic-bezier(.25,1.12,.4,1)' : 'cubic-bezier(.4,0,.2,1)' });
    a.onfinish = () => { d._anim = null; d.style.overflow = ''; d.classList.remove('is-opening', 'is-closing'); bodies.forEach((b) => b.getAnimations().forEach((x) => x.cancel())); if (!opening) d.open = false; };
    a.oncancel = () => { d.style.overflow = ''; };
  });
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.p && el.tagName === 'INPUT') { setP(el.dataset.p, el.value === '' ? 0 : +el.value); refresh(); }
    else if (el.dataset.q) {
      const path = el.dataset.q; let q = getP(path);
      if (!q) { const u = $(`[data-qu="${path}"]`, root).value; q = { v: 0, u }; setP(path, q); }
      q.v = el.value === '' ? 0 : +el.value;
      const row = el.closest('.fld'); row.querySelector('.qty')?.classList.remove('linked');
      row.querySelector('[data-reset]')?.removeAttribute('hidden'); row.querySelector('.chip-note')?.setAttribute('hidden', '');
      refresh();
    } else if (el.dataset.m) { M[el.dataset.m] = el.value; }
  });
  root.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.qu) {
      const path = el.dataset.qu; let q = getP(path);
      if (!q) { // linked: switching unit turns it into an override of the same quantity
        const kgv = LINK[el.dataset.link](); q = { v: kgv, u: 'kg' }; setP(path, q);
      }
      convertQty(path, el.value);
      const inp = $(`[data-q="${path}"]`, root); inp.value = +(+q.v).toFixed(4);
      inp.closest('.qty').classList.remove('linked');
      inp.closest('.fld').querySelector('[data-reset]')?.removeAttribute('hidden'); inp.closest('.fld').querySelector('.chip-note')?.setAttribute('hidden', '');
      refresh();
    } else if (el.dataset.p && el.tagName === 'SELECT') {
      setP(el.dataset.p, el.dataset.num === '1' ? +el.value : el.value); refresh();
    } else if (el.dataset.m) { M[el.dataset.m] = el.value; }
    else if (el.classList.contains('chip-add') && el.value) {
      const key = el.closest('[data-chips]').dataset.chips; M[key].push(el.value); renderStage();
    }
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rm) { const key = b.closest('[data-chips]').dataset.chips; M[key] = M[key].filter((c) => c !== b.dataset.rm); renderStage(); }
    else if (b.dataset.reset) { setP(b.dataset.reset, null); renderStage(); refresh(); }
    else if (b.dataset.mode) { const [st, val] = b.dataset.mode.split(':'); pickMode(st, val, false); renderStage(); refresh(); }
    else if (b.dataset.ev) { const [st, i] = b.dataset.ev.split(':'); UI.ev[st] = +i; renderStage(); }
    else if (b.dataset.addev) { addEvent(b.dataset.addev); }
    else if (b.dataset.delev) { delEvent(b.dataset.delev); }
  });
}

function addEvent(st) {
  if (st === 'trans') S.trans.push({ product: 'canned', weight: { v: 0, u: 'kg' }, yieldPct: 100 });
  else S.storage.push({ weight: { v: 0, u: 'kg' } });
  UI.ev[st] = S[st].length - 1; renderStage(); refresh();
}
function delEvent(st) {
  if (S[st].length < 2) return;
  S[st].splice(UI.ev[st], 1); UI.ev[st] = Math.max(0, UI.ev[st] - 1); renderStage(); refresh();
}
/* Stage definitions 1-5 */
const T = (id, label, o = {}) => ({ t: 'text', id, label, ...o });
const SEL = (id, label, opts, o = {}) => ({ t: 'select', id, label, opts, ...o });
const NUM = (id, label, p, o = {}) => ({ t: 'num', id, label, p, ...o });
const CALC = (id, label, outKey, o = {}) => ({ t: 'calc', id, label, out: outKey, ...o });
const FUELS = ['Marine Diesel Oil', 'Diesel', 'Heavy Fuel Oil', 'LNG'];
const FAO = ['FAO 21', 'FAO 27', 'FAO 31', 'FAO 34', 'FAO 37', 'FAO 41', 'FAO 47', 'FAO 51', 'FAO 57', 'FAO 61', 'FAO 67', 'FAO 71', 'FAO 77', 'FAO 81', 'FAO 87'];
const SPECIES = 'Thunnus thynnus';
const INFO_ONLY = 'Informational only. It does not change the result.';
const FCR_TIP = 'The Feed Conversion Ratio (FCR) measures the weight of the feed required to produce a specific amount of fish biomass. The unit is KG of feed per KG of fish. Shared by Feed sourcing and Farming.';
const FEED_MODES = [['bait', 'Bait Fish'], ['pellet', 'Pellet']];
/* Pills: the label shows that option's fields (view); the tick adds / removes it from the stage total (selection). */
const MODE_SEL = { feedType: 'feed', farmType: 'farming', dispatch: 'dispatch' };
const viewOf = (k) => (k === 'feedType' ? S.feedType : k === 'farmType' ? S.farmType : k ? S[k].mode : null);
const setView = (k, v) => { if (k === 'feedType') S.feedType = v; else if (k === 'farmType') S.farmType = v; else S[k].mode = v; };
function pickMode(k, v, incl) {
  const g = S.sel[MODE_SEL[k]]; if (!g) { setView(k, v); return; }
  if (incl) {                                   // tick: include / exclude (at least one stays selected)
    if (g[v] && Object.values(g).filter(Boolean).length < 2) return;
    g[v] = !g[v];
    if (g[v]) setView(k, v); else if (viewOf(k) === v) setView(k, Object.keys(g).find((x) => g[x]));
  } else if (g[v] && viewOf(k) === v && Object.values(g).filter(Boolean).length > 1) {
    pickMode(k, v, true);                       // clicking the option that is already on screen removes it from the total
  } else { g[v] = true; setView(k, v); }        // label: show this option (and count it)
}

const STAGES = [];
const SCOPE_OPTS = ['Scope I', 'Scope II', 'Scope III', 'Mixed'];
/* GHG scope of the stage. Informational: it never changes the result. Same options and defaults as the Wild Capture calculator. */
const SCOPE = (def = 'Scope III') => SEL('scope', 'Select the scope level', SCOPE_OPTS, { def, req: 1, tip: 'Greenhouse gas protocol scope this stage is reported under. Informational only. It does not change the result.' });
const FARM_METHODS = ['Sea cage', 'Net pen', 'Pond', 'Raceway', 'Recirculating (RAS)', 'Longline', 'Other'];
const HARVEST_METHODS = ['Brailing', 'Net lift', 'Pumping', 'Crowding and seine', 'Harpoon / spear', 'Other'];
const STORAGE_TYPES = ['Frozen', 'Chilled', 'Ambient', 'Other'];
const PROC_STAGES = ['Gutting', 'Filleting', 'Loining', 'Cooking', 'Canning', 'Freezing', 'Packing', 'Other'];

/* GDST Event and Location data. Belong to the CTE, so the keys are shared by every stage under it.
   Informational only: they never change the result. */
const COUNTRIES = 'Afghanistan|Albania|Algeria|Angola|Argentina|Australia|Austria|Azerbaijan|Bahamas|Bahrain|Bangladesh|Barbados|Belgium|Belize|Benin|Brazil|Brunei|Bulgaria|Cambodia|Cameroon|Canada|Cape Verde|Chile|China|Colombia|Comoros|Costa Rica|Croatia|Cuba|Cyprus|Czechia|Denmark|Djibouti|Dominican Republic|Ecuador|Egypt|El Salvador|Equatorial Guinea|Eritrea|Estonia|Faroe Islands|Fiji|Finland|France|French Polynesia|Gabon|Gambia|Georgia|Germany|Ghana|Greece|Greenland|Guatemala|Guinea|Guyana|Honduras|Hong Kong|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|Kenya|Kiribati|Kuwait|Latvia|Lebanon|Liberia|Libya|Lithuania|Madagascar|Malaysia|Maldives|Malta|Marshall Islands|Mauritania|Mauritius|Mexico|Micronesia|Monaco|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nauru|Netherlands|New Caledonia|New Zealand|Nicaragua|Nigeria|North Korea|Norway|Oman|Pakistan|Palau|Panama|Papua New Guinea|Peru|Philippines|Poland|Portugal|Qatar|Romania|Russia|Samoa|Saudi Arabia|Senegal|Seychelles|Sierra Leone|Singapore|Slovenia|Solomon Islands|Somalia|South Africa|South Korea|Spain|Sri Lanka|Sudan|Suriname|Sweden|Taiwan|Tanzania|Thailand|Togo|Tonga|Trinidad and Tobago|Tunisia|Turkey|Tuvalu|Ukraine|United Arab Emirates|United Kingdom|United States|Uruguay|Vanuatu|Venezuela|Vietnam|Yemen'.split('|');
const GEARS = ['Purse seine', 'Longline', 'Trawl', 'Gillnet', 'Pole and line', 'Handline / troll', 'Trap / pot', 'Dredge', 'Other'];
const EVLOC = (c) => [
  { title: 'Event', fields: [
    T('evid', 'Event ID', { key: c + '.evid', ph: 'Enter value' }),
    { t: 'dt', id: 'evdt', key: c + '.evdt', label: 'Event date and time' },
    T('evpt', 'Event read point (geo location)', { key: c + '.evpt', ph: 'Latitude, Longitude' }),
    T('evprov', 'Information provider', { key: c + '.evprov', ph: 'Enter value' })
  ] },
  { title: 'Location', fields: [
    T('locname', 'Location name', { key: c + '.locname', ph: 'Enter value' }),
    T('locid', 'Location ID', { key: c + '.locid', ph: 'e.g. GLN' }),
    SEL('loccty', 'Location Country', COUNTRIES, { key: c + '.loccty', ph: 'Select a country' }),
    T('locgeo', 'Location Geo-Coordinates or Address', { key: c + '.locgeo', ph: 'Latitude, Longitude or address' })
  ] }
];

STAGES.push({
  id: 'juvenile', tab: 'Juvenile Sourcing', title: 'Sourcing',
  desc: 'Accounts for upstream emissions from hatchery operations and the fuel used to transport seed stock to the facility.',
  modeKey: 'juvenile', modes: [['ranching', 'Ranching'], ['fullcycle', 'Full Cycle']],
  cols: () => {
    if (S.juvenile.mode === 'fullcycle') return [[{ title: '', fields: [{ t: 'note', span: 1, html: '<strong>Full Cycle fields are not designed yet.</strong><br>Hatchery inputs for the full cycle will appear here once that screen is shared. Ranching is fully calculated.' }] }]];
    return [[{
      title: 'Party and product', fields: [
        T('org', 'Organization', { def: 'Fishing Company' }),
        T('own', 'Product Ownership', { def: 'Unknown' }),
        T('species', 'Species', { def: SPECIES }),
        T('form', 'Product Form', { def: 'Live Juvenile Fish' }),
        T('sku', 'Item/SKU/UPC/GTIN', { def: '', ph: 'Enter value' })
      ]
    }, {
      title: 'Hatchery origin', fields: [
        T('brood', 'Source of broodstock', { def: '', ph: 'Enter value' }),
        { t: 'date', id: 'hvdate', label: 'Harvest date per tank', tip: 'Date on which fingerlings were transferred to the grow-out farm/pond.' }
      ]
    }], [{
      title: 'Capture', fields: [
        SEL('coords', 'Availability of Catch Coordinates', ['Yes', 'No'], { def: 'No' }),
        T('vessel', 'Vessel Name', { def: 'VESSEL NO.101' }),
        T('vesselId', 'Unique Vessel ID', { def: '9xxxxxx9' }),
        SEL('gear', 'Gear Type', GEARS, { ph: 'Select an option' }),
        { t: 'chips', id: 'area', label: 'Catch Area', opts: FAO, def: ['FAO 71', 'FAO 77'] },
        { t: 'range', id: 'capture', label: 'Date(s) of Capture' },
        SEL('ocean', 'Ocean', ['Pacific', 'Atlantic', 'Indian', 'Southern', 'Mediterranean'], { ph: 'Select an option' })
      ]
    }], [{
      title: 'Traceability', fields: [
        T('kde', 'Linking KDE (batch, lot, or serial)', { def: 'Unknown' }),
        T('coc', 'Chain of Custody Certification', { def: 'Unknown' }),
        T('hcert', 'Harvest Certification', { def: '', ph: 'Enter value' })
      ]
    }, {
      title: 'Calculation', fields: [
        SCOPE(),
        { t: 'qty', id: 'w', label: 'Weight or quantity', p: 'juvenile.weight', tip: 'Total CO₂e (kg) = Fuel consumption × PS emission factor × PS fuel conversion × Weight in MT. KG is converted to MT for you.' },
        SEL('fuel', 'Fuel type', FUELS, { def: 'Marine Diesel Oil' }),
        NUM('fuelL', 'Fuel consumption', 'juvenile.fuelL', { unit: 'Litre', tip: 'L per MT' }),
        { t: 'mnum', id: 'distNM', label: 'Distance (NM)', unit: 'NM', ph: 'Enter value', tip: 'Nautical miles. Informational only. It does not change the result.' }
      ]
    }]];
  },
  more: () => (S.juvenile.mode === 'fullcycle' ? [] : EVLOC('hatchery'))
});

STAGES.push({
  id: 'towing', tab: 'Towing to cage', title: 'To Cage',
  desc: 'Tracks the emissions generated during the final transfer.',
  modeKey: 'towing', modes: [['tow', 'Tug boat'], ['wellboat', 'Well boat', 'off'], ['truck', 'Truck', 'off']],
  cols: () => {
    const m = S.towing.mode;
    if (m !== 'tow') return [[{ title: '', fields: [{ t: 'note', span: 1, html: `<strong>The ${m === 'truck' ? 'Truck' : 'Well boat'} layout is not designed yet.</strong><br>Its fields will appear here once that screen is shared. Tug boat is fully calculated.` }] }]];
    return [[{
      title: 'Party and product', fields: [
        T('org', 'Organization', { def: '', ph: 'Enter value' }),
        T('species', 'Species', { def: SPECIES }),
        T('own', 'Product Ownership', { def: '', ph: 'Enter value' }),
        T('sku', 'Item/SKU/UPC/GTIN', { def: '', ph: 'Enter value' })
      ]
    }, {
      title: 'Traceability', fields: [
        T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }),
        T('coc', 'Chain of Custody Certification', { def: '', ph: 'Enter value' }),
        T('hcert', 'Harvest Certification', { def: '', ph: 'Enter value' })
      ]
    }], [{
      title: 'Hatchery origin', fields: [
        T('brood', 'Source of broodstock', { def: '', ph: 'Enter value' }),
        { t: 'date', id: 'hvdate', label: 'Harvest date per tank', tip: 'Date on which fingerlings were transferred to the grow-out farm/pond.' }
      ]
    }, {
      title: 'Vessel and cage', fields: [
        T('vesselId', 'Vessel or Hatchery ID', { def: 'ICCAT Reg.123456' }),
        T('cage', 'Cage No', { def: '#AFR20S' }),
        NUM('cages', 'No. of cages', 'towing.cages', { step: 1, min: 1, tip: 'Total CO₂e (kg) = Weight or Quantity (MT) × Fuel consumption × No. of cages.' }),
        { t: 'mnum', id: 'cvol', label: 'Cage volume', unit: 'm³', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
      ]
    }], [{
      title: 'Calculation', fields: [
        SCOPE(),
        { t: 'qty', id: 'w', label: 'Weight or Quantity', p: 'towing.weight', tip: 'The unit of measure is set in the dropdown next to the value.' },
        NUM('mort', 'Mortality during transfer', 'towing.mortality', { unit: '%', tip: 'Informational only. Yield now comes from the Harvesting stage (Total Harvest quantity ÷ Growth Multiplier).' }),
        CALC('yield', 'Yield', 'tow.yield', { unit: 'MT', tip: 'Total Harvest quantity ÷ Growth Multiplier ÷ 1000, both from the Harvesting stage. The unit of measure is MT.' }),
        { t: 'mnum', id: 'distNM', label: 'Distance to cage', unit: 'NM', ph: 'Enter value', tip: 'Nautical miles. Informational only. It does not change the result.' },
        SEL('fuel', 'Fuel type', FUELS, { def: 'Marine Diesel Oil' }),
        NUM('fuelL', 'Fuel consumption', 'towing.fuelL', { unit: 'Litre', tip: 'Live towing (capture → farm)\nRange: 0.5 – 1.5 kg CO₂e/kg = 500–1500 kg CO₂e/MT\n\nIt’s a fuel intensive process since the vessel slowly tows the fish safely towards the cage in offshore at a speed of 2 knots, which may take several days.\nSource: https://www.frontiersin.org/journals/aquaculture/articles/10.3389/faquc.2024.1422372/full' })
      ]
    }]];
  },
  more: () => (S.towing.mode === 'tow' ? EVLOC('hatchery') : [])
});
S.towing.cages = 1;

STAGES.push({
  id: 'feed', tab: 'Feed sourcing', title: 'Feed',
  desc: 'This category measures the carbon emissions generated from feeding farmed fish using bait fish or manufactured feed pellets.',
  modeKey: 'feedType', modes: FEED_MODES,
  cols: () => {
    const t = S.feedType, b = t === 'bait';
    return [[{
      title: 'Party and product', fields: [
        T('org', 'Organization', { def: 'Farm' }),
        T('own', 'Product Ownership', { def: 'Farm' }),
        T('species', 'Species', { def: SPECIES }),
        T('sku', 'Item/SKU/UPC/GTIN', { def: '--' })
      ]
    }, {
      title: 'Traceability', fields: [
        T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }),
        T('coc', 'Chain of Custody Certification', { def: '--' }),
        T('hcert', 'Harvest Certification', { def: '', ph: 'Enter value' })
      ]
    }], [{
      title: 'Feed', fields: [
        CALC('ftype', 'Feed Type', 'feed.typeName'),
        T('name_' + t, 'Feed name', { def: b ? 'Frozen Bait Fish' : 'Pellet' }),
        T('prot', 'Source of Protein', { def: '', ph: 'Enter value' }),
        CALC('qty', 'Quantity of feed required by net biomass', 'feed.mt', { unit: 'MT', tip: 'Net biomass gain × FCR. Net biomass gain = harvest quantity − towing yield. The unit of measure is MT.' }),
        NUM('fcr', 'Feed conversion ratio', 'fcr.{ft}', { step: 0.1, unit: 'KG', tip: FCR_TIP }),
        CALC('prod', 'Refrigeration energy', 'feed.prod', { unit: 'kg CO₂e', tip: b ? 'CF for Refrigeration (Source Data, = FCR × 0.70 × 0.203) × Quantity of feed required by net biomass (MT) × 1000.' : 'CF of Refrigeration (Source Data, Transformation, Pellet processing) × Quantity of feed required by net biomass (MT) × 1000.' })
      ]
    }, {
      title: 'Storage', fields: [
        SEL('stype', 'Storage type', ['Frozen', 'Chilled', 'Ambient', 'Other'], { ph: 'Select an option' }),
        { t: 'mnum', id: 'sdur', label: 'Storage duration', unit: 'days', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
      ]
    }], [{
      title: 'Energy and water', fields: [
        SCOPE(),
        CALC('elec', 'Electricity consumption', 'feed.elec', { unit: 'kg CO₂e', tip: 'Quantity of feed required by net biomass (MT) × CF of Electricity × 1000. CF of Electricity comes from Source Data, Transformation, Pellet processing.' + (b ? ' For bait fish this line is shown for reference and is not added to the total.' : '') }),
        SEL('refrigerant', 'Refrigerant type', Object.keys(Calc.GWP), { ph: 'Select an option' }),
        { t: 'mnum', id: 'water', label: 'Water usage', unit: 'L', ph: 'Enter value', tip: INFO_ONLY }
      ]
    }, {
      title: 'Transport', fields: [
        NUM('dist', 'Distance', 'feed.{ft}.distKm', { unit: 'km', tip: 'Transport emission = feed weight (kg) × Distance × transport emission factor (Source Data, Feed sourcing).' }),
        SEL('fuel', 'Fuel type', FUELS, { def: 'Marine Diesel Oil' }),
        NUM('fuelL', 'Fuel consumption', 'feed.{ft}.fuelL', { unit: 'L', tip: 'L per MT of feed. 368 L per MT if the catch is made in the Pacific Ocean, 489 L per MT is the global average. Source: ScienceDirect, article S0308597X21000580 (sciencedirect.com/science/article/abs/pii/S0308597X21000580). Emission = Quantity of feed (MT) × Fuel consumption × PS emission factor × PS fuel conversion.' })
      ]
    }]];
  },
  more: () => EVLOC('feedmill')
});

STAGES.push({
  id: 'farming', tab: 'Farming', title: 'Farming',
  desc: 'Comprises the total footprint of all active daily operations on the farm: electricity for monitoring and handling, generator fuel, and fuel used to bring in feed.',
  modeKey: 'farmType', modes: FEED_MODES,
  cols: () => [[{
    title: 'General', fields: [
      T('org', 'Organization', { def: 'Farm' }),
      T('gln', 'GLN of farm', { def: "Farm's GLN" }), T('cage', 'Cage ID', { def: '--' }),
      T('cert', 'Farm Certification', { def: 'ASC or BAP Certification' }),
      T('hcert', 'Harvest Certification', { key: 'farm.hcert', def: '', ph: 'Enter value' }),
      T('own', 'Product Ownership', { def: 'Farm' }),
      SEL('fmethod', 'Farming method', FARM_METHODS, { key: 'farm.fmethod', ph: 'Select an option' }),
      T('species', 'Species', { def: SPECIES }), T('sku', 'Item/SKU/UPC/GTIN', { def: '--' }),
      T('kde', 'Linking KDE (batch, lot, or serial)', { def: '--' }),
      { t: 'date', id: 'stock', label: 'Stocking date', def: '2026-10-12' },
      { t: 'mnum', id: 'nfish', label: 'No. of fish stocked', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'mnum', id: 'avgw', label: 'Average weight', unit: 'kg', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'date', id: 'hvdate', label: 'Date of harvest', key: 'farm.hvdate' }
    ]
  }], [{
    title: 'Energy', fields: [
      SCOPE(),
      CALC('qfed', 'Quantity fed', 'farm.gain', { unit: 'kg', tip: 'Net biomass gain: harvest quantity minus towing yield.' }),
      NUM('fcr', 'FCR', 'fcr.{ft}', { step: 0.1, unit: 'KG', tip: FCR_TIP }),
      CALC('fcons', 'Feed consumed by net biomass', 'farm.feedMT', { unit: 'MT' }),
      SEL('water', 'Water body type', ['Marine', 'Freshwater', 'Brackish'], { def: 'Marine', req: 1 }),
      CALC('elec', 'Electricity emission', 'farm.elec', { unit: 'kg CO₂e', tip: '0.50 kWh/kg × 0.51 kg CO₂e/kWh × net biomass gain. Monitoring, lighting and handling equipment.' }),
      SEL('fuel', 'Fuel Type', FUELS, { def: 'Marine Diesel Oil' }),
      NUM('fuelT', 'Fuel consumption for transport', 'farming.{ft}.fuelTPerMT', { unit: 't per MT feed', tip: 'Feed MT × tonnes of fuel per MT × 3,206 kg CO₂e per tonne of fuel.' }),
      CALC('misc', 'Misc fuel usage emission', 'farm.misc', { unit: 'kg CO₂e', tip: '0.10 L/kg × 2.64 kg CO₂e/L × net biomass gain. Generator and mooring inspection.' })
    ]
  }]],
  more: () => EVLOC('farm')
});

STAGES.push({
  id: 'harvest', tab: 'Harvesting', title: 'Harvest',
  desc: 'Captures emissions from final collection operations.',
  cols: () => [[{
    title: 'General', fields: [
      T('org', 'Organization', { def: 'Farm' }),
      T('gln', 'Location GLN', { def: "Farm's GLN" }), T('own', 'Product Ownership', { def: 'Farm' }),
      SEL('fmethod', 'Farming method', FARM_METHODS, { key: 'farm.fmethod', ph: 'Select an option' }),
      T('species', 'Species', { def: SPECIES }), T('form', 'Product form', { def: 'Whole fish live' }),
      T('sku', 'Item/SKU/UPC/GTIN', { def: 'N/A' }), T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }),
      T('coc', 'Chain of Custody Certification', { def: '--' }),
      T('hcert', 'Harvest Certification', { key: 'farm.hcert', def: '', ph: 'Enter value' })
    ]
  }], [{
    title: 'Energy', fields: [
      SCOPE(),
      SEL('fuel', 'Fuel Type', FUELS, { def: 'Marine Diesel Oil' }),
      NUM('fuelLMT', 'Fuel consumption', 'harvest.fuelLPerMT', { unit: 'L/MT', tip: 'Litres per MT harvested × MT × 3.20 kg CO₂e per litre.' }),
      CALC('misc', 'Misc fuel usage emission', 'harv.misc', { unit: 'kg CO₂e', tip: '0.05 L/kg × 2.64 kg CO₂e/L × harvest quantity. Cage lifting and platform machinery.' }),
      CALC('refrig', 'Refrigeration emission', 'harv.refrig', { unit: 'kg CO₂e', tip: '0.10 kg CO₂e per kg harvested, for chilling at harvest.' }),
      CALC('elec', 'Electricity emission', 'harv.elec', { unit: 'kg CO₂e', tip: '0.03 kWh/kg × 0.51 kg CO₂e/kWh × harvest quantity.' }),
      { t: 'mnum', id: 'distKm', label: 'Distance', unit: 'km', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
    ]
  }], [{
    title: 'Collection', fields: [
      { t: 'range', id: 'dates', label: 'Harvesting date(s)' },
      SEL('hmethod', 'Harvest method', HARVEST_METHODS, { ph: 'Select an option' }),
      NUM('growth', 'Growth Multiplier', 'harvest.growth', { step: 0.1, tip: 'Average growth of juvenile fish on harvesting in the average maturity period: 3× for Bluefin after 6 months, 25× for Salmon after 18 months, 20× for Prawns after 4 months. The ~3× Bluefin figure is a practical ranching assumption based on reported stocking and harvest weights in Mediterranean and Australian tuna fattening: about 8–20 kg juveniles stocked and 30–50 kg harvested (for example 10 kg → 30 kg). Sources: ScienceDirect (Bluefin tuna overview) and PBS Empty Oceans (Bluefin tuna aquaculture).' }),
      { t: 'qty', id: 'qty', label: 'Total Harvest quantity', p: 'harvest.qty', tip: 'The unit of measure is set in the dropdown next to the value. Towing to cage takes its Yield from this: Yield = Total Harvest quantity ÷ Growth Multiplier.' },
      { t: 'mnum', id: 'mortr', label: 'Mortality rate', unit: '%', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'mnum', id: 'avgw', label: 'Average fish weight', unit: 'kg', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
    ]
  }]],
  more: () => EVLOC('farm')
});
/* Stage definitions 6-10 + computed outputs */
const DIST_UNITS = [['km', 'Kilometres'], ['mi', 'Miles']];

STAGES.push({
  id: 'landing', tab: 'Landing', title: 'Landing',
  desc: 'This category refers to emissions from truck transportation, including fuel burned during the delivery of goods from the farm to the facility.',
  cols: () => [[{
    title: 'Section I', fields: [
      T('org', 'Organization', { def: '--' }), T('gln', 'Location GLN', { def: '--' }), T('own', 'Product Ownership', { def: '--' }),
      T('species', 'Species', { def: SPECIES }), T('form', 'Product form', { def: 'Frozen' }), T('sku', 'Item/SKU/UPC/GTIN', { def: '--' }),
      T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }),
      { t: 'range', id: 'ev', label: 'Event Date(s)' }
    ]
  }], [{
    title: 'Section II', fields: [
      T('coc', 'Chain of Custody Certification', { def: '--' }),
      { t: 'qty', id: 'w', label: 'Weight or quantity', p: 'landing.weight', link: 'landing', linkLabel: 'Harvesting', req: 1, tip: 'Total Harvest quantity from Harvesting. Type a value to overwrite it, or reset to link it again.' },
      NUM('dist', 'Distance to facility', 'landing.distKm', { unit: 'km', req: 1, tip: 'Distance in kilometres from the farm to the receiving facility. Emissions = Weight or quantity × Distance × Emission factor.' }),
      T('mode', 'Transport Mode', { def: 'Truck' })
    ]
  }], [{
    title: 'Section III', fields: [
      SCOPE(),
      { t: 'mnum', id: 'elec', label: 'Electricity consumption', unit: 'kWh', ph: 'Enter value', tip: INFO_ONLY },
      SEL('fuel', 'Fuel type', ['Diesel', 'Marine Diesel Oil'], { def: 'Diesel' }),
      { t: 'mnum', id: 'fuelL', label: 'Fuel consumption', unit: 'Litre', ph: 'Enter value', tip: INFO_ONLY },
      CALC('ef', 'Emission factor', 'land.ef', { unit: 'kg CO₂e / kg·km', tip: 'Truck transport factor from Source Data (Landing). Emissions = Weight or quantity × Distance × Emission factor. Source: Climatiq refrigerated truck dataset.' })
    ]
  }]],
  more: () => EVLOC('shipin')
});

STAGES.push({
  id: 'agg', tab: 'Aggregation / Disaggregation', title: 'Aggregation and Disaggregation',
  desc: 'Emissions primarily come from electricity or fuel used to power refrigeration systems, along with leakage of refrigerants, which can have high global warming potential.',
  cols: () => [[{
    title: 'Section I', fields: [
      T('org', 'Organization', { def: 'Storage Facility' }), T('gln', 'Location GLN', { def: '--' }), T('own', 'Product Ownership', { def: '--' }),
      T('species', 'Species', { def: SPECIES }), T('form', 'Product form', { def: 'Frozen' }), T('sku', 'Item/SKU/UPC/GTIN', { def: '--' }),
      T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }), T('coc', 'Chain of Custody Certification', { def: '--' }),
      T('license', 'License', { def: '', ph: 'Enter value' }),
      { t: 'range', id: 'ev', label: 'Event Date(s)' }
    ]
  }], [{
    title: 'Section II', fields: [
      { t: 'qty', id: 'w', label: 'Weight or quantity', p: 'agg.weight', link: 'agg', linkLabel: 'Landing', tip: 'Total aggregate weight of all batches grouped in this event.' },
      CALC('water', 'Water usage emission', 'agg.water', { unit: 'kg CO₂e', tip: 'Weight × 1.00 L/kg × 0.541. Benchmark of 1 L per kg of fish from FAO Fisheries Technical Paper 291.' }),
      SEL('refrigerant', 'Refrigerant type', Object.keys(Calc.GWP), { p: 'agg.refrigerant', tip: 'Sets the global warming potential, for example R-404A = 3,922.' }),
      CALC('refrig', 'Refrigerant leakage emission', 'agg.refrig', { unit: 'kg CO₂e', tip: 'Weight × 0.00007 kg leakage per kg of fish × GWP of the refrigerant.' }),
      CALC('elec', 'Electricity emission', 'agg.elec', { unit: 'kg CO₂e', tip: 'Weight × 0.12 kWh/kg × 0.4999 kg CO₂e/kWh (Thailand grid mix, TGO).' })
    ]
  }], [{
    title: 'Section III', fields: [
      SCOPE(),
      SEL('fuel', 'Fuel type', ['None', 'Diesel', 'Marine Diesel Oil'], { def: 'None' }),
      NUM('fuelL', 'Fuel consumption', 'agg.fuelL', { unit: 'Litre', tip: 'Handling equipment fuel, at 0.85 × 3.206 kg CO₂e per litre.' }),
      T('mode', 'Transport Mode', { def: '--' }),
      NUM('dist', 'Distance travelled', 'agg.distKm', { unit: 'km' }),
      { t: 'mnum', id: 'coolKwh', label: 'Refrigeration energy', unit: 'kWh', ph: 'Enter value', tip: 'Informational only. Refrigeration emission is calculated from the weight and refrigerant above.' },
      { t: 'mnum', id: 'elecKwh', label: 'Electricity consumption', unit: 'kWh', ph: 'Enter value', tip: 'Informational only. Electricity emission above is calculated from the weight.' },
      { t: 'mnum', id: 'waterL', label: 'Water usage', unit: 'L', ph: 'Enter value', tip: 'Informational only. Water emission above is calculated from the weight.' }
    ]
  }]],
  more: () => EVLOC('agg')
});

const PRODUCTS = [['sashimi', 'Tuna Sashimi'], ['canned', 'Canned Tuna'], ['pellet', 'Pellet Processing']];
STAGES.push({
  id: 'trans', tab: 'Transformation', title: 'Transformation',
  desc: 'A stage where raw material is converted to product.', events: 'trans',
  cols: () => [[{
    title: 'Processing', fields: [
      T('org', 'Organization', { def: 'AT Seafood Global Limited' }), T('gln', 'Location GLN', { def: '--' }),
      T('own', 'Product Ownership', { def: '--' }), T('species', 'Species', { def: SPECIES }),
      T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }), { t: 'range', id: 'ev', label: 'Event Date(s)' }
    ]
  }], [{
    title: 'Quantity', fields: [
      SEL('product', 'Product type', PRODUCTS, { p: 'trans.{ev:trans}.product', tip: 'Selects the factor set from Source Data. Total CO₂e = Fuel + Electricity + Refrigeration + Water, each CF × Yield. Canned Tuna uses placeholder factors until its data is provided.' }),
      { t: 'qty', id: 'w', label: 'Weight or Quantity', p: 'trans.{ev:trans}.weight', link: 'trans', linkLabel: 'Aggregation' },
      NUM('yield', 'Yield', 'trans.{ev:trans}.yieldPct', { unit: '%', tip: 'Yield = Weight or quantity (from Aggregation) × 40/100. Passed on to Storage.' }),
      CALC('yieldKg', 'Yield weight', 'trans.yieldKg', { unit: 'kg', tip: 'Weight or quantity × Yield % ÷ 100.' })
    ]
  }], [{
    title: 'Emissions', fields: [
      SCOPE('Mixed'),
      CALC('fuel', 'Fuel consumption', 'trans.fuel', { unit: 'kg CO₂e', tip: 'CF of Fuel (Source Data, Transformation) × Yield.' }),
      CALC('elec', 'Electricity consumption', 'trans.elec', { unit: 'kg CO₂e', tip: 'CF of Electricity (Source Data, Transformation) × Yield.' }),
      CALC('cool', 'Refrigeration energy', 'trans.cool', { unit: 'kg CO₂e', tip: 'CF of Refrigeration (Source Data, Transformation) × Yield.' }),
      CALC('water', 'Water usage', 'trans.water', { unit: 'kg CO₂e', tip: 'CF of Water (Source Data, Transformation) × Yield.' })
    ]
  }]],
  more: () => [
    { title: 'Product and certification', fields: [
      SEL('pstage', 'Processing stages', PROC_STAGES, { ph: 'Select an option' }),
      T('form', 'Product form', { def: '', ph: 'Enter value' }),
      { t: 'date', id: 'pdate', label: 'Production date' },
      T('origin', 'Product origin', { def: '', ph: 'Enter value' }),
      T('license', 'License', { def: '', ph: 'Enter value' }),
      T('hcert', 'Harvest Certification', { def: '', ph: 'Enter value' }),
      T('sku', 'Item/SKU/UPC/GTIN', { def: '', ph: 'Enter value' }),
      T('coc', 'Chain of Custody Certification', { def: '', ph: 'Enter value' })
    ] },
    { title: 'Inputs and equipment', fields: [
      T('rawmat', 'Purchased Raw Materials and services', { def: '', ph: 'Enter value' }),
      T('equip', 'Equipment & machinery', { def: '', ph: 'Enter value' }),
      T('ingr', 'Ingredients', { def: '', ph: 'Enter value' }),
      T('leased', 'Leased assets', { def: '', ph: 'Enter value' })
    ] },
    { title: 'Energy, fuel and water', fields: [
      SEL('fuelT', 'Fuel Type', FUELS, { ph: 'Select an option' }),
      SEL('cfuel', 'Combustion Fuel Type', FUELS, { ph: 'Select an option' }),
      { t: 'mnum', id: 'cfuelV', label: 'Fuel Combustion', unit: 'Litre', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'mnum', id: 'upe', label: 'Upstream Energy', unit: 'kWh', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'mnum', id: 'fug', label: 'Fugitive emissions', unit: 'kg CO₂e', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'mnum', id: 'wwater', label: 'Waste water', unit: 'L', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
    ] },
    ...EVLOC('processor')
  ]
});

STAGES.push({
  id: 'storage', tab: 'Storage', title: 'Storage',
  desc: 'Cold storage of the finished product before it ships. Emissions come from the electricity used to hold the temperature.', events: 'storage',
  cols: () => [[{
    title: 'Facility', fields: [
      T('org', 'Organization', { def: 'Cold Storage Facility' }), T('gln', 'Location GLN', { def: '--' }),
      T('species', 'Species', { def: SPECIES }), T('form', 'Product form', { def: 'Frozen' }),
      T('kde', 'Linking KDE (batch, lot, or serial number)', { def: '--' }), { t: 'range', id: 'ev', label: 'Event Date(s)' }
    ]
  }], [{
    title: 'Quantity', fields: [
      SCOPE(),
      { t: 'qty', id: 'w', label: 'Weight or Quantity', p: 'storage.{ev:storage}.weight', link: 'storage', linkLabel: 'Transformation yield' },
      CALC('elec', 'Electricity consumption', 'stor.elec', { unit: 'kg CO₂e', tip: 'CF of storage 1 kg (Source Data, Storage) × Yield (from Transformation).' })
    ]
  }]],
  more: () => [
    { title: 'Product and certification', fields: [
      T('own', 'Product Ownership', { def: '', ph: 'Enter value' }),
      T('sku', 'Item/SKU/UPC/GTIN', { def: '', ph: 'Enter value' }),
      { t: 'date', id: 'pdate', label: 'Production date' },
      T('origin', 'Product origin', { def: '', ph: 'Enter value' }),
      T('license', 'License', { def: '', ph: 'Enter value' }),
      T('hcert', 'Harvest Certification', { def: '', ph: 'Enter value' }),
      T('coc', 'Chain of Custody Certification', { def: '', ph: 'Enter value' })
    ] },
    { title: 'Storage details', fields: [
      SEL('stype', 'Storage type', STORAGE_TYPES, { ph: 'Select an option' }),
      { t: 'range', id: 'sdates', label: 'Storage Start/End Date' },
      { t: 'mnum', id: 'sdur', label: 'Storage duration', unit: 'days', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      { t: 'mnum', id: 'coolKwh', label: 'Refrigeration Energy', unit: 'kWh', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
    ] },
    ...EVLOC('processor')
  ]
});

STAGES.push({
  id: 'dispatch', tab: 'Product dispatch', title: 'Logistics',
  desc: 'Emissions generated during the shipping stage, when products are exported or transported to their final destination, by sea or by air.',
  modeKey: 'dispatch', modes: [['sea', 'Sea'], ['air', 'Air']],
  cols: () => {
    const sea = S.dispatch.mode === 'sea';
    return [[{
      title: 'Shipment', fields: [
        SCOPE(),
        T('tx', 'Transaction No. (s)', { def: 'STC-EU-123' }),
        T(sea ? 'vessel' : 'carrier', sea ? 'Vessel Name' : 'Air Carrier Name', { def: sea ? 'CMA CGM CYRANO' : 'AIR CARGO' }),
        ...(sea ? [T('imo', 'Unique Vessel ID (IMO)', { def: '1021087' })] : []),
        T('species', 'Species', { def: SPECIES }), T('form', 'Product form', { def: 'Frozen' }),
        { t: 'date', id: 'ev', label: 'Event date', def: '2026-10-12' }
      ]
    }], [{
      title: 'Freight', fields: [
        { t: 'qty', id: 'w', label: 'Yield Weight or Quantity', p: 'dispatch.weight', link: 'dispatch', linkLabel: 'Storage', req: 1 },
        ...(sea ? [
          CALC('wreef', 'Weight or Quantity', 'disp.wreef', { unit: 'mt', tip: 'No. of TEU of Container × 90% × Twenty ft FCL GW. TEU and GW values are in Source Data, Product Dispatch.' }),
          CALC('wdry', 'Weight or Quantity (Ref)', 'disp.wdry', { unit: 'mt', tip: 'No. of TEU of Container × 10% × Forty ft FCL GW. TEU and GW values are in Source Data, Product Dispatch.' }),
          NUM('dist', 'Distance travelled', 'dispatch.distKm', { unit: 'km' })
        ] : [
          NUM('gw', 'Weight or Quantity', 'dispatch.aircraftMT', { unit: 'mt' }),
          NUM('airkm', 'Distance travelled', 'dispatch.airKm', { unit: 'km' })
        ])
      ]
    }], [{
      title: 'Result', fields: [
        CALC('em', sea ? 'Emissions of vessel' : 'Emissions of aircraft', sea ? 'disp.sea' : 'disp.air', {
          unit: 'kg CO₂e', tip: sea ? 'Weight or Quantity × Distance travelled × Reefer container factor + Weight or Quantity (Ref) × Distance travelled × Refrigerated Container factor (Source Data, Product Dispatch).' : 'Weight or Quantity × Distance travelled × Aircraft factor (Source Data, Product Dispatch).'
        })
      ]
    }]];
  },
  more: () => [
    { title: 'Party and traceability', fields: [
      T('org', 'Organization', { def: '', ph: 'Enter value' }),
      T('own', 'Product Ownership', { def: '', ph: 'Enter value' }),
      T('sku', 'Item / SKU / UPC / GTIN', { def: '', ph: 'Enter value' }),
      T('kde', 'Linking KDE', { def: '', ph: 'Enter value' })
    ] },
    { title: 'Weights and packaging', fields: [
      { t: 'mnum', id: 'drain', label: 'Drain weight', unit: 'g', ph: 'Enter value', tip: 'Informational only. It does not change the result.' },
      T('inner', 'Inner unit', { def: '', ph: 'Enter value' })
    ] },
    { title: 'Fuel and storage', fields: [
      SEL('fuelT', 'Fuel Type', FUELS, { ph: 'Select an option' }),
      { t: 'mnum', id: 'fuelL', label: 'Fuel Consumption', unit: 'Litre', ph: 'Enter value', tip: 'Informational only. Emissions use the distance and gross weight above.' },
      { t: 'mnum', id: 'sdur', label: 'Storage duration', unit: 'days', ph: 'Enter value', tip: 'Informational only. It does not change the result.' }
    ] },
    ...EVLOC('shipout')
  ]
});

/* computed outputs */
out('tow.yield', () => fmt(R.yieldKg / 1000, 2));
out('farm.gain', () => fmt(R.gainKg));
out('farm.feedMT', () => fmt(R.feedMT[S.farmType]));
out('farm.elec', () => fmt(R.stages.farming.elec));
out('farm.misc', () => fmt(R.stages.farming.misc));
out('feed.typeName', () => (S.feedType === 'bait' ? 'Bait Fish' : 'Pellet'));
out('feed.mt', () => fmt(R.feedMT[S.feedType], 4));
out('feed.prod', () => fmt(R.stages.feed.refrig));
out('feed.elec', () => fmt(R.stages.feed.elec));
out('harv.qty', () => fmt(R.harvestKg));
out('harv.misc', () => fmt(R.stages.harvest.misc));
out('harv.refrig', () => fmt(R.stages.harvest.refrig));
out('harv.elec', () => fmt(R.stages.harvest.elec));
out('land.ef', () => String(SD.landing.ef));
out('agg.water', () => fmt(R.stages.agg.water));
out('agg.refrig', () => fmt(R.stages.agg.refrig));
out('agg.elec', () => fmt(R.stages.agg.elec));
const curTrans = () => R.stages.trans.events[UI.ev.trans] || { yieldKg: 0, elec: 0, cool: 0, water: 0, fuel: 0 };
out('trans.yieldKg', () => fmt(curTrans().yieldKg));
['elec', 'cool', 'water', 'fuel'].forEach((k) => out('trans.' + k, () => fmt(curTrans()[k])));
out('stor.elec', () => fmt((R.stages.storage.events[UI.ev.storage] || { total: 0 }).total));
out('disp.sea', () => fmt(R.stages.dispatch.sea));
out('disp.wreef', () => fmt(R.stages.dispatch.wReef));
out('disp.wdry', () => fmt(R.stages.dispatch.wDry));
out('disp.air', () => fmt(R.stages.dispatch.air));
/* Supply chain of GDST Critical Tracking Events (CTEs).
   Demo chain for now. Later this config is produced by the chain-builder step before the calculator opens:
   the user picks the CTEs, their order (repeats allowed) and the sub-CTEs (stages) under each one.
   A CTE with skipped:true is left out of the totals. `stages` lists stage ids from STAGES. */
const CHAIN = [
  { id: 'hatchery', name: 'Hatchery', stages: ['juvenile', 'towing'] },
  { id: 'feedmill', name: 'Feed mill', stages: ['feed'], optional: true },
  { id: 'farm', name: 'Farm', stages: ['farming', 'harvest'] },
  { id: 'ship-in', name: 'Ship/Receive', stages: ['landing'] },
  { id: 'agg', name: 'Aggregation / Disaggregation', stages: ['agg'], optional: true },
  { id: 'processor', name: 'Processor', stages: ['trans', 'storage'] },
  { id: 'ship-out', name: 'Ship/Receive', stages: ['dispatch'] }
];
const cteIndex = (stageId = UI.stage) => Math.max(0, CHAIN.findIndex((c) => c.stages.includes(stageId)));

function renderChain() {
  const host = $('#cnodes'); if (!host) return;
  const cur = cteIndex(), inStage = UI.view === 'stage';
  host.innerHTML = CHAIN.map((c, i) => {
    const on = inStage && i === cur;
    const state = on ? 'on' : (i < cur ? 'past' : '');
    const lines = c.stages.map((id) => stageOf(id).tab).filter((t) => t !== c.name);
    return `<button type="button" class="cn ${state}${c.optional ? ' opt' : ''}${c.skipped ? ' skip' : ''}" data-go="${c.stages[0]}"${on ? ' aria-current="step"' : ''}>
      <span class="cr"><i class="cl${i === 0 ? ' none' : (i <= cur ? ' done' : '')}"></i><b class="cd">${i + 1}</b><i class="cl${i === CHAIN.length - 1 ? ' none' : (i < cur ? ' done' : '')}"></i></span>
      <span class="cname">${esc(c.name)}</span><span class="csub">${lines.map(esc).join('<br>')}</span></button>`;
  }).join('');
  const lab = $('#cteLabel'); if (lab) lab.textContent = 'Stages in ' + CHAIN[cur].name;
  const act = $('.cn.on', host);
  if (act && host.scrollWidth > host.clientWidth) host.scrollTo({ left: Math.max(0, act.offsetLeft - (host.clientWidth - act.offsetWidth) / 2), behavior: prefersReduced() ? 'auto' : 'smooth' });
}
/* Rendering: rail, stage card, bottom bar, badge, report, init */
const BASIS = {
  juvenile: 'juvenile weight', towing: 'juveniles towed', feed: 'feed', farming: 'net biomass gain', harvest: 'harvested fish',
  landing: 'landed fish', agg: 'aggregated fish', trans: 'raw weight', storage: 'stored fish', dispatch: 'shipped fish'
};
const PAL = ['--p0', '--p1', '--p2', '--p3', '--p4', '--p5', '--p6', '--p7', '--p8', '--p9'];
const stageOf = (id) => STAGES.find((s) => s.id === id);

const prefersReduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Slide a glass highlight under the active button. `from` lets a re-rendered control animate from where it used to be. */
function slideThumb(thumb, active, from) {
  if (!thumb) return;
  if (!active) { thumb.style.opacity = '0'; return; }
  const x = active.offsetLeft, w = active.offsetWidth;
  const jump = (px, pw) => { thumb.style.transition = 'none'; thumb.style.setProperty('--x', px + 'px'); thumb.style.width = pw + 'px'; void thumb.offsetWidth; thumb.style.transition = ''; };
  if (!thumb.dataset.ready || prefersReduced()) { jump(x, w); }
  else {
    if (from) jump(from.x, from.w);
    const prevX = parseFloat(thumb.style.getPropertyValue('--x')) || 0;
    thumb.style.setProperty('--x', x + 'px'); thumb.style.width = w + 'px';
    if (Math.abs(prevX - x) > 2) {
      thumb.style.setProperty('--sx', '1.07'); thumb.style.setProperty('--sy', '.9');
      clearTimeout(thumb._sq); thumb._sq = setTimeout(() => { thumb.style.setProperty('--sx', '1'); thumb.style.setProperty('--sy', '1'); }, 170);
    }
  }
  thumb.dataset.ready = '1'; thumb.style.opacity = '1';
}
function captureThumbs() {
  const m = {};
  $$('.seg[data-key]').forEach((s) => { const on = $('button.on', s); if (on) m[s.dataset.key] = { x: on.offsetLeft, w: on.offsetWidth }; });
  return m;
}
function placeSegs(root, prev = {}) {
  $$('.seg[data-key]', root).forEach((s) => slideThumb($('.thumb', s), $('button.on', s), prev[s.dataset.key]));
}

function renderRail() {
  renderChain();
  const rail = $('#rail'), cte = CHAIN[cteIndex()];
  if (rail.dataset.built !== cte.id) {
    rail.innerHTML = '<i class="gl-ind" aria-hidden="true"></i>' + cte.stages.map((id) => { const s = stageOf(id); return `<button type="button" class="tab" role="tab" data-go="${s.id}"><span class="tl">${esc(s.tab)}</span><span class="share"><i data-share="${s.id}"></i></span></button>`; }).join('');
    rail.dataset.built = cte.id;
  }
  $$('.tab', rail).forEach((b) => b.setAttribute('aria-selected', String(UI.view === 'stage' && UI.stage === b.dataset.go)));
  const act = $('.tab[aria-selected="true"]', rail);
  slideThumb($('.gl-ind', rail), act);
  if (act) {
    const wrap = rail.parentElement, left = act.offsetLeft - (wrap.clientWidth - act.offsetWidth) / 2;
    wrap.scrollTo({ left: Math.max(0, left), behavior: prefersReduced() ? 'auto' : 'smooth' });
  }
  updateRail();
}
function refitRail() { const t = $('#rail .gl-ind'); if (t) { t.dataset.ready = ''; renderRail(); } }

/* ---- theme ---- */
const THEME_KEY = 'aq-theme';
const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
function syncThemeButton() {
  const b = $('#theme'); if (!b) return;
  const dark = currentTheme() === 'dark';
  b.setAttribute('aria-checked', String(dark)); b.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
}
function initTheme() {
  let t = null; try { t = localStorage.getItem(THEME_KEY); } catch (e) { /* storage unavailable */ }
  const root = document.documentElement;
  root.dataset.theme = (t === 'dark' || t === 'light') ? t : (root.dataset.theme === 'dark' ? 'dark' : 'light');
  syncThemeButton();
}
function setTheme(next) {
  const root = document.documentElement;
  try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* storage unavailable */ }
  if (!prefersReduced()) { root.classList.add('theming'); setTimeout(() => root.classList.remove('theming'), 560); }
  root.dataset.theme = next; syncThemeButton();
}
function updateRail() {
  const sum = R.sum || 1;
  $$('[data-share]').forEach((el) => { el.style.width = Math.max(2, R.stages[el.dataset.share].total / sum * 100).toFixed(1) + '%'; });
}
function updateBadge() { const el = $('#badge'); if (el) el.textContent = fmt(R.headline); }

function segHTML(items, cur, attr, sel) {
  // With a selection (Bait/Pellet, Sea/Air): selected pills are normal, unselected ones are grey (not counted in the total).
  const tip = (v) => (sel ? (sel[v] ? (v === cur ? 'Counted in the total. Click again to unselect.' : 'Counted in the total. Click to view its fields.') : 'Not counted. Click to select.') : '');
  return `<div class="seg ${sel ? 'multi' : ''}" role="group" data-key="${attr}"><i class="thumb" aria-hidden="true"></i>${items.map(([v, l, off]) => `<button type="button" class="${v === cur ? 'on' : ''} ${sel && !sel[v] ? 'out' : ''}" aria-pressed="${sel ? !!sel[v] : v === cur}" data-mode="${attr}:${v}" ${off ? 'disabled title="Not available"' : sel ? `data-tip="${tip(v)}"` : ''}>${esc(l)}</button>`).join('')}</div>`;
}

function renderStage() {
  UI.view = 'stage';
  const prevThumbs = captureThumbs();
  const st = stageOf(UI.stage), host = $('#stage');
  const cur = viewOf(st.modeKey);
  let sub = '';
  if (st.modes) sub = segHTML(st.modes, cur, st.modeKey, S.sel[MODE_SEL[st.modeKey]]);
  if (st.events) {
    const label = st.id === 'trans' ? 'Processing Event' : 'Storage Event';
    sub = `<div class="evtabs">${S[st.events].map((_, i) => `<button type="button" class="${i === UI.ev[st.id] ? 'on' : ''}" data-ev="${st.id}:${i}">${label} ${roman(i)}</button>`).join('')}<button type="button" class="evadd" data-addev="${st.id}" aria-label="Add event">${ic('plus')}</button>${S[st.events].length > 1 ? `<button type="button" class="evdel" data-delev="${st.id}">Remove this event</button>` : ''}</div>`;
  }
  const cols = st.cols();
  host.innerHTML = `
    <div class="stage-head"><div><h2>${esc(st.title)}</h2><p class="desc">${esc(st.desc)}</p></div>${sub}</div>
    <div class="barwrap">
<section class="bar" aria-label="Stage result">
      <div class="bk"><span class="bl">Total emission</span><div class="bv"><b data-bar="total">0</b><i>kg CO₂e</i></div><span class="bsplit" data-bar="split-total" hidden></span></div>
      <div class="bmid"><div class="stack" data-bar="stack" role="img" aria-label="Breakdown of this stage"></div><div class="legend" data-bar="legend"></div></div>
      <div class="bk r"><span class="bl">Emission per 1KG <em data-bar="basis"></em></span><div class="bv"><b data-bar="perkg">0</b><i>kg CO₂e</i></div><span class="bsplit" data-bar="split-perkg" hidden></span></div>
    </section>
    </div>
    <div class="cols c${cols.length}">${cols.map((c) => `<div class="col">${c.map((sec) => sectionHTML(st.id, sec)).join('')}</div>`).join('')}</div>
    ${moreHTML(st)}
`;
  placeSegs(host, prevThumbs); renderRail(); updateBars(); updateMore();
}

function updateBars() {
  if (UI.view !== 'stage') return;
  const st = R.stages[UI.stage]; if (!st) return;
  $('[data-bar="total"]').textContent = fmt(st.total);
  $('[data-bar="perkg"]').textContent = fmt(st.perKg, st.perKg > 0 && st.perKg < 0.1 ? 4 : 2);
  $('[data-bar="basis"]').textContent = 'per kg of ' + BASIS[UI.stage];
  // More than one option selected (Bait + Pellet, Sea + Air): show each option's share of the added figures.
  const pk = (v) => fmt(v, v > 0 && v < 0.1 ? 4 : 2);
  const split = (id, f) => { const el = $(`[data-bar="${id}"]`); if (!el) return; el.hidden = !st.multi; el.textContent = st.multi ? st.use.map((k) => `${st.names[k]} ${f(st.byKey[k])}`).join(' + ') : ''; };
  split('split-total', (x) => fmt(x.total)); split('split-perkg', (x) => pk(x.perKg));
  const parts = st.parts.filter((p) => p.value > 0), sum = parts.reduce((a, p) => a + p.value, 0) || 1;
  $('[data-bar="stack"]').innerHTML = parts.map((p, i) => `<i style="width:${(p.value / sum * 100).toFixed(2)}%;background:var(${PAL[i]})" title="${esc(p.label)}"></i>`).join('');
  $('[data-bar="legend"]').innerHTML = parts.map((p, i) => `<span><u style="background:var(${PAL[i]})"></u>${esc(p.label)} <b>${(p.value / sum * 100).toFixed(0)}%</b></span>`).join('');
}

function renderReport() {
  UI.view = 'report';
  const host = $('#stage'), sum = R.headline || 1;
  const pk = (v) => fmt(v, v > 0 && v < 0.1 ? 4 : 3);
  const rows = R.order.map((k, i) => ({ k, i, s: R.stages[k], name: stageOf(k).tab }));
  host.innerHTML = `
    <div class="rep">
      <div class="rep-top">
        <div><span class="eyebrow">Sum of Emission per 1 kg of all CTEs</span><h2>Carbon footprint</h2>
          <div class="rep-big"><b>${fmt(R.headline)}</b><i>kg CO₂e per kg</i></div>
          <p class="desc">Addition of Emission per 1 kg of every stage across all CTEs. Stage totals add up to ${fmt(R.sum / 1000, 1)} t CO₂e.</p></div>
        <dl class="chain"><div><dt>Towing yield</dt><dd>${fmt(R.yieldKg)} kg</dd></div><div><dt>Harvest quantity</dt><dd>${fmt(R.harvestKg)} kg</dd></div>
          <div><dt>Net biomass gain</dt><dd>${fmt(R.gainKg)} kg</dd></div><div><dt>Feed (${FEED_MODES.filter(([k]) => S.sel.feed[k]).map(([, l]) => l.toLowerCase()).join(' + ')})</dt><dd>${FEED_MODES.filter(([k]) => S.sel.feed[k]).map(([k]) => fmt(R.feedMT[k])).join(' + ')} MT</dd></div></dl>
      </div>
      <div class="stack big" role="img" aria-label="Share of each stage">${rows.map((r) => `<i style="width:${(r.s.perKg / sum * 100).toFixed(2)}%;background:var(${PAL[r.i]})" title="${esc(r.name)}"></i>`).join('')}</div>
      <div class="tablewrap"><table class="tbl"><thead><tr><th>Stage</th><th class="n">Total kg CO₂e</th><th class="n">Emission per 1 kg</th><th>Share</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><button type="button" class="lnk" data-go="${r.k}"><u style="background:var(${PAL[r.i]})"></u>${esc(r.name)}</button></td><td class="n">${fmt(r.s.total)}</td><td class="n">${pk(r.s.perKg)}</td><td><span class="mini"><i style="width:${(r.s.perKg / sum * 100).toFixed(1)}%;background:var(${PAL[r.i]})"></i></span><em>${(r.s.perKg / sum * 100).toFixed(1)}%</em></td></tr>`).join('')}
      </tbody><tfoot><tr><td>All stages</td><td class="n">${fmt(R.sum)}</td><td class="n">${pk(R.headline)}</td><td></td></tr></tfoot></table></div>
    </div>`;
  renderRail();
}

function go(id) { UI.stage = id; renderStage(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

function init() {
  $('#app').innerHTML = `
    <header class="top">
      <button type="button" class="round" id="back" aria-label="Back">${ic('back')}</button>
      <div class="brand" id="brand"><img src="sc-blue-logo.png" alt="" width="40" height="34"><svg class="bm" viewBox="0 0 32 32" aria-hidden="true"><path d="M4 11V6a2 2 0 0 1 2-2h5M21 4h5a2 2 0 0 1 2 2v5M28 21v5a2 2 0 0 1-2 2h-5M11 28H6a2 2 0 0 1-2-2v-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M9 17c3-4 6-4 9 0-3 4-6 4-9 0Zm9 0 4-3v6z" fill="currentColor"/></svg><span class="bt"><b>SMARTUNA</b><i>CONCEPT</i></span></div>
      <div class="badge" aria-live="polite">
        <span class="bi">${ic('leaf')}</span>
        <div class="bg"><span class="bl">Total carbon footprint</span><div class="bv"><b id="badge">0</b><i>kgCO₂e</i></div></div>
        <span class="bdiv"></span>
        <div class="bg"><span class="bl">Basis</span><span class="bb">Sum of Emission per 1KG of all CTEs</span></div>
      </div>
      <div class="acts">
        <button type="button" class="themetoggle" id="theme" role="switch" aria-checked="false" aria-label="Dark mode"><span class="tt-sky"><i class="tt-stars"></i><i class="tt-cloud"></i></span><span class="tt-thumb"><svg class="tt-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="tt-moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></svg></span></button>
        <button type="button" class="btn ghost" id="notes">${ic('note')}<span>Notes</span></button>
        <button type="button" class="btn ghost" id="sd">${ic('db')}<span>Source Data</span></button>
        <button type="button" class="btn solid" id="save">${ic('save')}<span>Review &amp; Save</span></button>
        <button type="button" class="btn solid alt" id="rep"><span>Report</span>${ic('chart')}</button>
      </div>
    </header>
    <section class="ctepanel" aria-label="Supply chain">
      <div class="chain-top"><span class="ceyebrow">Supply chain path</span><span class="cnote">GDST critical tracking events</span><span class="cleg"><i></i>optional in some chains</span></div>
      <div class="cnodes" id="cnodes"></div>
      <div class="chain-stages"><span class="ccur" id="cteLabel"></span><nav class="rail-wrap" aria-label="Stages"><div class="rail" id="rail" role="tablist"></div></nav></div>
    </section>
    <main class="card" id="stage"></main>
    <p class="foot">Aquaculture production · GDST-aligned stages · Figures are estimates built from the factors in Source Data.</p>`;
  { const lg = $('#brand img'); if (lg) lg.addEventListener('error', () => $('#brand').classList.add('nologo')); }
  initTheme();
  $('#theme').addEventListener('click', () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark'));
  window.addEventListener('resize', refitRail);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refitRail);
  bindEvents($('#stage'));
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
  });
  $('#rep').addEventListener('click', () => { UI.view === 'report' ? renderStage() : renderReport(); });
  $('#save').addEventListener('click', () => toast('Saving to the database is not connected in this build yet.'));
  $('#back').addEventListener('click', () => { window.location.href = 'carbon-calculator.html'; });
  $('#sd').addEventListener('click', openModal);
  $('#notes').addEventListener('click', openNotes);
  renderStage(); refresh();
}
/* Source Data modal: every emission factor, editable, with live derived values */
const getSD = (p) => (p[0] === '@' ? p.slice(1) : p).split('.').reduce((o, k) => o[k], p[0] === '@' ? S : SD);
const setSD = (p, v) => {
  const ks = (p[0] === '@' ? p.slice(1) : p).split('.'); const last = ks.pop();
  ks.reduce((o, k) => o[k], p[0] === '@' ? S : SD)[last] = v;
};
const I = (label, path, unit, o = {}) => ({ k: 'in', label, path, unit, ...o });
const C = (label, fn, unit, o = {}) => ({ k: 'calc', label, fn, unit, ...o });
const sdn = (p) => +getSD(p);
const gwp = () => Calc.GWP[S.agg.refrigerant] || 0;

function transCards(p) {
  const b = 'trans.' + p + '.';
  const q = (n) => sdn(b + n);
  const pel = p === 'pellet', fq = () => (pel ? sdn('@fcr.pellet') : 1), kgU = pel ? 'kWh/kg feed' : 'kWh/kg';
  return [
    ...(pel ? [{ head: 'Feed', wide: 1, rows: [I('Quantity of feed needed', '@fcr.pellet', 'kg per kg fish')] }] : []),
    { head: 'Electricity', rows: [I('Electricity usage', b + 'kwh', kgU), I('Emission factor of electricity', b + 'efElec', 'kg CO₂e/kWh'), C('CF of Electricity', () => fq() * q('kwh') * q('efElec'), 'kg CO₂e/kg')] },
    { head: 'Refrigeration', rows: [I('Refrigeration energy', b + 'coolKwh', kgU), I('Emission factor', b + 'efCool', 'kg CO₂e/kWh'), C('CF of Refrigeration', () => fq() * q('coolKwh') * q('efCool'), 'kg CO₂e/kg')] },
    { head: 'Water', rows: [I('Water usage', b + 'waterL', 'L/kg'), I('Emission factor of water', b + 'efWater', 'kg CO₂e/L'), C('CF of Water', () => q('waterL') * q('efWater'), 'kg CO₂e/kg')] },
    { head: 'Fuel', rows: [I('Fuel usage', b + 'fuelL', 'L/kg'), I('Diesel EF', b + 'efDiesel', 'kg CO₂e/L'), C('CF of Fuel', () => q('fuelL') * q('efDiesel'), 'kg CO₂e/kg')] },
    { head: 'Total', wide: 1, rows: [C('Total Transformation', () => fq() * (q('kwh') * q('efElec') + q('coolKwh') * q('efCool')) + q('waterL') * q('efWater') + q('fuelL') * q('efDiesel'), 'kg CO₂e per kg raw', { strong: 1 })] }
  ];
}

const SDV = {
  juvenile: () => ({ cards: [{ head: 'Fishing Factor', rows: [I('PS emission factor', 'juvenile.psEF', 'kg CO₂e'), I('PS fuel conversion', 'juvenile.psFuel', 'L per L'), C('Diesel factor used', () => sdn('juvenile.psEF') * sdn('juvenile.psFuel'), 'kg CO₂e/L', { strong: 1 })] }] }),
  towing: () => ({ cards: [{ head: 'Transfer to cage', rows: [I('Truck factor', 'towing.truckEF', 'kg CO₂e/kg·km')] }], note: 'Used by Aggregation transport. Towing to cage itself uses Fuel consumption on the stage (1000 by default).' }),
  feed: (sub) => {
    if (sub === 'pellet') {
      return {
        subs: [['bait', 'Bait fish'], ['pellet', 'Pellet']], cards: [{
          head: 'Feed Pellets · Raw material sourcing · Tuna', wide: 1,
          table: { cols: ['Components', '% Composition', 'Emission factor', 'CF (kg CO₂e/kg)'], rows: SD.feed.pellet.map((c, i) => [c.name, I('', `feed.pellet.${i}.pct`, '%'), I('', `feed.pellet.${i}.ef`, ''), C('', () => sdn(`feed.pellet.${i}.pct`) / 100 * sdn(`feed.pellet.${i}.ef`), '')]) },
          rows: [C('Total CF of Feed', () => SD.feed.pellet.reduce((a, c, i) => a + sdn(`feed.pellet.${i}.pct`) / 100 * sdn(`feed.pellet.${i}.ef`), 0), 'kg CO₂e/kg', { strong: 1 }),
            I('Feed conversion ratio', '@fcr.pellet', 'kg per kg fish'),
            C('CF of feed for 1 kg tuna', () => SD.feed.pellet.reduce((a, c, i) => a + sdn(`feed.pellet.${i}.pct`) / 100 * sdn(`feed.pellet.${i}.ef`), 0) * S.fcr.pellet, 'kg CO₂e', { strong: 1 })]
        }, { head: 'Transport', rows: [I('Transport emission factor', 'feed.transEF', 'kg CO₂e/kg·km')] }]
      };
    }
    return {
      subs: [['bait', 'Bait fish'], ['pellet', 'Pellet']], cards: [{
        head: 'Feed Input · Freezing of Bait fish', rows: [
          I('FCR', '@fcr.bait', 'kg per kg fish'), I('EF of diesel generator', 'feed.efGen', 'kg CO₂e/kWh'),
          I('Refrigeration energy', 'feed.refrigKwh', 'kWh/kg'),
          C('CF for Refrigeration', () => sdn('@fcr.bait') * sdn('feed.efGen') * sdn('feed.refrigKwh'), 'kg CO₂e per kg feed', { strong: 1 })]
      }, { head: 'Transport', rows: [I('Transport emission factor', 'feed.transEF', 'kg CO₂e/kg·km')] }]
    };
  },
  farming: () => ({
    cards: [
      { head: 'CF of Electricity', sub: 'Monitoring and surveillance systems, lighting, handling equipment', rows: [I('Electricity consumption', 'farming.kwhPerKg', 'kWh/kg'), I('Emission factor', 'farming.efElec', 'kg CO₂e/kWh'), C('CF of Electricity', () => sdn('farming.kwhPerKg') * sdn('farming.efElec'), 'kg CO₂e/kg')] },
      { head: 'CF of Fuel', sub: 'Generator and backup power, cage and mooring inspection', rows: [I('Fuel usage', 'farming.fuelLPerKg', 'L/kg'), I('Diesel emission factor', 'farming.efDiesel', 'kg CO₂e/L'), C('CF of Fuel consumption', () => sdn('farming.fuelLPerKg') * sdn('farming.efDiesel'), 'kg CO₂e/kg')] },
      { head: 'Feed transport', rows: [I('CO₂e per tonne of fuel', 'farming.co2PerTFuel', 'kg CO₂e/t')] },
      { head: 'Total', rows: [C('Total emission in farming', () => sdn('farming.kwhPerKg') * sdn('farming.efElec') + sdn('farming.fuelLPerKg') * sdn('farming.efDiesel'), 'kg CO₂e per kg gain', { strong: 1 })] }
    ]
  }),
  harvest: () => ({
    cards: [
      { head: 'Fuel', rows: [I('Diesel', 'harvest.dieselEF', 'kg CO₂e/L')] },
      { head: 'CF of Fuel consumption', sub: 'Lifting harvested tuna from cages, harvest platform machinery, generator power', rows: [I('Fuel consumption', 'harvest.fuelLPerKg', 'L/kg'), I('EF of fuel', 'harvest.efDiesel', 'kg CO₂e/L'), C('CF of Fuel', () => sdn('harvest.fuelLPerKg') * sdn('harvest.efDiesel'), 'kg CO₂e/kg')] },
      { head: 'CF of Electricity', sub: 'Harvest lighting, sensors, control panels, chillers', rows: [I('Electricity usage', 'harvest.kwhPerKg', 'kWh/kg'), I('Emission factor', 'harvest.efElec', 'kg CO₂e/kWh'), C('Total', () => sdn('harvest.kwhPerKg') * sdn('harvest.efElec'), 'kg CO₂e/kg')] },
      { head: 'CF of Refrigeration', sub: 'Refrigerated seawater systems, chilling systems and onboard cooling. Source not available, so this value is an estimate.', rows: [I('CF of refrigeration', 'harvest.refrigPerKg', 'kg CO₂e/kg fish')] },
      { head: 'Total', rows: [C('Total emission in Harvesting', () => sdn('harvest.fuelLPerKg') * sdn('harvest.efDiesel') + sdn('harvest.kwhPerKg') * sdn('harvest.efElec') + sdn('harvest.refrigPerKg'), 'kg CO₂e/kg', { strong: 1 })] }
    ]
  }),
  landing: () => ({ cards: [{ head: 'Truck transport', rows: [I('Emission factor', 'landing.ef', 'kg CO₂e/kg·km')] }] }),
  agg: () => ({
    cards: [
      { head: 'CF of Electricity', rows: [I('Electricity usage / kg', 'agg.kwhPerKg', 'kWh/kg'), I('EF of Electricity', 'agg.efElec', 'kg CO₂e/kWh'), C('TTL CO₂e for 1 kg', () => sdn('agg.kwhPerKg') * sdn('agg.efElec'), 'kg CO₂e')] },
      { head: 'CF of Water', rows: [I('Water usage for a kg', 'agg.lPerKg', 'L/kg'), I('EF of water', 'agg.efWater', 'kg CO₂e/L'), C('TTL CO₂e for 1 kg', () => sdn('agg.lPerKg') * sdn('agg.efWater'), 'kg CO₂e')] },
      { head: 'CF of Refrigerant', rows: [I('Avg refrigerant emission (per kg)', 'agg.leakPerKg', 'kg/kg'), C('GWP (selected refrigerant)', () => gwp(), S.agg.refrigerant), C('TTL CO₂e for 1 kg', () => sdn('agg.leakPerKg') * gwp(), 'kg CO₂e')] },
      { head: 'Total', rows: [C('Total emission in Cold Storage', () => sdn('agg.kwhPerKg') * sdn('agg.efElec') + sdn('agg.lPerKg') * sdn('agg.efWater') + sdn('agg.leakPerKg') * gwp(), 'kg CO₂e/kg', { strong: 1 })] }
    ]
  }),
  trans: (sub) => ({ subs: PRODUCTS, cards: transCards(sub || 'canned'), grid2: 1 }),
  storage: () => ({ cards: [{ head: 'CF of Electricity', rows: [I('Electricity usage', 'storage.kwhPerKg', 'kWh/kg'), I('EF of Electricity', 'storage.efElec', 'kg CO₂e/kWh'), C('CF of storage 1 kg', () => sdn('storage.kwhPerKg') * sdn('storage.efElec'), 'kg CO₂e', { strong: 1 })] }] }),
  dispatch: () => ({
    cards: [{ head: 'Sea freight', rows: [I('No. of TEU of Container', 'dispatch.teu', 'TEU'), I('Twenty ft FCL GW', 'dispatch.gw20', 'mt'), I('Forty ft FCL GW', 'dispatch.gw40', 'mt'), I('Reefer container factor', 'dispatch.reef', 'kg CO₂e/t·km'), I('Refrigerated Container factor', 'dispatch.dry', 'kg CO₂e/t·km'), I('Reefer share of TEU', 'dispatch.reefShare', 'fraction'), I('Dry share of TEU', 'dispatch.dryShare', 'fraction')] },
      { head: 'Air freight', rows: [I('Aircraft factor', 'dispatch.air', 'kg CO₂e/t·km')] }], note: 'Constants carried over from the Wild Capture Ship/Receive stage.'
  })
};

let CALCS = [];
function rowHTML(r) {
  if (r.k === 'in') {
    const id = 'sd_' + r.path.replace(/[^\w]/g, '_');
    return `<div class="sdr"><label for="${id}">${esc(r.label)}</label><div class="inp"><input class="in" id="${id}" type="number" step="any" data-sd="${r.path}" value="${getSD(r.path)}">${r.unit ? `<span class="unit">${esc(r.unit)}</span>` : ''}</div></div>`;
  }
  const i = CALCS.push(r.fn) - 1;
  return `<div class="sdr ${r.strong ? 'strong' : ''}"><span class="lb">${esc(r.label)}</span><div class="res"><b data-calc="${i}">${fmt(r.fn(), 4)}</b>${r.unit ? `<em>${esc(r.unit)}</em>` : ''}</div></div>`;
}
function cellHTML(c) {
  if (typeof c === 'string') return `<span class="nm">${esc(c)}</span>`;
  if (c.k === 'in') return `<div class="sdc"><div class="inp"><input class="in" type="number" step="any" data-sd="${c.path}" value="${getSD(c.path)}" aria-label="${esc(c.path)}">${c.unit ? `<span class="unit">${esc(c.unit)}</span>` : ''}</div></div>`;
  const i = CALCS.push(c.fn) - 1;
  return `<b class="sdc res" data-calc="${i}">${fmt(c.fn(), 4)}</b>`;
}

function renderModalBody() {
  CALCS = [];
  const prevSub = captureThumbs();
  const tab = UI.sdTab, sub = UI.sdSub[tab];
  const v = SDV[tab](sub);
  const subs = v.subs ? `<div class="seg sm" data-key="sdsub"><i class="thumb" aria-hidden="true"></i>${v.subs.map(([id, l]) => `<button type="button" class="${(sub || v.subs[0][0]) === id ? 'on' : ''}" data-sub="${id}">${esc(l)}</button>`).join('')}</div>` : '';
  const cards = v.cards.map((c) => `<section class="sdcard ${c.wide ? 'wide' : ''}"><h4>${esc(c.head)}</h4><div class="sdb">${c.sub ? `<p class="csub">${esc(c.sub)}</p>` : ''}
    ${c.table ? `<div class="sdt"><div class="sdth">${c.table.cols.map((x) => `<span>${esc(x)}</span>`).join('')}</div>${c.table.rows.map((r) => `<div class="sdtr">${r.map(cellHTML).join('')}</div>`).join('')}</div>` : ''}
    ${c.rows.map(rowHTML).join('')}</div></section>`).join('');
  $('#sdbody').innerHTML = `${subs}<div class="sdgrid">${cards}</div>${v.note ? `<p class="sdnote">${esc(v.note)}</p>` : ''}`;
  placeSegs($('#sdbody'), prevSub);
}

function updateModalComputed() {
  $$('#sdbody [data-calc]').forEach((el) => { el.textContent = fmt(CALCS[el.dataset.calc](), 4); });
}

function openModal() {
  UI.modal = true;
  let m = $('#modal');
  if (!m) { m = document.createElement('div'); m.id = 'modal'; document.body.appendChild(m); }
  m.innerHTML = `<div class="scrim" data-close="1"></div><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="sdt">
    <header><div><h3 id="sdt">Source Data</h3><p>The factors behind every figure in this view. Change a value and every stage recalculates.</p></div><button type="button" class="round" data-close="1" aria-label="Close">${ic('x')}</button></header>
    <div class="sdtabs" role="tablist"><i class="gl-ind" aria-hidden="true"></i>${STAGES.map((s) => `<button type="button" role="tab" class="${s.id === UI.sdTab ? 'on' : ''}" data-sdtab="${s.id}">${esc(s.tab.replace('Aggregation / Disaggregation', 'Aggr / Disaggr'))}</button>`).join('')}</div>
    <div class="sdbody" id="sdbody"></div>
    <footer><p>Values are shown without forcing two-decimal precision. Figures come from several third-party sources and the original values may use different decimal formats.</p><div><button type="button" class="btn ghost" id="sdreset">Reset all factors</button><button type="button" class="btn solid" data-close="1">Close</button></div></footer></div>`;
  m.hidden = false; renderModalBody();
  const tabsEl = $('.sdtabs', m);
  const sdPlace = (smooth) => { const on = $('button.on', tabsEl); slideThumb($('.gl-ind', tabsEl), on); if (on) tabsEl.scrollTo({ left: Math.max(0, on.offsetLeft - (tabsEl.clientWidth - on.offsetWidth) / 2), behavior: smooth && !prefersReduced() ? 'smooth' : 'auto' }); };
  sdPlace(false);
  tabsEl.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tabsEl.scrollWidth > tabsEl.clientWidth) { tabsEl.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  m.onclick = (e) => {
    if (e.target.closest('[data-close]')) return closeModal();
    const t = e.target.closest('[data-sdtab]'); if (t) { UI.sdTab = t.dataset.sdtab; $$('[data-sdtab]', m).forEach((b) => b.classList.toggle('on', b === t)); sdPlace(true); renderModalBody(); }
    const s = e.target.closest('[data-sub]'); if (s) { UI.sdSub[UI.sdTab] = s.dataset.sub; renderModalBody(); }
    if (e.target.closest('#sdreset')) { const f = Calc.defaultSD(); Object.keys(f).forEach((k) => { SD[k] = f[k]; }); S.fcr.bait = 15; S.fcr.pellet = 5; renderModalBody(); refresh(); toast('Factors reset to their defaults.'); }
  };
  m.oninput = (e) => { const el = e.target; if (el.dataset.sd) { setSD(el.dataset.sd, el.value === '' ? 0 : +el.value); refresh(); if (el.dataset.sd[0] === '@') renderStageOutputsOnly(); } };
  setTimeout(() => $('.dlg .round', m)?.focus(), 30);
}
function renderStageOutputsOnly() { /* FCR edits change inputs on the stage behind the modal */ if (UI.view === 'stage') { const a = document.activeElement; renderStage(); a?.focus?.(); } }
function closeModal() { UI.modal = false; const m = $('#modal'); if (m) { m.hidden = true; m.innerHTML = ''; } if (UI.view === 'stage') renderStage(); $('#sd')?.focus(); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && UI.modal) closeModal(); });

/* Field notes: one list of notes per stage (CTE), shown in a modal from the Notes button.
   Add notes below as  NOTES.<stageId>['<Field label exactly as shown>'] = 'text'.
   Stage ids: juvenile, towing, feed, farming, harvest, landing, agg, trans, storage, dispatch.
   For a label that differs by mode (Feed bait/pellet, Dispatch sea/air) use '<mode>:<label>' e.g. 'air:Weight or Quantity'. */
/* CTE description (shown first), keyed by CTE id: hatchery, feedmill, farm, ship-in, agg, processor, ship-out */
const NOTES_CTE = {
  "hatchery": "The immature seafood product not ready for consumption has been harvested from a hatchery or aquaculture facility. Typically, the harvested immature seafood would then be re-stocked into another pond at the same facility or another facility where it would continue to grow until it reaches maturity. An example is a fingerling / fryling is harvested from a hatchery. The inputs to this event would typically be the broodstock.",
  "feedmill": "Event at which feed ingredients are received, processed, blended, and manufactured into finished feed products. This event captures key traceability information, including ingredient sources, production batch/lot numbers, processing details, and the distribution of finished feed to support end-to-end traceability.",
  "farm": "The aquatic species are cultivated and managed in ponds, tanks, cages, or other aquaculture systems from stocking until harvest. This event records key traceability data such as stock identification, stocking details, feed used, health and treatment records, water quality management, mortality, growth, and harvest readiness to ensure end-to-end traceability.",
  "ship-in": "Shipping is an event in which product is shipped from one physical location to another. Shipping events can occur internally (between facilities of a single organization) or externally (from one organization to another).\nReceiving is an event in which shipped product is received by the ship-to facility.\nReceiving events can occur internally (between facilities of a single organization) or externally (from one organization to another).",
  "agg": "An event where multiple distinct products are physically grouped together for purposes such as storage or shipping is aggregation and the subsequent separation of those grouped items back into individual units (disaggregation).",
  "processor": "Processor is a Critical Tracking Event (CTE) that occurs when seafood undergoes a transformation that changes the product's form, composition, or identity. The event captures the relationship between the input products and the output products, ensuring traceability is maintained through processing.",
  "ship-out": "Shipping is an event in which product is shipped from one physical location to another. Shipping events can occur internally (between facilities of a single organization) or externally (from one organization to another). Receiving is an event in which shipped product is received by the ship-to facility. Receiving events can occur internally (between facilities of a single organization) or externally (from one organization to another)."
};
/* Sub CTE (stage) description, keyed by stage id */
const NOTES_SUB = {
  "juvenile": "Juvenile bluefin tuna are captured using purse seine vessels and selected for aquaculture grow-out operations.\nJuvenile sourcing in aquaculture refers to the procurement of young aquatic organisms from hatcheries or approved wild collection systems for stocking and grow-out operations.",
  "towing": "Towing to cage in aquaculture refers to the controlled transportation of juvenile or farmed fish from hatcheries, nursery systems, or transfer vessels to designated sea cages or grow-out cages for further cultivation. Emissions arise mainly from towing vessel fuel consumption.\nIt’s a fuel intensive process since Tug boat slowly tows the fish safely towards cage in offshore at a speed of 2 knots which may take several days.",
  "feed": "Feed sourcing in aquaculture refers to the procurement of feed ingredients or formulated aquaculture feed from approved suppliers to support the nutritional requirements of farmed aquatic species. In Bluefin tuna aquaculture, feed sourcing may include obtaining baitfish, fishmeal, fish oil, or formulated aquaculture feed.",
  "farming": "Bluefin tuna farming in aquaculture refers to the controlled rearing and grow-out of bluefin tuna in marine farming systems, where juveniles are stocked and raised in sea cages under monitored conditions until harvest size is achieved. Emissions mainly result from feeding operations, support vessels, electricity use, and farm maintenance activities.",
  "harvest": "Harvesting in bluefin tuna aquaculture refers to the controlled removal of market-size bluefin tuna from sea cages at the end of the farming cycle for processing and distribution. The harvesting process is carried out using planned handling and harvesting practices to maintain fish quality.",
  "landing": "The process of offloading the catch from a vessel at a designated port or harbor. This stage includes inspection, documentation, and regulatory verification to ensure compliance with fisheries laws and traceability requirements. Later transported to cold storage in trucks.",
  "trans": "The Transformation captures activities associated with fish processing within the processing facility and includes the greenhouse gas emissions generated during transformation operations. The carbon footprint at this stage is estimated by accounting for emissions arising from electricity consumption, refrigeration energy, water usage, fuel consumption, and other processing-related operational inputs contributing to the overall environmental impact of the processing the fish.",
  "storage": "Storage emission should be deducted from transformation. Storage after processing refers to the critical tracking event where the finished or processed product is stored in facilities before distribution. In product carbon footprint calculations, it includes the emissions associated with maintaining the product under appropriate storage conditions during this period.",
  "dispatch": "The movement and handling of products from the landing point to processing facilities, storage locations, or final markets. This stage is responsible for managing and monitoring the outbound movement of seafood products from the processing or storage facility to the designated customers or distribution points."
};
/* Notes shared by every stage (event, location, party and product fields). A stage's own note wins. */
const NOTES_COMMON = {
  "Product form": "Commercial short-hand reference of the degree of transformation of seafood from its original living form.",
  "Event ID": "An identifier for this event as specified by the capturing application globally unique across all events.",
  "Event date and time": "The date and time at which the EPCIS capturing applications asserts the event occurred.",
  "Event read point (geo location)": "The geographic or business location at which the event took place.",
  "Information provider": "The original party who provided the event information.\nLocation details",
  "Location name": "Name of physical location of interest.",
  "Location ID": "Unique indicator generated by the authorities in the country of operation that gives the facility the license to operate.",
  "Location Country": "Country code for location",
  "Location Geo-Coordinates or Address": "GPS coordinates or address of location.",
  "Organization": "Legal entity that owns mill, hatchery, farm, or processor",
  "Species": "Which species of fish it belongs to.",
  "Item/SKU/UPC/GTIN": "Identifier of seafood material to distinguish it within a particular facility, company, or globally.",
  "Linking KDE (batch, lot, or serial number)": "Identifier associated with physical product marking a particular instance of seafood material such as a batch/lot number, serial number, or container number.",
  "Chain of Custody Certification": "Name of chain of custody standards body that a particular harvested seafood is subject to, and the unique identifier associated with the certified entity.",
  "Weight or quantity": "Refers to how the amount of a product is measured. (Eg-Kg, MT, Km etc).",
  "Unit of measure": "Standard quantity used to define and measure something.",
  "Product Ownership": "The legal entity or organization that holds title and responsibility for a product at this specific stage in the supply chain.",
  "Emissions (kg CO₂e)": "Total Co2 emission at this stage"
};
/* Field notes, keyed by stage id then field label exactly as shown on screen.
   For a label that differs by mode (Feed bait/pellet, Dispatch sea/air) use '<mode>:<label>', e.g. 'air:Weight or Quantity'. */
const NOTES = {
  "juvenile": {
    "Harvest date per tank": "Date on which fingerlings were transferred to the grow out farm/pond.",
    "Source of broodstock": "Broodstock from grow-out farms or taken from the wild.",
    "Harvest Certification": "Name of harvest standards body which a particular harvest seafood is subject to and the unique identifier associated with the certified entity.",
    "Gear Type": "Purse seining is the gear type used for juvenile fish sourcing since the mortality rate is low in this method.",
    "Vessel Name": "Name of the particular vessel which has done the catching.",
    "Unique Vessel ID": "Identifier associated with a vessel for the duration of its existence that cannot be re-used by any other vessel. Identifier is displayed as a permanent physical marking on the craft.",
    "Distance (NM)": "The measurement of the space between two locations, points, or objects, typically expressed in meters or kilometers.",
    "Fuel type": "Other possible fuel types Marine Gas Oil (MGO), Heavy Fuel Oil (HFO)",
    "Fuel consumption": "Fuel used by the service boat in farm while feeding."
  },
  "towing": {
    "Transport method": "It refers to how the fish is transported to cage.",
    "Harvest date per tank": "Date on which fingerlings were transferred to the grow out farm/pond.",
    "Source of broodstock": "Broodstock from grow-out farms or taken from the wild.",
    "Harvest Certification": "Name of harvest standards body which a particular harvest seafood is subject to and the unique identifier associated with the certified entity.",
    "Vessel or Hatchery ID": "A hatchery ID can be: Internal farm hatchery code\nFacility registration number, Supplier hatchery identifier\nExample: SAL-HAT-001, Norway Hatchery #23\nWhat “Vessel ID” Means Usually: IMO number or MMSI",
    "Cage No": "Cage no. is an operational identifier for aquaculture systems and is commonly used to identify the specific farming cage where fish are stocked, grown, monitored, and harvested.",
    "No. of cages": "Means how many cages are there in farm",
    "Cage volume": "The total capacity or space available within a cage used for holding or farming aquatic species, usually measured in cubic meters.",
    "Mortality during transfer": "It refers to the percentage of fish that die while being moved from one location or system to another during aquaculture operations.",
    "Yield": "The quantity of fish that is available to transfer to the cage after deducting the mortality",
    "Distance to cage": "The physical distance between a reference location or facility and the cage location, usually measured in meters or kilometers.",
    "Fuel type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time."
  },
  "feed": {
    "Source of Protein": "Source(s) of protein in formulation of feed used (e.g., soy, insects, wild caught fish byproduct, other, etc)",
    "Harvest Certification": "Name of harvest standards body which a particular harvest seafood is subject to and the unique identifier associated with the certified entity.",
    "Quantity of feed required by net biomass": "Harvest biomass - Stocked juvenile biomass = Net biomass\nNet biomass: Fish growth achieved in between Juvenile to harvest stage\nFeed required calculated here only for this net biomass",
    "Feed Type": "Type of feed used - Bait fish or pellet",
    "Feed name": "The specific name or identifier of the feed used to nourish aquatic or farmed species.",
    "Feed conversion ratio": "The Feed Conversion Ratio (FCR) measures the weight of the feed required to produce a specific amount of fish biomass.",
    "Electricity consumption": "The amount of electrical energy used to operate equipment, facilities, or processes.",
    "Refrigeration energy": "The amount of energy used by refrigeration systems to maintain the required temperature for storing or preserving products.",
    "Refrigerant type": "The amount of energy used by refrigeration systems to maintain the required temperature for storing or preserving products.",
    "Storage type": "The method or facility used to store a product or material, such as refrigerated, frozen, dry, or ambient storage.",
    "Storage duration": "The length of time a product or material is kept in storage under specified conditions before use, processing, or distribution.",
    "Water usage": "The amount of water consumed or used for operational activities, processes, or production, typically measured in liters or cubic meters (m³).",
    "Distance": "The measurement of the space between two locations, points, or objects, typically expressed in meters or kilometers.",
    "Fuel type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time."
  },
  "farming": {
    "Farming method": "A combination of type of culture, unit, level of intensity, culture species and scale or size of exploitation as defined by the FAO. “Extensive,” “Semi-Intensive,” “Intensive”.",
    "Date of harvest": "Calendar date on which the seafood was harvested from the farm/cultivation area.",
    "Harvest Certification": "Farm certification in Bluefin tuna aquaculture refers to formal recognition or verification that an aquaculture farm operates in accordance with established standards.",
    "Farm Certification": "Farm certification in Bluefin tuna aquaculture refers to formal recognition or verification that an aquaculture farm operates in accordance with established standards.",
    "Stocking date": "Stocking date in Bluefin tuna aquaculture refers to the specific date on which juvenile or transferred Bluefin tuna are introduced into sea cages or grow-out systems for farming.",
    "No. of fish stocked": "The total number of fish introduced into a cage, pond, or farming system at the start of a production cycle.",
    "Average weight": "The calculated mean weight of individual fish or products within a group, typically measured in grams (g) or kilograms (kg).",
    "Quantity fed": "Quantity fed in Bluefin tuna aquaculture refers to the total amount of feed provided to farmed Bluefin tuna during a defined farming period.",
    "FCR": "FCR (feed conversion ratio) It measures how efficiently fish convert feed into body weight. If you give 15 kg of feed and the fish gain 1 kg of weight, FCR = Feed given ÷ Weight gained = FCR 15\nFCR of Tuna = 10–20 (use 15)",
    "Feed consumed by net biomass": "Harvest biomass - Stocked juvenile biomass = Net biomass. Feed consumed by this fish in cage is what meant by Feed consumed by net biomass",
    "Water body type": "Water body type in Bluefin tuna aquaculture refers to the classification of the aquatic environment in which Bluefin tuna are farmed or cultivated.",
    "Electricity emission": "The amount of electrical energy used to operate equipment, facilities, or processes.",
    "Fuel Type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel consumption for transport": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time.",
    "Misc fuel usage emission": "The amount of fuel consumed for additional or non-primary activities that are not covered under the main fuel usage categories."
  },
  "harvest": {
    "Farming method": "A combination of type of culture, unit, level of intensity, culture species and scale or size of exploitation as defined by the FAO. “Extensive,” “Semi-Intensive,” “Intensive”",
    "Harvesting date(s)": "Harvesting date in Bluefin tuna aquaculture refers to the specific date on which farmed Bluefin tuna are removed from sea cages or aquaculture systems for processing, sale, or distribution.",
    "Harvest Certification": "Farm certification in Bluefin tuna aquaculture refers to formal recognition or verification that an aquaculture farm operates in accordance with established standards.",
    "Harvest method": "A harvest method in aquaculture is the systematic process of gathering and removing cultured aquatic species (such as fish, shrimp, or mollusks) from a production facility—like a pond, tank, or cage—when they reach market size, utilizing manual, mechanical, or draining techniques designed to maintain product quality and animal welfare.",
    "Growth Multiplier": "Average growth of Juvenile fish on harvesting in avg maturity period 3x for Bluefin after 6 months*, 25x for Salmon after 18 months* , 20x for Prawns after 4 months*",
    "Total Harvest quantity": "Volume of fish harvested",
    "Mortality rate": "The percentage or number of fish that die within a specific period compared to the total number of fish stocked or present.",
    "Average fish weight": "The mean weight of individual fish within a group",
    "Distance": "The measurement of the space between two locations, points, or objects, typically expressed in meters or kilometers.",
    "Fuel Type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time.",
    "Misc fuel usage emission": "The amount of fuel consumed for additional or non-primary activities that are not covered under the main fuel usage categories.",
    "Refrigeration emission": "The amount of energy used by refrigeration systems to maintain the required temperature for storing or preserving products.",
    "Electricity emission": "The amount of electrical energy used to operate equipment, facilities, or processes."
  },
  "landing": {
    "Distance to facility": "The physical distance between a site, farm, vessel, or location and the designated facility.",
    "Transport Mode": "The method or type of transportation used to move products or materials from one location to another, such as road, sea, air, or rail.",
    "Electricity consumption": "The amount of electrical energy used to operate equipment, facilities, or processes.",
    "Fuel type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time."
  },
  "agg": {
    "License": "Unique indicator generated by the authorities in the country of operation that gives the aggregator or processor the license to operate.",
    "Transport Mode": "The method or type of transportation used to move products or materials from one location to another, such as road, sea, air, or rail.",
    "Refrigeration energy": "The amount of energy used by refrigeration systems to maintain the required temperature for storing or preserving products.",
    "Electricity consumption": "The amount of electrical energy used to operate equipment, facilities, or processes.",
    "Distance travelled": "The measurement of the space between two locations, points, or objects, typically expressed in meters or kilometers.",
    "Fuel type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time.",
    "Water usage": "The amount of water consumed or used for operational activities, processes, or production, typically measured in liters or cubic meters (m³)."
  },
  "trans": {
    "Product form": "Commercial short-hand reference of the degree of transformation of seafood from its original living form.",
    "Production date": "Calendar date of last processing or packaging.",
    "Product origin": "Country where seafood underwent the last substantial transformation.",
    "License": "Unique indicator generated by the authorities in the country of operation that gives the aggregator or processor the license to operate.",
    "Harvest Certification": "Name of harvest standards body which a particular harvest seafood is subject to and the unique identifier associated with the certified entity.",
    "Yield": "Yield weight refers to the final weight of usable product obtained after processing, compared to the initial input weight.",
    "Yield weight": "Yield weight refers to the final weight of usable product obtained after processing, compared to the initial input weight.",
    "Purchased Raw Materials and services": "The raw materials and external services procured from suppliers that are used during the processing stage. Here it includes the main ingredients, chemicals and consumables.",
    "Equipment & machinery": "Machines used during processing, including their energy use and associated emissions in the carbon footprint calculation.",
    "Ingredients": "Materials added during processing that contribute to the final product and its associated carbon footprint.",
    "Fuel Type": "Fuel type include Diesel B7, Gasohol 91/95, Natural Gas, Liquefied Petroleum Gas (LPG), Fuel Oil (Light / Heavy), Coal, Biomass, (wood, pellets, agricultural residues), Biogas, Kerosene",
    "Fuel consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time.",
    "Combustion Fuel Type": "The fuel Type include Diesel B7, Gasohol 91/95, LPG, Natural Gas, Fuel Oil (Light / Heavy), Coal, Biomass (wood, pellets, agricultural residues), Biogas, Kerosene",
    "Fuel Combustion": "The burning of fuels during processing operations, such as in boilers, generators, or heating systems, to produce energy.",
    "Upstream Energy": "Energy used to produce and supply the electricity or fuel consumed during the processing stage, including emissions from energy generation, extraction, and distribution.",
    "Fugitive emissions": "Unintended release of gases or materials during processing operations, such as refrigerant leaks from cooling systems or gas emissions from equipment.",
    "Leased assets": "Equipment, facilities, or machinery used during processing that are leased rather than owned by the company.",
    "Electricity consumption": "The amount of electrical energy used to operate equipment, facilities, or processes.",
    "Refrigeration energy": "The amount of energy used by refrigeration systems to maintain the required temperature for storing or preserving products.",
    "Water usage": "The amount of water consumed or used for operational activities, processes, or production, typically measured in liters or cubic meters (m³).",
    "Waste water": "Water that has been used in operational or production activities and contains dissolved or suspended contaminants requiring treatment before discharge or reuse."
  },
  "storage": {
    "Production date": "Calendar date of last processing or packaging.",
    "Product origin": "Country where seafood underwent the last substantial transformation.",
    "License": "Unique indicator generated by the authorities in the country of operation that gives the aggregator or processor the license to operate.",
    "Harvest Certification": "Name of harvest standards body which a particular harvest seafood is subject to and the unique identifier associated with the certified entity.",
    "Storage type": "The method or facility used to store a product or material, such as refrigerated, frozen, dry, or ambient storage.",
    "Storage Start/End Date": "The beginning and completion dates of an activity, process, or record period.",
    "Storage duration": "The length of time a product or material is kept in storage under specified conditions before use, processing, or distribution.",
    "Electricity consumption": "The amount of electrical energy used to operate equipment, facilities, or processes.",
    "Refrigeration Energy": "The amount of energy used by refrigeration systems to maintain the required temperature for storing or preserving products."
  },
  "dispatch": {
    "Vessel Name": "Name of the particular vessel at which onboard processing has done.",
    "Unique Vessel ID (IMO)": "It is a unique vessel identification no. helps to identify the vessel.",
    "Yield Weight or Quantity": "Yield weight refers to the final weight of usable product obtained after processing, compared to the initial input weight.",
    "Drain weight": "Drain weight refers specifically to the weight of the fish portion only after draining, excluding all non-fish solid ingredients and liquid.",
    "Inner unit": "An inner unit is a packaged product contained within a larger outer package.",
    "Distance travelled": "It means the total length of the path covered by a vessel",
    "Fuel Type": "The type of fuel used by a vessel to operate its engine and equipment, which influences its energy efficiency, emissions, and environmental impact.",
    "Fuel Consumption": "Fuel consumption is the amount of fuel used by a vehicle, engine, or machine to operate over a certain distance or period of time.",
    "Storage duration": "The length of time a product or material is kept in storage under specified conditions before use, processing, or distribution."
  }
};
/* Label of the stage's mode switch (Tug boat / Well boat / Truck, Sea / Air ...) when it carries a note */
const MODE_LABEL = { towing: 'Transport method', juvenile: 'Production mode', dispatch: 'Transport mode' };
const nkey = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
/* Labels that share a common note under a slightly different name */
const COMMON_ALIAS = { eventdates: 'Event date and time', eventdate: 'Event date and time', emissionsofvessel: 'Emissions (kg CO₂e)', emissionsofaircraft: 'Emissions (kg CO₂e)' };
function commonNote(label) {
  const k = nkey(label);
  if (COMMON_ALIAS[k]) return NOTES_COMMON[COMMON_ALIAS[k]] || '';
  if (k.startsWith('linkingkde')) return NOTES_COMMON['Linking KDE (batch, lot, or serial number)'] || '';
  const hit = Object.keys(NOTES_COMMON).find((c) => nkey(c) === k);
  return hit ? NOTES_COMMON[hit] : '';
}

function notesFor(st) {
  const mode = viewOf(st.modeKey) || '';
  const book = NOTES[st.id] || {};
  const secs = [...st.cols().flat(), ...(st.more ? st.more() : [])];
  if (st.modes && MODE_LABEL[st.id]) secs.unshift({ title: 'Mode', fields: [{ label: MODE_LABEL[st.id] }] });
  return secs.map((sec) => ({
    title: sec.title,
    items: (sec.fields || []).filter((f) => f && f.label).map((f) => ({ label: f.label, note: book[mode + ':' + f.label] ?? book[f.label] ?? commonNote(f.label) }))
  })).filter((g) => g.items.length);
}
const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');

function renderNotesBody(only) {
  const st = stageOf(UI.stage), groups = notesFor(st);
  const total = groups.reduce((a, g) => a + g.items.filter((i) => i.note).length, 0);
  const body = groups.map((g) => {
    const items = g.items.filter((i) => !only || i.note);
    return items.length ? `<section class="sdcard"><h4>${esc(g.title)}</h4><div class="sdb">${items.map((i) => `<div class="nrow"><span class="nl">${esc(i.label)}</span>${i.note ? `<p class="nt">${linkify(i.note)}</p>` : '<p class="nt none">No note yet.</p>'}</div>`).join('')}</div></section>` : '';
  }).join('');
  const cte = CHAIN.find((c) => c.stages.includes(st.id));
  const para = (t) => linkify(t).split('\n').map((x) => `<p>${x}</p>`).join('');
  const intro = [[cte ? 'CTE · ' + cte.name : '', cte && NOTES_CTE[cte.id]], ['Sub CTE · ' + st.tab, NOTES_SUB[st.id]]].filter((x) => x[0] && x[1])
    .map(([h, t]) => `<div class="ni"><b>${esc(h)}</b>${para(t)}</div>`).join('');
  $('#nbody').innerHTML = (intro ? `<section class="ninfo">${intro}</section>` : '') + (body || `<p class="sdnote">${total ? '' : 'No field notes have been added for this stage yet.'}</p>`);
  const c = $('#ncount'); if (c) c.textContent = total + (total === 1 ? ' note' : ' notes') + ' in this stage';
}

function openNotes() {
  const st = stageOf(UI.stage);
  UI.modal = true;
  let m = $('#modal');
  if (!m) { m = document.createElement('div'); m.id = 'modal'; document.body.appendChild(m); }
  m.innerHTML = `<div class="scrim" data-close="1"></div><div class="dlg notes" role="dialog" aria-modal="true" aria-labelledby="ntt">
    <header><div><h3 id="ntt">Notes · ${esc(st.title)}</h3><p>What each field in this stage means and where its value comes from.</p></div><button type="button" class="round" data-close="1" aria-label="Close">${ic('x')}</button></header>
    <div class="ntools"><span id="ncount"></span><label class="ntoggle"><input type="checkbox" id="nonly"><span>Only fields with notes</span></label></div>
    <div class="sdbody" id="nbody"></div>
    <footer><p>Notes are written per field. Fields without a note are listed so none is missed.</p><div><button type="button" class="btn solid" data-close="1">Close</button></div></footer></div>`;
  m.hidden = false;
  const any = notesFor(st).some((g) => g.items.some((i) => i.note));
  $('#nonly', m).checked = any; renderNotesBody(any);
  m.onclick = (e) => { if (e.target.closest('[data-close]')) closeModal(); };
  m.onchange = (e) => { if (e.target.id === 'nonly') renderNotesBody(e.target.checked); };
  m.oninput = null;
  setTimeout(() => $('.dlg .round', m)?.focus(), 30);
}

/* Custom dropdown: enhances every <select> in place. The native select stays in the DOM (hidden) as the
   source of truth, so all existing change handlers (data-p / data-m / data-qu / chip-add) keep working. */
const DD = (() => {
  const CHK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHV = '<svg class="dd-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SRCH = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  let menu = null, cur = null, active = -1, typed = '', typedT = 0;

  const optsOf = (sel) => [...sel.options].map((o, i) => ({ i, v: o.value, t: o.textContent, ph: o.value === '' }));
  const labelOf = (sel) => { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ''; };

  function sync(btn, sel) {
    const o = sel.options[sel.selectedIndex];
    const isPh = !o || o.value === '';
    btn.querySelector('.dd-val').textContent = btn.classList.contains('dd-add') ? '+ Add' : (labelOf(sel) || ' ');
    btn.classList.toggle('dd-ph', isPh && !btn.classList.contains('dd-add'));
    btn.disabled = sel.disabled || (btn.classList.contains('dd-add') && sel.options.length < 2);
  }

  function enhance(sel) {
    if (sel.dataset.dd) return; sel.dataset.dd = '1';
    const add = sel.classList.contains('chip-add');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'dd-btn' + (add ? ' dd-add' : '');
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    const lbl = sel.getAttribute('aria-label'); if (lbl) btn.setAttribute('aria-label', lbl);
    if (sel.id) btn.dataset.for = sel.id;
    btn.innerHTML = '<span class="dd-val"></span>' + (add ? '' : CHV);
    sel.classList.add('dd-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    sel.insertAdjacentElement('afterend', btn);
    sync(btn, sel);
    sel.addEventListener('change', () => sync(btn, sel));
  }
  const scan = (root) => (root || document).querySelectorAll('select:not([data-dd])').forEach(enhance);

  /* ---- menu ---- */
  function build(sel, btn) {
    const list = optsOf(sel).filter((o) => !(btn.classList.contains('dd-add') && o.ph));
    const searchable = list.length > 9;
    const m = document.createElement('div');
    m.className = 'dd-menu'; m.setAttribute('role', 'presentation');
    m.innerHTML = (searchable ? `<div class="dd-search">${SRCH}<input type="text" placeholder="Search…" aria-label="Filter options" autocomplete="off" spellcheck="false"></div>` : '')
      + `<div class="dd-list" role="listbox" tabindex="-1">${list.map((o) => `<div class="dd-opt${o.ph ? ' ph' : ''}" role="option" data-i="${o.i}" aria-selected="${o.i === sel.selectedIndex && !btn.classList.contains('dd-add')}"><span>${esc(o.t || '—')}</span><i class="dd-chk">${CHK}</i></div>`).join('')}<div class="dd-empty" hidden>No matches</div></div>`;
    return m;
  }
  const visible = () => [...menu.querySelectorAll('.dd-opt')].filter((o) => !o.hidden);
  function setActive(el, scroll = true) {
    menu.querySelectorAll('.dd-opt.act').forEach((o) => o.classList.remove('act'));
    if (!el) { active = -1; return; }
    el.classList.add('act'); active = +el.dataset.i;
    if (scroll) el.scrollIntoView({ block: 'nearest' });
  }
  function place() {
    if (!menu || !cur) return;
    /* the page is zoomed (html { zoom }), so fixed-position values are given in zoomed px: measure on screen, then divide by the zoom */
    const Z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, px = (v) => (v / Z) + 'px';
    const r = cur.btn.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const w = Math.min(Math.max(r.width, (cur.btn.classList.contains('dd-add') ? 190 : 150) * Z), vw - 16);
    let left = Math.min(Math.max(8, r.left), vw - w - 8);
    menu.style.width = px(w); menu.style.left = px(left);
    const list = menu.querySelector('.dd-list'); list.style.maxHeight = '';
    const need = Math.min(menu.scrollHeight * Z, 340 * Z), below = vh - r.bottom - 12, above = r.top - 12;
    const up = below < Math.min(need, 220 * Z) && above > below;
    const room = Math.max(120, (up ? above : below));
    list.style.maxHeight = Math.min(300, room / Z - (menu.querySelector('.dd-search') ? 52 : 14)) + 'px';
    menu.classList.toggle('up', up);
    if (up) { menu.style.top = 'auto'; menu.style.bottom = px(vh - r.top + 6); }
    else { menu.style.bottom = 'auto'; menu.style.top = px(r.bottom + 6); }
    menu.style.setProperty('--ox', px(Math.min(Math.max(r.left + 22 - left, 14), w - 14)));
  }
  function open(btn) {
    const sel = btn.previousElementSibling; if (!sel || sel.tagName !== 'SELECT' || btn.disabled) return;
    if (cur) close(false);
    cur = { sel, btn }; menu = build(sel, btn); document.body.appendChild(menu);
    btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
    place();
    requestAnimationFrame(() => menu && menu.classList.add('in-view'));
    const sOpt = menu.querySelector('.dd-opt[aria-selected="true"]') || visible()[0];
    setActive(sOpt);
    const inp = menu.querySelector('.dd-search input');
    if (inp) { inp.focus({ preventScroll: true }); inp.addEventListener('input', () => filter(inp.value)); } else menu.querySelector('.dd-list').focus({ preventScroll: true });
  }
  function filter(q) {
    q = q.trim().toLowerCase(); let n = 0;
    menu.querySelectorAll('.dd-opt').forEach((o) => { const hit = !q || o.textContent.toLowerCase().includes(q); o.hidden = !hit; if (hit) n++; });
    menu.querySelector('.dd-empty').hidden = n > 0;
    setActive(visible()[0] || null); place();
  }
  function close(refocus = true) {
    if (!menu) return;
    const m = menu, { btn } = cur; menu = null; cur = null; active = -1;
    btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open');
    m.classList.remove('in-view'); m.classList.add('out');
    setTimeout(() => m.remove(), 150);
    if (refocus) btn.focus({ preventScroll: true });
  }
  function choose(i) {
    if (!cur) return; const { sel } = cur;
    if (sel.selectedIndex !== +i || cur.btn.classList.contains('dd-add')) {
      sel.selectedIndex = +i; sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close(true);
  }
  function move(dir) {
    const v = visible(); if (!v.length) return;
    const k = v.findIndex((o) => +o.dataset.i === active);
    setActive(v[dir === 'first' ? 0 : dir === 'last' ? v.length - 1 : Math.min(v.length - 1, Math.max(0, k + dir))]);
  }

  /* ---- events (delegated, one set for the whole page) ---- */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('.dd-btn');
    if (btn) { e.preventDefault(); (cur && cur.btn === btn) ? close(false) : open(btn); return; }
    const lab = e.target.closest && e.target.closest('label[for]');
    if (lab) { const b = document.querySelector(`.dd-btn[data-for="${CSS.escape(lab.getAttribute('for'))}"]`); if (b) { e.preventDefault(); b.focus(); return; } }
    const opt = e.target.closest && e.target.closest('.dd-opt');
    if (opt && menu && menu.contains(opt)) { choose(opt.dataset.i); return; }
    if (menu && !menu.contains(e.target)) close(false);
  });
  document.addEventListener('mousemove', (e) => { const o = e.target.closest && e.target.closest('.dd-opt'); if (o && menu && menu.contains(o) && +o.dataset.i !== active) setActive(o, false); });
  document.addEventListener('keydown', (e) => {
    const btn = e.target.closest && e.target.closest('.dd-btn');
    if (!menu) {
      if (btn && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(btn); }
      return;
    }
    const inSearch = e.target.matches && e.target.matches('.dd-search input');
    switch (e.key) {
      case 'Escape': e.preventDefault(); e.stopPropagation(); close(true); break;
      case 'Tab': close(false); break;
      case 'ArrowDown': e.preventDefault(); move(1); break;
      case 'ArrowUp': e.preventDefault(); move(-1); break;
      case 'Home': if (!inSearch) { e.preventDefault(); move('first'); } break;
      case 'End': if (!inSearch) { e.preventDefault(); move('last'); } break;
      case 'Enter': e.preventDefault(); if (active >= 0) choose(active); break;
      case ' ': if (!inSearch) { e.preventDefault(); if (active >= 0) choose(active); } break;
      default:
        if (!inSearch && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
          clearTimeout(typedT); typed += e.key.toLowerCase(); typedT = setTimeout(() => (typed = ''), 600);
          const hit = visible().find((o) => o.textContent.trim().toLowerCase().startsWith(typed)); if (hit) setActive(hit);
        }
    }
  }, true);
  addEventListener('resize', () => close(false));
  addEventListener('scroll', (e) => { if (menu && !menu.contains(e.target)) place(); }, true);

  /* enhance anything rendered now or later (stages, modal) */
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; scan(); }); })
    .observe(document.body, { childList: true, subtree: true });
  return { scan, close };
})();
/* Custom date picker. The native <input type="date"> stays in the DOM (hidden) as the source of truth, so the existing
   input/change handlers (data-m) keep working. Values are ISO yyyy-mm-dd. */
const DP = (() => {
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MS = MON.map((m) => m.slice(0, 3));
  const WD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const I = {
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    prev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  const p2 = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${p2(m + 1)}-${p2(d)}`;
  const parse = (s) => { const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return r ? { y: +r[1], m: +r[2] - 1, d: +r[3] } : null; };
  const show = (s) => { const p = parse(s); return p ? `${p.d} ${MS[p.m]} ${p.y}` : ''; };
  const todayP = () => { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; };
  const norm = (y, m, d) => { const t = new Date(y, m, d); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; };

  let pop = null, cur = null, view = 'days', vy = 0, vm = 0, fd = null;

  function sync(btn, inp) {
    const t = show(inp.value), v = btn.querySelector('.dp-val');
    const label = t || 'Select date';
    if (v.textContent !== label) v.textContent = label;
    btn.classList.toggle('dp-ph', !t); btn.disabled = inp.disabled;
  }
  function enhance(inp) {
    if (inp.dataset.dp) return; inp.dataset.dp = '1';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'dp-btn'; btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    const al = inp.getAttribute('aria-label'); if (al) btn.setAttribute('aria-label', al);
    if (inp.id) btn.dataset.for = inp.id;
    btn.innerHTML = `<span class="dp-val"></span><i class="dp-ic">${I.cal}</i>`;
    inp.classList.add('dp-native'); inp.tabIndex = -1; inp.setAttribute('aria-hidden', 'true');
    inp.insertAdjacentElement('afterend', btn); sync(btn, inp);
    inp.addEventListener('change', () => sync(btn, inp));
  }
  const scan = (root) => (root || document).querySelectorAll('input[type="date"]:not([data-dp])').forEach(enhance);

  /* ---- rendering ---- */
  function render(dir) {
    const sel = parse(cur.inp.value), t = todayP();
    let head, body;
    if (view === 'days') {
      head = `<button type="button" class="dp-nav" data-nav="-1" aria-label="Previous month">${I.prev}</button><button type="button" class="dp-title" data-view="months" aria-live="polite">${MON[vm]} ${vy}<i>${I.chev}</i></button><button type="button" class="dp-nav" data-nav="1" aria-label="Next month">${I.next}</button>`;
      const first = (new Date(vy, vm, 1).getDay() + 6) % 7, cells = [];
      for (let k = 0; k < 42; k++) {
        const c = norm(vy, vm, 1 - first + k), id = iso(c.y, c.m, c.d);
        const cls = ['dp-day', c.m !== vm ? 'out' : '', (c.y === t.y && c.m === t.m && c.d === t.d) ? 'today' : '', (sel && sel.y === c.y && sel.m === c.m && sel.d === c.d) ? 'sel' : '', (fd && fd.y === c.y && fd.m === c.m && fd.d === c.d) ? 'fd' : ''].filter(Boolean).join(' ');
        cells.push(`<button type="button" class="${cls}" data-d="${id}" tabindex="-1" aria-label="${c.d} ${MON[c.m]} ${c.y}"${cls.includes('sel') ? ' aria-pressed="true"' : ''}>${c.d}</button>`);
      }
      body = `<div class="dp-wd">${WD.map((w) => `<span>${w}</span>`).join('')}</div><div class="dp-grid dp-days">${cells.join('')}</div>`;
    } else if (view === 'months') {
      head = `<button type="button" class="dp-nav" data-nav="-12" aria-label="Previous year">${I.prev}</button><button type="button" class="dp-title" data-view="years">${vy}<i>${I.chev}</i></button><button type="button" class="dp-nav" data-nav="12" aria-label="Next year">${I.next}</button>`;
      body = `<div class="dp-grid dp-pick">${MS.map((m, i) => `<button type="button" class="dp-cell${i === vm ? ' cur' : ''}${(sel && sel.y === vy && sel.m === i) ? ' sel' : ''}" data-mo="${i}">${m}</button>`).join('')}</div>`;
    } else {
      const s0 = vy - 5;
      head = `<button type="button" class="dp-nav" data-nav="-144" aria-label="Previous years">${I.prev}</button><span class="dp-title static">${s0} – ${s0 + 11}</span><button type="button" class="dp-nav" data-nav="144" aria-label="Next years">${I.next}</button>`;
      body = `<div class="dp-grid dp-pick">${Array.from({ length: 12 }, (_, i) => s0 + i).map((y) => `<button type="button" class="dp-cell${y === vy ? ' cur' : ''}${(sel && sel.y === y) ? ' sel' : ''}${y === t.y ? ' today' : ''}" data-yr="${y}">${y}</button>`).join('')}</div>`;
    }
    pop.innerHTML = `<div class="dp-head">${head}</div>${body}<div class="dp-foot"><button type="button" class="dp-link" data-today="1">Today</button><button type="button" class="dp-link mute" data-clear="1"${cur.inp.value ? '' : ' disabled'}>Clear</button></div>`;
    const g = pop.querySelector('.dp-grid'); if (g && dir) g.classList.add(dir > 0 ? 'sl-r' : 'sl-l');
  }
  const focusDay = () => { const d = pop && pop.querySelector('.dp-day.fd'); if (d) d.focus({ preventScroll: true }); };

  function place() {
    if (!pop || !cur) return;
    const Z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, px = (v) => (v / Z) + 'px';
    const r = cur.btn.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const w = Math.min(304 * Z, vw - 16), left = Math.min(Math.max(8, r.left), vw - w - 8);
    pop.style.width = px(w); pop.style.left = px(left);
    const h = pop.offsetHeight * Z, below = vh - r.bottom - 10, above = r.top - 10;
    const up = below < h && above > below;
    pop.classList.toggle('up', up);
    if (up) { pop.style.top = 'auto'; pop.style.bottom = px(vh - r.top + 6); } else { pop.style.bottom = 'auto'; pop.style.top = px(Math.max(8, r.bottom + 6)); }
    pop.style.setProperty('--ox', px(Math.min(Math.max(r.left + 24 - left, 16), w - 16)));
  }
  function open(btn) {
    const inp = btn.previousElementSibling; if (!inp || inp.tagName !== 'INPUT' || btn.disabled) return;
    if (cur) close(false);
    cur = { inp, btn };
    const s = parse(inp.value) || todayP(); vy = s.y; vm = s.m; fd = s; view = 'days';
    pop = document.createElement('div'); pop.className = 'dp-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose date');
    document.body.appendChild(pop); render(0); place();
    btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
    requestAnimationFrame(() => pop && pop.classList.add('in-view'));
    focusDay();
  }
  function close(refocus = true) {
    if (!pop) return;
    const el = pop, { btn } = cur; pop = null; cur = null;
    btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open');
    el.classList.remove('in-view'); el.classList.add('out'); setTimeout(() => el.remove(), 150);
    if (refocus) btn.focus({ preventScroll: true });
  }
  function commit(v) {
    const { inp } = cur;
    if (inp.value !== v) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
    close(true);
  }
  function shiftMonth(n, dir) { const t = norm(vy, vm + n, 1); vy = t.y; vm = t.m; render(dir); place(); }

  /* ---- events ---- */
  document.addEventListener('click', (e) => {
    const t = e.target; if (!t.closest) return;
    const btn = t.closest('.dp-btn');
    if (btn) { e.preventDefault(); (cur && cur.btn === btn) ? close(false) : open(btn); return; }
    const lab = t.closest('label[for]');
    if (lab) { const b = document.querySelector(`.dp-btn[data-for="${CSS.escape(lab.getAttribute('for'))}"]`); if (b) { e.preventDefault(); b.focus(); return; } }
    if (!pop) return;
    if (!pop.contains(t)) { close(false); return; }
    const q = (s) => t.closest(s);
    let el;
    if ((el = q('[data-d]'))) return commit(el.dataset.d);
    if ((el = q('[data-nav]'))) {
      const n = +el.dataset.nav;
      if (view === 'days') shiftMonth(n, n), focusDay(); else { vy += n / 12; render(n); place(); }
      return;
    }
    if ((el = q('[data-view]'))) { view = el.dataset.view; render(0); place(); return; }
    if ((el = q('[data-mo]'))) { vm = +el.dataset.mo; view = 'days'; fd = norm(vy, vm, Math.min(fd ? fd.d : 1, 28)); render(0); place(); focusDay(); return; }
    if ((el = q('[data-yr]'))) { vy = +el.dataset.yr; view = 'months'; render(0); place(); return; }
    if (q('[data-today]')) { const n = todayP(); return commit(iso(n.y, n.m, n.d)); }
    if (q('[data-clear]')) return commit('');
  });
  document.addEventListener('keydown', (e) => {
    if (!pop) { const b = e.target.closest && e.target.closest('.dp-btn'); if (b && ['ArrowDown', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(b); } return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (view !== 'days') { view = 'days'; render(0); place(); focusDay(); } else close(true); return; }
    if (view !== 'days' || !fd) return;
    const mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [0, -7], ArrowDown: [0, 7] }[e.key];
    let n = null;
    if (mv) n = norm(fd.y, fd.m, fd.d + mv[1]);
    else if (e.key === 'PageUp' || e.key === 'PageDown') { const k = (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1); const t = norm(fd.y, fd.m + k, 1); n = norm(t.y, t.m, Math.min(fd.d, new Date(t.y, t.m + 1, 0).getDate())); }
    else if (e.key === 'Home') n = norm(fd.y, fd.m, fd.d - ((new Date(fd.y, fd.m, fd.d).getDay() + 6) % 7));
    else if (e.key === 'End') n = norm(fd.y, fd.m, fd.d + (6 - (new Date(fd.y, fd.m, fd.d).getDay() + 6) % 7));
    if (!n) return;
    e.preventDefault(); const dir = (n.y * 12 + n.m) - (vy * 12 + vm); fd = n; vy = n.y; vm = n.m; render(dir); focusDay();
  }, true);
  addEventListener('resize', () => close(false));
  addEventListener('scroll', (e) => { if (pop && !pop.contains(e.target)) place(); }, true);

  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; scan(); }); }).observe(document.body, { childList: true, subtree: true });
  return { scan, close };
})();
init();