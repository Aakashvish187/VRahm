import { escapeHtml } from '../utils/sanitize.js';

/**
 * Phase 38: Destination Discovery Browser, Landmark Info Panel,
 * and Non-Blocking Destination Completed Notification.
 */
export function createDestinationDiscoveryUI({
  destinationRegistry,
  getPlayerPos,
  onNavigate,
  onOpenProperty,
  onContinueExploring,
  onMarkExploring,
  onExplore3D,
}) {
  const toastEl = document.getElementById('dest-complete-toast');
  const toastNameEl = document.getElementById('dest-complete-name');
  const btnToastExplore = document.getElementById('btn-dest-explore');
  const btnToastContinue = document.getElementById('btn-dest-continue');

  const lmModal = document.getElementById('landmark-info-modal');
  const lmBody = document.getElementById('landmark-info-body');
  const btnCloseLm = document.getElementById('btn-close-landmark');

  const discModal = document.getElementById('dest-discovery-modal');
  const discSearch = document.getElementById('dest-search-input');
  const discList = document.getElementById('dest-discovery-list');
  const btnCloseDisc = document.getElementById('btn-close-dest-disc');

  let activeFilter = 'all';
  let currentArrivedDest = null;

  function showArrivalNotification(dest) {
    if (!toastEl || !dest) return;
    currentArrivedDest = dest;
    if (toastNameEl) toastNameEl.textContent = dest.name;
    toastEl.hidden = false;
  }

  function hideArrivalNotification() {
    if (toastEl) toastEl.hidden = true;
  }

  function openDestinationInfo(dest) {
    if (!dest) return;
    if (dest.destinationType === 'property' && dest.propertyRef) {
      onMarkExploring?.();
      onOpenProperty?.(dest.propertyRef);
      return;
    }
    if (!lmModal || !lmBody) return;
    onMarkExploring?.();

    const isSaved = destinationRegistry.isSaved(dest.id);
    const hasWeb = Boolean(dest.officialWebsite && /^https?:\/\//i.test(dest.officialWebsite));

    lmBody.innerHTML = `
      <div class="mission-top">
        <span class="mission-cat">${escapeHtml(dest.category)}</span>
        <span class="mission-status">${escapeHtml(dest.verificationStatus)}</span>
      </div>
      <h3 style="margin:8px 0 4px">${escapeHtml(dest.name)}</h3>
      <div class="prop-meta">${escapeHtml(dest.locality)} • ${dest.lat.toFixed(5)}° N, ${dest.lng.toFixed(5)}° E</div>
      <p style="font-size:13px;margin:10px 0">${escapeHtml(dest.description)}</p>
      <div style="font-size:11px;color:var(--ivory-muted);margin-bottom:12px">
        Source: ${escapeHtml(dest.informationSource || 'OpenStreetMap')}
        ${dest.landmarkModelRef ? ' • 3D Model: Sompura/Khamira Procedural GLB' : ''}
      </div>
      <div class="hud-actions" style="flex-wrap:wrap">
        <button id="lm-act-nav" ${dest.playable3D ? '' : 'disabled'}>${dest.playable3D ? 'NAVIGATE HERE' : 'OUTSIDE 3D BOUNDS'}</button>
        ${dest.playable3D ? '<button id="lm-act-3d" class="secondary">EXPLORE 3D LOCATION</button>' : ''}
        <button id="lm-act-save" class="secondary">${isSaved ? '★ SAVED' : '☆ SAVE'}</button>
        ${hasWeb ? `<a id="lm-act-web" href="${escapeHtml(dest.officialWebsite)}" target="_blank" rel="noopener noreferrer" class="secondary" style="display:inline-flex;align-items:center;padding:8px 12px;border-radius:8px;text-decoration:none;font-weight:700;border:1px solid var(--border-subtle);color:var(--ivory)">OPEN OFFICIAL WEBSITE ↗</a>` : ''}
        <button id="lm-act-return" class="secondary">RETURN TO DRIVING</button>
      </div>
    `;

    const explore3dBtn = lmBody.querySelector('#lm-act-3d');
    if (explore3dBtn) {
      explore3dBtn.onclick = () => {
        lmModal.hidden = true;
        onExplore3D?.(dest);
      };
    }

    const navBtn = lmBody.querySelector('#lm-act-nav');
    if (navBtn && dest.playable3D) {
      navBtn.onclick = () => {
        lmModal.hidden = true;
        onNavigate?.(dest);
      };
    }
    const saveBtn = lmBody.querySelector('#lm-act-save');
    if (saveBtn) {
      saveBtn.onclick = () => {
        const nowSaved = destinationRegistry.toggleSaved(dest.id);
        saveBtn.textContent = nowSaved ? '★ SAVED' : '☆ SAVE';
      };
    }
    const retBtn = lmBody.querySelector('#lm-act-return');
    if (retBtn) {
      retBtn.onclick = () => {
        lmModal.hidden = true;
      };
    }

    lmModal.hidden = false;
  }

  function renderDiscoveryList() {
    if (!discList) return;
    const pos = getPlayerPos?.() || { x: 0, z: 0 };
    const q = (discSearch?.value || '').trim().toLowerCase();
    const all = destinationRegistry.getWithDistances(pos.x, pos.z);

    const filtered = all.filter((d) => {
      if (q && !`${d.name} ${d.locality} ${d.category}`.toLowerCase().includes(q)) return false;
      if (activeFilter === 'landmarks') return d.destinationType === 'landmark';
      if (activeFilter === 'properties') return d.destinationType === 'property';
      if (activeFilter === 'visited') return d.visited;
      if (activeFilter === 'saved') return d.saved;
      return true;
    });

    discList.innerHTML = '';
    if (!filtered.length) {
      discList.innerHTML = '<div style="padding:14px;font-size:12px;color:var(--ivory-muted)">No matching destinations found.</div>';
      return;
    }

    for (const d of filtered) {
      const card = document.createElement('div');
      card.className = 'garage-card';
      card.innerHTML = `
        <div class="mission-top">
          <b>${d.visited ? '✓ ' : ''}${escapeHtml(d.name)}</b>
          <span class="mission-cat">${d.distanceKm} km</span>
        </div>
        <div class="prop-meta">${escapeHtml(d.category)} &bull; ${escapeHtml(d.verificationStatus)}</div>
        <div class="hud-actions" style="margin-top:8px;margin-bottom:0">
          <button data-act="explore" class="secondary">EXPLORE</button>
          <button data-act="nav" ${d.playable3D ? '' : 'disabled'}>${d.playable3D ? 'NAVIGATE' : 'PREVIEW ONLY'}</button>
        </div>
      `;
      card.querySelector('[data-act="explore"]').onclick = () => {
        discModal.hidden = true;
        openDestinationInfo(d);
      };
      const navBtn = card.querySelector('[data-act="nav"]');
      if (navBtn && d.playable3D) {
        navBtn.onclick = () => {
          discModal.hidden = true;
          onNavigate?.(d);
        };
      }
      discList.appendChild(card);
    }
  }

  if (btnToastExplore) {
    btnToastExplore.onclick = () => {
      hideArrivalNotification();
      if (currentArrivedDest) openDestinationInfo(currentArrivedDest);
    };
  }
  if (btnToastContinue) {
    btnToastContinue.onclick = () => {
      hideArrivalNotification();
      currentArrivedDest = null;
      onContinueExploring?.();
    };
  }
  if (btnCloseLm) btnCloseLm.onclick = () => (lmModal.hidden = true);
  if (btnCloseDisc) btnCloseDisc.onclick = () => (discModal.hidden = true);
  if (discSearch) discSearch.addEventListener('input', renderDiscoveryList);

  document.querySelectorAll('#dest-cat-tabs [data-dcat]').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('#dest-cat-tabs [data-dcat]').forEach((b) => b.classList.add('secondary'));
      btn.classList.remove('secondary');
      activeFilter = btn.dataset.dcat;
      renderDiscoveryList();
    };
  });

  function openDiscovery() {
    if (!discModal) return;
    renderDiscoveryList();
    discModal.hidden = false;
  }

  return {
    showArrivalNotification,
    hideArrivalNotification,
    openDestinationInfo,
    openDiscovery,
  };
}
