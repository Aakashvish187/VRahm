import * as THREE from 'three';
import { AHMEDABAD_LANDMARKS } from '../data/ahmedabadZones.js';
import { loadGlbOnce } from '../entities/vehicleModelLoader.js';

/**
 * Places ISKCON Ahmedabad Temple using distance-based THREE.LOD
 * (LOD0 < 160m, LOD1 160-360m, LOD2 > 360m) + separate compound GLB,
 * preserving exact geographic coordinates (23.0273, 72.5078) and ground alignment.
 */
export function createAhmedabadLandmarks3D(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const placed = [];
  const lampMaterials = [];
  let compoundGroup = null;
  let iskconLod = null;

  for (const lm of AHMEDABAD_LANDMARKS) {
    if (!lm.playable3D) continue;
    if (lm.id === 'lm-iskcon') {
      iskconLod = new THREE.LOD();
      iskconLod.position.set(lm.x, 0, lm.z);
      iskconLod.userData = {
        id: lm.id,
        name: lm.name,
        isSimplifiedLandmark: false,
        source: 'Procedural Sompura/Khamira GLB (LOD0/LOD1/LOD2 + Compound)',
      };
      group.add(iskconLod);

      // Immediate lightweight placeholder while GLBs stream in
      const placeholder = new THREE.Mesh(
        new THREE.BoxGeometry(24, 18, 20),
        new THREE.MeshStandardMaterial({ color: 0xe8dabe, roughness: 0.8 })
      );
      placeholder.position.y = 9;
      iskconLod.addLevel(placeholder, 0);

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

        Promise.all([
          loadGlbOnce('/models/landmarks/iskcon/iskcon_ahmedabad_lod0.glb'),
          loadGlbOnce('/models/landmarks/iskcon/iskcon_ahmedabad_lod1.glb'),
          loadGlbOnce('/models/landmarks/iskcon/iskcon_ahmedabad_lod2.glb'),
          loadGlbOnce('/models/landmarks/iskcon/iskcon_compound.glb'),
        ])
          .then(([s0, s1, s2, sComp]) => {
            // Replace placeholder with true 3-tier LOD
            while (iskconLod.levels.length) {
              const lvl = iskconLod.levels[0];
              iskconLod.removeLevel(lvl.distance);
              iskconLod.remove(lvl.object);
            }
            iskconLod.addLevel(prep(s0, true), 0);
            iskconLod.addLevel(prep(s1, true), 160);
            iskconLod.addLevel(prep(s2, false), 360);

            compoundGroup = prep(sComp, true);
            compoundGroup.position.set(lm.x, 0, lm.z);
            group.add(compoundGroup);
          })
          .catch((err) => {
            console.warn('ISKCON GLB LOD load failed, keeping placeholder:', err);
          });
      }

      placed.push(lm.name);
    }
  }

  function setNightMode(isNight) {
    for (const mat of lampMaterials) {
      mat.emissiveIntensity = isNight ? 2.2 : 0.4;
    }
  }

  return { group, placed, iskconLod, setNightMode };
}
