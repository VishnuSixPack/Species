/* SmarTuna · profile.js */
const SUPABASE_URL = 'https://enbdaajcromxmhgcverp.supabase.co';
const SUPABASE_KEY = 'sb_publishable_NxQj3wE3UqijQVwwUNCfxg_f2uFLRz5';
const dbClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

let USER = null, P = {};                     // the signed-in user and their profile row
const COLORS = ['#2f6fed', '#7a5af8', '#0e9384', '#c4320a', '#c4820c', '#0891b2', '#be185d', '#14161a'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DEFAULTS = { weight_unit:'kg', number_format:'1,234.5', date_format:'DD Mon YYYY', notify_doc_requests:true, notify_shipments:true, notify_messages:true, notify_weekly:false, mobile_whatsapp:false };

/* ---------- start ---------- */
window.addEventListener('DOMContentLoaded', async () => {
  const { data: { session } } = await dbClient.auth.getSession();
  if (!session) { location.href = 'login.html'; return; }
  const { data: u } = await dbClient.auth.getUser();
  USER = (u && u.user) || session.user;
  buildStatic();
  await Promise.all([loadProfile(), loadCountries()]);
  fillAll();
  if (typeof setHomeLink === 'function') setHomeLink(P.role);
  const sec = (location.hash || '').slice(1); if (sec && $('section-' + sec)) show(sec);
});

async function loadProfile() {
  const { data, error } = await dbClient.from('profiles').select('*').eq('id', USER.id).maybeSingle();
  if (error) console.warn('profile', error.message);
  if (!data && !error) { await dbClient.from('profiles').insert({ id: USER.id }).then(() => {}, () => {}); }
  P = data || {};
}
async function loadCountries() {
  try {
    const { data } = await dbClient.from('countries').select('country').order('country');
    $('country').insertAdjacentHTML('beforeend', (data || []).map(c => `<option value="${esc(c.country)}">${esc(c.country)}</option>`).join(''));
  } catch (e) {}
}

/* ---------- sections ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('.sidebar-nav-item[data-sec]'); if (b) show(b.dataset.sec);
});
function show(name) {
  document.querySelectorAll('.profile-section').forEach(s => s.classList.toggle('active', s.id === 'section-' + name));
  document.querySelectorAll('.sidebar-nav-item[data-sec]').forEach(b => b.classList.toggle('active', b.dataset.sec === name));
  history.replaceState(null, '', '#' + name);
  if (name === 'company') loadOrgs();
  if (name === 'activity') loadActivity();
  if (name === 'formats') requestAnimationFrame(() => document.querySelectorAll('#section-formats .pills').forEach(movePill));
}
$('signOutBtn').onclick = async () => { await dbClient.auth.signOut(); location.href = 'login.html'; };

/* ---------- controls that aren't plain inputs ---------- */
function buildStatic() {
  $('swatches').innerHTML = COLORS.map(c => `<button type="button" class="color-swatch" data-color="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('');
  $('swatches').onclick = e => { const s = e.target.closest('.color-swatch'); if (!s) return; $('swatches').dataset.v = s.dataset.color; paintSwatches(); paintAvatars(); changed('general'); };
  $('days').innerHTML = DAYS.map(d => `<button type="button" data-d="${d}" aria-pressed="false">${d}</button>`).join('');
  $('days').onclick = e => { const b = e.target.closest('button'); if (!b) return; b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); changed('location'); tzPreview(); };
  document.querySelectorAll('.pills[data-f]').forEach(p => {
    p.innerHTML = '<i class="pill"></i>' + p.dataset.opts.split('|').map(o => { const k = o.slice(0, o.lastIndexOf(':')), t = o.slice(o.lastIndexOf(':') + 1); return `<button type="button" data-v="${esc(k)}">${esc(t)}</button>`; }).join('');
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; setPill(p, b.dataset.v); changed(p.closest('[data-card]').dataset.card); fmtPreview(); };
  });
  try { $('tzList').innerHTML = Intl.supportedValuesOf('timeZone').map(z => `<option value="${z}">`).join(''); } catch (e) {}
  document.querySelectorAll('[data-card] [data-f]').forEach(el => {
    if (el.classList.contains('pills')) return;
    el.addEventListener('input', () => { changed(el.closest('[data-card]').dataset.card); if (el.closest('#section-location')) tzPreview(); });
    el.addEventListener('change', () => changed(el.closest('[data-card]').dataset.card));
  });
  document.querySelectorAll('[data-save]').forEach(b => b.onclick = () => saveCard(b.dataset.save));
  document.querySelectorAll('[data-eye]').forEach(b => b.onclick = () => { const i = $(b.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; });
  ['currentPassword', 'newPassword', 'confirmPassword'].forEach(id => $(id).addEventListener('input', pwCheck));
  window.addEventListener('resize', () => document.querySelectorAll('.pills').forEach(movePill));
  setInterval(tzPreview, 30000);
}
function setPill(p, v) {
  p.dataset.v = v;
  p.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  movePill(p);
}
function movePill(p) {
  const on = p.querySelector('button.on'), pill = p.querySelector('.pill'); if (!on || !pill) return;
  pill.style.width = on.offsetWidth + 'px'; pill.style.transform = `translateX(${on.offsetLeft - 3}px)`;
}
function paintSwatches() { const v = $('swatches').dataset.v; document.querySelectorAll('.color-swatch').forEach(s => s.classList.toggle('active', s.dataset.color === v)); }

/* ---------- fill from the profile ---------- */
const val = k => (P[k] ?? DEFAULTS[k] ?? '');
function fillAll() {
  document.querySelectorAll('[data-card] [data-f]').forEach(el => {
    const k = el.dataset.f, v = val(k);
    if (el.classList.contains('pills')) setPill(el, v || el.querySelector('button').dataset.v);
    else if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'time') el.value = v ? String(v).slice(0, 5) : '';
    else el.value = v;
  });
  $('swatches').dataset.v = P.avatar_color || COLORS[0]; paintSwatches();
  const wd = Array.isArray(P.work_days) ? P.work_days : [];
  $('days').querySelectorAll('button').forEach(b => { b.classList.toggle('on', wd.includes(b.dataset.d)); b.setAttribute('aria-pressed', wd.includes(b.dataset.d)); });
  document.querySelectorAll('[data-card]').forEach(c => { c._orig = JSON.stringify(collect(c.dataset.card)); });
  document.querySelectorAll('[data-card]').forEach(c => changed(c.dataset.card));
  paintAvatars(); paintAccount(); tzPreview(); fmtPreview();
  SmtPrefs.set({ weight_unit:val('weight_unit'), number_format:val('number_format'), date_format:val('date_format'), timezone:P.timezone || '' });
}
function collect(card) {
  const out = {}, root = document.querySelector(`[data-card="${card}"]`);
  root.querySelectorAll('[data-f]').forEach(el => {
    const k = el.dataset.f;
    if (el.classList.contains('pills')) out[k] = el.dataset.v || null;
    else if (el.type === 'checkbox') out[k] = el.checked;
    else out[k] = el.value.trim() || null;
  });
  if (card === 'general') out.avatar_color = $('swatches').dataset.v || null;
  if (card === 'location') { const d = [...$('days').querySelectorAll('button.on')].map(b => b.dataset.d); out.work_days = d.length ? d : null; }
  return out;
}
function dirty(card) { const c = document.querySelector(`[data-card="${card}"]`); return c && c._orig != null && JSON.stringify(collect(card)) !== c._orig; }
function changed(card) {
  const d = dirty(card), b = document.querySelector(`[data-save="${card}"]`), n = document.querySelector(`.sidebar-nav-item[data-sec="${card}"]`);
  if (b) b.disabled = !d; if (n) n.classList.toggle('dirty', d);
}
window.addEventListener('beforeunload', e => { if ([...document.querySelectorAll('[data-card]')].some(c => dirty(c.dataset.card))) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- save one card ---------- */
function validate(card) {
  let ok = true;
  const mark = (id, bad) => { const g = $(id).closest('.form-group'); g.classList.toggle('bad', bad); const er = g.querySelector('.err'); if (er) er.classList.toggle('hidden', !bad); if (bad) ok = false; };
  if (card === 'work') mark('linkedin', !!$('linkedin').value.trim() && !/^https?:\/\/\S+\.\S+/i.test($('linkedin').value.trim()));
  if (card === 'location') { const z = $('timezone').value.trim(); let good = !z; try { if (z) { new Intl.DateTimeFormat('en', { timeZone:z }); good = true; } } catch (e) {} mark('timezone', !good); }
  return ok;
}
async function saveCard(card) {
  if (!validate(card)) { toast('Check the highlighted field', true); return; }
  const now = collect(card), orig = JSON.parse(document.querySelector(`[data-card="${card}"]`)._orig || '{}');
  const patch = {}; Object.keys(now).forEach(k => { if (JSON.stringify(now[k]) !== JSON.stringify(orig[k])) patch[k] = now[k]; });
  if (!Object.keys(patch).length) return;
  const btn = document.querySelector(`[data-save="${card}"]`); btn.disabled = true; btn.textContent = 'Saving…';
  const { error } = await dbClient.from('profiles').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', USER.id);
  btn.textContent = 'Save changes';
  if (error) {
    const missing = /column|schema cache/i.test(error.message || '');
    toast(missing ? 'These fields need the database update: run smartuna_patch_profile_fields.sql' : 'Could not save: ' + error.message, true);
    changed(card); return;
  }
  Object.assign(P, patch);
  document.querySelector(`[data-card="${card}"]`)._orig = JSON.stringify(collect(card));
  changed(card);
  const s = document.querySelector(`[data-card="${card}"] .saved`); if (s) { s.classList.add('show'); setTimeout(() => s.classList.remove('show'), 2200); }
  if (card === 'general') paintAvatars();
  if (card === 'formats' || card === 'location') SmtPrefs.set({ weight_unit:val('weight_unit'), number_format:val('number_format'), date_format:val('date_format'), timezone:P.timezone || '' });
}

/* ---------- avatars and account ---------- */
function initials() {
  const f = ($('firstName').value || P.first_name || '').trim(), l = ($('lastName').value || P.last_name || '').trim();
  return ((f[0] || '') + (l[0] || '')).toUpperCase() || (USER.email || '?').slice(0, 2).toUpperCase();
}
function paintAvatars() {
  const color = $('swatches').dataset.v || COLORS[0], ini = initials();
  ['sidebarAvatar', 'photoAvatar'].forEach(id => {
    const el = $(id);
    if (P.photo_url) { el.innerHTML = `<img src="${esc(P.photo_url)}" alt="">`; el.style.background = 'transparent'; }
    else { el.textContent = ini; el.style.background = color; }
  });
  $('removePhotoBtn').classList.toggle('hidden', !P.photo_url);
  const name = [P.first_name, P.last_name].filter(Boolean).join(' ') || (USER.email || '').split('@')[0];
  $('sidebarName').textContent = name; $('sidebarEmail').textContent = USER.email || '';
}
['firstName', 'lastName'].forEach(id => $(id).addEventListener('input', paintAvatars));
async function paintAccount() {
  $('userEmail').textContent = USER.email || '—';
  const ok = !!(USER.email_confirmed_at || USER.confirmed_at);
  $('emailBadge').innerHTML = ok ? '<span class="badge ok">Verified</span>' : '<span class="badge warn">Not verified</span>';
  $('verifyBtn').classList.toggle('hidden', ok);
  $('emailPending').textContent = USER.new_email ? `Waiting for you to confirm ${USER.new_email}. Open the link we sent there.` : '';
  const sys = P.role ? P.role.charAt(0).toUpperCase() + P.role.slice(1) : 'Member';
  $('userRole').textContent = sys + (P.position ? ' · ' + P.position : ''); $('roleBadge').textContent = sys;
  try {
    const { data } = await dbClient.from('company_members').select('*').eq('user_id', USER.id);
    const m = (data || []).find(x => x.company_id === P.company_id) || (data || [])[0];
    const r = m && (m.company_role || m.role);
    if (r) { const t = ({ company_admin:'Company administrator', contributor:'Contributor', member:'Member' })[r] || r; $('roleBadge').textContent = t; $('userRole').textContent = t + (P.position ? ' · ' + P.position : ''); }
  } catch (e) {}
  $('lastSignIn').textContent = USER.last_sign_in_at ? 'Last signed in ' + new Date(USER.last_sign_in_at).toLocaleString('en-GB', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }) : '';
  $('thisDevice').textContent = 'This device · ' + device();
}
function device() {
  const u = navigator.userAgent, b = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Browser';
  const o = /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : '';
  return [b, o].filter(Boolean).join(' on ');
}

/* ---------- email ---------- */
async function resendVerify() {
  const { error } = await dbClient.auth.resend({ type:'signup', email: USER.email });
  toast(error ? 'Could not send: ' + error.message : 'Verification link sent to ' + USER.email, !!error);
}
async function updateEmail() {
  const e = $('newEmail').value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { toast('Enter a valid email address', true); return; }
  if (e.toLowerCase() === (USER.email || '').toLowerCase()) { toast('That is already your email', true); return; }
  const { error } = await dbClient.auth.updateUser({ email: e });
  if (error) { toast('Could not change email: ' + error.message, true); return; }
  closeModal('emailModal'); toast('Link sent to ' + e + '. Open it to finish the change.');
  const { data } = await dbClient.auth.getUser(); if (data && data.user) { USER = data.user; paintAccount(); }
}

/* ---------- password ---------- */
const RULES = [['8+ characters', p => p.length >= 8], ['a letter', p => /[a-z]/i.test(p)], ['a number', p => /\d/.test(p)], ['upper and lower case', p => /[a-z]/.test(p) && /[A-Z]/.test(p)], ['a symbol', p => /[^a-z0-9]/i.test(p)]];
function pwCheck() {
  const p = $('newPassword').value, c = $('confirmPassword').value, met = RULES.map(([, f]) => f(p));
  const score = p ? met.filter(Boolean).length : 0;
  $('pwMeter').style.width = (score / RULES.length * 100) + '%';
  $('pwMeter').style.background = score <= 2 ? 'var(--bad)' : score <= 3 ? 'var(--warn)' : 'var(--ok)';
  $('pwRules').innerHTML = RULES.map(([t], i) => `<span class="${met[i] ? 'ok' : ''}">${met[i] ? '<svg class="i" viewBox="0 0 24 24" style="width:12px;height:12px"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}${t}</span>`).join('');
  const mismatch = !!c && c !== p; $('pwMismatch').classList.toggle('hidden', !mismatch);
  $('pwBtn').disabled = !($('currentPassword').value && met[0] && met[1] && met[2] && c && !mismatch);
}
async function changePassword() {
  const cur = $('currentPassword').value, next = $('newPassword').value;
  if (cur === next) { toast('The new password is the same as the current one', true); return; }
  const btn = $('pwBtn'); btn.disabled = true; btn.textContent = 'Updating…';
  // Supabase checks the current password itself, as part of the change (Auth setting "Require current password")
  const { error } = await dbClient.auth.updateUser({ password: next, current_password: cur });
  btn.textContent = 'Update password';
  if (error) {
    const m = error.message || '', code = error.code || '';
    const msg = /required/i.test(m) && /current password/i.test(m) ? 'This page is using an old copy of the sign-in library. Reload the page (Ctrl+F5) and try again.'
      : /current.?password|invalid.*credential|incorrect/i.test(m + ' ' + code) ? 'The current password is not right'
      : /weak|pwned|leaked/i.test(m + ' ' + code) ? 'That password is too easy to guess. Try a longer one.'
      : /same.?password|different from the old/i.test(m + ' ' + code) ? 'The new password is the same as the current one'
      : /reauth|nonce/i.test(m + ' ' + code) ? 'Your project asks for a code by email to change the password. Contact support.'
      : 'Could not update: ' + m;
    toast(msg, true); if (/current password is not right/.test(msg)) $('currentPassword').focus();
    pwCheck(); return;
  }
  ['currentPassword', 'newPassword', 'confirmPassword'].forEach(id => $(id).value = ''); pwCheck();
  toast('Password updated');
}
async function signOutOthers() {
  const { error } = await dbClient.auth.signOut({ scope:'others' });
  toast(error ? 'Could not sign out other devices: ' + error.message : 'Signed out on every other device', !!error);
}

/* ---------- location preview ---------- */
function useDeviceTz() { $('timezone').value = Intl.DateTimeFormat().resolvedOptions().timeZone; changed('location'); tzPreview(); }
function tzPreview() {
  const z = $('timezone').value.trim(); let now = '';
  try { now = new Date().toLocaleString('en-GB', { timeZone: z || undefined, weekday:'short', hour:'2-digit', minute:'2-digit' }); } catch (e) { now = ''; }
  const days = [...$('days').querySelectorAll('button.on')].map(b => b.dataset.d), s = $('workStart').value, e = $('workEnd').value;
  let avail = '';
  if (now && days.length && s && e) {
    const [wd, hm] = [now.split(' ')[0].replace(',', ''), now.slice(-5)];
    const inDay = days.includes(wd), inHours = s < e ? hm >= s && hm < e : hm >= s || hm < e;
    avail = inDay && inHours ? 'available now' : 'outside working hours now';
  }
  const daysTxt = days.length === 7 ? 'every day' : days.length ? (days.join(' ') === 'Mon Tue Wed Thu Fri' ? 'Mon–Fri' : days.join(', ')) : '';
  $('tzPreview').innerHTML = [now ? `<div><span>Your time </span>${esc(now)}</div>` : '', daysTxt || (s && e) ? `<div><span>Works </span>${esc([daysTxt, s && e ? s + '–' + e : ''].filter(Boolean).join(' · '))}</div>` : '', avail ? `<div><span>So </span>${avail}</div>` : ''].join('') || '<span>Set a time zone and working hours to show partners when you are available</span>';
}

/* ---------- formats preview ---------- */
function fmtPreview() {
  const old = { ...SmtPrefs.get() }, tmp = {};
  document.querySelectorAll('#section-formats .pills').forEach(p => tmp[p.dataset.f] = p.dataset.v);
  SmtPrefs.set(tmp);
  const out = `<div><span>Catch </span>${SmtPrefs.weight(18250)}</div><div><span>Value </span>${SmtPrefs.number(45210.5, 2)} USD</div><div><span>Landed </span>${SmtPrefs.date('2026-12-25')}</div>`;
  SmtPrefs.set(old);
  $('fmtPreview').innerHTML = out;
}

/* ---------- organisations ---------- */
let ORGS_DONE = false;
async function loadOrgs() {
  if (ORGS_DONE) return; ORGS_DONE = true;
  const host = $('orgHost');
  const ids = new Set(); const roles = {};
  if (P.company_id) ids.add(P.company_id);
  try { const { data } = await dbClient.from('company_members').select('*').eq('user_id', USER.id); (data || []).forEach(m => { if ((m.status || 'active') === 'active') { ids.add(m.company_id); roles[m.company_id] = m.company_role || m.role; } }); } catch (e) {}
  if (!ids.size) { host.innerHTML = `<div class="profile-card"><div class="empty">You don't belong to an organisation yet.<br>Ask your administrator for the organisation's code, or to add you.</div></div>`; return; }
  const { data: cos } = await dbClient.from('companies').select('*').in('id', [...ids]);
  const RL = { company_admin:'Company administrator', contributor:'Contributor', member:'Member' };
  host.innerHTML = (cos || []).sort((a, b) => (b.id === P.company_id) - (a.id === P.company_id)).map(c => `
    <div class="profile-card">
      <div class="org" style="padding:0;border:0">
        <span class="org-ic"><svg class="i" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5"/></svg></span>
        <div><div class="org-n">${esc(c.company_name || 'Organisation')}</div><div class="org-s">${esc([RL[roles[c.id]] || roles[c.id] || 'Member', c.country].filter(Boolean).join(' · '))}</div></div>
        ${c.id === P.company_id ? '<span class="badge">Main</span>' : ''}
      </div>
      ${c.company_code ? `<div class="info-row" style="background:var(--accent-soft);border-radius:12px;padding:12px 14px">
        <div><span class="lbl">Organisation code</span><div class="code">${esc(c.company_code)}</div><div class="info-hint" style="margin-top:2px">Colleagues use it to join this organisation when they register</div></div>
        <button class="btn sm" type="button" onclick="copyText('${esc(c.company_code)}','Code copied')">Copy</button></div>` : ''}
      <div class="kv">${[['Industry', c.industry], ['Country', c.country], ['GLN', c.gln], ['Website', c.website], ['Address', c.address]].filter(([, v]) => v).map(([k, v]) => `<div>${k}</div><div>${esc(v)}</div>`).join('')}</div>
      <div><a class="btn sm" href="organisation.html${c.id ? '?id=' + encodeURIComponent(c.id) : ''}">Open organisation</a></div>
    </div>`).join('') || `<div class="profile-card"><div class="empty">The organisation details could not be loaded.</div></div>`;
}

/* ---------- activity: your notifications, newest first ---------- */
let ACT_DONE = false;
async function loadActivity() {
  if (ACT_DONE) return; ACT_DONE = true;
  const host = $('actHost'); let rows = [];
  try { const { data, error } = await dbClient.schema('smartuna').from('notifications').select('*').eq('user_id', USER.id).order('created_at', { ascending:false }).limit(40); if (error) throw error; rows = data || []; }
  catch (e) { rows = null; }
  const IC = { docs:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', shipment:'<path d="M2 16h20l-2 4H4zM6 16V9h8v7M14 11h4l2 5"/>', message:'<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>' };
  const ago = t => { const s = (Date.now() - new Date(t)) / 1000; return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : s < 604800 ? Math.floor(s / 86400) + ' d ago' : new Date(t).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }); };
  const items = (rows || []).map(n => { const tag = n.link ? 'a' : 'div';
    return `<${tag} class="act"${n.link ? ` href="${esc(n.link)}"` : ''}><span class="act-ic${n.read_at ? '' : ' new'}"><svg class="i" viewBox="0 0 24 24">${IC[n.kind] || IC[/ship/.test(n.kind || '') ? 'shipment' : /msg|message/.test(n.kind || '') ? 'message' : 'docs']}</svg></span>
      <div><div class="act-t">${esc(n.title || 'Notification')}</div>${n.body ? `<div class="act-b">${esc(n.body)}</div>` : ''}</div><span class="act-d">${ago(n.created_at)}</span></${tag}>`; });
  const acct = [USER.last_sign_in_at ? `<div class="act"><span class="act-ic"><svg class="i" viewBox="0 0 24 24"><path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg></span><div><div class="act-t">Signed in</div><div class="act-b">${esc(device())}</div></div><span class="act-d">${ago(USER.last_sign_in_at)}</span></div>` : '',
                USER.created_at ? `<div class="act"><span class="act-ic"><svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg></span><div><div class="act-t">Joined SmarTuna</div></div><span class="act-d">${ago(USER.created_at)}</span></div>` : ''];
  host.innerHTML = (rows === null ? '<div class="empty" style="padding:14px">Notifications aren\'t set up in this project yet, so only your sign-ins are shown.</div>' : !items.length ? '<div class="empty" style="padding:14px">Nothing yet. Requests, shipments and messages that involve you will show here.</div>' : items.join('')) + acct.join('');
}

/* ---------- photo ---------- */
let cropper = null;
function handlePhotoUpload(ev) {
  const f = ev.target.files[0]; if (!f) return;
  if (f.size > 15 * 1024 * 1024) { toast('That photo is larger than 15 MB', true); ev.target.value = ''; return; }
  const r = new FileReader();
  r.onload = e => { $('cropImage').src = e.target.result; openModal('cropModal'); if (cropper) cropper.destroy();
    cropper = new Cropper($('cropImage'), { aspectRatio:1, viewMode:1, dragMode:'move', autoCropArea:1, restore:false, guides:true, center:true, highlight:false, toggleDragModeOnDblclick:false }); };
  r.readAsDataURL(f);
}
function closeCropModal() { closeModal('cropModal'); if (cropper) { cropper.destroy(); cropper = null; } $('photoFileInput').value = ''; }
async function applyCrop() {
  if (!cropper) return;
  const btn = $('btnApplyCrop'); btn.textContent = 'Uploading…'; btn.disabled = true;
  cropper.getCroppedCanvas({ width:320, height:320 }).toBlob(async blob => {
    const path = `${USER.id}/avatar.jpg`;
    const { error } = await dbClient.storage.from('profile-photos').upload(path, blob, { upsert:true, contentType:'image/jpeg' });
    btn.textContent = 'Use photo'; btn.disabled = false;
    if (error) { toast('Photo upload failed: ' + error.message, true); return; }
    const url = dbClient.storage.from('profile-photos').getPublicUrl(path).data.publicUrl + '?t=' + Date.now();
    const { error: e2 } = await dbClient.from('profiles').update({ photo_url:url }).eq('id', USER.id);
    if (e2) { toast('Could not save the photo: ' + e2.message, true); return; }
    P.photo_url = url; paintAvatars(); closeCropModal(); toast('Photo updated');
  }, 'image/jpeg', 0.9);
}
async function removePhoto() {
  const { error } = await dbClient.from('profiles').update({ photo_url:null }).eq('id', USER.id);
  if (error) { toast('Could not remove the photo: ' + error.message, true); return; }
  dbClient.storage.from('profile-photos').remove([`${USER.id}/avatar.jpg`]).then(() => {}, () => {});
  P.photo_url = null; paintAvatars(); toast('Photo removed');
}

/* ---------- small helpers ---------- */
function openModal(id) { $(id).classList.remove('hidden'); const f = $(id).querySelector('input'); if (f) setTimeout(() => f.focus(), 50); }
function closeModal(id) { $(id).classList.add('hidden'); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal-overlay:not(.hidden)').forEach(m => m.id === 'cropModal' ? closeCropModal() : closeModal(m.id)); });
document.querySelectorAll('.modal-overlay').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.id === 'cropModal' ? closeCropModal() : closeModal(m.id); }));
function copyText(t, msg) { navigator.clipboard.writeText(t).then(() => toast(msg || 'Copied'), () => toast('Copy failed', true)); }
function toast(msg, bad) {
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
  $('toastContainer').appendChild(t); setTimeout(() => t.remove(), bad ? 4200 : 2600);
}
