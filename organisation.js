/* ============================================================
   PROJECT MANHATTAN — organisation.js
   ============================================================ */

const SUPABASE_URL = 'https://enbdaajcromxmhgcverp.supabase.co';
const SUPABASE_KEY = 'sb_publishable_NxQj3wE3UqijQVwwUNCfxg_f2uFLRz5';
const dbClient = window._sharedSupabase || (window._sharedSupabase = supabase.createClient(SUPABASE_URL, SUPABASE_KEY));

let currentUser = null;
let currentProfile = null;
let allCompanies = [];
let selectedCompanyId = null;
let isEditMode = false;
let allCountries = [];

// All supported certifications
const CERT_TYPES = [
  // ── Food Safety ──
  { key: 'HACCP',        label: 'HACCP / Food Safety Plan',             group: 'Food Safety' },
  { key: 'BRC',          label: 'BRC / BRCGS (British Retail Consortium)', group: 'Food Safety' },
  { key: 'IFS',          label: 'IFS Food (International Featured Standards)', group: 'Food Safety' },
  { key: 'ISO22000',     label: 'ISO 22000 (Food Safety Management)',   group: 'Food Safety' },
  { key: 'SQF',          label: 'SQF (Safe Quality Food)',              group: 'Food Safety' },
  { key: 'GFSI',         label: 'GFSI Benchmarked Scheme',              group: 'Food Safety' },
  // ── Sustainability ──
  { key: 'MSC_CoC',      label: 'MSC CoC (Chain of Custody)',           group: 'Sustainability' },
  { key: 'ASC_CoC',      label: 'ASC CoC (Chain of Custody)',           group: 'Sustainability' },
  { key: 'BAP',          label: 'BAP (Best Aquaculture Practices)',      group: 'Sustainability' },
  { key: 'GLOBALG_AP',   label: 'GLOBALG.A.P',                          group: 'Sustainability' },
  { key: 'Friend_of_Sea',label: 'Friend of the Sea',                    group: 'Sustainability' },
  { key: 'Organic_EU',   label: 'Organic EU',                           group: 'Sustainability' },
  { key: 'Fairtrade',    label: 'Fairtrade',                            group: 'Sustainability' },
  // ── Regulatory ──
  { key: 'EU_Approved',  label: 'EU Facility Approval',                 group: 'Regulatory' },
  { key: 'UK_Approved',  label: 'UK Facility Approval',                 group: 'Regulatory' },
  { key: 'IFTP',         label: 'NOAA IFTP (International Fisheries Trade Permit)', group: 'Regulatory' },
  { key: 'FSVP',         label: 'FSVP (Foreign Supplier Verification Program)', group: 'Regulatory' },
  { key: 'FSMA',         label: 'FSMA 204 Registration',                group: 'Regulatory' },
  // ── Dietary / Religious ──
  { key: 'Halal',        label: 'Halal Certified',                      group: 'Dietary' },
  { key: 'Kosher',       label: 'Kosher Certified',                     group: 'Dietary' },
];

// ── AUTH ──────────────────────────────────────────────────────
async function checkAuth() {
  const { data: { session } } = await dbClient.auth.getSession();
  if (!session) { window.location.href = 'login.html'; return null; }
  return session;
}

async function handleLogout() {
  await dbClient.auth.signOut();
  window.location.href = 'login.html';
}

function toggleNavDropdown() {
  document.getElementById('navDropdown').classList.toggle('open');
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.topbar-right')) {
    document.getElementById('navDropdown')?.classList.remove('open');
  }
});


// ── INIT ──────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  const session = await checkAuth();
  if (!session) return;

  currentUser = session.user;

  const { data: profile } = await dbClient
    .from('profiles')
    .select('*')
    .eq('id', currentUser.id)
    .single();

  currentProfile = profile;

  const email = currentUser.email || '';
  const avatarColor = profile?.avatar_color || '#2f6fed';
  const firstName = profile?.first_name || email.split('@')[0];
  const initials = (firstName.charAt(0) + (profile?.last_name ? profile.last_name.charAt(0) : '')).toUpperCase();

  setNavAvatar(document.getElementById('navAvatar'), profile?.photo_url, initials, avatarColor);
  document.getElementById('navEmail').textContent = email;
  document.getElementById('navFirstName').textContent = getGreeting(firstName);

  const isAdminOrOperator = ['admin', 'operator'].includes(profile?.role);

  // Set home link based on role
  setHomeLink(profile?.role);

  if (isAdminOrOperator) {
    document.getElementById('pageTitle').textContent = 'Organisation';
    document.getElementById('btnCreateCompany').classList.remove('hidden');
    document.getElementById('adminView').classList.remove('hidden');
    await loadCountries();
    await loadAllCompanies();
  } else {
    document.getElementById('pageTitle').textContent = 'Your Organisation';
    document.getElementById('userView').classList.remove('hidden');
    await loadCountries();
    await loadUserOrganisation(profile);
  }

  document.getElementById('loadingState').style.display = 'none';
  document.getElementById('pageContent').classList.remove('hidden');

  // Init cert form list
  renderCertFormList();
});

// ── ADMIN VIEW ────────────────────────────────────────────────
async function loadAllCompanies() {
  const { data, error } = await dbClient
    .from('companies')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) { console.error(error); return; }

  allCompanies = data || [];
  document.getElementById('pageSubtitle').textContent = `${allCompanies.length} organisation${allCompanies.length !== 1 ? 's' : ''}`;
  applyCompanyFilters();
}

