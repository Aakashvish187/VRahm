import '../styles/admin.css';
import { createAdminStore, ADMIN_ROLES } from './adminStore.js';
import { escapeHtml } from '../utils/sanitize.js';

const store = createAdminStore();
const $ = (id) => document.getElementById(id);

let activeSection = 'overview';

function toast(msg) {
  const el = $('adm-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.hidden = true;
  }, 3500);
}

function syncEnvBanner() {
  $('adm-env-text').textContent = store.hasSupabase
    ? 'Supabase Auth & RLS Active — Server-side role verification enforced.'
    : 'Development Preview Mode — Reading real local browser records (no fabricated data).';
  $('adm-dev-quick').hidden = store.hasSupabase;
}

function syncAuthShell() {
  const s = store.getSession();
  if (!s) {
    $('adm-auth-view').hidden = false;
    $('adm-shell').hidden = true;
    return;
  }
  $('adm-auth-view').hidden = true;
  $('adm-shell').hidden = false;
  $('adm-user-info').innerHTML = `<b>${escapeHtml(s.fullName)}</b><br>${escapeHtml(s.email)}<br><span class="adm-pill">${escapeHtml(s.role)}</span>`;
  renderSection();
}

function renderOverview() {
  const st = store.getOverviewStats();
  const cards = [
    ['Registered Customers', st.totalCustomers],
    ['Registered Builders', st.totalBuilders],
    ['Verified Builders', st.verifiedBuilders],
    ['Pending Builders', st.pendingBuilders],
    ['Approved Properties', st.approvedProperties],
    ['Pending Properties', st.pendingProperties],
    ['Rejected Properties', st.rejectedProperties],
    ['Customer Enquiries', st.totalEnquiries],
    ['Site Visit Requests', st.totalVisits],
    ['Open Reports', st.openReports],
  ];
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 14px">Platform Overview</h2>
    <div class="adm-cards">
      ${cards.map(([label, val]) => `<div class="adm-card"><span class="adm-muted">${label}</span><b>${val}</b></div>`).join('')}
    </div>
    <div class="adm-panel">
      <h3 style="margin:0 0 10px">Recent Administrative Activity</h3>
      ${st.recentAudit.length
        ? `<div class="adm-table-wrap"><table><thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th><th>Result</th></tr></thead><tbody>${st.recentAudit
            .map(
              (a) =>
                `<tr><td>${new Date(a.createdAt).toLocaleString()}</td><td>${escapeHtml(a.adminId)}</td><td>${escapeHtml(a.action)}</td><td>${escapeHtml(a.targetType)}:${escapeHtml(a.targetId)}</td><td><span class="adm-pill">${escapeHtml(a.result)}</span></td></tr>`
            )
            .join('')}</tbody></table></div>`
        : '<p class="adm-muted">No administrative actions recorded yet.</p>'}
    </div>
  `;
}

function renderBuilders() {
  if (!store.can('verify_builders')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted: Verification Admin, Platform Admin, or Super Admin role required.</div>';
    return;
  }
  const search = $('adm-bld-search')?.value || '';
  const status = $('adm-bld-status')?.value || 'all';
  const rows = store.listBuilders({ search, status });

  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Builder Verification Management</h2>
    <div class="adm-panel" style="display:flex;gap:10px;flex-wrap:wrap">
      <input id="adm-bld-search" type="search" value="${escapeHtml(search)}" placeholder="Search company, email, RERA...">
      <select id="adm-bld-status">
        <option value="all" ${status === 'all' ? 'selected' : ''}>All Statuses</option>
        <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
        <option value="under_review" ${status === 'under_review' ? 'selected' : ''}>Under Review</option>
        <option value="verified" ${status === 'verified' ? 'selected' : ''}>Verified</option>
        <option value="rejected" ${status === 'rejected' ? 'selected' : ''}>Rejected</option>
        <option value="suspended" ${status === 'suspended' ? 'selected' : ''}>Suspended</option>
      </select>
    </div>
    <div class="adm-panel adm-table-wrap">
      ${rows.length
        ? `<table><thead><tr><th>Company</th><th>Contact</th><th>RERA / Website</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows
            .map(
              (b) => `<tr>
                <td><b>${escapeHtml(b.companyName)}</b><br><span class="adm-muted">${escapeHtml(b.createdAt || '')}</span></td>
                <td>${escapeHtml(b.email)}<br><span class="adm-muted">${escapeHtml(b.phone || 'N/A')}</span></td>
                <td>${escapeHtml(b.rera || 'Not provided')}<br><span class="adm-muted">${escapeHtml(b.website || 'No website')}</span></td>
                <td><span class="adm-pill">${escapeHtml(b.verificationStatus)}</span>${b.rejectionReason ? `<div class="adm-muted">${escapeHtml(b.rejectionReason)}</div>` : ''}</td>
                <td style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="adm-btn" data-bld-act="verified" data-id="${b.id}">Approve</button>
                  <button class="adm-btn secondary" data-bld-act="under_review" data-id="${b.id}">Request Docs</button>
                  <button class="adm-btn danger" data-bld-act="rejected" data-id="${b.id}">Reject</button>
                  <button class="adm-btn secondary" data-bld-act="${b.verificationStatus === 'suspended' ? 'verified' : 'suspended'}" data-id="${b.id}">${b.verificationStatus === 'suspended' ? 'Restore' : 'Suspend'}</button>
                </td>
              </tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="adm-muted">No builder applications found.</p>'}
    </div>
  `;

  $('adm-bld-search').oninput = renderBuilders;
  $('adm-bld-status').onchange = renderBuilders;
  $('adm-content').querySelectorAll('[data-bld-act]').forEach((btn) => {
    btn.onclick = () => {
      const act = btn.dataset.bldAct;
      let reason = '';
      if (act === 'rejected' || act === 'under_review' || act === 'suspended') {
        reason = window.prompt(`Enter note/reason for ${act}:`, '') || '';
        if (act === 'rejected' && !reason.trim()) return toast('Rejection cancelled: reason is required.');
      }
      if (act === 'suspended' && !window.confirm('Suspend this builder and unpublish their live listings?')) return;
      const res = store.transitionBuilder(btn.dataset.id, act, reason);
      toast(res.ok ? `Builder status updated to ${act}.` : res.message);
      renderBuilders();
    };
  });
}

function renderProperties() {
  if (!store.can('moderate_properties')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted: Content Moderator, Platform Admin, or Super Admin role required.</div>';
    return;
  }
  const search = $('adm-prop-search')?.value || '';
  const status = $('adm-prop-status')?.value || 'all';
  const rows = store.listProperties({ search, status });

  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Property Listing Moderation</h2>
    <div class="adm-panel" style="display:flex;gap:10px;flex-wrap:wrap">
      <input id="adm-prop-search" type="search" value="${escapeHtml(search)}" placeholder="Search project, builder, locality...">
      <select id="adm-prop-status">
        <option value="all" ${status === 'all' ? 'selected' : ''}>All Statuses</option>
        <option value="draft" ${status === 'draft' ? 'selected' : ''}>Draft</option>
        <option value="submitted" ${status === 'submitted' ? 'selected' : ''}>Submitted</option>
        <option value="changes_requested" ${status === 'changes_requested' ? 'selected' : ''}>Changes Requested</option>
        <option value="approved" ${status === 'approved' ? 'selected' : ''}>Approved</option>
        <option value="published" ${status === 'published' ? 'selected' : ''}>Published</option>
        <option value="rejected" ${status === 'rejected' ? 'selected' : ''}>Rejected</option>
        <option value="unpublished" ${status === 'unpublished' ? 'selected' : ''}>Unpublished</option>
      </select>
    </div>
    <div class="adm-panel adm-table-wrap">
      ${rows.length
        ? `<table><thead><tr><th>Project</th><th>Locality &amp; Category</th><th>Media / 3D</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows
            .map(
              (p) => `<tr>
                <td><b>${escapeHtml(p.projectName)}</b><br><span class="adm-muted">By ${escapeHtml(p.builderName)}</span></td>
                <td>${escapeHtml(p.locality)} &bull; ${escapeHtml(p.category)}<br><span class="adm-muted">${escapeHtml(p.priceRange || 'Price not provided')}</span></td>
                <td>${Array.isArray(p.photos) ? p.photos.length : 0} photos<br><span class="adm-muted">${p.modelUrl ? '3D GLB attached' : 'No 3D GLB'}</span></td>
                <td><span class="adm-pill">${escapeHtml(p.status)}</span></td>
                <td style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="adm-btn" data-prop-act="published" data-id="${p.id}">Approve &amp; Publish</button>
                  <button class="adm-btn secondary" data-prop-act="changes_requested" data-id="${p.id}">Request Changes</button>
                  <button class="adm-btn secondary" data-prop-act="unpublished" data-id="${p.id}">Unpublish</button>
                  <button class="adm-btn danger" data-prop-act="rejected" data-id="${p.id}">Reject</button>
                  <button class="adm-btn danger" data-prop-del="${p.id}">Remove</button>
                </td>
              </tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="adm-muted">No submitted property listings found.</p>'}
    </div>
  `;

  $('adm-prop-search').oninput = renderProperties;
  $('adm-prop-status').onchange = renderProperties;
  $('adm-content').querySelectorAll('[data-prop-act]').forEach((btn) => {
    btn.onclick = () => {
      const act = btn.dataset.propAct;
      const notes = act === 'rejected' || act === 'changes_requested' ? window.prompt(`Notes for ${act}:`, '') || '' : '';
      const res = store.transitionProperty(btn.dataset.id, act, notes);
      toast(res.ok ? `Property updated to ${act}.` : res.message);
      renderProperties();
    };
  });
  $('adm-content').querySelectorAll('[data-prop-del]').forEach((btn) => {
    btn.onclick = () => {
      if (!window.confirm('Permanently remove this property listing? This action is logged.')) return;
      const res = store.removeProperty(btn.dataset.propDel, 'Admin permanent removal');
      toast(res.ok ? 'Property removed.' : res.message);
      renderProperties();
    };
  });
}

function renderCity() {
  if (!store.can('manage_city')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted: City Data Manager, Platform Admin, or Super Admin role required.</div>';
    return;
  }
  const zones = store.listCityZones();
  const lmChecks = store.validateLandmarkCoordinates();
  $('adm-content').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
      <h2 style="margin:0">Ahmedabad City Data Management</h2>
      <button id="adm-city-backup" class="adm-btn secondary">Export Safe Backup (JSON)</button>
    </div>
    <p class="adm-muted" style="margin:0 0 12px">OSM Attribution preserved: &copy; OpenStreetMap contributors (ODbL). Existing OSM footprints are never auto-converted to property listings.</p>
    <div class="adm-panel adm-table-wrap">
      <table>
        <thead><tr><th>Zone</th><th>Map Data</th><th>3D Env</th><th>Nav</th><th>Landmarks</th><th>Verified Props</th><th>Notes</th></tr></thead>
        <tbody>
          ${zones
            .map(
              (z) => `<tr>
                <td><b>${escapeHtml(z.name)}</b><br><span class="adm-muted">${escapeHtml(z.localities.join(', '))}</span></td>
                <td>${z.mapDataAvailable ? 'Available' : 'Missing'}</td>
                <td>${z.env3dAvailable ? 'Available' : 'Pending'}</td>
                <td>${z.navAvailable ? 'Available' : 'Pending'}</td>
                <td>${z.landmarkCount} mapped</td>
                <td>${z.verifiedListingsAvailable ? 'Yes' : 'None yet'}</td>
                <td><span class="adm-muted">${escapeHtml(z.notes)}</span></td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <div class="adm-panel adm-table-wrap">
      <h3 style="margin:0 0 10px">Landmark Coordinate Validation</h3>
      <table>
        <thead><tr><th>Landmark</th><th>Locality</th><th>WGS84</th><th>Playable Bounds</th><th>3D Asset</th></tr></thead>
        <tbody>
          ${lmChecks
            .map(
              (l) => `<tr><td>${escapeHtml(l.name)}</td><td>${escapeHtml(l.locality)}</td><td>${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}</td><td>${l.inPlayableBounds ? 'Inside Bounds' : 'Outside Bounds'}</td><td>${l.playable3D ? '3D GLB' : 'Map Only'}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  $('adm-city-backup').onclick = () => {
    const data = JSON.stringify(store.exportCityBackup(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vrahm-city-backup-${Date.now()}.json`;
    a.click();
    toast('City metadata backup exported.');
  };
}

function renderReports() {
  if (!store.can('moderate_reports')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted: Content Moderator role required.</div>';
    return;
  }
  const list = store.listReports('all');
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Content Moderation &amp; Reports</h2>
    <div class="adm-panel adm-table-wrap">
      ${list.length
        ? `<table><thead><tr><th>Target</th><th>Type</th><th>Reason</th><th>Status</th><th>Internal Notes</th><th>Actions</th></tr></thead><tbody>${list
            .map(
              (r) => `<tr>
                <td><b>${escapeHtml(r.targetName)}</b><br><span class="adm-muted">${escapeHtml(r.targetType)}:${escapeHtml(r.targetId)}</span></td>
                <td>${escapeHtml(r.reportType)}</td>
                <td>${escapeHtml(r.reason)}</td>
                <td><span class="adm-pill">${escapeHtml(r.status)}</span></td>
                <td class="adm-muted">${escapeHtml(r.internalNotes || '—')}</td>
                <td style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="adm-btn secondary" data-rep-act="under_review" data-id="${r.id}">Review</button>
                  <button class="adm-btn" data-rep-act="resolved" data-id="${r.id}">Resolve</button>
                  <button class="adm-btn danger" data-rep-act="dismissed" data-id="${r.id}">Dismiss</button>
                </td>
              </tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="adm-muted">No moderation reports submitted.</p>'}
    </div>
  `;
  $('adm-content').querySelectorAll('[data-rep-act]').forEach((btn) => {
    btn.onclick = () => {
      const notes = window.prompt('Internal staff note (private):', '') || '';
      const actionTaken = window.prompt('Action taken summary:', btn.dataset.repAct) || '';
      const res = store.transitionReport(btn.dataset.id, btn.dataset.repAct, { internalNotes: notes, actionTaken });
      toast(res.ok ? `Report marked ${btn.dataset.repAct}.` : res.message);
      renderReports();
    };
  });
}

function renderUsers() {
  if (!store.can('manage_roles')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted: Super Admin role required to manage administrative roles.</div>';
    return;
  }
  const users = store.listUsers();
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">User &amp; Role Management</h2>
    <div class="adm-panel adm-table-wrap">
      ${users.length
        ? `<table><thead><tr><th>Name</th><th>Email</th><th>Current Role</th><th>Change Role (Portal Users)</th></tr></thead><tbody>${users
            .map(
              (u) => `<tr>
                <td>${escapeHtml(u.name)}</td>
                <td>${escapeHtml(u.email)}</td>
                <td><span class="adm-pill">${escapeHtml(u.role)}</span></td>
                <td>${u.source === 'portal'
                  ? `<select data-role-user="${u.id}">${['builder', ...ADMIN_ROLES]
                      .map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`)
                      .join('')}</select>`
                  : '<span class="adm-muted">Customer account</span>'}</td>
              </tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="adm-muted">No registered users in local store.</p>'}
    </div>
  `;
  $('adm-content').querySelectorAll('[data-role-user]').forEach((sel) => {
    sel.onchange = () => {
      if (!window.confirm(`Change user role to ${sel.value}?`)) return renderUsers();
      const res = store.changeUserRole(sel.dataset.roleUser, sel.value);
      toast(res.ok ? `Role updated to ${sel.value}.` : res.message);
      renderUsers();
    };
  });
}

function renderAudit() {
  if (!store.can('view_audit')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted.</div>';
    return;
  }
  const logs = store.listAuditLogs();
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Immutable Audit History (${logs.length})</h2>
    <div class="adm-panel adm-table-wrap">
      ${logs.length
        ? `<table><thead><tr><th>Timestamp</th><th>Admin</th><th>Role</th><th>Action</th><th>Target</th><th>Transition</th><th>Notes</th></tr></thead><tbody>${logs
            .map(
              (l) => `<tr><td>${new Date(l.createdAt).toLocaleString()}</td><td>${escapeHtml(l.adminId)}</td><td>${escapeHtml(l.adminRole)}</td><td>${escapeHtml(l.action)}</td><td>${escapeHtml(l.targetType)}:${escapeHtml(l.targetId)}</td><td>${escapeHtml(l.previousState)} &rarr; ${escapeHtml(l.newState)}</td><td class="adm-muted">${escapeHtml(l.notes || '—')}</td></tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="adm-muted">No audit log entries recorded yet.</p>'}
    </div>
  `;
}

function renderAnalytics() {
  if (!store.can('view_analytics')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted.</div>';
    return;
  }
  const a = store.getPlatformAnalytics();
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Platform Analytics</h2>
    <p class="adm-muted" style="margin:0 0 12px">Source: ${escapeHtml(a.trackingMode)}</p>
    <div class="adm-cards">
      <div class="adm-card"><span class="adm-muted">Recorded Events</span><b>${a.recordedEventsCount}</b></div>
      <div class="adm-card"><span class="adm-muted">Total Submissions</span><b>${a.totalSubmissions}</b></div>
      <div class="adm-card"><span class="adm-muted">Approved / Published</span><b>${a.approvedCount}</b></div>
      <div class="adm-card"><span class="adm-muted">Rejected</span><b>${a.rejectedCount}</b></div>
      <div class="adm-card"><span class="adm-muted">Enquiries</span><b>${a.enquiryCount}</b></div>
      <div class="adm-card"><span class="adm-muted">Site Visits</span><b>${a.siteVisitCount}</b></div>
    </div>
  `;
}

function renderHealth() {
  if (!store.can('view_support')) {
    $('adm-content').innerHTML = '<div class="adm-panel">Access restricted.</div>';
    return;
  }
  const h = store.getSystemHealth();
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Support &amp; Platform Health</h2>
    <div class="adm-panel">
      <div><b>Supabase Status:</b> ${escapeHtml(h.connectionStatus)}</div>
      <div style="margin-top:6px"><b>Stored Submissions:</b> ${h.totalStoredProperties}</div>
      <div style="margin-top:6px"><b>Submissions Missing Images:</b> ${h.missingImageSubmissions}</div>
      <div style="margin-top:6px"><b>Immutable Audit Entries:</b> ${h.totalAuditEntries}</div>
      <div class="adm-muted" style="margin-top:8px">Checked at ${new Date(h.checkedAt).toLocaleString()}</div>
    </div>
  `;
}

function renderSettings() {
  const s = store.getSession();
  $('adm-content').innerHTML = `
    <h2 style="margin:0 0 12px">Admin Account Settings</h2>
    <div class="adm-panel">
      <div><b>Signed in as:</b> ${escapeHtml(s.fullName)} (${escapeHtml(s.email)})</div>
      <div style="margin-top:6px"><b>Role:</b> <span class="adm-pill">${escapeHtml(s.role)}</span></div>
      <div style="margin-top:6px"><b>Auth Mode:</b> ${escapeHtml(s.mode)}</div>
    </div>
  `;
}

function renderSection() {
  document.querySelectorAll('.adm-nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.sec === activeSection);
  });
  const map = {
    overview: renderOverview,
    builders: renderBuilders,
    properties: renderProperties,
    city: renderCity,
    reports: renderReports,
    users: renderUsers,
    audit: renderAudit,
    analytics: renderAnalytics,
    health: renderHealth,
    settings: renderSettings,
  };
  (map[activeSection] || renderOverview)();
}

document.querySelectorAll('.adm-nav-btn').forEach((btn) => {
  btn.onclick = () => {
    activeSection = btn.dataset.sec;
    renderSection();
  };
});

$('adm-login-form').onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const res = await store.login({ email: fd.get('email'), password: fd.get('password') });
  $('adm-auth-msg').textContent = res.ok ? '' : res.message;
  if (res.ok) syncAuthShell();
};

$('adm-dev-btn').onclick = () => {
  const role = $('adm-dev-role').value;
  const res = store.devPreviewSignIn(role);
  if (res.ok) syncAuthShell();
};

$('adm-logout').onclick = () => {
  store.logout();
  syncAuthShell();
};

syncEnvBanner();
syncAuthShell();
