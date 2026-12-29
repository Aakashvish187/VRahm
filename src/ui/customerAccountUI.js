/**
 * Phase 17: Customer Account, Saved Properties, Property Comparison (up to 4),
 * Enquiry History, Site Visit Bookings & In-App Notifications UI.
 */
export function createCustomerAccountUI({
  customerStore,
  propertyStore,
  onOpenShowcase,
  onNavigateTo,
  onPreferenceChange,
}) {
  const modal = document.getElementById('customer-modal');
  const closeBtn = document.getElementById('btn-close-customer');
  const envBadge = document.getElementById('cust-env-badge');
  const tabsWrap = document.getElementById('cust-tabs');
  const bodyEl = document.getElementById('cust-body');

  let activeTab = 'account';
  let savedSearch = '';

  function open(tab = 'account') {
    activeTab = tab;
    modal.hidden = false;
    render();
  }

  function close() {
    modal.hidden = true;
  }

  function setTab(tab) {
    activeTab = tab;
    render();
  }

  function renderTabs() {
    const sess = customerStore.getSession();
    const savedCount = customerStore.getSavedIds().length;
    const cmpCount = customerStore.getCompareIds().length;
    const unread = customerStore.listNotifications().filter((n) => !n.isRead).length;

    envBadge.textContent = customerStore.hasSupabase
      ? 'SUPABASE AUTH ACTIVE'
      : 'DEVELOPMENT PREVIEW (DEMO AUTH)';

    const defs = [
      ['account', sess ? 'Profile' : 'Login / Register'],
      ['saved', `Saved (${savedCount})`],
      ['compare', `Compare (${cmpCount}/4)`],
      ['enquiries', 'Enquiries & Visits'],
      ['notifications', `Alerts${unread ? ` (${unread})` : ''}`],
    ];
    tabsWrap.innerHTML = defs
      .map(
        ([id, label]) =>
          `<button class="mini-btn ${activeTab === id ? 'active-tab' : ''}" data-ctab="${id}" style="width:auto;padding:6px 10px;font-size:11px;${activeTab === id ? 'background:var(--gold);color:#111' : ''}">${label}</button>`
      )
      .join('');
    tabsWrap.querySelectorAll('[data-ctab]').forEach((b) => {
      b.onclick = () => setTab(b.dataset.ctab);
    });
  }

  function renderAccountTab() {
    const sess = customerStore.getSession();
    if (!sess) {
      bodyEl.innerHTML = `
        <div class="detail-grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px">
          <form id="cust-login-form" class="enquiry-form" style="margin:0">
            <h4 style="margin:0 0 6px;grid-column:1 / -1">Customer Login</h4>
            <input name="email" type="email" placeholder="Email Address" required>
            <input name="password" type="password" placeholder="Password" required>
            <button type="submit">Sign In</button>
            <button type="button" id="cust-reset-btn" class="secondary">Reset Password</button>
            <div id="cust-login-msg" style="font-size:12px;color:var(--gold);grid-column:1 / -1"></div>
          </form>

          <form id="cust-reg-form" class="enquiry-form" style="margin:0">
            <h4 style="margin:0 0 6px;grid-column:1 / -1">Create Customer Account</h4>
            <input name="fullName" type="text" placeholder="Full Name" required>
            <input name="email" type="email" placeholder="Email Address" required>
            <input name="phone" type="tel" placeholder="Phone Number" required>
            <input name="password" type="password" placeholder="Password (min 6 chars)" minlength="6" required>
            <input name="localities" type="text" placeholder="Preferred Localities (e.g. Bodakdev, Thaltej)">
            <button type="submit">Create Account</button>
            <div id="cust-reg-msg" style="font-size:12px;color:var(--gold);grid-column:1 / -1"></div>
          </form>
        </div>
      `;

      bodyEl.querySelector('#cust-login-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const res = await customerStore.login({ email: fd.get('email'), password: fd.get('password') });
        if (!res.ok) {
          bodyEl.querySelector('#cust-login-msg').textContent = res.message;
        } else {
          onPreferenceChange?.();
          render();
        }
      };

      bodyEl.querySelector('#cust-reset-btn').onclick = async () => {
        const email = bodyEl.querySelector('#cust-login-form input[name="email"]').value;
        const res = await customerStore.requestPasswordReset(email);
        bodyEl.querySelector('#cust-login-msg').textContent = res.message;
      };

      bodyEl.querySelector('#cust-reg-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const locs = String(fd.get('localities') || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const res = await customerStore.register({
          fullName: fd.get('fullName'),
          email: fd.get('email'),
          phone: fd.get('phone'),
          password: fd.get('password'),
          preferredLocalities: locs,
        });
        bodyEl.querySelector('#cust-reg-msg').textContent = res.message;
        if (res.ok) {
          onPreferenceChange?.();
          render();
        }
      };
      return;
    }

    const recentEntries = customerStore.getRecentEntries ? customerStore.getRecentEntries() : [];
    const allProps = propertyStore.getAll();
    const recentProps = recentEntries
      .map((entry) => {
        const prop = allProps.find((p) => p.id === entry.id);
        return prop ? { ...prop, viewedAt: entry.viewedAt } : null;
      })
      .filter(Boolean);
    const savedCount = customerStore.getSavedIds().length;
    const enquiryCount = customerStore.listMyEnquiries().length;
    const upcomingVisits = customerStore
      .listMySiteVisits()
      .filter((v) => ['pending', 'accepted', 'rescheduled'].includes(v.status)).length;
    bodyEl.innerHTML = `
      <div class="detail-grid" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:12px">
        <div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;text-align:center"><b style="color:var(--gold);font-size:16px">${savedCount}</b><div style="font-size:11px;color:var(--ivory-muted)">Saved</div></div>
        <div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;text-align:center"><b style="color:var(--gold);font-size:16px">${recentProps.length}</b><div style="font-size:11px;color:var(--ivory-muted)">Recently Viewed</div></div>
        <div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;text-align:center"><b style="color:var(--gold);font-size:16px">${enquiryCount}</b><div style="font-size:11px;color:var(--ivory-muted)">Active Enquiries</div></div>
        <div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;text-align:center"><b style="color:var(--gold);font-size:16px">${upcomingVisits}</b><div style="font-size:11px;color:var(--ivory-muted)">Upcoming Visits</div></div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <div style="display:flex;align-items:center;gap:10px">
          <img src="${sess.avatarUrl || 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" rx="24" fill="#1f4d3a"/><text x="24" y="30" text-anchor="middle" fill="#c9a24d" font-size="20" font-family="sans-serif">VA</text></svg>')}" alt="Avatar" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:1px solid var(--gold)">
          <div>
            <b>${sess.fullName}</b>
            <div style="font-size:12px;color:var(--ivory-muted)">${sess.email} &bull; ${sess.phone || 'No phone'}</div>
          </div>
        </div>
        <button id="cust-logout-btn" class="secondary">Logout</button>
      </div>

      <form id="cust-profile-form" class="enquiry-form">
        <input name="fullName" type="text" value="${sess.fullName || ''}" placeholder="Full Name" required>
        <input name="phone" type="tel" value="${sess.phone || ''}" placeholder="Phone Number (optional)">
        <input name="avatarUrl" type="url" value="${sess.avatarUrl || ''}" placeholder="Profile Photo URL (optional)">
        <select name="preferredPropertyType">
          <option value="" ${!sess.preferredPropertyType ? 'selected' : ''}>Preferred Property Type (Any)</option>
          <option value="Residential Apartments" ${sess.preferredPropertyType === 'Residential Apartments' ? 'selected' : ''}>Residential Apartments</option>
          <option value="Villas" ${sess.preferredPropertyType === 'Villas' ? 'selected' : ''}>Villas</option>
          <option value="Commercial Offices" ${sess.preferredPropertyType === 'Commercial Offices' ? 'selected' : ''}>Commercial Offices</option>
        </select>
        <input name="budgetPreference" type="text" value="${sess.budgetPreference || ''}" placeholder="Budget Preference (optional, e.g. 1 Cr - 2 Cr)">
        <input name="localities" type="text" value="${(sess.preferredLocalities || []).join(', ')}" placeholder="Preferred Ahmedabad Localities (comma separated)">
        <button type="submit">Save Profile</button>
      </form>
      <div id="cust-profile-msg" style="font-size:12px;color:var(--gold);margin-top:6px"></div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin:12px 0 6px">
        <h4 style="margin:0">Recently Viewed Properties (${recentProps.length})</h4>
        ${recentProps.length ? '<button id="cust-clear-recent" class="secondary" style="font-size:11px;padding:4px 8px">Clear History</button>' : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${recentProps.length ? recentProps.map((p) => `<button class="secondary" data-open-recent="${p.id}" style="font-size:11px;padding:5px 9px">${p.name} (${p.locality})${p.viewedAt ? ` • ${new Date(p.viewedAt).toLocaleDateString('en-IN')}` : ''}</button>`).join('') : '<span style="font-size:12px;color:var(--ivory-muted)">No recently viewed properties yet.</span>'}
      </div>
    `;

    bodyEl.querySelector('#cust-logout-btn').onclick = () => {
      customerStore.logout();
      render();
    };
    const clearRecentBtn = bodyEl.querySelector('#cust-clear-recent');
    if (clearRecentBtn) {
      clearRecentBtn.onclick = () => {
        customerStore.clearRecent?.();
        render();
      };
    }
    bodyEl.querySelector('#cust-profile-form').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const locs = String(fd.get('localities') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      customerStore.updateProfile({
        fullName: fd.get('fullName'),
        phone: fd.get('phone'),
        avatarUrl: fd.get('avatarUrl'),
        preferredPropertyType: fd.get('preferredPropertyType'),
        budgetPreference: fd.get('budgetPreference'),
        preferredLocalities: locs,
      });
      bodyEl.querySelector('#cust-profile-msg').textContent = 'Profile updated.';
      onPreferenceChange?.();
    };
    bodyEl.querySelectorAll('[data-open-recent]').forEach((btn) => {
      btn.onclick = () => {
        const proj = propertyStore.getAll().find((p) => p.id === btn.dataset.openRecent);
        if (proj) {
          close();
          onOpenShowcase?.(proj);
        }
      };
    });
  }

  function renderSavedTab() {
    const savedIds = customerStore.getSavedIds();
    const q = savedSearch.trim().toLowerCase();
    const items = propertyStore
      .getAll()
      .filter((p) => savedIds.includes(p.id))
      .filter((p) => !q || `${p.name} ${p.locality} ${p.builderName}`.toLowerCase().includes(q));

    bodyEl.innerHTML = `
      <div class="geo-search-row" style="margin-bottom:10px">
        <input id="cust-saved-search" type="text" value="${savedSearch}" placeholder="Search your saved properties...">
      </div>
      <div id="cust-saved-list" class="prop-grid"></div>
    `;

    bodyEl.querySelector('#cust-saved-search').oninput = (e) => {
      savedSearch = e.target.value;
      renderSavedTab();
    };

    const listEl = bodyEl.querySelector('#cust-saved-list');
    if (!items.length) {
      listEl.innerHTML = '<p style="color:var(--ivory-muted);font-size:13px">No saved properties match your search.</p>';
      return;
    }

    for (const p of items) {
      const card = document.createElement('div');
      card.className = 'prop-card';
      card.innerHTML = `
        <img src="${p.images[0]}" alt="${p.name}">
        <div class="prop-card-body">
          <span class="${p.isDemo ? 'badge-demo' : 'badge-verified'}">${p.isDemo ? 'UNVERIFIED / DEMO' : 'VERIFIED BUILDER LISTING'}</span>
          <h4 style="margin:6px 0 2px">${p.name}</h4>
          <div class="prop-meta">${p.builderName} &bull; ${p.locality}</div>
          <div class="hud-actions" style="margin-top:8px">
            <button data-act="open">Showroom</button>
            <button class="secondary" data-act="nav">Navigate</button>
            <button class="secondary" data-act="rm">Remove</button>
          </div>
        </div>
      `;
      card.querySelector('[data-act="open"]').onclick = () => {
        close();
        onOpenShowcase?.(p);
      };
      card.querySelector('[data-act="nav"]').onclick = () => {
        close();
        onNavigateTo?.(p);
      };
      card.querySelector('[data-act="rm"]').onclick = async () => {
        await customerStore.toggleSave(p.id);
        render();
      };
      listEl.appendChild(card);
    }
  }

  function renderCompareTab() {
    const cmpIds = customerStore.getCompareIds();
    const items = propertyStore.getAll().filter((p) => cmpIds.includes(p.id));
    if (!items.length) {
      bodyEl.innerHTML =
        '<p style="color:var(--ivory-muted);font-size:13px">Select up to 4 properties using the "Compare +" button in Property Discovery to compare them side by side.</p>';
      return;
    }

    const rows = [
      ['Verification Status', (p) => (p.isDemo ? 'UNVERIFIED / DEMO' : 'VERIFIED BUILDER LISTING')],
      ['Locality', (p) => p.locality || 'Not provided'],
      ['Property Type', (p) => p.category || 'Not provided'],
      ['Builder', (p) => p.builderName || 'Not provided'],
      ['Price Range', (p) => p.priceLabel || 'Not provided'],
      ['Configuration', (p) => p.configurations || 'Not provided'],
      ['Project Status', (p) => p.status || 'Not provided'],
      ['Amenities', (p) => (Array.isArray(p.amenities) && p.amenities.length ? p.amenities.join(', ') : 'Not provided')],
      ['Floor Plans', (p) => (Array.isArray(p.floorPlans) && p.floorPlans.length ? `${p.floorPlans.length} uploaded` : 'Not provided')],
      ['Photographs', (p) => (Array.isArray(p.images) && p.images.length ? `${p.images.length} available` : 'Not provided')],
      ['Official Website', (p) => (p.website ? `<a href="${p.website}" target="_blank" rel="noopener" style="color:var(--gold)">Visit ↗</a>` : 'Not provided')],
    ];

    bodyEl.innerHTML = `
      <div style="display:flex;justify-content:flex-end;margin-bottom:8px">
        <button id="cust-cmp-clear" class="secondary" style="font-size:11px;padding:4px 9px">Clear Comparison</button>
      </div>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr>
              <th style="text-align:left;padding:6px;border-bottom:1px solid var(--border-subtle)">Attribute</th>
              ${items.map((p) => `<th style="text-align:left;padding:6px;border-bottom:1px solid var(--border-subtle);color:var(--gold)">${p.name}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                ([label, fn]) => `
              <tr>
                <td style="padding:6px;border-bottom:1px solid rgba(255,255,255,0.06);color:var(--ivory-muted)"><b>${label}</b></td>
                ${items.map((p) => `<td style="padding:6px;border-bottom:1px solid rgba(255,255,255,0.06)">${fn(p)}</td>`).join('')}
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
    bodyEl.querySelector('#cust-cmp-clear').onclick = () => {
      customerStore.clearCompare();
      render();
    };
  }

  function renderEnquiriesTab() {
    const sess = customerStore.getSession();
    const enquiries = customerStore.listMyEnquiries();
    const visits = customerStore.listMySiteVisits();
    const props = propertyStore.getAll();

    bodyEl.innerHTML = `
      <h4 style="margin:0 0 6px">Request Property Site Visit</h4>
      <p style="font-size:11px;color:var(--ivory-muted);margin:0 0 8px">
        Note: A site visit request starts as <b>Pending</b> and is not confirmed until the builder accepts it.
      </p>
      <form id="cust-visit-form" class="enquiry-form">
        <select name="propertyId" required>
          ${props.map((p) => `<option value="${p.id}">${p.name} (${p.locality})</option>`).join('')}
        </select>
        <input name="preferredDate" type="date" required>
        <input name="preferredTime" type="time" value="11:00" required>
        <input name="customerName" type="text" value="${sess?.fullName || ''}" placeholder="Your Name" required>
        <input name="contactNumber" type="tel" value="${sess?.phone || ''}" placeholder="Contact Number" required>
        <input name="message" type="text" placeholder="Optional note for builder">
        <button type="submit">Request Site Visit</button>
      </form>
      <div id="cust-visit-msg" style="font-size:12px;color:var(--gold);margin:6px 0 12px"></div>

      <h4 style="margin:10px 0 6px">Site Visit Requests (${visits.length})</h4>
      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px">
        ${visits.length ? visits.map((v) => `<div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;font-size:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div><b>${v.projectName}</b> &bull; ${v.preferredDate} at ${v.preferredTime} IST &bull; <span style="color:var(--gold);text-transform:uppercase">${v.status}</span><br><span style="color:var(--ivory-muted)">${v.builderNote || ''}</span></div>${['pending', 'rescheduled'].includes(v.status) ? `<button class="secondary" data-cancel-visit="${v.id}" style="font-size:11px;padding:4px 8px">Cancel</button>` : ''}</div>`).join('') : '<span style="font-size:12px;color:var(--ivory-muted)">No site visit requests yet.</span>'}
      </div>

      <h4 style="margin:10px 0 6px">Enquiry History (${enquiries.length})</h4>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${enquiries.length ? enquiries.map((e) => `<div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;font-size:12px"><b>${e.projectName || 'Property'}</b> &bull; ${e.enquiryType || 'enquiry'} &bull; <span style="color:var(--gold);text-transform:uppercase">${e.status || 'submitted'}</span><br><span style="color:var(--ivory-muted)">${e.message || ''} (${new Date(e.createdAt).toLocaleDateString()})</span></div>`).join('') : '<span style="font-size:12px;color:var(--ivory-muted)">No enquiries submitted while signed in.</span>'}
      </div>
    `;

    bodyEl.querySelector('#cust-visit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const pid = fd.get('propertyId');
      const proj = props.find((p) => p.id === pid);
      const res = await customerStore.submitSiteVisit({
        propertyId: pid,
        builderId: proj?.builderId || null,
        projectName: proj?.name || 'Property',
        preferredDate: fd.get('preferredDate'),
        preferredTime: fd.get('preferredTime'),
        customerName: fd.get('customerName'),
        contactNumber: fd.get('contactNumber'),
        message: fd.get('message'),
      });
      bodyEl.querySelector('#cust-visit-msg').textContent = res.ok
        ? 'Site visit requested (Status: PENDING builder confirmation).'
        : res.message;
      if (res.ok) renderEnquiriesTab();
    };
    bodyEl.querySelectorAll('[data-cancel-visit]').forEach((btn) => {
      btn.onclick = () => {
        customerStore.cancelSiteVisit?.(btn.dataset.cancelVisit);
        renderEnquiriesTab();
      };
    });
  }

  function renderNotificationsTab() {
    const sess = customerStore.getSession();
    const consent = Boolean(sess?.notificationConsent);
    const list = customerStore.listNotifications();
    bodyEl.innerHTML = `
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:10px">
        <input id="cust-notif-consent" type="checkbox" ${consent ? 'checked' : ''} ${sess ? '' : 'disabled'}>
        Enable in-app notifications for builder responses &amp; site visit updates
      </label>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <span style="font-size:12px;color:var(--ivory-muted)">${sess ? (consent ? 'Notifications active.' : 'Opt in above to receive updates.') : 'Log in to manage notifications.'}</span>
        <button id="cust-notif-read" class="secondary" style="font-size:11px;padding:4px 9px">Mark All Read</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${list.length ? list.map((n) => `<div style="padding:8px;border:1px solid var(--border-subtle);border-radius:8px;font-size:12px;opacity:${n.isRead ? '0.65' : '1'}"><b>${n.title}</b><br><span style="color:var(--ivory-muted)">${n.body}</span></div>`).join('') : '<span style="font-size:12px;color:var(--ivory-muted)">No notifications yet.</span>'}
      </div>
    `;
    bodyEl.querySelector('#cust-notif-consent').onchange = (e) => {
      customerStore.setNotificationConsent(e.target.checked);
      renderNotificationsTab();
    };
    bodyEl.querySelector('#cust-notif-read').onclick = () => {
      customerStore.markAllNotificationsRead();
      render();
    };
  }

  function render() {
    renderTabs();
    if (activeTab === 'account') renderAccountTab();
    else if (activeTab === 'saved') renderSavedTab();
    else if (activeTab === 'compare') renderCompareTab();
    else if (activeTab === 'enquiries') renderEnquiriesTab();
    else renderNotificationsTab();
  }

  closeBtn.onclick = close;
  return { open, close, render };
}
