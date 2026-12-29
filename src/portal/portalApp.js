import '../styles/portal.css';
import { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ORIGIN_LAT, ORIGIN_LNG } from '../geo/coords.js';
import { createPortalStore, validateUploadFile, validateFileMagicBytes } from './portalStore.js';
import { createPortalAnalytics, LEAD_STATUSES } from './portalAnalytics.js';
import { escapeHtml } from '../utils/sanitize.js';

const $ = (id) => document.getElementById(id);
const store = createPortalStore();
const analytics = createPortalAnalytics(store);

let pickerMap = null;
let pickerMarker = null;
let stagedPhotos = [];
let stagedPlans = [];
let stagedBrochure = null;
let stagedModelUrl = null;
let stagedInteriorModelUrl = null;
let submitStatus = 'draft';

function updateBanner() {
  const banner = $('portal-env-text');
  const devRoleBtn = $('btn-dev-role');
  if (store.hasSupabase) {
    banner.textContent = 'CONNECTED: Supabase Authentication & PostgreSQL RLS';
    devRoleBtn.hidden = true;
  } else {
    banner.textContent =
      'DEVELOPMENT MODE (Local Browser Storage): Supabase not configured. Auth & uploads are local-only for testing.';
    devRoleBtn.hidden = !store.getSession();
  }
}

function initPickerMap() {
  if (pickerMap) {
    pickerMap.resize();
    return;
  }
  const tileUrl =
    (import.meta.env?.VITE_OSM_TILE_URL || '').trim() ||
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  pickerMap = new MapLibreMap({
    container: 'picker-map',
    style: {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: [tileUrl],
          tileSize: 256,
          attribution: '&copy; OpenStreetMap contributors',
        },
      },
      layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
    },
    center: [ORIGIN_LNG, ORIGIN_LAT],
    zoom: 14,
  });
  pickerMarker = new MapLibreMarker({ color: '#c9a24d' })
    .setLngLat([ORIGIN_LNG, ORIGIN_LAT])
    .addTo(pickerMap);

  pickerMap.on('click', (e) => {
    const { lng, lat } = e.lngLat;
    pickerMarker.setLngLat([lng, lat]);
    const form = $('project-form');
    form.lat.value = lat.toFixed(6);
    form.lng.value = lng.toFixed(6);
  });
}

function showTab(tabName) {
  document.querySelectorAll('.nav-btn[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  ['overview', 'projects', 'analytics', 'leads', 'visits', 'add', 'enquiries', 'admin'].forEach((id) => {
    const sec = $(`sec-${id}`);
    if (sec) sec.hidden = id !== tabName;
  });
  if (tabName === 'add') setTimeout(initPickerMap, 50);
  if (tabName === 'overview') renderOverview();
  if (tabName === 'projects') renderProjects();
  if (tabName === 'analytics') renderAnalytics();
  if (tabName === 'leads') renderLeads();
  if (tabName === 'visits') renderVisits();
  if (tabName === 'enquiries') renderEnquiries();
  if (tabName === 'admin') renderAdmin();
}

function downloadCsvFile(res) {
  if (!res.ok) return alert(res.message);
  const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = res.filename;
  a.click();
  URL.revokeObjectURL(url);
}

