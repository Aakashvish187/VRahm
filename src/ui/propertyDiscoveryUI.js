import { formatLatLng } from '../geo/coords.js';
import { enrichBuildingRecord } from '../data/buildingDatabase.js';
import { createPropertyShowcase3D } from './propertyShowcase3D.js';
import { trackEvent } from '../analytics/eventTracker.js';

/**
 * Manages the Property Discovery Modal, OSM Building Intelligence Card,
 * Enquiry/Site-Visit form, and Builder Portal modal.
 */
export function createPropertyDiscoveryUI({
  propertyStore,
  customerStore,
  onNavigateTo,
  onViewOn3DMap,
  onTourFlat,
  onOpenAccount,
  onClearHighlight,
}) {
  const modal = document.getElementById('property-discovery-modal');
  const gridEl = document.getElementById('prop-grid');
  const searchInput = document.getElementById('prop-search-input');
  const localitySelect = document.getElementById('prop-locality-filter');
  const typeSelect = document.getElementById('prop-type-filter');
  const bhkSelect = document.getElementById('prop-bhk-filter');
  const budgetSelect = document.getElementById('prop-budget-filter');
  const pageLabel = document.getElementById('prop-page-label');
  const personalizedStrip = document.getElementById('prop-personalized-strip');
  const detailModal = document.getElementById('prop-detail-modal');
  const detailBody = document.getElementById('prop-detail-body');
  const builderModal = document.getElementById('builder-portal-modal');
  const card = document.getElementById('property-card');

  const showcase3D = createPropertyShowcase3D({
    propertyStore,
    onNavigateTo: (proj) => {
      modal.hidden = true;
      onNavigateTo?.(proj);
    },
    onTourFlat: (proj) => {
      modal.hidden = true;
      onTourFlat?.(proj);
    },
  });

  let currentPage = 1;
  let debounceTimer = null;

  function renderListings() {
    const res = propertyStore.query({
      search: searchInput.value,
      locality: localitySelect.value,
      category: typeSelect.value,
      bhk: bhkSelect?.value || 'all',
      budget: budgetSelect?.value || 'all',
      page: currentPage,
      pageSize: 4,
    });
    currentPage = res.page;
    pageLabel.textContent = `Page ${res.page} / ${res.totalPages} (${res.total} projects)`;

    if (personalizedStrip && customerStore) {
      const sess = customerStore.getSession();
      const prefs = sess?.preferredLocalities || [];
      const recentIds = customerStore.getRecentIds();
      const allProps = propertyStore.getAll();
      const rec = prefs.length
        ? allProps.filter((p) => prefs.some((l) => p.locality.toLowerCase().includes(l.toLowerCase()))).slice(0, 2)
        : allProps.filter((p) => !p.isDemo).slice(0, 2);
      const recHtml = rec.length
        ? `<span><b>Recommended:</b> ${rec.map((p) => `<button class="secondary" data-pquick="${p.id}" style="font-size:10px;padding:2px 6px">${p.name}</button>`).join(' ')}</span>`
        : '';
      const recentHtml = recentIds.length
        ? `<span><b>Recently Viewed:</b> ${recentIds.length}</span>`
        : '';
      const cmpCount = customerStore.getCompareIds().length;
      const cmpHtml = cmpCount
        ? `<button id="prop-open-cmp" class="secondary" style="font-size:10px;padding:2px 7px">Compare (${cmpCount}/4)</button>`
        : '';
      personalizedStrip.innerHTML = `${recHtml} ${recentHtml} ${cmpHtml}`;
      personalizedStrip.querySelectorAll('[data-pquick]').forEach((b) => {
        b.onclick = () => {
          const pr = allProps.find((x) => x.id === b.dataset.pquick);
          if (pr) {
            customerStore.recordView(pr.id);
            showcase3D.open(pr);
          }
        };
      });
      const cmpBtn = personalizedStrip.querySelector('#prop-open-cmp');
      if (cmpBtn) cmpBtn.onclick = () => onOpenAccount?.('compare');
    }

    gridEl.innerHTML = '';
    if (!res.items.length) {
      gridEl.innerHTML = '<p style="color:var(--ivory-muted)">No matching properties found.</p>';
      return;
    }

    for (const proj of res.items) {
      trackEvent({
        eventType: 'property_impression',
        propertyId: proj.id,
        builderId: proj.builderId,
        locality: proj.locality,
        dedupeWindowMs: 30000,
      });
      const el = document.createElement('div');
      el.className = 'prop-card';
      const badge = proj.isDemo
        ? '<span class="badge-demo">UNVERIFIED / DEMO</span>'
        : '<span class="badge-verified">VERIFIED BUILDER LISTING</span>';
      const isSaved = customerStore?.isSaved(proj.id);
      const isCmp = customerStore?.getCompareIds().includes(proj.id);
      el.innerHTML = `
        <img src="${proj.images[0]}" alt="${proj.name}">
        <div class="prop-card-body">
          <div class="prop-card-top">${badge} <span class="prop-cat">${proj.status}</span></div>
          <h4>${proj.name}</h4>
          <div class="prop-meta">${proj.builderName} &bull; ${proj.locality}</div>
          <div class="prop-meta">${proj.configurations} &bull; ${proj.priceLabel}</div>
          <div class="hud-actions" style="margin-top:8px;margin-bottom:0">
            <button data-act="showcase">3D Showcase</button>
            <button class="secondary" data-act="details">Details</button>
            <button class="secondary" data-act="save">${isSaved ? 'Saved ★' : 'Save'}</button>
            <button class="secondary" data-act="cmp">${isCmp ? 'Comparing ✓' : 'Compare +'}</button>
            <button class="secondary" data-act="map3d">3D Map</button>
            <button class="secondary" data-act="nav">Route</button>
          </div>
        </div>
      `;
      el.querySelector('[data-act="showcase"]').onclick = () => {
        customerStore?.recordView(proj.id);
        showcase3D.open(proj);
      };
      el.querySelector('[data-act="details"]').onclick = () => {
        customerStore?.recordView(proj.id);
        trackEvent({ eventType: 'property_details_viewed', propertyId: proj.id, builderId: proj.builderId, locality: proj.locality });
        openProjectDetail(proj);
      };
      el.querySelector('[data-act="save"]').onclick = async () => {
        const sRes = await customerStore?.toggleSave(proj.id);
        if (sRes?.saved) trackEvent({ eventType: 'property_saved', propertyId: proj.id, builderId: proj.builderId, locality: proj.locality });
        renderListings();
      };
      el.querySelector('[data-act="cmp"]').onclick = () => {
        const cRes = customerStore?.toggleCompare(proj.id);
        if (cRes?.added) trackEvent({ eventType: 'property_compared', propertyId: proj.id, builderId: proj.builderId, locality: proj.locality });
        if (cRes && !cRes.ok) alert(cRes.message);
        renderListings();
      };
      el.querySelector('[data-act="map3d"]').onclick = () => {
        modal.hidden = true;
        onViewOn3DMap?.(proj);
      };
      el.querySelector('[data-act="nav"]').onclick = () => {
        trackEvent({ eventType: 'navigation_requested', propertyId: proj.id, builderId: proj.builderId, locality: proj.locality });
        modal.hidden = true;
        onNavigateTo?.(proj);
      };
      gridEl.appendChild(el);
    }
  }

  function openProjectDetail(proj) {
    const badge = proj.isDemo
      ? '<span class="badge-demo">UNVERIFIED / DEMO</span>'
      : '<span class="badge-verified">VERIFIED BUILDER LISTING</span>';
    const websiteBtn = proj.website
      ? `<a class="btn-link" href="${proj.website}" target="_blank" rel="noopener">Visit Website</a>`
      : `<span style="font-size:11px;color:var(--ivory-muted)">Official website not available</span>`;
    const osmUrl = `https://www.openstreetmap.org/?mlat=${proj.lat}&mlon=${proj.lng}#map=18/${proj.lat}/${proj.lng}`;

    detailBody.innerHTML = `
      ${badge}
      <h2 style="margin:8px 0 4px">${proj.name}</h2>
      <p style="margin:0 0 10px;color:var(--ivory-muted)">By ${proj.builderName} &bull; ${proj.category} (${proj.status})</p>
      <img src="${proj.images[0]}" alt="${proj.name}" style="width:100%;border-radius:8px;margin-bottom:10px">
      <p style="font-size:13px">${proj.description}</p>
      <div class="detail-grid">
        <div><b>Address:</b> ${proj.address}</div>
        <div><b>Configurations:</b> ${proj.configurations}</div>
        <div><b>Price:</b> ${proj.priceLabel}</div>
        <div><b>Amenities:</b> ${proj.amenities.join(', ') || 'N/A'}</div>
      </div>
      <div class="hud-actions" style="margin-top:10px">
        <button id="pd-showcase">VIEW 3D PROPERTY</button>
        <button id="pd-route" class="secondary">DRIVE TO PROPERTY</button>
        <button id="pd-visit-btn" class="secondary">REQUEST SITE VISIT</button>
        <button id="pd-contact-btn" class="secondary">CONTACT BUILDER</button>
        <a class="btn-link" href="${osmUrl}" target="_blank" rel="noopener">OpenStreetMap</a>
        ${websiteBtn}
      </div>
      <hr style="border:none;border-top:1px solid var(--border-subtle);margin:12px 0">
      <h4 style="margin:0 0 6px">Enquire / Schedule Site Visit</h4>
      <form id="pd-enquiry-form" class="enquiry-form">
        <input name="name" type="text" placeholder="Your Name" required>
        <input name="phone" type="tel" placeholder="Phone Number" required>
        <input name="visitDate" type="date" title="Preferred Site Visit Date">
        <button type="submit">Submit Enquiry / Site Visit</button>
      </form>
      <div id="pd-enquiry-status" style="font-size:12px;margin-top:6px;color:var(--gold)"></div>
    `;

    detailBody.querySelector('#pd-showcase').onclick = () => {
      detailModal.hidden = true;
      showcase3D.open(proj);
    };
    detailBody.querySelector('#pd-visit-btn').onclick = () => {
      detailBody.querySelector('#pd-enquiry-form input[name="visitDate"]')?.focus();
    };
    detailBody.querySelector('#pd-contact-btn').onclick = () => {
      detailBody.querySelector('#pd-enquiry-form input[name="name"]')?.focus();
    };
    detailBody.querySelector('#pd-route').onclick = () => {
      detailModal.hidden = true;
      modal.hidden = true;
      onNavigateTo?.(proj);
    };
    detailBody.querySelector('#pd-enquiry-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const res = await propertyStore.submitEnquiry({
        project_name: proj.name,
        customer_name: fd.get('name'),
        customer_phone: fd.get('phone'),
        visit_date: fd.get('visitDate') || null,
        enquiry_type: fd.get('visitDate') ? 'site_visit' : 'enquiry',
      });
      detailBody.querySelector('#pd-enquiry-status').textContent =
        res.mode === 'supabase'
          ? 'Enquiry submitted to builder.'
          : 'Demo enquiry recorded locally (connect Supabase for live CRM).';
    };

    detailModal.hidden = false;
  }

  /**
   * Shows the local OSM Building Intelligence Card (no paid Places API).
   */
  function showBuildingIntelligence(record, nearbyPois) {
    const b = enrichBuildingRecord(record, nearbyPois);
    const poiHtml = b.nearbyPois.length
      ? b.nearbyPois.map((p) => `<li>${p.name} (${p.dist}m)</li>`).join('')
      : '<li>No mapped OSM POI nearby</li>';

    const webHtml = b.website
      ? `<a href="${b.website}" target="_blank" rel="noopener" style="color:var(--gold)">${b.website}</a>`
      : 'Information not available.';
    const phoneHtml = b.phone ? `<br>Phone: ${b.phone}` : '';
    const footprintNotice = !record.meta?.name
      ? '<div style="font-size:11px;color:var(--ivory);background:rgba(201,162,77,0.12);border:1px solid rgba(201,162,77,0.35);padding:6px 8px;border-radius:6px;margin-bottom:6px">Building footprint available — property information not yet provided.</div>'
      : '';

    card.innerHTML = `
      <b>${b.displayName}</b>
      <div style="font-size:11px;color:var(--gold);margin-bottom:6px">OPENSTREETMAP BUILDING DATA &bull; ${b.osmId}</div>
      ${footprintNotice}
      <div style="font-size:12px;color:var(--ivory-muted)">
        Type: ${b.buildingType}<br>
        Address: ${b.address}<br>
        Est. Height: ${b.height}m (~${b.floors} floors) &bull; ~${b.approxAreaSqm} sq.m<br>
        Coords: ${formatLatLng(b.lat, b.lng)}<br>
        Confidence: ${b.matchConfidence}<br>
        Website: ${webHtml}${phoneHtml}
      </div>
      <div style="font-size:11px;margin-top:6px">
        <b>Nearby OSM Landmarks:</b>
        <ul style="margin:3px 0 8px 16px;padding:0;color:var(--ivory-muted)">${poiHtml}</ul>
      </div>
      <div class="hud-actions">
        <button id="bi-route">NAVIGATE HERE</button>
        <a class="btn-link" href="${b.osmUrl}" target="_blank" rel="noopener">OpenStreetMap</a>
        <button id="bi-props" class="secondary">Nearby Props</button>
        <button id="bi-close" class="secondary">Close</button>
      </div>
    `;
    card.hidden = false;

    card.querySelector('#bi-route').onclick = () => {
      onNavigateTo?.({ name: b.displayName, x: record.cx, z: record.cz, lat: b.lat, lng: b.lng });
    };
    card.querySelector('#bi-props').onclick = () => {
      modal.hidden = false;
      renderListings();
    };
    card.querySelector('#bi-close').onclick = () => {
      card.hidden = true;
      onClearHighlight?.();
    };
  }

  function showDemoProjectCard(proj) {
    const badgeClass = proj.isDemo ? 'badge-demo' : 'badge-verified';
    const badgeLabel = proj.isDemo ? 'UNVERIFIED / DEMO' : 'VERIFIED BUILDER LISTING';
    const hasInterior = Boolean(proj.interiorModelUrl || proj.walkthroughMetaUrl || proj.isDemo);
    card.innerHTML = `
      <span class="${badgeClass}">${badgeLabel}</span>
      <b style="margin-top:4px">${proj.name}</b>
      <p>${proj.configurations} &bull; ${proj.locality}<br>${proj.priceLabel}</p>
      <div class="hud-actions">
        <button id="pc-showcase">3D Showcase</button>
        <button id="pc-details" class="secondary">Full Details</button>
        ${hasInterior ? '<button id="pc-tour" class="secondary">Tour Flat</button>' : ''}
        <button id="pc-close" class="secondary">Close</button>
      </div>
    `;
    card.hidden = false;
    card.querySelector('#pc-showcase').onclick = () => {
      customerStore?.recordView?.(proj.id);
      showcase3D.open(proj);
    };
    card.querySelector('#pc-details').onclick = () => openProjectDetail(proj);
    const tourBtn = card.querySelector('#pc-tour');
    if (tourBtn) tourBtn.onclick = () => onTourFlat?.(proj);
    card.querySelector('#pc-close').onclick = () => {
      card.hidden = true;
      onClearHighlight?.();
    };
  }

  // Event listeners
  searchInput.oninput = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      currentPage = 1;
      renderListings();
    }, 180);
  };
  localitySelect.onchange = () => {
    currentPage = 1;
    renderListings();
  };
  typeSelect.onchange = () => {
    currentPage = 1;
    renderListings();
  };
  if (bhkSelect) {
    bhkSelect.onchange = () => {
      currentPage = 1;
      renderListings();
    };
  }
  if (budgetSelect) {
    budgetSelect.onchange = () => {
      currentPage = 1;
      renderListings();
    };
  }
  document.getElementById('prop-prev-page').onclick = () => {
    currentPage--;
    renderListings();
  };
  document.getElementById('prop-next-page').onclick = () => {
    currentPage++;
    renderListings();
  };
  document.getElementById('btn-close-prop-modal').onclick = () => {
    modal.hidden = true;
  };
  document.getElementById('btn-close-prop-detail').onclick = () => {
    detailModal.hidden = true;
  };
  document.getElementById('btn-open-builder-portal').onclick = () => {
    builderModal.hidden = false;
  };
  document.getElementById('btn-close-builder-portal').onclick = () => {
    builderModal.hidden = true;
  };
  document.getElementById('builder-submit-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await propertyStore.submitBuilderProject({
      project_name: fd.get('projectName'),
      builder_name: fd.get('builderName'),
      category: fd.get('category'),
      project_status: fd.get('status'),
      locality: fd.get('locality'),
      address: fd.get('address'),
      configurations: fd.get('configurations'),
      starting_price: fd.get('price') || null,
      website_url: fd.get('website') || null,
      lat: 23.0387,
      lng: 72.5116,
    });
    document.getElementById('builder-submit-status').textContent = res.message;
  };

  return {
    openDiscovery() {
      modal.hidden = false;
      renderListings();
    },
    openProjectDetail,
    openShowcase: (proj) => showcase3D.open(proj),
    showBuildingIntelligence,
    showDemoProjectCard,
  };
}
