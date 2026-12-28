import * as THREE from 'three';
import {
  CHARACTER_CATALOG,
  getSelectedCharacterId,
  setSelectedCharacterId,
  loadCharacterClone,
} from '../entities/characterCatalog.js';

/**
 * Character Select Modal with live rotating 3D preview,
 * lazy loading of heavy GLBs, and rigging/animation status badge.
 */
export function createCharacterSelectUI({ onSelectCharacter }) {
  const modal = document.getElementById('character-modal');
  const gridEl = document.getElementById('char-grid');
  const previewWrap = document.getElementById('char-preview-canvas');
  const statusEl = document.getElementById('char-preview-status');

  let previewRenderer = null;
  let previewScene = null;
  let previewCam = null;
  let previewObj = null;
  let previewRaf = null;
  let previewId = getSelectedCharacterId();

  function initPreview() {
    if (previewRenderer || !previewWrap) return;
    previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    previewRenderer.setSize(220, 220);
    previewWrap.innerHTML = '';
    previewWrap.appendChild(previewRenderer.domElement);

    previewScene = new THREE.Scene();
    previewScene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.1));
    const dl = new THREE.DirectionalLight(0xfff5e4, 1.2);
    dl.position.set(2, 4, 3);
    previewScene.add(dl);

    previewCam = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
    previewCam.position.set(0, 1.0, 2.8);
    previewCam.lookAt(0, 0.8, 0);
  }

  async function showPreview(id) {
    previewId = id;
    initPreview();
    const def = CHARACTER_CATALOG.find((c) => c.id === id);
    if (statusEl && def) {
      statusEl.textContent = `Loading ${def.name} (${def.sizeLabel})...`;
    }
    if (previewObj) {
      previewScene.remove(previewObj);
      previewObj = null;
    }
    try {
      previewObj = await loadCharacterClone(id, 1.55);
      previewScene.add(previewObj);
      if (statusEl && def) {
        statusEl.textContent = `${def.name} • ${def.tris.toLocaleString()} tris • Static Display (No Rig/Animations)`;
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `Failed to load model: ${err.message}`;
    }
  }

  function startPreviewLoop() {
    if (previewRaf) return;
    const tick = () => {
      if (modal.hidden) {
        previewRaf = null;
        return;
      }
      previewRaf = requestAnimationFrame(tick);
      if (previewObj) previewObj.rotation.y += 0.015;
      if (previewRenderer && previewScene && previewCam) {
        previewRenderer.render(previewScene, previewCam);
      }
    };
    tick();
  }

  function renderCards() {
    const selectedId = getSelectedCharacterId();
    gridEl.innerHTML = '';

    for (const c of CHARACTER_CATALOG) {
      const isSel = c.id === selectedId;
      const card = document.createElement('div');
      card.className = `garage-card ${isSel ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="mission-top">
          <b>${c.name}</b>
          <span class="mission-cat">${c.sizeLabel}</span>
        </div>
        <div class="prop-meta">${c.tris.toLocaleString()} triangles &bull; Static (No Rig)</div>
        ${c.heavy ? '<div style="font-size:10px;color:#ffb3b3">Large model — lazy-loaded on demand</div>' : ''}
        <div class="hud-actions" style="margin-top:6px;margin-bottom:0">
          <button class="secondary" data-act="preview">3D Preview</button>
          <button data-act="select">${isSel ? 'Selected' : 'Select'}</button>
        </div>
      `;
      card.querySelector('[data-act="preview"]').onclick = () => showPreview(c.id);
      card.querySelector('[data-act="select"]').onclick = () => {
        setSelectedCharacterId(c.id);
        onSelectCharacter?.(c.id);
        showPreview(c.id);
        renderCards();
      };
      gridEl.appendChild(card);
    }
  }

  document.getElementById('btn-close-characters').onclick = () => {
    modal.hidden = true;
  };

  return {
    open() {
      modal.hidden = false;
      renderCards();
      showPreview(getSelectedCharacterId());
      startPreviewLoop();
    },
  };
}
