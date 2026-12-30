import * as THREE from 'three';
import { addBox } from '../entities/vehicles.js';

/**
 * Manages:
 * - Featured/Demo property towers & rotating markers from propertyStore
 * - Reusable 3D highlight mesh for ANY selected OSM building footprint
 * - Proximity discovery check while driving
 */
export function createPropertyMarkers(scene, propertyStore, pool, solid, isOnRoad = null) {
  propertyStore.assignDemoCoordinates(pool, solid, isOnRoad);
  const allProjects = propertyStore.getAll();
  const marks = [];

  const markerMat = new THREE.MeshStandardMaterial({
    color: 0xe0245e,
    emissive: 0x550820,
    roughness: 0.3,
  });

  for (const proj of allProjects) {
    // the real Satellite Greens model replaces the placeholder tower
    if (proj.id === 'demo-satellite' && globalThis.__vrahmGreens) {
      proj.x = globalThis.__vrahmGreens.x;
      proj.z = globalThis.__vrahmGreens.z;
      continue;
    }
    const g = new THREE.Group();
    addBox(g, 18, 45, 18, proj.towerColor || 0xf7f3ea, 0, 22, 0);
    for (let y = 6; y < 45; y += 6) {
      addBox(g, 19, 1, 19, 0x35708a, 0, y, 0);
    }

    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(7), markerMat);
    marker.position.y = 60;
    g.add(marker);

    g.position.set(proj.x, 0, proj.z);
    g.userData = { project: proj };
    scene.add(g);
    marks.push(g);
  }

  // Single reusable highlight mesh for any of the 3,316 OSM buildings
  const highlightMat = new THREE.MeshBasicMaterial({
    color: 0xc9a24d,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  let highlightMesh = null;

  function highlightBuilding(record) {
    clearHighlight();
    if (!record || !record.shapePts?.length) return;
    const shape = new THREE.Shape(record.shapePts);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: record.height + 0.6,
      bevelEnabled: false,
    });
    geo.rotateX(-Math.PI / 2);
    highlightMesh = new THREE.Mesh(geo, highlightMat);
    highlightMesh.position.y = 0.05;
    scene.add(highlightMesh);
  }

  function clearHighlight() {
    if (highlightMesh) {
      scene.remove(highlightMesh);
      highlightMesh.geometry.dispose();
      highlightMesh = null;
    }
  }

  function findNearestProperty(playerPos, maxDist = 58) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (const proj of propertyStore.getAll()) {
      const dSq = (proj.x - playerPos.x) ** 2 + (proj.z - playerPos.z) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = proj;
      }
    }
    return best;
  }

  function update(dt) {
    for (const g of marks) {
      g.children[g.children.length - 1].rotation.y += dt;
    }
  }

  return {
    marks,
    highlightBuilding,
    clearHighlight,
    findNearestProperty,
    update,
  };
}
