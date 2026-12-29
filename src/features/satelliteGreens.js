/**
 * Satellite Greens — Virtual Demo Property Experience
 * Status: FICTIONAL DEMO - not a real project
 * Placed on a clean virtual demo plot in Bodakdev (lat/lng = null).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const DEMO_PLOT = {
  x: -360,
  z: 320,
  heading: 0,
  gateX: -360,
  gateZ: 356,
};

export const SATELLITE_GREENS_BASE = '/models/properties/satellite-greens';

export async function createSatelliteGreens(scene, { onLoaded } = {}) {
  const res = await fetch(`${SATELLITE_GREENS_BASE}/satellite_greens.json`);
  if (!res.ok) {
    throw new Error(`Failed to load satellite_greens.json: ${res.status}`);
  }
  const meta = await res.json();

  const root = new THREE.Group();
  root.name = 'satellite-greens-demo-root';
  root.position.set(DEMO_PLOT.x, 0, DEMO_PLOT.z);
  root.rotation.y = DEMO_PLOT.heading;
  scene.add(root);

  const lod = new THREE.LOD();
  lod.name = 'satellite-greens-lod';
  root.add(lod);

  const loader = new GLTFLoader();

  const prepare = (model) => {
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m && m.transparent && m.opacity >= 0.99) m.transparent = false;
        });
      }
    });
    return model;
  };

  // Subtle parking bay floor markers for the 6 slots
  const parkingGroup = new THREE.Group();
  parkingGroup.name = 'satellite-greens-parking-markers';
  const bayGeo = new THREE.PlaneGeometry(2.4, 4.4);
  bayGeo.rotateX(-Math.PI / 2);
  const bayMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.4, 0.04, 4.4));
  const borderMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.65,
  });

  for (const s of meta.slots || []) {
    const bay = new THREE.Mesh(bayGeo, bayMat);
    bay.position.set(s.x, 0.04, s.z);
    parkingGroup.add(bay);

    const border = new THREE.LineSegments(borderGeo, borderMat);
    border.position.set(s.x, 0.05, s.z);
    parkingGroup.add(border);
  }
  root.add(parkingGroup);

  const loadGltf = (url) =>
    new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });

  // Load LOD0 and LOD1 asynchronously
  Promise.all([
    loadGltf(`${SATELLITE_GREENS_BASE}/satellite_greens_lod0.glb`),
    loadGltf(`${SATELLITE_GREENS_BASE}/satellite_greens_lod1.glb`),
  ])
    .then(([g0, g1]) => {
      lod.addLevel(prepare(g0.scene), 0);
      lod.addLevel(prepare(g1.scene), 120);
      if (onLoaded) onLoaded(meta);
    })
    .catch((err) => {
      console.warn('[SatelliteGreens] GLB load error:', err);
    });

  function worldToLocal(pos) {
    const dx = pos.x - DEMO_PLOT.x;
    const dz = pos.z - DEMO_PLOT.z;
    if (DEMO_PLOT.heading === 0) return { x: dx, z: dz };
    const c = Math.cos(-DEMO_PLOT.heading);
    const s = Math.sin(-DEMO_PLOT.heading);
    return {
      x: dx * c - dz * s,
      z: dx * s + dz * c,
    };
  }

  function hits(xOrPos, zMaybe, radius = 1.1) {
    const pos = typeof xOrPos === 'number' ? { x: xOrPos, z: zMaybe } : xOrPos;
    const p = worldToLocal(pos);
    for (const [x0, x1, z0, z1] of meta.colliders || []) {
      if (p.x + radius > x0 && p.x - radius < x1 && p.z + radius > z0 && p.z - radius < z1) {
        return true;
      }
    }
    return false;
  }

  function checkParking(carWorldPos, speedMs = 0) {
    if (!carWorldPos || Math.abs(speedMs) > 0.5) return null;
    const p = worldToLocal(carWorldPos);
    for (const s of meta.slots || []) {
      if (Math.abs(p.x - s.x) < 1.0 && Math.abs(p.z - s.z) < 2.0) {
        return {
          slot: s,
          worldX: DEMO_PLOT.x + s.x,
          worldZ: DEMO_PLOT.z + s.z,
          label: `P${s.id}`,
        };
      }
    }
    return null;
  }

  function isInsideCompound(carWorldPos) {
    if (!carWorldPos) return false;
    const p = worldToLocal(carWorldPos);
    return Math.abs(p.x) <= 44 && Math.abs(p.z) <= 36;
  }

  function getWorldParkingSpot(slotIndex = 0) {
    const slots = meta.slots || [];
    const s = slots[slotIndex] || { id: 1, x: -8.5, z: 14.0 };
    return {
      x: DEMO_PLOT.x + s.x,
      z: DEMO_PLOT.z + s.z,
      slotId: s.id,
    };
  }

  return {
    root,
    lod,
    meta,
    hits,
    checkParking,
    isInsideCompound,
    getDemoPlot: () => ({ ...DEMO_PLOT }),
    getWorldParkingSpot,
    getMetadata: () => meta,
    getSlots: () => meta.slots || [],
    updateLOD: (camera) => {
      if (camera) lod.update(camera);
    },
  };
}
