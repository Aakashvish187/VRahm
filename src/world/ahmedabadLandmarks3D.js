import * as THREE from 'three';
import { LANDMARK_REGISTRY } from '../data/landmarkRegistry.js';
import { AHMEDABAD_LANDMARKS } from '../data/ahmedabadZones.js';
import { loadGlbOnce } from '../entities/vehicleModelLoader.js';

function createProceduralLandmarkLOD(spec) {
  const lod = new THREE.LOD();
  const detailed = new THREE.Group();
  const simple = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: spec.baseColor, roughness: 0.78 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: spec.accentColor,
    roughness: 0.18,
    metalness: 0.35,
    clearcoat: 0.6,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.55 });

  // Detailed LOD0 architectural silhouette (distinctive per landmark type)
  const base = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), stoneMat);
  base.position.y = spec.h * 0.5;
  base.castShadow = base.receiveShadow = true;
  detailed.add(base);

  const atrium = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.62, spec.h * 0.78, spec.d + 0.6), glassMat);
  atrium.position.y = spec.h * 0.42;
  detailed.add(atrium);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.45, 0.5, 4.2), trimMat);
  canopy.position.set(0, 4.2, spec.d * 0.5 + 2.0);
  detailed.add(canopy);

  if (spec.hasTower) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, spec.h * 0.65, 8), stoneMat);
    tower.position.y = spec.h + spec.h * 0.32;
    detailed.add(tower);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), glassMat);
    dome.position.y = spec.h + spec.h * 0.65;
    detailed.add(dome);
  }

  // Lightweight LOD1 box
  const sim = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), stoneMat);
  sim.position.y = spec.h * 0.5;
  simple.add(sim);

  lod.addLevel(detailed, 0);
  lod.addLevel(simple, 180);
  return lod;
}

const PROCEDURAL_LANDMARK_SPECS = [
  { id: 'lm-aom', name: 'Nexus Ahmedabad One', w: 46, h: 16, d: 34, baseColor: 0xd9966e, accentColor: 0x6ea0b8, hasTower: false },
  { id: 'lm-himalaya-mall', name: 'Himalaya Mall', w: 42, h: 15, d: 30, baseColor: 0xe3b868, accentColor: 0x5c8aa6, hasTower: false },
  { id: 'lm-hyatt', name: 'Hotel Hyatt Ahmedabad', w: 36, h: 24, d: 24, baseColor: 0xeae4d6, accentColor: 0x4b6e84, hasTower: false },
  { id: 'lm-iima', name: 'IIM Ahmedabad', w: 42, h: 14, d: 32, baseColor: 0xa85d44, accentColor: 0x5c4a3e, hasTower: false },
  { id: 'lm-gujarat-uni', name: 'Gujarat University', w: 48, h: 14, d: 30, baseColor: 0xe8dfd0, accentColor: 0xc9a24d, hasTower: true },
  { id: 'lm-cept', name: 'CEPT University', w: 38, h: 11, d: 26, baseColor: 0xa85d44, accentColor: 0x3f464e, hasTower: false },
  { id: 'lm-ldce', name: 'LD College of Engineering', w: 44, h: 12, d: 28, baseColor: 0xb56548, accentColor: 0xe8dfd0, hasTower: false },
  { id: 'lm-vastrapur-lake', name: 'Vastrapur Lake Promenade', w: 18, h: 4.5, d: 18, baseColor: 0xe2dac8, accentColor: 0x3b7ea6, hasTower: true },
];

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

  for (const spec of PROCEDURAL_LANDMARK_SPECS) {
    const lm = AHMEDABAD_LANDMARKS.find((a) => a.id === spec.id);
    if (!lm || !lm.playable3D) continue;
    const lod = createProceduralLandmarkLOD(spec);
    lod.position.set(lm.x, 0, lm.z);
    lod.userData = {
      id: spec.id,
      landmarkId: spec.id,
      name: spec.name,
      status: 'approximate',
      source: 'Approximate Procedural Landmark (Verified Coordinates)',
    };
    group.add(lod);
    placed.push(spec.name);
    lodEntries.push({ id: spec.id, destinationId: spec.id, name: spec.name, lod });
  }

  function setNightMode(isNight) {
    for (const mat of lampMaterials) {
      mat.emissiveIntensity = isNight ? 2.2 : 0.4;
    }
  }

  return { group, placed, lodEntries, iskconLod, setNightMode };
}
