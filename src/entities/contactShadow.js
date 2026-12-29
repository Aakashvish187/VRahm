import * as THREE from 'three';

let sharedBodyTex = null;
let sharedTireTex = null;
let sharedBodyMat = null;
let sharedTireMat = null;
const tireShadowGroups = new Set();

function makeRadialShadowTex(size, innerAlpha = 0.92, edgePow = 1.8) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.48);
  grad.addColorStop(0.0, `rgba(10, 12, 16, ${innerAlpha})`);
  grad.addColorStop(0.55, `rgba(10, 12, 16, ${(innerAlpha * 0.55).toFixed(2)})`);
  grad.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ensureSharedMaterials() {
  if (!sharedBodyMat) {
    sharedBodyTex = makeRadialShadowTex(128, 0.88);
    sharedBodyMat = new THREE.MeshBasicMaterial({
      map: sharedBodyTex,
      color: 0x0a0d12,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
  }
  if (!sharedTireMat) {
    sharedTireTex = makeRadialShadowTex(64, 0.96);
    sharedTireMat = new THREE.MeshBasicMaterial({
      map: sharedTireTex,
      color: 0x080a0d,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
  }
}

/**
 * Attaches a lightweight under-body + per-tire contact shadow rig to any vehicle root.
 * Zero extra lights required; responds to daylight/sunset/night & QualityManager.
 */
export function attachVehicleContactShadow(
  root,
  { width = 1.8, length = 4.2, wheelOffsets = [], tireRadius = 0.32 } = {}
) {
  ensureSharedMaterials();

  const group = new THREE.Group();
  group.name = 'vehicle-contact-shadow';

  const bodyGeo = new THREE.PlaneGeometry(width * 1.18, length * 1.1);
  bodyGeo.rotateX(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, sharedBodyMat);
  bodyMesh.position.y = 0.016;
  bodyMesh.renderOrder = 1;
  group.add(bodyMesh);

  const tireGroup = new THREE.Group();
  tireGroup.name = 'tire-contact-shadows';
  if (wheelOffsets.length > 0) {
    const tw = Math.max(0.24, tireRadius * 1.15);
    const tl = Math.max(0.42, tireRadius * 1.9);
    const tireGeo = new THREE.PlaneGeometry(tw, tl);
    tireGeo.rotateX(-Math.PI / 2);
    for (const [wx, wz] of wheelOffsets) {
      const tm = new THREE.Mesh(tireGeo, sharedTireMat);
      tm.position.set(wx, 0.02, wz);
      tm.renderOrder = 2;
      tireGroup.add(tm);
    }
  }
  group.add(tireGroup);
  tireShadowGroups.add(tireGroup);

  root.add(group);
  root.userData.contactShadowGroup = group;
  root.userData.bodyShadowMesh = bodyMesh;
  root.userData.tireShadowGroup = tireGroup;

  return group;
}

/**
 * Adjusts contact shadow opacity for daylight, sunset, night, and QualityManager tiers.
 */
export function setContactShadowLighting({ nightFactor = 0, qualityMode = 'medium' } = {}) {
  ensureSharedMaterials();
  const isLow = qualityMode === 'low';
  // Daylight: 0.56, Sunset: ~0.43, Night: 0.28 (never pitch black under streetlights)
  sharedBodyMat.opacity = THREE.MathUtils.lerp(0.56, 0.28, nightFactor) * (isLow ? 0.85 : 1.0);
  sharedTireMat.opacity = THREE.MathUtils.lerp(0.74, 0.36, nightFactor);

  for (const tg of tireShadowGroups) {
    tg.visible = !isLow;
  }
}

/**
 * Modulates body contact shadow scale gently with suspension heave so the shadow
 * responds to vehicle height while staying planted on the road surface.
 */
export function updateBodyShadowHeight(root, heaveY = 0) {
  const mesh = root?.userData?.bodyShadowMesh;
  if (!mesh) return;
  const s = 1 + Math.max(-0.04, Math.min(0.18, heaveY)) * 0.8;
  mesh.scale.set(s, 1, s);
}
