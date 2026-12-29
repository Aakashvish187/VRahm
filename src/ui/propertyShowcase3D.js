import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { escapeHtml, safeHttpUrl } from '../utils/sanitize.js';
import { trackEvent } from '../analytics/eventTracker.js';
import { AHMEDABAD_LANDMARKS, getDistanceKm } from '../data/ahmedabadZones.js';

const SAVED_PROPS_KEY = 'va_saved_properties_v1';

function readSavedIds() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SAVED_PROPS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeSavedIds(ids) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SAVED_PROPS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Phase 16: Interactive 3D Property Showroom, Floor Plan Explorer,
 * Fullscreen Swipeable Gallery, and Customer Conversion Hub.
 */
export function createPropertyShowcase3D({ propertyStore, onNavigateTo, onTourFlat }) {
  const modal = document.getElementById('showcase-modal');
  const closeBtn = document.getElementById('btn-close-showcase');
  const titleEl = document.getElementById('sc-title');
  const welcomeEl = document.getElementById('sc-welcome');
  const badgeEl = document.getElementById('sc-badge');
  const demoWarningEl = document.getElementById('sc-demo-warning');
  const shareBtn = document.getElementById('sc-btn-share');
  const saveBtn = document.getElementById('sc-btn-save');
  const metaEl = document.getElementById('sc-meta');
  const stageEl = document.getElementById('sc-3d-stage');
  const canvasEl = document.getElementById('sc-3d-canvas');
  const modelStatusEl = document.getElementById('sc-3d-status');
  const camBarEl = document.getElementById('sc-3d-cam-bar');
  const toolBarEl = document.getElementById('sc-3d-tool-bar');
  const spinBtn = document.getElementById('sc-btn-spin');
  const zoomInBtn = document.getElementById('sc-btn-zoom-in');
  const zoomOutBtn = document.getElementById('sc-btn-zoom-out');
  const fsBtn = document.getElementById('sc-btn-fullscreen');
  const camFrontBtn = document.getElementById('sc-cam-front');
  const camAerialBtn = document.getElementById('sc-cam-aerial');
  const camSideBtn = document.getElementById('sc-cam-side');
  const camResetBtn = document.getElementById('sc-cam-reset');
  const amenitiesPanelEl = document.getElementById('sc-amenities-panel');
  const locationBarEl = document.getElementById('sc-location-bar');
  const galleryEl = document.getElementById('sc-gallery');
  const openGalleryBtn = document.getElementById('sc-btn-open-gallery');
  const floorPlansEl = document.getElementById('sc-floorplans');
  const fpSelectEl = document.getElementById('sc-fp-select');
  const fpZoomInBtn = document.getElementById('sc-fp-zoom-in');
  const fpZoomOutBtn = document.getElementById('sc-fp-zoom-out');
  const fpRotateBtn = document.getElementById('sc-fp-rotate');
  const detailsEl = document.getElementById('sc-details');
  const actionsEl = document.getElementById('sc-actions');
  const formEl = document.getElementById('sc-enquiry-form');
  const formStatusEl = document.getElementById('sc-enquiry-status');

  // Fullscreen Gallery Lightbox elements
  const glModal = document.getElementById('gallery-lightbox-modal');
  const glClose = document.getElementById('btn-close-gallery');
  const glImg = document.getElementById('gl-img');
  const glCaption = document.getElementById('gl-caption');
  const glSourceBadge = document.getElementById('gl-source-badge');
  const glCounter = document.getElementById('gl-counter');
  const glPrev = document.getElementById('gl-prev');
  const glNext = document.getElementById('gl-next');
  const glZoomIn = document.getElementById('gl-zoom-in');
  const glZoomOut = document.getElementById('gl-zoom-out');
  const glStage = document.getElementById('gl-stage');

  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let loadedGroup = null;
  let rafId = 0;
  let autoSpin = true;
  let activeProj = null;
  let webglFailed = false;

  // Floor plan transform state
  let fpScale = 1;
  let fpRot = 0;
  let activeFloorPlans = [];

  // Gallery lightbox state
  let glItems = [];
  let glIdx = 0;
  let glScale = 1;
  let touchStartX = 0;

  function disposeModel() {
    if (loadedGroup && scene) {
      scene.remove(loadedGroup);
      loadedGroup.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            m.map?.dispose?.();
            m.dispose?.();
          });
        }
      });
      loadedGroup = null;
    }
  }

  function ensureRenderer() {
    if (renderer || webglFailed) return;
    try {
      const width = stageEl.clientWidth || 520;
      const height = stageEl.clientHeight || 300;
      renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x14171a);

      camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 500);
      camera.position.set(14, 9, 14);

      controls = new OrbitControls(camera, canvasEl);
      controls.enableDamping = true;
      controls.enablePan = true;
      controls.dampingFactor = 0.08;
      controls.autoRotate = autoSpin;
      controls.autoRotateSpeed = 1.4;

      const hemi = new THREE.HemisphereLight(0xf5f1e8, 0x1c1f22, 1.2);
      scene.add(hemi);
      const dir = new THREE.DirectionalLight(0xfff4d8, 1.4);
      dir.position.set(12, 20, 10);
      dir.castShadow = true;
      dir.shadow.mapSize.set(1024, 1024);
      scene.add(dir);

      const pedestal = new THREE.Mesh(
        new THREE.CircleGeometry(14, 48),
        new THREE.MeshStandardMaterial({ color: 0x1d2227, roughness: 0.9, metalness: 0.05 })
      );
      pedestal.rotation.x = -Math.PI / 2;
      pedestal.receiveShadow = true;
      scene.add(pedestal);
    } catch {
      webglFailed = true;
      modelStatusEl.textContent = 'WebGL unavailable on this device. Showing verified photographs below.';
      modelStatusEl.hidden = false;
    }
  }

  function resizeRenderer() {
    if (!renderer || !camera) return;
    const w = stageEl.clientWidth || 520;
    const h = stageEl.clientHeight || 260;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function tick() {
    if (modal.hidden) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(tick);
    if (controls) {
      controls.autoRotate = autoSpin;
      controls.update();
    }
    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  }

  function setCameraPreset(preset) {
    if (!camera || !controls) return;
    if (preset === 'front') {
      camera.position.set(0, 5, 16);
    } else if (preset === 'aerial') {
      camera.position.set(12, 16, 12);
    } else if (preset === 'side') {
      camera.position.set(16, 5, 0);
    }
    controls.update();
  }

  function load3DModel(modelUrl, isInterior = false) {
    ensureRenderer();
    if (webglFailed) return;
    disposeModel();
    resizeRenderer();

    if (!modelUrl) {
      if (canvasEl) canvasEl.style.visibility = 'hidden';
      if (camBarEl) camBarEl.hidden = true;
      if (toolBarEl) toolBarEl.hidden = true;
      modelStatusEl.innerHTML = isInterior
        ? '<b style="color:var(--gold);font-size:15px;margin-bottom:4px">Interior Model Unavailable</b><span>An interactive 3D interior has not been provided by the builder.</span>'
        : '<b style="color:var(--gold);font-size:15px;margin-bottom:4px">3D Experience Coming Soon</b><span>An interactive property model has not yet been provided by the builder.</span>';
      modelStatusEl.hidden = false;
      return;
    }

    if (canvasEl) canvasEl.style.visibility = 'visible';
    if (camBarEl) camBarEl.hidden = false;
    if (toolBarEl) toolBarEl.hidden = false;
    modelStatusEl.textContent = isInterior ? 'Loading 3D interior model...' : 'Loading builder 3D model...';
    modelStatusEl.hidden = false;

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (!activeProj) return;
        loadedGroup = gltf.scene;
        loadedGroup.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
        const box = new THREE.Box3().setFromObject(loadedGroup);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.01);
        const scale = 10 / maxDim;
        loadedGroup.scale.setScalar(scale);
        loadedGroup.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        scene.add(loadedGroup);
        controls.target.set(0, size.y * scale * 0.4, 0);
        camera.position.set(isInterior ? 6 : 12, isInterior ? 4 : 8, isInterior ? 6 : 12);
        controls.update();
        modelStatusEl.hidden = true;
      },
      undefined,
      () => {
        if (canvasEl) canvasEl.style.visibility = 'hidden';
        modelStatusEl.textContent = 'Unable to load 3D model. Showing available photographs below.';
        modelStatusEl.hidden = false;
      }
    );
  }

  function renderFloorPlan(index = 0) {
    fpScale = 1;
    fpRot = 0;
    floorPlansEl.style.transform = 'scale(1) rotate(0deg)';
    if (!activeFloorPlans.length) {
      floorPlansEl.innerHTML =
        '<p style="font-size:12px;color:var(--ivory-muted);margin:0">Floor plans not uploaded by builder.</p>';
      return;
    }
    const fp = activeFloorPlans[index] || activeFloorPlans[0];
    const src = typeof fp === 'string' ? fp : fp?.dataUrl;
    const label = typeof fp === 'string' ? `Configuration ${index + 1}` : fp?.name || `Configuration ${index + 1}`;
    const dims = fp?.dimensions ? `<div style="font-size:11px;color:var(--gold)">${fp.dimensions}</div>` : '';
    floorPlansEl.innerHTML = src
      ? `<div style="text-align:center"><img src="${src}" alt="${label}" style="max-width:100%;max-height:200px;border-radius:6px"><div style="font-size:11px;color:var(--ivory-muted);margin-top:4px">${label}</div>${dims}</div>`
      : `<div style="font-size:12px;color:var(--ivory-muted)">${label} ${dims}</div>`;
  }

  function renderLightbox() {
    if (!glItems.length) return;
    const item = glItems[glIdx];
    glImg.src = item.src;
    glImg.style.transform = `scale(${glScale})`;
    glCaption.textContent = item.caption;
    glSourceBadge.textContent = item.sourceLabel;
    glCounter.textContent = `${glIdx + 1} / ${glItems.length}`;
  }

  function openGallery(startIdx = 0) {
    if (!glItems.length) return;
    if (activeProj) {
      trackEvent({
        eventType: 'property_gallery_viewed',
        propertyId: activeProj.id,
        builderId: activeProj.builderId,
        locality: activeProj.locality,
      });
    }
    glIdx = Math.max(0, Math.min(glItems.length - 1, startIdx));
    glScale = 1;
    renderLightbox();
    glModal.hidden = false;
  }

  function updateSaveButton() {
    if (!activeProj || !saveBtn) return;
    const saved = readSavedIds().includes(activeProj.id);
    saveBtn.textContent = saved ? 'Saved ★' : 'Save Property';
  }

  function open(proj) {
    activeProj = proj;
    trackEvent({
      eventType: 'virtual_tour_started',
      propertyId: proj.id,
      builderId: proj.builderId,
      locality: proj.locality,
    });
    modal.hidden = false;
    titleEl.textContent = proj.name || 'Property Showcase';
    if (welcomeEl) welcomeEl.textContent = `WELCOME TO ${(proj.name || 'PROPERTY').toUpperCase()}`;

    if (proj.isOsmBuilding) {
      badgeEl.className = 'badge-demo';
      badgeEl.textContent = 'OPENSTREETMAP BUILDING DATA';
    } else if (proj.isDemo) {
      badgeEl.className = 'badge-demo';
      badgeEl.textContent = 'UNVERIFIED / DEMO';
    } else if (proj.isPortalDev) {
      badgeEl.className = 'badge-verified';
      badgeEl.textContent = 'VERIFIED BUILDER LISTING (DEV)';
    } else {
      badgeEl.className = 'badge-verified';
      badgeEl.textContent = 'VERIFIED BUILDER LISTING';
    }

    if (demoWarningEl) demoWarningEl.hidden = !proj.isDemo;

    updateSaveButton();
    metaEl.textContent = `By ${proj.builderName || 'Information not available'} • ${proj.category || 'Property'} (${proj.status || 'Active'}) • ${proj.locality || 'Ahmedabad'}`;

    if (locationBarEl && Number.isFinite(proj.lat) && Number.isFinite(proj.lng)) {
      const nearest = AHMEDABAD_LANDMARKS
        .map((lm) => ({ name: lm.name, d: getDistanceKm(proj.lat, proj.lng, lm.lat, lm.lng) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 2)
        .map((x) => `${escapeHtml(x.name)} (${x.d.toFixed(1)} km)`)
        .join(' • ');
      locationBarEl.innerHTML = `<b>Location:</b> ${proj.lat.toFixed(5)}° N, ${proj.lng.toFixed(5)}° E &bull; <b>Nearby:</b> ${nearest}`;
    } else if (locationBarEl) {
      locationBarEl.textContent = `Location: ${proj.locality || 'Bodakdev, Ahmedabad'}`;
    }

    const imgs = Array.isArray(proj.images) && proj.images.length ? proj.images : [];
    const sourceLabel = badgeEl.textContent;
    glItems = imgs.map((src, i) => ({
      src,
      caption: `${proj.name} — Photo ${i + 1}`,
      sourceLabel,
    }));

    galleryEl.innerHTML = imgs.length
      ? imgs
          .map(
            (src, i) =>
              `<img src="${src}" data-idx="${i}" alt="${proj.name} photo ${i + 1}" class="sc-thumb" style="height:84px;border-radius:6px;cursor:pointer;border:1px solid var(--border-subtle)">`
          )
          .join('')
      : '<p style="font-size:12px;color:var(--ivory-muted)">No photographs uploaded.</p>';

    galleryEl.querySelectorAll('img[data-idx]').forEach((img) => {
      img.onclick = () => openGallery(Number(img.dataset.idx) || 0);
    });
    if (openGalleryBtn) openGalleryBtn.disabled = imgs.length === 0;

    activeFloorPlans = Array.isArray(proj.floorPlans) ? proj.floorPlans : [];
    if (fpSelectEl) {
      fpSelectEl.innerHTML = activeFloorPlans.length
        ? activeFloorPlans
            .map((fp, i) => `<option value="${i}">${typeof fp === 'string' ? `Floor Plan ${i + 1}` : fp?.name || `Floor Plan ${i + 1}`}</option>`)
            .join('')
        : '<option value="0">No Floor Plans</option>';
      fpSelectEl.onchange = () => renderFloorPlan(Number(fpSelectEl.value) || 0);
    }
    renderFloorPlan(0);

    detailsEl.innerHTML = `
      <div><b>Address:</b> ${escapeHtml(proj.address || 'Information not available')}</div>
      <div><b>Configurations:</b> ${escapeHtml(proj.configurations || 'Information not available')}</div>
      <div><b>Price:</b> ${escapeHtml(proj.priceLabel || 'Information not available')}</div>
      <div><b>Amenities:</b> ${Array.isArray(proj.amenities) && proj.amenities.length ? escapeHtml(proj.amenities.join(', ')) : 'Information not available'}</div>
      <div><b>Contact:</b> ${proj.contactNumber || proj.contactEmail ? escapeHtml(`${proj.contactNumber || ''} ${proj.contactEmail || ''}`.trim()) : 'Information not available'}</div>
      <div style="grid-column:1 / -1"><b>Description:</b> ${escapeHtml(proj.description || 'Information not available')}</div>
    `;

    const osmUrl = `https://www.openstreetmap.org/?mlat=${proj.lat}&mlon=${proj.lng}#map=18/${proj.lat}/${proj.lng}`;
    const safeWeb = safeHttpUrl(proj.website);
    const webBtn = safeWeb
      ? `<a id="sc-act-website" class="btn-link" href="${safeWeb}" target="_blank" rel="noopener noreferrer">Official Website</a>`
      : `<span style="font-size:11px;color:var(--ivory-muted);align-self:center">Official website not provided</span>`;
    const brochureBtn = proj.brochureUrl
      ? `<a class="btn-link" href="${proj.brochureUrl}" download="brochure.pdf">Download Brochure</a>`
      : '';

    const hasInterior = Boolean(proj.interiorModelUrl);
    actionsEl.innerHTML = `
      <button id="sc-act-route">DRIVE TO PROPERTY</button>
      ${hasInterior ? '<button id="sc-act-walkthrough" class="secondary">Enter 3D Interior</button>' : proj.isDemo ? '<button id="sc-act-walkthrough" class="secondary">Sample Demo Walkthrough</button>' : '<span style="font-size:11px;color:var(--ivory-muted);align-self:center">Interior 3D model not uploaded — view Photos &amp; Floor Plans below</span>'}
      <a class="btn-link" href="${osmUrl}" target="_blank" rel="noopener">OpenStreetMap</a>
      ${webBtn}
      ${brochureBtn}
    `;

    actionsEl.querySelector('#sc-act-route').onclick = () => {
      trackEvent({ eventType: 'navigation_requested', propertyId: proj.id, builderId: proj.builderId, locality: proj.locality });
      close();
      onNavigateTo?.(proj);
    };
    const webEl = actionsEl.querySelector('#sc-act-website');
    if (webEl) {
      webEl.onclick = () => {
        trackEvent({ eventType: 'builder_website_clicked', propertyId: proj.id, builderId: proj.builderId, locality: proj.locality });
      };
    }
    const wtBtn = actionsEl.querySelector('#sc-act-walkthrough');
    if (wtBtn) {
      wtBtn.onclick = () => {
        const target = activeProj;
        close();
        onTourFlat?.(target);
      };
    }

    formStatusEl.textContent = '';
    formEl.reset();

    const hasInteriorModel = Boolean(proj.interiorModelUrl);
    const hasPlans = activeFloorPlans.length > 0;
    const hasPhotos = imgs.length > 0;
    const hasAmenities = Array.isArray(proj.amenities) && proj.amenities.length > 0;

    if (amenitiesPanelEl) {
      amenitiesPanelEl.hidden = true;
      amenitiesPanelEl.innerHTML = hasAmenities
        ? proj.amenities.map((a) => `<div>✓ ${escapeHtml(a)}</div>`).join('')
        : '<div style="grid-column:1 / -1">No amenities verified by builder.</div>';
    }

    const selectTab = (tabId) => {
      document.querySelectorAll('#sc-tabs [data-sctab]').forEach((b) =>
        b.classList.toggle('active', b.dataset.sctab === tabId)
      );
      if (amenitiesPanelEl) amenitiesPanelEl.hidden = tabId !== 'amenities';
      stageEl.hidden = tabId === 'amenities' || tabId === 'floorplans' || tabId === 'gallery';

      if (tabId === 'exterior') load3DModel(proj.modelUrl || '', false);
      else if (tabId === 'interior') load3DModel(proj.interiorModelUrl || '', true);
      else if (tabId === 'floorplans') floorPlansEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      else if (tabId === 'gallery') galleryEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    document.querySelectorAll('#sc-tabs [data-sctab]').forEach((b) => {
      const t = b.dataset.sctab;
      if (t === 'interior') b.hidden = !hasInteriorModel;
      if (t === 'floorplans') b.disabled = !hasPlans;
      if (t === 'gallery') b.disabled = !hasPhotos;
      if (t === 'amenities') b.disabled = !hasAmenities;
      b.onclick = () => selectTab(t);
    });

    selectTab('exterior');
    if (!rafId) tick();
  }

  function close() {
    if (activeProj) {
      trackEvent({
        eventType: 'virtual_tour_completed',
        propertyId: activeProj.id,
        builderId: activeProj.builderId,
        locality: activeProj.locality,
      });
    }
    modal.hidden = true;
    activeProj = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    disposeModel();
  }

  closeBtn.onclick = close;
  if (saveBtn) {
    saveBtn.onclick = () => {
      if (!activeProj) return;
      const ids = readSavedIds();
      const idx = ids.indexOf(activeProj.id);
      if (idx === -1) ids.push(activeProj.id);
      else ids.splice(idx, 1);
      writeSavedIds(ids);
      updateSaveButton();
    };
  }

  if (camFrontBtn) camFrontBtn.onclick = () => setCameraPreset('front');
  if (camAerialBtn) camAerialBtn.onclick = () => setCameraPreset('aerial');
  if (camSideBtn) camSideBtn.onclick = () => setCameraPreset('side');
  if (camResetBtn) {
    camResetBtn.onclick = () => {
      if (!camera || !controls) return;
      camera.position.set(12, 8, 12);
      controls.target.set(0, 2, 0);
      controls.update();
    };
  }
  if (shareBtn) {
    shareBtn.onclick = async () => {
      if (!activeProj) return;
      const shareText = `${activeProj.name} — ${activeProj.locality || 'Ahmedabad'} (VRAHM 3D Real Estate)`;
      try {
        if (navigator.share) {
          await navigator.share({ title: activeProj.name, text: shareText, url: window.location.href });
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(`${shareText} ${window.location.href}`);
          shareBtn.textContent = 'Copied ✓';
          setTimeout(() => (shareBtn.textContent = 'Share'), 1800);
        }
      } catch {
        // User cancelled share
      }
    };
  }

  spinBtn.onclick = () => {
    autoSpin = !autoSpin;
    spinBtn.textContent = autoSpin ? 'Auto-Rotate: ON' : 'Auto-Rotate: OFF';
  };
  zoomInBtn.onclick = () => {
    if (!camera || !controls) return;
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target).multiplyScalar(0.8);
    camera.position.copy(controls.target).add(dir);
    controls.update();
  };
  zoomOutBtn.onclick = () => {
    if (!camera || !controls) return;
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target).multiplyScalar(1.25);
    camera.position.copy(controls.target).add(dir);
    controls.update();
  };
  fsBtn.onclick = () => {
    if (!document.fullscreenElement) {
      stageEl.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Floor Plan controls
  if (fpZoomInBtn) {
    fpZoomInBtn.onclick = () => {
      fpScale = Math.min(2.4, fpScale + 0.25);
      floorPlansEl.style.transform = `scale(${fpScale}) rotate(${fpRot}deg)`;
    };
  }
  if (fpZoomOutBtn) {
    fpZoomOutBtn.onclick = () => {
      fpScale = Math.max(0.6, fpScale - 0.25);
      floorPlansEl.style.transform = `scale(${fpScale}) rotate(${fpRot}deg)`;
    };
  }
  if (fpRotateBtn) {
    fpRotateBtn.onclick = () => {
      fpRot = (fpRot + 90) % 360;
      floorPlansEl.style.transform = `scale(${fpScale}) rotate(${fpRot}deg)`;
    };
  }

  // Lightbox controls + Mobile swipe
  if (openGalleryBtn) openGalleryBtn.onclick = () => openGallery(0);
  if (glClose) glClose.onclick = () => (glModal.hidden = true);
  if (glPrev) {
    glPrev.onclick = () => {
      glIdx = (glIdx - 1 + glItems.length) % glItems.length;
      glScale = 1;
      renderLightbox();
    };
  }
  if (glNext) {
    glNext.onclick = () => {
      glIdx = (glIdx + 1) % glItems.length;
      glScale = 1;
      renderLightbox();
    };
  }
  if (glZoomIn) {
    glZoomIn.onclick = () => {
      glScale = Math.min(2.5, glScale + 0.25);
      renderLightbox();
    };
  }
  if (glZoomOut) {
    glZoomOut.onclick = () => {
      glScale = Math.max(0.75, glScale - 0.25);
      renderLightbox();
    };
  }
  if (glStage) {
    glStage.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0]?.clientX || 0;
    }, { passive: true });
    glStage.addEventListener('touchend', (e) => {
      const dx = (e.changedTouches[0]?.clientX || 0) - touchStartX;
      if (dx > 40 && glItems.length) glPrev.click();
      else if (dx < -40 && glItems.length) glNext.click();
    }, { passive: true });
  }

  window.addEventListener('resize', () => {
    if (!modal.hidden) resizeRenderer();
  });

  formEl.onsubmit = async (e) => {
    e.preventDefault();
    if (!activeProj) return;
    const fd = new FormData(formEl);
    const res = await propertyStore.submitEnquiry({
      propertyId: activeProj.id,
      builderId: activeProj.builderId || null,
      project_name: activeProj.name,
      customer_name: fd.get('customerName'),
      customer_phone: fd.get('customerPhone'),
      customer_email: fd.get('customerEmail'),
      enquiry_type: fd.get('enquiryType'),
      message: fd.get('message'),
    });
    formStatusEl.textContent =
      res.mode === 'supabase'
        ? 'Enquiry submitted to builder CRM.'
        : 'Enquiry saved locally (visible in Builder Portal -> Enquiries).';
    formEl.reset();
  };

  return { open, close };
}