function renderAnalytics() {
  const s = store.getSession();
  const mine = store.listProperties().filter((p) => p.builderId === s.userId || s.role === 'admin');
  const projSel = $('ana-project-select');
  if (projSel) {
    const prevVal = projSel.value || 'all';
    projSel.innerHTML = `<option value="all">All Projects</option>${mine.map((p) => `<option value="${p.id}">${escapeHtml(p.projectName)}</option>`).join('')}`;
    projSel.value = mine.some((p) => p.id === prevVal) ? prevVal : 'all';
  }

  const range = $('ana-date-range')?.value || '30d';
  const customStart = $('ana-start')?.value || null;
  const customEnd = $('ana-end')?.value || null;
  const m = analytics.getDashboardMetrics({ range, customStart, customEnd });

  const projDetailEl = $('ana-project-detail');
  if (projDetailEl && projSel && projSel.value !== 'all') {
    const pa = analytics.getProjectAnalytics(projSel.value, { range, customStart, customEnd });
    if (pa) {
      projDetailEl.hidden = false;
      projDetailEl.innerHTML = `
        <h3 style="margin:0 0 8px">Project Analytics: ${escapeHtml(pa.projectName)} (${escapeHtml(pa.locality)})</h3>
        <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px">
          <span><b>Total Views:</b> ${pa.totalViews}</span>
          <span><b>Unique Visitors (Sessions):</b> ${pa.uniqueSessions}</span>
          <span><b>Gallery Views:</b> ${pa.galleryViews}</span>
          <span><b>Nav Starts:</b> ${pa.navStarts}</span>
          <span><b>Arrivals:</b> ${pa.arrivals}</span>
          <span><b>Virtual Tours:</b> ${pa.virtualTours}</span>
          <span><b>Website Clicks:</b> ${pa.websiteClicks}</span>
          <span><b>Enquiries:</b> ${pa.enquiries}</span>
          <span><b>Site Visits:</b> ${pa.siteVisits}</span>
          <span><b>Conversions:</b> ${pa.conversions}</span>
        </div>`;
    }
  } else if (projDetailEl) {
    projDetailEl.hidden = true;
  }

  $('ana-kpi-cards').innerHTML = `
    <div class="stat-card"><span>Published Properties</span><b>${m.publishedProperties}</b></div>
    <div class="stat-card"><span>Impressions</span><b>${m.impressions}</b></div>
    <div class="stat-card"><span>Detail Views</span><b>${m.detailViews}</b></div>
    <div class="stat-card"><span>Navigations Started</span><b>${m.navStarted}</b></div>
    <div class="stat-card"><span>Property Arrivals</span><b>${m.arrivals}</b></div>
    <div class="stat-card"><span>Virtual Tours</span><b>${m.toursStarted}</b></div>
    <div class="stat-card"><span>Enquiries</span><b>${m.enquiriesCount}</b></div>
    <div class="stat-card"><span>Conversion Rate</span><b>${m.conversionRate}%</b></div>
  `;

  $('ana-funnel').innerHTML = m.funnel
    .map(
      (st) => `
    <div style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px">
        <b>${st.stage}</b>
        <span>${st.count} (${st.pctFromTop}% of impressions)</span>
      </div>
      <div style="height:8px;background:rgba(255,255,255,0.08);border-radius:4px;overflow:hidden">
        <div style="height:100%;width:${Math.min(100, st.pctFromTop)}%;background:var(--gold)"></div>
      </div>
    </div>`
    )
    .join('');

  $('ana-prop-tbody').innerHTML = m.propertyRanking.length
    ? m.propertyRanking
        .map(
          (r) => `
      <tr>
        <td><b>${escapeHtml(r.projectName)}</b></td>
        <td>${escapeHtml(r.locality)}</td>
        <td>${r.impressions}</td>
        <td>${r.detailViews}</td>
        <td>${r.navStarted}</td>
        <td>${r.arrivals}</td>
        <td>${r.showroomVisits}</td>
        <td>${r.websiteClicks}</td>
        <td>${r.enquiries}</td>
        <td>${r.siteVisits}</td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="10" style="color:var(--muted)">No property activity recorded in this date range yet.</td></tr>';

  $('ana-loc-tbody').innerHTML = m.localityDemand.length
    ? m.localityDemand
        .map(
          (l) => `<tr><td><b>${escapeHtml(l.locality)}</b></td><td>${l.views}</td><td>${l.navigations}</td><td>${l.enquiries}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="4" style="color:var(--muted)">No locality activity recorded yet.</td></tr>';
}

function renderLeadDetail(leadId) {
  const panel = $('lead-detail-panel');
  const detail = analytics.getLeadDetail(leadId);
  if (!detail) {
    panel.hidden = true;
    return;
  }
  const { lead, notes, followups, journeyEvents } = detail;
  panel.hidden = false;
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <h3 style="margin:0">Lead: ${escapeHtml(lead.customerName)} — ${escapeHtml(lead.projectName)}</h3>
      <button id="btn-close-lead" class="btn secondary" style="padding:4px 10px">Close</button>
    </div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
      Phone: ${escapeHtml(lead.customerPhone || 'N/A')} &bull; Email: ${escapeHtml(lead.customerEmail || 'N/A')} &bull;
      Source: ${escapeHtml(lead.leadSource || 'showroom')} &bull; Message: ${escapeHtml(lead.enquiryMessage || 'None')}
    </div>
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
      <label style="font-size:12px">Status:
        <select id="ld-status-sel">
          ${LEAD_STATUSES.map((st) => `<option value="${st}" ${lead.status === st ? 'selected' : ''}>${st.replace(/_/g, ' ').toUpperCase()}</option>`).join('')}
        </select>
      </label>
      <form id="ld-rep-form" style="display:flex;gap:6px;align-items:center">
        <input name="rep" type="text" value="${escapeHtml(lead.assignedRepresentative || '')}" placeholder="Assign Representative">
        <button class="btn secondary" type="submit" style="padding:4px 9px;font-size:11px">Assign</button>
      </form>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">
      <div>
        <h4 style="margin:0 0 6px">Internal Notes</h4>
        <form id="ld-note-form" style="display:flex;gap:6px;margin-bottom:8px">
          <input name="note" type="text" placeholder="Add internal note..." required style="flex:1">
          <button class="btn" type="submit">Add</button>
        </form>
        <div style="font-size:12px;color:var(--muted)">
          ${notes.length ? notes.map((n) => `<div style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06)">${escapeHtml(n.note)} <small>(${new Date(n.createdAt).toLocaleString()})</small></div>`).join('') : 'No internal notes yet.'}
        </div>
      </div>
      <div>
        <h4 style="margin:0 0 6px">Follow-Up Schedule</h4>
        <form id="ld-fu-form" style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">
          <input name="date" type="date" required>
          <input name="summary" type="text" placeholder="Follow-up action..." required style="flex:1">
          <button class="btn" type="submit">Schedule</button>
        </form>
        <div style="font-size:12px;color:var(--muted)">
          ${followups.length ? followups.map((f) => `<div style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06)"><b>${escapeHtml(f.followupDate)}</b>: ${escapeHtml(f.summary)}</div>`).join('') : 'No follow-ups scheduled.'}
        </div>
      </div>
    </div>
    <h4 style="margin:12px 0 6px">Recent Property Journey Events (${journeyEvents.length})</h4>
    <div style="font-size:11px;color:var(--muted)">
      ${journeyEvents.length ? journeyEvents.map((e) => `${escapeHtml(e.eventType)} (${new Date(e.createdAt).toLocaleTimeString()})`).join(' &bull; ') : 'No journey events recorded.'}
    </div>
  `;
  panel.querySelector('#btn-close-lead').onclick = () => (panel.hidden = true);
  panel.querySelector('#ld-status-sel').onchange = (e) => {
    analytics.updateLeadStatus(leadId, e.target.value);
    renderLeads();
    renderLeadDetail(leadId);
  };
  panel.querySelector('#ld-rep-form').onsubmit = (e) => {
    e.preventDefault();
    analytics.assignLeadRep(leadId, new FormData(e.target).get('rep'));
    renderLeads();
    renderLeadDetail(leadId);
  };
  panel.querySelector('#ld-note-form').onsubmit = (e) => {
    e.preventDefault();
    analytics.addLeadNote(leadId, new FormData(e.target).get('note'));
    renderLeadDetail(leadId);
  };
  panel.querySelector('#ld-fu-form').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    analytics.addLeadFollowup(leadId, fd.get('date'), fd.get('summary'));
    renderLeadDetail(leadId);
  };
}

function renderLeads() {
  const s = store.getSession();
  const mine = store.listProperties().filter((p) => p.builderId === s.userId || s.role === 'admin');
  const pFilterEl = $('lead-project-filter');
  if (pFilterEl) {
    const prev = pFilterEl.value || 'all';
    pFilterEl.innerHTML = `<option value="all">All Projects</option>${mine.map((p) => `<option value="${p.id}">${escapeHtml(p.projectName)}</option>`).join('')}`;
    pFilterEl.value = mine.some((p) => p.id === prev) ? prev : 'all';
  }
  const propertyId = pFilterEl?.value || 'all';
  const pipe = analytics.getLeadPipeline({ propertyId });
  if ($('lead-pipeline-cards')) {
    $('lead-pipeline-cards').innerHTML = `
      <div class="stat-card"><span>Total Leads</span><b>${pipe.totalLeads}</b></div>
      <div class="stat-card"><span>New Enquiries</span><b>${pipe.newEnquiries}</b></div>
      <div class="stat-card"><span>Follow-Ups Pending</span><b>${pipe.followupsPending}</b></div>
      <div class="stat-card"><span>Visits Scheduled</span><b>${pipe.siteVisitsScheduled}</b></div>
      <div class="stat-card"><span>Converted</span><b>${pipe.convertedLeads}</b></div>
    `;
  }

  const leads = analytics.listLeads({
    search: $('lead-search')?.value || '',
    status: $('lead-status-filter')?.value || 'all',
    propertyId,
    sort: $('lead-sort')?.value || 'newest',
  });
  $('leads-tbody').innerHTML = leads.length
    ? leads
        .map(
          (l) => `
      <tr>
        <td><b>${escapeHtml(l.customerName)}</b></td>
        <td>${escapeHtml(l.customerPhone || '')} ${escapeHtml(l.customerEmail || '')}</td>
        <td>${escapeHtml(l.projectName)}</td>
        <td><span class="status-pill">${escapeHtml(l.status)}</span></td>
        <td>${escapeHtml(l.leadSource || 'showroom')}</td>
        <td><button class="btn secondary" data-lead="${l.id}" style="padding:4px 8px;font-size:11px">Open Lead</button></td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="6" style="color:var(--muted)">No leads recorded yet.</td></tr>';

  $('leads-tbody').querySelectorAll('[data-lead]').forEach((b) => {
    b.onclick = () => renderLeadDetail(b.dataset.lead);
  });
}

function renderVisits() {
  const visits = analytics.listSiteVisits();
  $('visits-tbody').innerHTML = visits.length
    ? visits
        .map(
          (v) => `
      <tr>
        <td><b>${escapeHtml(v.projectName)}</b></td>
        <td>${escapeHtml(v.customerName)} (${escapeHtml(v.contactNumber)})</td>
        <td>${escapeHtml(v.preferredDate)} ${escapeHtml(v.preferredTime)}</td>
        <td><span class="status-pill">${escapeHtml(v.status)}</span></td>
        <td style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="btn" data-vst="accepted" data-vid="${v.id}" style="padding:3px 7px;font-size:11px">Accept</button>
          <button class="btn secondary" data-vst="rescheduled" data-vid="${v.id}" style="padding:3px 7px;font-size:11px">Reschedule</button>
          <button class="btn secondary" data-vst="completed" data-vid="${v.id}" style="padding:3px 7px;font-size:11px">Complete</button>
          <button class="btn secondary" data-vst="rejected" data-vid="${v.id}" style="padding:3px 7px;font-size:11px">Reject</button>
        </td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="5" style="color:var(--muted)">No site visit requests yet.</td></tr>';

  $('visits-tbody').querySelectorAll('[data-vid]').forEach((b) => {
    b.onclick = () => {
      analytics.updateSiteVisitStatus(b.dataset.vid, b.dataset.vst);
      renderVisits();
    };
  });
}

if ($('ana-date-range')) {
  $('ana-date-range').onchange = () => {
    const custom = $('ana-date-range').value === 'custom';
    $('ana-start').hidden = !custom;
    $('ana-end').hidden = !custom;
    renderAnalytics();
  };
}
if ($('ana-project-select')) $('ana-project-select').onchange = renderAnalytics;
if ($('ana-start')) $('ana-start').onchange = renderAnalytics;
if ($('ana-end')) $('ana-end').onchange = renderAnalytics;
if ($('lead-search')) $('lead-search').oninput = renderLeads;
if ($('lead-project-filter')) $('lead-project-filter').onchange = renderLeads;
if ($('lead-status-filter')) $('lead-status-filter').onchange = renderLeads;
if ($('lead-sort')) $('lead-sort').onchange = renderLeads;
if ($('btn-export-enquiries')) $('btn-export-enquiries').onclick = () => downloadCsvFile(analytics.exportCsv('enquiries'));
if ($('btn-export-perf')) {
  $('btn-export-perf').onclick = () =>
    downloadCsvFile(analytics.exportCsv('performance', { range: $('ana-date-range')?.value || '30d' }));
}
if ($('btn-export-leads')) $('btn-export-leads').onclick = () => downloadCsvFile(analytics.exportCsv('leads'));
if ($('btn-export-visits')) $('btn-export-visits').onclick = () => downloadCsvFile(analytics.exportCsv('visits'));

function renderOverview() {
  const s = store.getSession();
  const mine = store.listProperties().filter((p) => p.builderId === s.userId || s.role === 'admin');
  const published = mine.filter((p) => p.status === 'published').length;
  const pending = mine.filter((p) => p.status === 'submitted' || p.status === 'under_review').length;
  const enqs = store.listEnquiries().length;

  $('overview-cards').innerHTML = `
    <div class="stat-card"><span>My Projects</span><b>${mine.length}</b></div>
    <div class="stat-card"><span>Published in 3D City</span><b>${published}</b></div>
    <div class="stat-card"><span>Pending Approval</span><b>${pending}</b></div>
    <div class="stat-card"><span>Customer Enquiries</span><b>${enqs}</b></div>
  `;
}

function renderProjects() {
  const s = store.getSession();
  const mine = store.listProperties().filter((p) => p.builderId === s.userId || s.role === 'admin');
  const tbody = $('projects-tbody');
  tbody.innerHTML = mine.length
    ? mine
        .map(
          (p) => `
      <tr>
        <td><b>${p.projectName}</b></td>
        <td>${p.locality}</td>
        <td>${p.propertyType} / ${p.category}</td>
        <td><span class="status-pill status-${p.status}">${p.status.toUpperCase()}</span></td>
        <td>
          <button class="btn secondary" data-edit="${p.id}" style="padding:4px 8px;font-size:11px">Edit</button>
        </td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="5" style="color:var(--muted)">No projects yet. Click + Add New Project.</td></tr>';

  tbody.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.onclick = () => loadPropertyIntoForm(btn.dataset.edit);
  });
}