function renderCompaniesGrid(companies) {
  const grid = document.getElementById('companiesGrid');
  if (!companies.length) {
    grid.innerHTML = '<p class="no-data">No organisations found. Add one to get started.</p>';
    return;
  }
  grid.innerHTML = companies.map((c, i) => `
    <div class="company-card" style="animation-delay:${Math.min(i,20)*30}ms" onclick="openCompanyDetail('${c.id}')">
      <div class="company-card-header">
        ${c.photo_url
          ? `<img src="${c.photo_url}" alt="" style="width:46px; height:46px; border-radius:50%; object-fit:cover;" />`
          : `<div class="company-card-icon">${(c.company_name || 'O').charAt(0).toUpperCase()}</div>`
        }
        <span class="status-badge ${c.status || 'pending'}">${c.status || 'pending'}</span>
      </div>
      <div>
        <div class="company-card-name">${c.company_name || '—'}</div>
        <div class="company-card-industry">  
          ${c.industry || 'No industry specified'}
        </div>
      </div>
      <div class="company-card-meta">
        ${c.company_code ? `<span class="meta-chip code" onclick="event.stopPropagation(); navigator.clipboard.writeText('${c.company_code}'); showToast('Company code copied', 'success')" title="Click to copy">${c.company_code}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1"/></svg></span>` : ''}
        ${c.country ? `<span class="meta-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>${c.country}</span>` : ''}
        ${c.gln ? `<span class="meta-chip">GLN: ${c.gln}</span>` : ''}
        ${c.email ? `<span class="meta-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/></svg>${c.email}</span>` : ''}
      </div>
    </div>
  `).join('');
}

let _orgQuery = '', _orgStatus = '';
function applyCompanyFilters() {
  const q = _orgQuery;
  renderCompaniesGrid(allCompanies.filter(c =>
    (!_orgStatus || c.status === _orgStatus) && (!q ||
    (c.company_name || '').toLowerCase().includes(q) ||
    (c.industry || '').toLowerCase().includes(q) ||
    (c.country || '').toLowerCase().includes(q) ||
    (c.gln || '').toLowerCase().includes(q))
  ));
}
function filterCompanies(query) { _orgQuery = (query || '').toLowerCase(); applyCompanyFilters(); }
function filterCompaniesByStatus(status) { _orgStatus = status || ''; applyCompanyFilters(); }

// ── COUNTRIES ─────────────────────────────────────────────────
async function loadCountries() {
  const { data } = await dbClient
    .from('countries')
    .select('country, alpha2, alpha3, numeric')
    .order('country');
  allCountries = data || [];
  buildCountryDropdown('fcCountry');
}

function buildCountryDropdown(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  sel.innerHTML = '<option value="">Select country</option>';
  allCountries.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.alpha2;
    opt.textContent = `${c.country} (${c.alpha2})`;
    sel.appendChild(opt);
  });
}

// ── INDUSTRY OTHER TOGGLE ─────────────────────────────────────
function handleIndustryChange(selectEl) {
  const otherField = document.getElementById('fcIndustryOther');
  if (!otherField) return;
  if (selectEl.value === 'Other') {
    otherField.classList.remove('hidden');
    otherField.required = true;
  } else {
    otherField.classList.add('hidden');
    otherField.required = false;
    otherField.value = '';
  }
}

// ── COMPANY PHOTO UPLOAD ──────────────────────────────────────
async function handleCompanyPhotoUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    const preview = document.getElementById('companyPhotoPreview');
    if (preview) {
      preview.innerHTML = `<img src="${e.target.result}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" />`;
    }
  };
  reader.readAsDataURL(file);
}

async function uploadCompanyPhoto(companyId) {
  const input = document.getElementById('companyPhotoInput');
  if (!input?.files[0]) return null;

  const file = input.files[0];
  const ext = file.name.split('.').pop();
  const fileName = `${companyId}/logo_${Date.now()}.${ext}`;

  // Remove old photos first
  const { data: oldFiles } = await dbClient.storage
    .from('company-photo')
    .list(companyId);
  if (oldFiles?.length) {
    await dbClient.storage
      .from('company-photo')
      .remove(oldFiles.map(f => `${companyId}/${f.name}`));
  }

  const { error } = await dbClient.storage
    .from('company-photo')
    .upload(fileName, file);

  if (error) { console.error('Photo upload failed:', error); return null; }

  const { data: urlData } = dbClient.storage
    .from('company-photo')
    .getPublicUrl(fileName);

  return urlData.publicUrl;
}

// ── FIRST USER ASSIGNMENT ─────────────────────────────────────
async function assignFirstUser(companyId) {
  const email = document.getElementById('firstUserEmail')?.value.trim();
  const password = document.getElementById('firstUserPassword')?.value.trim();
  const firstName = document.getElementById('firstUserFirstName')?.value.trim();
  const lastName = document.getElementById('firstUserLastName')?.value.trim();
  const position = document.getElementById('firstUserPosition')?.value.trim();

  if (!email) return;
  if (!password || password.length < 6) {
    showToast('Please enter a password (min 6 characters) for the first user.', 'error');
    return;
  }

  const { data: existingProfiles } = await dbClient
    .from('profiles')
    .select('id')
    .eq('email', email)
    .limit(1);

  let userId = existingProfiles?.[0]?.id;

  if (!userId) {
    const { data: { session } } = await dbClient.auth.getSession();
    const response = await fetch(`${SUPABASE_URL}/functions/v1/create-user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
body: JSON.stringify({
        email, password,
        first_name: firstName,
        last_name: lastName,
        position,
        role: 'user',
        company_id: companyId
      })
    });

    const result = await response.json();
    if (result.error) { showToast(`Failed to create first user: ${result.error}`, 'error'); return; }
    userId = result.user_id;
  }

  await dbClient.from('company_members').insert({
    company_id: companyId,
    user_id: userId,
    company_role: 'company_admin',
    status: 'active'
  });

  await dbClient.from('profiles').update({ company_id: companyId }).eq('id', userId);
  showToast(`First user ${email} added as Company Administrator!`, 'success');
}

// ── USER VIEW ─────────────────────────────────────────────────
async function loadUserOrganisation(profile) {
  if (!profile?.company_id) {
    document.getElementById('userOrgInfo').innerHTML = '<p class="no-data">You are not assigned to any organisation yet.<br/>Contact your administrator.</p>';
    return;
  }

  const { data: company } = await dbClient
    .from('companies')
    .select('*')
    .eq('id', profile.company_id)
    .single();

  if (!company) return;

  const { data: membership } = await dbClient
    .from('company_members')
    .select('company_role')
    .eq('company_id', profile.company_id)
    .eq('user_id', currentUser.id)
    .single();

  if (membership?.company_role === 'company_admin') {
    document.getElementById('btnInviteMember').classList.remove('hidden');
  }

  document.getElementById('userOrgInfo').innerHTML = `
    <div style="display:flex; align-items:center; gap:12px; margin-bottom:8px;">
      ${company.photo_url
        ? `<img src="${company.photo_url}" alt="" style="width:56px; height:56px; border-radius:50%; object-fit:cover;" />`
        : `<div class="company-card-icon" style="width:52px; height:52px; font-size:22px;">${company.company_name.charAt(0).toUpperCase()}</div>`
      }
      <div>
        <div class="org-info-name">${company.company_name}</div>
        <span class="status-badge ${company.status}">${company.status}</span>
      </div>
    </div>
    ${company.industry ? `<div class="org-info-row"><span class="org-info-label">Industry</span><span class="org-info-value">${company.industry}</span></div>` : ''}
    ${company.gln ? `<div class="org-info-row"><span class="org-info-label">GLN</span><span class="org-info-value">${company.gln}</span></div>` : ''}
    ${company.pgln ? `<div class="org-info-row"><span class="org-info-label">PGLN</span><span class="org-info-value">${company.pgln}</span></div>` : ''}
    ${company.email ? `<div class="org-info-row"><span class="org-info-label">Email</span><span class="org-info-value">${company.email}</span></div>` : ''}
    ${company.phone ? `<div class="org-info-row"><span class="org-info-label">Phone</span><span class="org-info-value">${company.phone}</span></div>` : ''}
    ${company.website ? `<div class="org-info-row"><span class="org-info-label">Website</span><span class="org-info-value"><a href="${company.website}" target="_blank" >${company.website}</a></span></div>` : ''}
    ${company.address ? `<div class="org-info-row"><span class="org-info-label">Address</span><span class="org-info-value">${company.address}</span></div>` : ''}
    ${company.country ? `<div class="org-info-row"><span class="org-info-label">Country</span><span class="org-info-value">${company.country}</span></div>` : ''}
    ${company.coordinates ? `<div class="org-info-row"><span class="org-info-label">Coordinates</span><span class="org-info-value">${company.coordinates.lat}, ${company.coordinates.lng}</span></div>` : ''}
  `;

  await loadMembers(profile.company_id);
  await loadAssociatedOrgs(profile.company_id);
  loadSites(profile.company_id, document.getElementById('sitesList')).then(() => siteGlide(document.getElementById('stPills')));
}

