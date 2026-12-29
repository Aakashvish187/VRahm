import * as THREE from 'three';
import { LANDMARK_REGISTRY } from '../data/landmarkRegistry.js';
import { loadGlbOnce } from '../entities/vehicleModelLoader.js';

/**
 * Phase 39: Generic Reusable 3D Landmark & LOD Loader.
 * Loads every verified playable entry from LANDMARK_REGISTRY using
 * distance-based THREE.LOD (0-100m LOD0, 100-300m LOD1, 300m+ LOD2).
 */
export function createAhmedabadLandmarks3D(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const placed = [];
  const lodEntries = [];
  const lampMaterials = [];
  let iskconLod = null;

  for (const lm of LANDMARK_REGISTRY) {
    if (!lm.placement?.verified || !lm.placement?.playable3D) continue;

    const lod = new THREE.LOD();
    const rotY = ((lm.orientation?.headingDeg || 0) * Math.PI) / 180;
    lod.position.set(lm.placement.worldX, 0, lm.placement.worldZ);
    lod.rotation.y = rotY;
    lod.userData = {
      id: lm.destinationId,
      landmarkId: lm.id,
      name: lm.name,
      osmBuildingId: lm.osmBuildingId,
      status: lm.status,
      source: 'Verified Landmark GLB (LOD0/LOD1/LOD2)',
    };
    group.add(lod);
    if (lm.id === 'iskcon-temple') iskconLod = lod;

    // Immediate lightweight silhouette placeholder while GLBs stream in
    const w = lm.dimensions?.width || 24;
    const h = lm.dimensions?.height || 12;
    const d = lm.dimensions?.depth || 20;
    const placeholder = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.8, h * 0.7, d * 0.8),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.82 })
    );
    placeholder.position.y = (h * 0.7) / 2;
    lod.addLevel(placeholder, 0);

    if (typeof window !== 'undefined') {
      const prep = (sc, castShadow = true) => {
        const clone = sc.clone(true);
        clone.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = castShadow;
            c.receiveShadow = true;
            if (c.material?.name === 'flag') c.material.side = THREE.DoubleSide;
            if (c.material?.name === 'lamp') lampMaterials.push(c.material);
          }
        });
        return clone;
      };

      const promises = [
        loadGlbOnce(lm.model.lod0),
        loadGlbOnce(lm.model.lod1),
        loadGlbOnce(lm.model.lod2),
      ];
      if (lm.model.compound) promises.push(loadGlbOnce(lm.model.compound));

      Promise.all(promises)
        .then(([s0, s1, s2, sComp]) => {
          while (lod.levels.length) {
            const lvl = lod.levels[0];
            lod.removeLevel(lvl.distance);
            lod.remove(lvl.object);
          }
          const d1 = lm.lodDistances?.lod1 ?? 100;
          const d2 = lm.lodDistances?.lod2 ?? 300;
          lod.addLevel(prep(s0, true), 0);
          lod.addLevel(prep(s1, true), d1);
          lod.addLevel(prep(s2, false), d2);

          if (sComp) {
            const comp = prep(sComp, true);
            comp.position.set(lm.placement.worldX, 0, lm.placement.worldZ);
            comp.rotation.y = rotY;
            group.add(comp);
          }
        })
        .catch((err) => {
          console.warn(`Landmark GLB LOD load failed for ${lm.id}:`, err);
        });
    }

    placed.push(lm.name);
    lodEntries.push({ id: lm.id, destinationId: lm.destinationId, name: lm.name, lod });
  }

  function setNightMode(isNight) {
    for (const mat of lampMaterials) {
      mat.emissiveIntensity = isNight ? 2.2 : 0.4;
    }
  }

  return { group, placed, lodEntries, iskconLod, setNightMode };
}