function loadPropertyIntoForm(id) {
  const p = store.listProperties().find((x) => x.id === id);
  if (!p) return;
  const form = $('project-form');
  form.id.value = p.id;
  form.projectName.value = p.projectName || '';
  form.builderName.value = p.builderName || '';
  form.propertyType.value = p.propertyType || 'Residential';
  form.category.value = p.category || 'Residential Apartments';
  form.locality.value = p.locality || '';
  form.projectStatus.value = p.projectStatus || 'Under Construction';
  form.address.value = p.address || '';
  form.officialWebsite.value = p.officialWebsite || '';
  form.contactNumber.value = p.contactNumber || '';
  form.contactEmail.value = p.contactEmail || '';
  form.lat.value = p.lat || ORIGIN_LAT;
  form.lng.value = p.lng || ORIGIN_LNG;
  if (form.parkingLat) form.parkingLat.value = p.parkingLat || '';
  if (form.parkingLng) form.parkingLng.value = p.parkingLng || '';
  form.amenities.value = Array.isArray(p.amenities) ? p.amenities.join(', ') : '';
  form.configurations.value = p.configurations || '';
  form.description.value = p.description || '';
  stagedPhotos = p.photos || [];
  stagedPlans = p.floorPlans || [];
  stagedBrochure = p.brochureUrl || null;
  stagedModelUrl = p.modelUrl || null;
  stagedInteriorModelUrl = p.interiorModelUrl || null;
  renderStagedThumbs();
  $('form-heading').textContent = `Edit Project: ${p.projectName}`;
  showTab('add');
}

