import * as THREE from 'three';
import { AHMEDABAD_LANDMARKS } from '../data/ahmedabadZones.js';

/**
 * Places simplified, geographically grounded 3D landmark representations
 * for verified playable Zone 1 landmarks (explicitly marked simplified,
 * never claiming to be exact photogrammetric replicas).
 */
export function createAhmedabadLandmarks3D(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xf2e6d4, roughness: 0.76 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc97b42, roughness: 0.72 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0xe3a857, roughness: 0.5, metalness: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf0c965, roughness: 0.3, metalness: 0.8 });
  const placed = [];

  for (const lm of AHMEDABAD_LANDMARKS) {
    if (!lm.playable3D) continue;
    if (lm.id === 'lm-iskcon') {
      const m = new THREE.Group();
      m.position.set(lm.x, 0, lm.z);
      m.userData = { id: lm.id, name: lm.name, isSimplifiedLandmark: true };

      // Courtyard plinth & stepped entrance
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(20, 1.2, 20), stoneMat);
      plinth.position.y = 0.6;
      const band = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.35, 20.4), trimMat);
      band.position.y = 1.25;

      // Main mandap hall & entrance portico
      const hall = new THREE.Mesh(new THREE.BoxGeometry(14, 5.2, 14), stoneMat);
      hall.position.y = 3.8;
      const portico = new THREE.Mesh(new THREE.BoxGeometry(6.5, 4.2, 3.5), trimMat);
      portico.position.set(0, 3.3, 8.2);

      // Multi-tiered stepped shikhara + kalash
      const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 3.2, 8), stoneMat);
      tier1.position.y = 8.0;
      const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 4.0, 3.2, 8), domeMat);
      tier2.position.y = 11.2;
      const tier3 = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.8, 8), domeMat);
      tier3.position.y = 14.7;
      const kalash = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 1.6, 8), goldMat);
      kalash.position.y = 17.3;

      // Four corner chhatri domes
      for (const [cx, cz] of [[-5.2, -5.2], [5.2, -5.2], [-5.2, 5.2], [5.2, 5.2]]) {
        const ch = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.4, 8), domeMat);
        ch.position.set(cx, 7.6, cz);
        m.add(ch);
      }

      m.add(plinth, band, hall, portico, tier1, tier2, tier3, kalash);
      group.add(m);
      placed.push(lm.name);
    }
  }

  return { group, placed };
}