async function loadMembers(companyId) {
  const { data: members } = await dbClient
    .from('company_members')
    .select('*')
    .eq('company_id', companyId);

  const container = document.getElementById('membersList');
  if (!members?.length) { container.innerHTML = '<p class="no-data">No members yet.</p>'; return; }

  const userIds = members.map(m => m.user_id);
  const { data: profiles } = await dbClient
    .from('profiles')
    .select('id, first_name, last_name, avatar_color, email, photo_url')
    .in('id', userIds);

  const profileMap = {};
  profiles?.forEach(p => profileMap[p.id] = p);

  container.innerHTML = members.map(m => {
    const p = profileMap[m.user_id];
    const name = [p?.first_name, p?.last_name].filter(Boolean).join(' ') || 'Unknown';
    return `
      <div class="member-row">
        <div class="member-avatar" style="background:${p?.photo_url ? 'transparent' : (p?.avatar_color || '#2f6fed')}; overflow:hidden;">
          ${p?.photo_url 
            ? `<img src="${p.photo_url}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" />`
            : name.substring(0,2).toUpperCase()}
        </div>
        <div class="member-info">
          <div class="member-name">${name}</div>
          <div class="member-email">${p?.email || '—'}</div>
        </div>
        <span class="member-role-badge ${m.company_role}">${formatRole(m.company_role)}</span>
      </div>`;
  }).join('');
}

async function loadAssociatedOrgs(companyId) {
  const { data: associations } = await dbClient
    .from('company_associations')
    .select('*, associated:associated_company_id(id, company_name, industry, country, status)')
    .eq('company_id', companyId);

  const section = document.getElementById('associatedSection');
  const grid = document.getElementById('associatedGrid');

  if (!associations?.length) { section.classList.add('hidden'); return; }

  section.classList.remove('hidden');
  grid.innerHTML = associations.map(a => {
    const c = a.associated;
    return `
      <div class="company-card" style="cursor:default;">
        <div class="company-card-header">
          <div class="company-card-icon">${(c.company_name || 'O').charAt(0).toUpperCase()}</div>
          <span class="status-badge ${c.status}">${c.status}</span>
        </div>
        <div class="company-card-name">${c.company_name}</div>
        <div class="company-card-industry">${c.industry || '—'}</div>
      </div>`;
  }).join('');
}