function renderStagedThumbs() {
  $('up-thumbs').innerHTML = [...stagedPhotos, ...stagedPlans]
    .map((src) => `<img src="${src}" alt="Uploaded media">`)
    .join('');
}

function renderEnquiries() {
  const list = store.listEnquiries();
  $('enquiries-tbody').innerHTML = list.length
    ? list
        .map(
          (e) => `
      <tr>
        <td><b>${e.projectName}</b></td>
        <td>${e.customerName}</td>
        <td>${e.customerPhone}<br><small>${e.customerEmail || ''}</small></td>
        <td>${e.enquiryType}</td>
        <td>${e.message || '-'}</td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="5" style="color:var(--muted)">No customer enquiries received yet.</td></tr>';
}

function renderAdmin() {
  const s = store.getSession();
  if (!s || s.role !== 'admin') return;
  const all = store.listProperties();
  const tbody = $('admin-tbody');
  tbody.innerHTML = all.length
    ? all
        .map(
          (p) => `
      <tr>
        <td><b>${p.projectName}</b><br><small>${p.locality}</small></td>
        <td>${p.builderName}</td>
        <td><span class="status-pill status-${p.status}">${p.status.toUpperCase()}</span></td>
        <td style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn" data-adm="approved" data-id="${p.id}" style="padding:4px 8px;font-size:11px">Approve</button>
          <button class="btn" data-adm="published" data-id="${p.id}" style="padding:4px 8px;font-size:11px">Publish</button>
          <button class="btn secondary" data-adm="draft" data-id="${p.id}" style="padding:4px 8px;font-size:11px">Unpublish</button>
          <button class="btn danger" data-adm="rejected" data-id="${p.id}" style="padding:4px 8px;font-size:11px">Reject</button>
        </td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="4" style="color:var(--muted)">No properties submitted.</td></tr>';

  tbody.querySelectorAll('[data-adm]').forEach((btn) => {
    btn.onclick = () => {
      store.adminTransition(btn.dataset.id, btn.dataset.adm, `Admin set status to ${btn.dataset.adm}`);
      renderAdmin();
    };
  });

  const logs = store.listApprovals();
  $('admin-logs').innerHTML = logs.length
    ? logs
        .map((l) => `<div>• [${l.createdAt.slice(0, 16)}] <b>${l.projectName}</b>: ${l.fromStatus} &rarr; ${l.toStatus}</div>`)
        .join('')
    : 'No approval actions logged yet.';
}

function syncPortalAuth() {
  updateBanner();
  const s = store.getSession();
  $('auth-view').hidden = Boolean(s);
  $('portal-app').hidden = !s;
  if (s) {
    $('portal-user-badge').textContent = `${s.companyName || s.email} (${s.role.toUpperCase()})`;
    $('nav-admin').hidden = s.role !== 'admin';
    showTab('overview');
  }
}

// Auth wiring
$('tab-login').onclick = () => {
  $('login-form').hidden = false;
  $('register-form').hidden = true;
};
$('tab-register').onclick = () => {
  $('login-form').hidden = true;
  $('register-form').hidden = false;
};
$('login-form').onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const res = await store.login({ email: fd.get('email'), password: fd.get('password') });
  $('auth-msg').textContent = res.message || '';
  if (res.ok) syncPortalAuth();
};
$('register-form').onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const res = await store.registerBuilder({
    companyName: fd.get('companyName'),
    rera: fd.get('rera'),
    email: fd.get('email'),
    phone: fd.get('phone'),
    website: fd.get('website'),
    password: fd.get('password'),
  });
  $('auth-msg').textContent = res.message || '';
  if (res.ok && res.session) syncPortalAuth();
};
$('btn-logout').onclick = () => {
  store.logout();
  syncPortalAuth();
};
$('btn-dev-role').onclick = () => {
  const s = store.getSession();
  if (!s) return;
  store.devSwitchRole(s.role === 'admin' ? 'builder' : 'admin');
  syncPortalAuth();
};

// Navigation & Form wiring
document.querySelectorAll('.nav-btn[data-tab]').forEach((b) => {
  b.onclick = () => showTab(b.dataset.tab);
});
$('btn-new-proj').onclick = () => {
  $('project-form').reset();
  $('project-form').id.value = '';
  stagedPhotos = [];
  stagedPlans = [];
  stagedBrochure = null;
  stagedModelUrl = null;
  stagedInteriorModelUrl = null;
  renderStagedThumbs();
  $('form-heading').textContent = 'Add New Property Project';
  showTab('add');
};

async function readFilesAsDataUrls(files, kind, targetArr) {
  for (const f of files) {
    const check = await validateFileMagicBytes(f, kind);
    if (!check.ok) {
      $('up-status').textContent = check.reason;
      continue;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (kind === 'brochure') stagedBrochure = reader.result;
      else if (kind === 'model_glb') stagedModelUrl = reader.result;
      else if (kind === 'interior_glb') stagedInteriorModelUrl = reader.result;
      else targetArr.push(reader.result);
      renderStagedThumbs();
      $('up-status').textContent = `Validated & staged ${f.name}`;
    };
    reader.readAsDataURL(f);
  }
}

$('up-photos').onchange = (e) => readFilesAsDataUrls(e.target.files, 'photo', stagedPhotos);
$('up-plans').onchange = (e) => readFilesAsDataUrls(e.target.files, 'floor_plan', stagedPlans);
$('up-brochure').onchange = (e) => readFilesAsDataUrls(e.target.files, 'brochure');
$('up-model').onchange = (e) => readFilesAsDataUrls(e.target.files, 'model_glb');
$('up-interior-model').onchange = (e) => readFilesAsDataUrls(e.target.files, 'interior_glb');