// ── COMPANY DETAIL MODAL ──────────────────────────────────────
async function openCompanyDetail(companyId) {
  selectedCompanyId = companyId;
  const company = allCompanies.find(c => c.id === companyId);
  if (!company) return;

  document.getElementById('companyDetailTitle').textContent = 'Organisation details';

  // Build company avatar/photo
  const photoHtml = company.photo_url
    ? `<img src="${company.photo_url}" alt="" />`
    : `<div class="davatar">${(company.company_name || 'O').charAt(0).toUpperCase()}</div>`;

// Load members
  const { data: rawMembers } = await dbClient
    .from('company_members')
    .select('*')
    .eq('company_id', companyId);

  const memberUserIds = rawMembers?.map(m => m.user_id) || [];
  const { data: memberProfiles } = memberUserIds.length ? await dbClient
    .from('profiles')
    .select('id, first_name, last_name, avatar_color')
    .in('id', memberUserIds) : { data: [] };

  const memberProfileMap = {};
  memberProfiles?.forEach(p => memberProfileMap[p.id] = p);

  const members = rawMembers?.map(m => ({ ...m, profile: memberProfileMap[m.user_id] })) || [];

  // Load active certifications
  const { data: certs } = await dbClient
    .from('organisation_certifications')
    .select('*')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .order('cert_type');

const membersList = members?.length
    ? members.map(m => {
        const p = m.profile;
        const name = [p?.first_name, p?.last_name].filter(Boolean).join(' ') || 'Unknown';
        return `<div class="member-row">
          <div class="member-avatar" style="background:${p?.avatar_color || '#2f6fed'}; width:32px; height:32px; font-size:11px;">${name.substring(0,2).toUpperCase()}</div>
          <div class="member-info"><div class="member-name">${name}</div></div>
          <span class="member-role-badge ${m.company_role}">${formatRole(m.company_role)}</span>
        </div>`;
      }).join('')
    : '<p class="no-data">No members yet.</p>';

  const certsList = certs?.length
    ? certs.map(cert => {
        const certLabel = CERT_TYPES.find(c => c.key === cert.cert_type)?.label || cert.cert_type;
        return `<div class="dcert">
          <div style="min-width:0;">
            <div class="dcert-t">${certLabel}</div>
            <div class="dcert-m">${cert.cert_number ? cert.cert_number + ' · ' : ''}${formatCertDate(cert.start_date)} → ${formatCertDate(cert.end_date)}</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="status-badge active">Active</span>
            <button class="cert-history-btn" onclick="viewCertHistory('${companyId}', '${cert.cert_type}', '${certLabel}')">View History</button>
          </div>
        </div>`;
      }).join('')
    : '<p class="no-data">No certifications recorded.</p>';

  const contact = [
    company.email ? `<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/></svg><span>${company.email}</span></div>` : '',
    company.phone ? `<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"/></svg><span>${company.phone}</span></div>` : '',
    company.website ? `<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg><a href="${company.website}" target="_blank" rel="noopener">${company.website}</a></div>` : '',
    company.address ? `<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg><span>${company.address}</span></div>` : '',
    company.coordinates ? `<div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 010 20M12 2a15 15 0 000 20"/></svg><span style="font-family:var(--mono);font-size:12px;">${company.coordinates.lat}, ${company.coordinates.lng}</span></div>` : '',
  ].join('');

  document.getElementById('companyDetailContent').innerHTML = `
    <div class="dhead">
      ${photoHtml}
      <div style="min-width:0;">
        <div class="dname">${company.company_name}</div>
        <div class="dchips">
          <span class="status-badge ${company.status}">${company.status}</span>
          ${company.industry ? `<span class="meta-chip">${company.industry}</span>` : ''}
          ${company.country ? `<span class="meta-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>${company.country}</span>` : ''}
          ${company.company_code ? `<span class="meta-chip code" onclick="navigator.clipboard.writeText('${company.company_code}'); showToast('Company code copied', 'success')" title="Click to copy">${company.company_code}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1"/></svg></span>` : ''}
          ${company.gln ? `<span class="meta-chip" style="font-family:var(--mono);">GLN ${company.gln}</span>` : ''}
          ${company.pgln ? `<span class="meta-chip" style="font-family:var(--mono);">PGLN ${company.pgln}</span>` : ''}
        </div>
      </div>
    </div>
    ${contact ? `<div class="dcontact">${contact}</div>` : ''}
    ${company.notes ? `<div class="dnotes">${company.notes}</div>` : ''}
    <div class="dsec">
      <div><h4>Members</h4>${membersList}</div>
      <div><h4>Certifications &amp; compliance</h4>${certsList}</div>
    </div>
    <div class="dsites" style="margin-top:18px"><div class="card-header-row" style="margin-bottom:0"><h4 style="margin:0">Sites</h4>
      <div class="st-pills"><span class="glide"></span><button class="on" data-k="">All</button><button data-k="processing_plant">Plants</button><button data-k="cold_storage">Cold storage</button><button data-k="warehouse">Warehouses</button></div></div>
      <div id="detailSites" data-sites><div class="sites-empty">Loading sites…</div></div></div>
  `;
  loadSites(companyId, document.getElementById('detailSites')).then(() => siteGlide(document.querySelector('#companyDetailContent .st-pills')));

  const suspendBtn = document.getElementById('btnSuspendCompany');
  if (company.status === 'suspended') {
    suspendBtn.textContent = 'Activate';
    suspendBtn.className = 'btn-save-modal activate';
  } else {
    suspendBtn.textContent = 'Suspend';
    suspendBtn.className = 'btn-save-modal suspend';
  }

  document.getElementById('companyDetailModal').classList.remove('hidden');
}

function closeCompanyDetailModal() {
  document.getElementById('companyDetailModal').classList.add('hidden');
  selectedCompanyId = null;
}

async function toggleCompanyStatus() {
  if (!selectedCompanyId) return;
  const company = allCompanies.find(c => c.id === selectedCompanyId);
  const newStatus = company.status === 'suspended' ? 'active' : 'suspended';

  const { error } = await dbClient.from('companies').update({ status: newStatus }).eq('id', selectedCompanyId);
  if (error) { showToast('Failed to update.', 'error'); return; }

  await logActivity('update', 'company', selectedCompanyId, `Status changed to ${newStatus}`);
  showToast(`Organisation ${newStatus}!`, 'success');
  closeCompanyDetailModal();
  await loadAllCompanies();
}

function openEditFromDetail() {
  const idToEdit = selectedCompanyId;
  closeCompanyDetailModal();
  openCompanyFormModal(idToEdit);
}

// ── CERT HISTORY ──────────────────────────────────────────────
async function viewCertHistory(companyId, certType, certLabel) {
  const { data } = await dbClient
    .from('organisation_certifications')
    .select('*')
    .eq('company_id', companyId)
    .eq('cert_type', certType)
    .order('start_date', { ascending: false });

  document.getElementById('certHistoryTitle').textContent = `${certLabel} — History`;

  if (!data?.length) {
    document.getElementById('certHistoryList').innerHTML = '<p class="no-data">No history found.</p>';
  } else {
    document.getElementById('certHistoryList').innerHTML = data.map(cert => `
      <div class="cert-history-item">
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <div class="cert-history-period">${formatCertDate(cert.start_date)} → ${formatCertDate(cert.end_date)}</div>
          <span class="cert-history-status ${cert.is_active ? 'active' : 'expired'}">${cert.is_active ? 'Active' : 'Expired'}</span>
        </div>
        ${cert.cert_number ? `<div class="cert-history-number">Cert No: ${cert.cert_number}</div>` : ''}
        ${cert.cert_body ? `<div class="cert-history-number">Issued by ${cert.cert_body}</div>` : ''}
        ${cert.scope ? `<div class="cert-history-number">Scope: ${cert.scope}</div>` : ''}
        ${cert.url ? `<a href="${cert.url}" target="_blank" rel="noopener" style="font-size:12px;">View certificate</a>` : ''}
      </div>
    `).join('');
  }

  document.getElementById('certHistoryModal').classList.remove('hidden');
}

// ── CAPABILITIES ───────────────────────────────────────────────
const CAPABILITIES = [
  {
    group: 'Traceability',
    items: [
      { key: 'traceability_digital',   label: 'Digital Traceability System',    hint: 'Organisation uses a digital system to track product from source to sale' },
      { key: 'traceability_interop',   label: 'Data Sharing / Interoperability', hint: 'Can electronically share traceability data with customers or regulators' },
      { key: 'internal_traceability',  label: 'Internal Batch Linking',          hint: 'Internal system links each batch from source through all processing steps to sale' },
      { key: 'third_party_audit',      label: 'Third-Party Traceability Audit',  hint: 'Passed an independent traceability audit within the last 12 months' },
    ]
  },
  {
    group: 'Recall & Safety',
    items: [
      { key: 'recall_4hr',             label: 'Recall Within 4 Hours',           hint: 'Capable of completing a full product recall within 4 hours' },
    ]
  },
  {
    group: 'Human Welfare',
    items: [
      { key: 'welfare_policy',         label: 'Documented Human Welfare Policy', hint: 'Has a formal written policy covering labour rights and worker welfare' },
      { key: 'welfare_audited',        label: 'Welfare Audit on Record',          hint: 'Has been audited against a welfare standard within the last 2 years' },
    ]
  },
  {
    group: 'US Regulatory',
    items: [
      { key: 'fsma_registered',        label: 'FSMA 204 KDE Records',            hint: 'Maintains Key Data Element records as required by FSMA 204' },
      { key: 'fsvp_on_file',           label: 'FSVP On File',                    hint: 'Foreign Supplier Verification Program documentation maintained' },
    ]
  },
];

function renderCapabilitiesPanel(existingCaps) {
  const container = document.getElementById('capabilitiesPanel');
  if (!container) return;

  container.innerHTML = CAPABILITIES.map(group => `
    <div class="cert-group" style="margin-bottom:16px;">
      <div class="cert-group-label">${group.group}</div>
      ${group.items.map(item => {
        const val = existingCaps ? existingCaps[item.key] : null;
        return `
          <div class="cap-item">
            <div class="cap-item-info">
              <div class="cap-item-label">${item.label}</div>
              <div class="cap-item-hint">${item.hint}</div>
            </div>
            <div class="cap-toggle-group" id="capToggle_${item.key}">
              <button type="button"
                class="cap-btn cap-btn-yes ${val === true ? 'active' : ''}"
                onclick="setCapability('${item.key}', true)">Yes</button>
              <button type="button"
                class="cap-btn cap-btn-no ${val === false ? 'active' : ''}"
                onclick="setCapability('${item.key}', false)">No</button>
              <button type="button"
                class="cap-btn cap-btn-unknown ${val === null || val === undefined ? 'active' : ''}"
                onclick="setCapability('${item.key}', null)">Unknown</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `).join('');

  // Also render additional identifiers
  container.innerHTML += `
    <div class="cert-group">
      <div class="cert-group-label">Additional Identifiers</div>
      <div class="cert-details-grid" style="padding:4px 0 0;">
        <div class="form-group">
          <label>DUNS Number</label>
          <input type="text" id="cap_duns" placeholder="e.g. 12-345-6789"
            value="${existingCaps?.duns_number || ''}" />
        </div>
        <div class="form-group">
          <label>LEI code (Legal Entity Identifier)</label>
          <input type="text" id="cap_lei" placeholder="20-digit LEI code"
            value="${existingCaps?.lei_code || ''}" />
        </div>
        <div class="form-group" style="grid-column:1/-1;">
          <label>Capabilities Notes</label>
          <textarea id="cap_notes" rows="2"
            placeholder="Any additional capability notes...">${existingCaps?.notes || ''}</textarea>
        </div>
      </div>
    </div>
  `;

  // Store current values in memory
  window._capValues = {};
  CAPABILITIES.forEach(g => g.items.forEach(item => {
    const val = existingCaps ? existingCaps[item.key] : null;
    window._capValues[item.key] = val;
  }));
}

function setCapability(key, value) {
  if (!window._capValues) window._capValues = {};
  window._capValues[key] = value;

  // Update toggle button states
  const group = document.getElementById(`capToggle_${key}`);
  if (!group) return;
  group.querySelector('.cap-btn-yes').classList.toggle('active', value === true);
  group.querySelector('.cap-btn-no').classList.toggle('active', value === false);
  group.querySelector('.cap-btn-unknown').classList.toggle('active', value === null || value === undefined);
}

async function saveCapabilities(companyId) {
  if (!window._capValues) return;

  const payload = { company_id: companyId, ...window._capValues };

  // Add identifiers
  payload.duns_number = document.getElementById('cap_duns')?.value.trim() || null;
  payload.lei_code    = document.getElementById('cap_lei')?.value.trim()  || null;
  payload.notes       = document.getElementById('cap_notes')?.value.trim() || null;
  payload.updated_at  = new Date().toISOString();

  // Upsert — one row per company
  const { error } = await dbClient
    .from('company_capabilities')
    .upsert(payload, { onConflict: 'company_id' });

  if (error) console.error('Capabilities save error:', error);
}

// ── COMPANY FORM (Create & Edit) ──────────────────────────────
async function openCompanyFormModal(companyId) {
  isEditMode = !!companyId;
  selectedCompanyId = companyId;

document.getElementById('companyFormTitle').textContent = isEditMode ? 'Edit Organisation' : 'Add Organisation';
  document.getElementById('btnSaveCompanyForm').textContent = isEditMode ? 'Update Organisation' : 'Save Organisation';

  // Check if current user is org admin only (not system admin/operator)
  const isSystemAdmin = ['admin', 'operator'].includes(currentProfile?.role);

  if (!isSystemAdmin && isEditMode) {
    // Org admin — only show Users tab
    document.getElementById('tab-basic').classList.add('hidden');
    document.getElementById('tab-location').classList.add('hidden');
    document.getElementById('tab-certifications').classList.add('hidden');
    document.getElementById('tab-capabilities').classList.add('hidden');
    document.getElementById('tab-users').classList.remove('hidden');
    document.getElementById('btnSaveCompanyForm').classList.add('hidden');
    switchFormTab('users', document.getElementById('tab-users'));
  } else {
    // System admin/operator — show all tabs
    document.getElementById('tab-basic').classList.remove('hidden');
    document.getElementById('tab-location').classList.remove('hidden');
    document.getElementById('tab-certifications').classList.remove('hidden');
    document.getElementById('tab-capabilities').classList.remove('hidden');
    document.getElementById('tab-users').classList.remove('hidden');
    document.getElementById('btnSaveCompanyForm').classList.remove('hidden');
    switchFormTab('basic', document.querySelector('.form-tab[data-ftab="basic"]'));
  }

// Show/hide first user section
  const firstUserSection = document.getElementById('firstUserSection');
  if (firstUserSection) {
    firstUserSection.style.display = isEditMode ? 'none' : 'block';
  }

// Users tab
  if (isEditMode && selectedCompanyId) {
    document.getElementById('usersTabCreateMsg').classList.add('hidden');
    document.getElementById('usersTabContent').classList.remove('hidden');
    await loadFormMembers(selectedCompanyId);
  } else {
    document.getElementById('usersTabCreateMsg').classList.remove('hidden');
    document.getElementById('usersTabContent').classList.add('hidden');
  }

  // Reset form
['fcName','fcEmail','fcPhone','fcWebsite','fcAddress','fcGln','fcPgln','fcLat','fcLng','fcNotes','fcIndustryOther','firstUserEmail'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  }); 
  document.getElementById('fcIndustry').value = '';
  document.getElementById('fcCountry').value = '';
  document.getElementById('fcStatus').value = 'active';
  document.getElementById('mapFrame').classList.add('hidden');
  document.getElementById('mapPlaceholder').classList.remove('hidden');
  document.getElementById('fcIndustryOther').classList.add('hidden');
  document.getElementById('companyPhotoPreview').innerHTML = `
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#9aa1ad" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
  renderCertFormList();

  if (isEditMode) {
    const company = allCompanies.find(c => c.id === companyId);
    if (company) {
      document.getElementById('fcName').value = company.company_name || '';     
      document.getElementById('fcIndustry').value = company.industry || '';
      // Handle Other industry
      const knownIndustries = ['Seafood Processing','Aquaculture','Fishing','Food & Beverage','Retail','Distribution & Logistics','Cold Chain / Logistics'];
      if (company.industry && !knownIndustries.includes(company.industry)) {
        document.getElementById('fcIndustry').value = 'Other';
        const otherField = document.getElementById('fcIndustryOther');
        otherField.value = company.industry;
        otherField.classList.remove('hidden');
      }
      document.getElementById('fcEmail').value = company.email || '';
      document.getElementById('fcPhone').value = company.phone || '';
      document.getElementById('fcWebsite').value = company.website || '';
      document.getElementById('fcAddress').value = company.address || '';
      document.getElementById('fcStatus').value = company.status || 'active';
      document.getElementById('fcNotes').value = company.notes || '';
      document.getElementById('fcGln').value = company.gln || '';
      document.getElementById('fcPgln').value = company.pgln || '';

      // Set country by matching country name to alpha2
      if (company.country) {
        const countryMatch = allCountries.find(c => c.country === company.country);
        if (countryMatch) document.getElementById('fcCountry').value = countryMatch.alpha2;
      }

      // Show existing photo
      if (company.photo_url) {
        document.getElementById('companyPhotoPreview').innerHTML = `<img src="${company.photo_url}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" />`;
      }

      if (company.coordinates) {
        document.getElementById('fcLat').value = company.coordinates.lat || '';
        document.getElementById('fcLng').value = company.coordinates.lng || '';
        updateMapPreview();
      }

      // Load existing certs
      const { data: existingCerts } = await dbClient
        .from('organisation_certifications')
        .select('*')
        .eq('company_id', companyId)
        .eq('is_active', true);

      if (existingCerts?.length) {
        existingCerts.forEach(cert => {
          const checkbox = document.getElementById(`cert_${cert.cert_type}`);
          if (checkbox) {
            checkbox.checked = true;
            toggleCertDetails(cert.cert_type, true);
            document.getElementById(`cert_no_${cert.cert_type}`).value    = cert.cert_number || '';
            const bodyEl = document.getElementById(`cert_body_${cert.cert_type}`);
            if (bodyEl) bodyEl.value = cert.cert_body || '';
            const scopeEl = document.getElementById(`cert_scope_${cert.cert_type}`);
            if (scopeEl) scopeEl.value = cert.scope || '';
            document.getElementById(`cert_start_${cert.cert_type}`).value = cert.start_date  || '';
            document.getElementById(`cert_end_${cert.cert_type}`).value   = cert.end_date    || '';
            document.getElementById(`cert_url_${cert.cert_type}`).value   = cert.url         || '';
          }
        });
      }

      // Load capabilities
      const { data: existingCaps } = await dbClient
        .from('company_capabilities')
        .select('*')
        .eq('company_id', companyId)
        .single();
      renderCapabilitiesPanel(existingCaps || null);

    }
  } else {
    // New company — render empty capabilities panel
    renderCapabilitiesPanel(null);
  }

  document.getElementById('companyFormModal').classList.remove('hidden');
}

function closeCompanyFormModal() {
  document.getElementById('companyFormModal').classList.add('hidden');
}

async function saveCompanyForm() {
  const name = document.getElementById('fcName').value.trim();
  if (!name) { showToast('Organisation name is required.', 'error'); return; }

  const industrySelect = document.getElementById('fcIndustry').value;
  const industryOther = document.getElementById('fcIndustryOther')?.value.trim();
  const industry = industrySelect === 'Other' ? (industryOther || 'Other') : industrySelect;

  const lat = parseFloat(document.getElementById('fcLat').value);
  const lng = parseFloat(document.getElementById('fcLng').value);
  const coordinates = (!isNaN(lat) && !isNaN(lng)) ? { lat, lng } : null;

  const countryCode = document.getElementById('fcCountry').value;
  const countryObj = allCountries.find(c => c.alpha2 === countryCode);
  const countryName = countryObj ? countryObj.country : countryCode;

const payload = {
    company_name: name,  
    industry: industry || null,
    email: document.getElementById('fcEmail').value.trim() || null,
    phone: document.getElementById('fcPhone').value.trim() || null,
    website: document.getElementById('fcWebsite').value.trim() || null,
    address: document.getElementById('fcAddress').value.trim() || null,
    country: countryName || null,
    status: document.getElementById('fcStatus').value || 'active',
    notes: document.getElementById('fcNotes').value.trim() || null,
    gln: document.getElementById('fcGln').value.trim() || null,
    pgln: document.getElementById('fcPgln').value.trim() || null,
    coordinates,
  };

  let companyId = selectedCompanyId;

if (isEditMode) {
    // Upload photo first if new one selected
    const photoUrl = await uploadCompanyPhoto(companyId);
    if (photoUrl) payload.photo_url = photoUrl;

    const { error } = await dbClient.from('companies').update(payload).eq('id', companyId);
    if (error) { showToast('Failed to update.', 'error'); return; }

    await logActivity('update', 'company', companyId, `Updated: ${name}`);
  } else {
// Generate unique company code
    const code = '#' + Math.random().toString(36).substring(2, 8).toUpperCase();
    
    const { data, error } = await dbClient
      .from('companies')
      .insert({ ...payload, created_by: currentUser.id, company_code: code })
      .select().single();
    if (error) { showToast('Failed to create.', 'error'); return; }
    companyId = data.id;

    // Upload photo
    const photoUrl = await uploadCompanyPhoto(companyId);
    if (photoUrl) {
      await dbClient.from('companies').update({ photo_url: photoUrl }).eq('id', companyId);
    }

    await logActivity('create', 'company', companyId, `Created: ${name}`);

    // Handle first user
    await assignFirstUser(companyId);
  }

  // Save certifications
  await saveCertifications(companyId);

showToast(isEditMode ? 'Changes saved successfully!' : 'Organisation created!', 'success');
  closeCompanyFormModal();
  await loadAllCompanies();
}

async function saveCertifications(companyId) {
  for (const cert of CERT_TYPES) {
    const checkbox = document.getElementById(`cert_${cert.key}`);
    if (!checkbox?.checked) continue;

    const certNo   = document.getElementById(`cert_no_${cert.key}`)?.value.trim();
    const certBody = document.getElementById(`cert_body_${cert.key}`)?.value.trim();
    const startDate= document.getElementById(`cert_start_${cert.key}`)?.value;
    const endDate  = document.getElementById(`cert_end_${cert.key}`)?.value;
    const url      = document.getElementById(`cert_url_${cert.key}`)?.value.trim();
    const scope    = document.getElementById(`cert_scope_${cert.key}`)?.value.trim();

    // Mark old active cert as inactive
    await dbClient
      .from('organisation_certifications')
      .update({ is_active: false, removed_at: new Date().toISOString() })
      .eq('company_id', companyId)
      .eq('cert_type', cert.key)
      .eq('is_active', true);

    // Insert new cert record
    await dbClient.from('organisation_certifications').insert({
      company_id:  companyId,
      cert_type:   cert.key,
      cert_number: certNo    || null,
      cert_body:   certBody  || null,
      start_date:  startDate || null,
      end_date:    endDate   || null,
      url:         url       || null,
      scope:       scope     || null,
      is_active:   true,
    });
  }

  // Save capabilities
  await saveCapabilities(companyId);
}

// ── CERT FORM LIST ────────────────────────────────────────────
function renderCertFormList() {
  const container = document.getElementById('certFormList');
  if (!container) return;

  // Group by cert group
  const groups = [...new Set(CERT_TYPES.map(c => c.group))];

  container.innerHTML = groups.map(group => {
    const certs = CERT_TYPES.filter(c => c.group === group);
    return `
      <div class="cert-group">
        <div class="cert-group-label">${group}</div>
        ${certs.map(cert => `
          <div class="cert-item" id="certItem_${cert.key}">
            <button type="button" class="cert-toggle" onclick="toggleCertItem('${cert.key}')">
              <input type="checkbox" class="cert-checkbox" id="cert_${cert.key}"
                onclick="event.stopPropagation(); toggleCertDetails('${cert.key}', this.checked)" />
              <span class="cert-name">${cert.label}</span>
            </button>
            <div class="cert-details" id="certDetails_${cert.key}">
              <div class="cert-details-grid">
                <div class="form-group">
                  <label>Certificate Number</label>
                  <input type="text" id="cert_no_${cert.key}" placeholder="e.g. MSC-C-12345" />
                </div>
                <div class="form-group">
                  <label>Issuing Body / CAB</label>
                  <input type="text" id="cert_body_${cert.key}" placeholder="e.g. SGS, Bureau Veritas, LRQA" />
                </div>
                <div class="form-group">
                  <label>Valid From</label>
                  <input type="date" id="cert_start_${cert.key}" />
                </div>
                <div class="form-group">
                  <label>Valid Until / Expiry</label>
                  <input type="date" id="cert_end_${cert.key}" />
                </div>
                <div class="form-group" style="grid-column:1/-1;">
                  <label>Scope (optional)</label>
                  <input type="text" id="cert_scope_${cert.key}" placeholder="e.g. Frozen seafood processing, canning" />
                </div>
                <div class="form-group" style="grid-column:1/-1;">
                  <label>Certificate URL</label>
                  <input type="text" id="cert_url_${cert.key}" placeholder="https://..." />
                </div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }).join('');
}

function toggleCertItem(key) {
  const checkbox = document.getElementById(`cert_${key}`);
  checkbox.checked = !checkbox.checked;
  toggleCertDetails(key, checkbox.checked);
}

function toggleCertDetails(key, show) {
  const details = document.getElementById(`certDetails_${key}`);
  const item = document.getElementById(`certItem_${key}`);
  if (show) {
    details.classList.add('open');
    item.classList.add('selected');
  } else {
    details.classList.remove('open');
    item.classList.remove('selected');
  }
}

// ── FORM TABS ─────────────────────────────────────────────────
function switchFormTab(tab, btn) {
  document.querySelectorAll('.form-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.form-tab-panel').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  document.getElementById(`ftab-${tab}`)?.classList.add('active');
}

// ── MAP PREVIEW ───────────────────────────────────────────────
function updateMapPreview() {
  const lat = document.getElementById('fcLat').value;
  const lng = document.getElementById('fcLng').value;

  if (!lat || !lng) return;

  const frame = document.getElementById('mapFrame');
  const placeholder = document.getElementById('mapPlaceholder');

  frame.src = `https://www.openstreetmap.org/export/embed.html?bbox=${parseFloat(lng)-0.05},${parseFloat(lat)-0.05},${parseFloat(lng)+0.05},${parseFloat(lat)+0.05}&layer=mapnik&marker=${lat},${lng}`;
  frame.classList.remove('hidden');
  placeholder.classList.add('hidden');
}

// ── INVITE ────────────────────────────────────────────────────
function openInviteModal() { document.getElementById('inviteModal').classList.remove('hidden'); }
function closeInviteModal() { document.getElementById('inviteModal').classList.add('hidden'); }
function inviteMember() {
  showToast('Invite sent! (Full invite system coming soon)', 'success');
  closeInviteModal();
}

// ── REQUEST ───────────────────────────────────────────────────
function openRequestModal() { document.getElementById('requestModal').classList.remove('hidden'); }
function closeRequestModal() { document.getElementById('requestModal').classList.add('hidden'); }
function sendRequest() {
  showToast('Request sent! Our team will contact you shortly.', 'success');
  closeRequestModal();
}

// ── HELPERS ───────────────────────────────────────────────────
function formatRole(role) {
  return {
    company_admin: 'Company Admin',
    contributor: 'Contributor',
    member: 'Member'
  }[role] || role;
}
function formatCertDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ── USERS TAB ─────────────────────────────────────────────────
async function loadFormMembers(companyId) {
  const { data: members } = await dbClient
    .from('company_members')
    .select('*')
    .eq('company_id', companyId);

  const container = document.getElementById('formMembersList');
  if (!members?.length) {
    container.innerHTML = '<p class="no-data">No members yet. Add the first user above.</p>';
    return;
  }

  // Fetch profiles separately
  const userIds = members.map(m => m.user_id);
  const { data: profiles } = await dbClient
    .from('profiles')
    .select('id, first_name, last_name, avatar_color, email, photo_url')
    .in('id', userIds);

  const profileMap = {};
  profiles?.forEach(p => profileMap[p.id] = p);

  // Check if current user can manage members
  const canEdit = await canManageMembers(companyId);

// Free plan: max 2 admins, max 5 total users
  const adminCount = members.filter(m => m.company_role === 'company_admin').length;
  const PROJECT_MANHATTAN_ID = '9fe5a1d1-6666-4e83-98ed-639b27be218a';
  const isEnterprise = companyId === PROJECT_MANHATTAN_ID;
  const atTotalLimit = !isEnterprise && members.length >= 5;
  const atAdminLimit = !isEnterprise && adminCount >= 2;
  const atLimit = atTotalLimit;

  // Update Add User button
  const btnAdd = document.getElementById('btnAddMember');
  if (btnAdd) {
    if (canEdit && !atLimit) {
      btnAdd.classList.remove('hidden');
    } else if (atLimit) {
      btnAdd.classList.add('hidden');
      document.querySelector('.users-tab-hint').textContent = 'Free plan limit reached (5 users). Upgrade to add more members.';
    } else {
      btnAdd.classList.add('hidden');
    }
  }

  container.innerHTML = members.map(m => {
    const p = profileMap[m.user_id];
    const name = [p?.first_name, p?.last_name].filter(Boolean).join(' ') || 'Unknown';
    const initials = name.substring(0, 2).toUpperCase();
    const roleLabel = { company_admin: 'Administrator', contributor: 'Contributor', member: 'Member' }[m.company_role] || m.company_role;
    const isAdmin = m.company_role === 'company_admin';

    return `
      <div class="form-member-row">
        <div class="form-member-avatar" style="background:${p?.avatar_color || '#2f6fed'}">${initials}</div>
        <div class="form-member-info">
          <div class="form-member-name">${name}</div>
          <div class="form-member-email">${p?.email || '—'}</div>
        </div>
        ${canEdit ? `
          <select class="form-member-role-select"
            onchange="changeMemberRole('${m.id}', this.value, '${name}')"
            ${isAdmin ? 'disabled style="opacity:0.55; cursor:not-allowed;"' : ''}>
            <option value="company_admin" ${isAdmin ? 'selected' : ''}>Administrator</option>
            <option value="contributor" ${m.company_role === 'contributor' ? 'selected' : ''}>Contributor</option>
            <option value="member" ${m.company_role === 'member' ? 'selected' : ''}>Member</option>
          </select>
          ${!isAdmin ? `<button class="btn-remove-member" onclick="removeMember('${m.id}', '${name}')">Remove</button>` : ''}
        ` : `<span class="form-member-role ${m.company_role}">${roleLabel}</span>`}
      </div>
    `;
  }).join('');
}

async function canManageMembers(companyId) {
  if (['admin', 'operator'].includes(currentProfile?.role)) return true;

  // Check if current user is company_admin of this org
  const { data } = await dbClient
    .from('company_members')
    .select('company_role')
    .eq('company_id', companyId)
    .eq('user_id', currentUser.id)
    .single();

  return data?.company_role === 'company_admin';
}

function openAddMemberModal() {
  document.getElementById('addMemberEmail').value = '';
  document.getElementById('addMemberPassword').value = '';
  document.getElementById('addMemberFirstName').value = '';
  document.getElementById('addMemberLastName').value = '';
  document.getElementById('addMemberPosition').value = '';
  document.getElementById('addMemberRole').value = 'member';
  document.getElementById('addMemberModal').classList.remove('hidden');
}

function closeAddMemberModal() {
  document.getElementById('addMemberModal').classList.add('hidden');
}

async function addMemberToOrg() {
  const email = document.getElementById('addMemberEmail').value.trim();
  const password = document.getElementById('addMemberPassword').value.trim();
  const firstName = document.getElementById('addMemberFirstName').value.trim();
  const lastName = document.getElementById('addMemberLastName').value.trim();
  const role = document.getElementById('addMemberRole').value;

  if (!email || !password) { showToast('Email and password are required.', 'error'); return; }
  if (password.length < 6) { showToast('Password must be at least 6 characters.', 'error'); return; }
  if (!selectedCompanyId) { showToast('Please save the organisation first.', 'error'); return; }

  // Check admin limit
  const PROJECT_MANHATTAN_ID = '9fe5a1d1-6666-4e83-98ed-639b27be218a';
  const isEnterprise = selectedCompanyId === PROJECT_MANHATTAN_ID;
  if (role === 'company_admin' && !isEnterprise) {
    const { count } = await dbClient
      .from('company_members')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', selectedCompanyId)
      .eq('company_role', 'company_admin');
    if (count >= 2) { showToast('Maximum 2 Administrators allowed per organisation.', 'error'); return; }
  }

  const btn = document.querySelector('#addMemberModal .modal-ok-btn');
  btn.textContent = 'Adding...';
  btn.disabled = true;

  try {
    let userId = null;

    // Check if user already exists
    const { data: existingProfiles } = await dbClient
      .from('profiles')
      .select('id')
      .eq('email', email)
      .limit(1);

    const existingProfile = existingProfiles?.[0];

    if (existingProfile) {
      userId = existingProfile.id;
    } else {
      // Create new user via Edge Function
      const { data: { session } } = await dbClient.auth.getSession();
      const response = await fetch(`${SUPABASE_URL}/functions/v1/create-user`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
body: JSON.stringify({
            email, password,
            first_name: firstName,
            last_name: lastName,
            position: document.getElementById('addMemberPosition')?.value.trim(),
            role: 'user',
            company_id: selectedCompanyId
          })
      });

      const result = await response.json();
      if (result.error) throw new Error(result.error);
      userId = result.user_id;
    }

    // Check if already a member
    const { data: existingMember } = await dbClient
      .from('company_members')
      .select('id')
      .eq('company_id', selectedCompanyId)
      .eq('user_id', userId)
      .limit(1);

    if (existingMember?.[0]) {
      showToast('This user is already a member of this organisation.', 'error');
      return;
    }

    // Add to company_members
    await dbClient.from('company_members').insert({
      company_id: selectedCompanyId,
      user_id: userId,
      company_role: role,
      status: 'active'
    });

    // Update profile company_id
    await dbClient.from('profiles').update({ company_id: selectedCompanyId }).eq('id', userId);

    await logActivity('create', 'company_member', selectedCompanyId, `Added ${email} as ${role}`);
    showToast(`${email} added successfully!`, 'success');
    closeAddMemberModal();
    await loadFormMembers(selectedCompanyId);

  } catch (err) {
    showToast(err.message || 'Failed to add user.', 'error');
  } finally {
    btn.textContent = 'Add User';
    btn.disabled = false;
  }
}

async function removeMember(memberId, name) {
  if (!(await askConfirm(`Remove ${name}?`, 'They lose access to this organisation. You can add them back later.', 'Remove'))) return;

  const { error } = await dbClient.from('company_members').delete().eq('id', memberId);
  if (error) { showToast('Failed to remove member.', 'error'); return; }

  showToast(`${name} removed.`, 'success');
  await loadFormMembers(selectedCompanyId);
}

function handleAddMemberRoleChange(select) {
  const partnerGroup = document.getElementById('addMemberPartnerOfGroup');
  if (select.value === 'partner') {
    partnerGroup.classList.remove('hidden');
    populatePartnerOfDropdown('addMemberPartnerOf');
  } else {
    partnerGroup.classList.add('hidden');
  }
}

function populatePartnerOfDropdown(selectId) {
  const select = document.getElementById(selectId);
  select.innerHTML = '<option value="">Select organisation</option>';
  allCompanies.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.company_name;
    select.appendChild(opt);
  });
}

async function changeMemberRole(memberId, newRole, name) {
  // Check admin limit if promoting to admin
  const PROJECT_MANHATTAN_ID = '9fe5a1d1-6666-4e83-98ed-639b27be218a';
  const isEnterprise = selectedCompanyId === PROJECT_MANHATTAN_ID;
  if (newRole === 'company_admin' && !isEnterprise) {
    const { count } = await dbClient
      .from('company_members')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', selectedCompanyId)
      .eq('company_role', 'company_admin');

    if (count >= 2) {
      showToast('Maximum 2 Administrators allowed per organisation (free plan).', 'error');
      await loadFormMembers(selectedCompanyId);
      return;
    }
  }

  const { error } = await dbClient
    .from('company_members')
    .update({ company_role: newRole })
    .eq('id', memberId);

  if (error) { showToast('Failed to update role.', 'error'); return; }

  await logActivity('update', 'company_member', memberId, `Changed ${name} role to ${newRole}`);
  showToast(`${name} is now ${newRole === 'company_admin' ? 'Administrator' : newRole === 'contributor' ? 'Contributor' : 'Member'}.`, 'success');
  await loadFormMembers(selectedCompanyId);
}
// Capability styles live in organisation.html.


/* sites:v1 ── processing plants, cold storages and warehouses owned by, leased or contracted to an organisation */
const SITE_KINDS = [
  { k:'processing_plant', t:'processing_plants', a:'processing_plant_access', page:'processing-plant-detail.html', label:'Processing plant', cls:'',   ic:'<path d="M3 21V11l5 3V11l5 3V7l8 4v10z"/><path d="M17 7V3h2v5"/>' },
  { k:'cold_storage',     t:'cold_storage_facilities', a:'cold_storage_access', page:'cold-storage-detail.html', label:'Cold storage', cls:'cs', ic:'<path d="M12 2v20M4.9 6l14.2 12M4.9 18L19.1 6"/>' },
  { k:'warehouse',        t:'warehouse_facilities', a:'warehouse_access', page:'warehouse-detail.html', label:'Warehouse', cls:'wh', ic:'<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/>' }];