$('project-form').querySelectorAll('button[type="submit"]').forEach((b) => {
  b.onclick = () => {
    submitStatus = b.dataset.mode;
  };
});

$('project-form').onsubmit = (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const res = store.saveProperty({
    id: fd.get('id') || undefined,
    projectName: fd.get('projectName'),
    builderName: fd.get('builderName'),
    propertyType: fd.get('propertyType'),
    category: fd.get('category'),
    locality: fd.get('locality'),
    projectStatus: fd.get('projectStatus'),
    address: fd.get('address'),
    officialWebsite: fd.get('officialWebsite'),
    contactNumber: fd.get('contactNumber'),
    contactEmail: fd.get('contactEmail'),
    lat: Number(fd.get('lat')),
    lng: Number(fd.get('lng')),
    parkingLat: fd.get('parkingLat') ? Number(fd.get('parkingLat')) : null,
    parkingLng: fd.get('parkingLng') ? Number(fd.get('parkingLng')) : null,
    amenities: String(fd.get('amenities') || '').split(',').map((s) => s.trim()).filter(Boolean),
    configurations: fd.get('configurations'),
    description: fd.get('description'),
    photos: stagedPhotos,
    floorPlans: stagedPlans,
    brochureUrl: stagedBrochure,
    modelUrl: stagedModelUrl,
    interiorModelUrl: stagedInteriorModelUrl,
    status: submitStatus,
  });
  $('proj-save-msg').textContent = res.ok
    ? `Saved "${res.property.projectName}" with status: ${res.property.status.toUpperCase()}`
    : res.message;
};

syncPortalAuth();