const _sEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function loadSites(companyId, el, opts){
  opts = opts || {};
  if(!el) return;
  const rows = [];
  await Promise.all(SITE_KINDS.map(async K => {
    try{
      const { data:own } = await dbClient.from(K.t).select('id,name,storage_type,city,country,status').eq('parent_company_id', companyId);
      (own||[]).forEach(f => rows.push({ ...f, K, rel:'Owner' }));
    }catch(e){}
    try{
      let r = await dbClient.from(K.a).select('facility_id,relation,valid_to').eq('company_id', companyId);
      if(r.error) r = await dbClient.from(K.a).select('facility_id').eq('company_id', companyId);
      const ids = (r.data||[]).map(x => x.facility_id).filter(id => !rows.some(z => z.id === id));
      if(ids.length){
        const { data:fs } = await dbClient.from(K.t).select('id,name,storage_type,city,country,status').in('id', ids);
        (fs||[]).forEach(f => { const g = r.data.find(x => x.facility_id === f.id) || {}; rows.push({ ...f, K, rel:g.relation || 'Access', until:g.valid_to }); });
      }
    }catch(e){}
  }));
  rows.sort((a, b) => (a.rel === 'Owner' ? 0 : 1) - (b.rel === 'Owner' ? 0 : 1) || String(a.name).localeCompare(String(b.name)));
  el._rows = rows; paintSites(el, opts.kind || '');
}
function paintSites(el, kind){
  const rows = (el._rows || []).filter(r => !kind || r.K.k === kind);
  el.innerHTML = rows.length ? `<div class="sites-list">${rows.map(r => `<div class="site-row" onclick="location.href='${r.K.page}?id=${encodeURIComponent(r.id)}'">
      <div class="site-ic ${r.K.cls}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${r.K.ic}</svg></div>
      <div style="min-width:0"><div class="site-n">${_sEsc(r.name)}</div><div class="site-m">${_sEsc([r.storage_type || r.K.label, [r.city, r.country].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</div></div>
      <span class="site-rel ${r.rel === 'Owner' ? 'own' : ''}" title="${r.until ? 'Until ' + _sEsc(r.until) : ''}">${_sEsc(r.rel)}</span></div>`).join('')}</div>`
    : `<div class="sites-empty">${(el._rows || []).length ? 'None of this kind.' : 'No sites yet. Add the processing plants, cold storages and warehouses this organisation owns or uses.'}</div>`;
}
function siteGlide(p){ const on = p.querySelector('.on'), g = p.querySelector('.glide'); if(!on || !g) return; g.style.width = on.offsetWidth + 'px'; g.style.transform = `translateX(${on.offsetLeft}px)`; }
document.addEventListener('click', e => {
  const b = e.target.closest('.st-pills button');
  if(b){ const p = b.parentElement; p.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); siteGlide(p);
    const list = p.closest('.sites-section, .dsites').querySelector('[data-sites]'); if(list) paintSites(list, b.dataset.k); return; }
  if(!e.target.closest('.st-add')) document.querySelectorAll('.st-add.open').forEach(x => x.classList.remove('open'));
});
