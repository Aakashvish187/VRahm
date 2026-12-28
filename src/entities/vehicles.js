import * as THREE from 'three';

const matCache = new Map();

function getMat(color) {
  if (!matCache.has(color)) {
    matCache.set(
      color,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.65,
        metalness: 0.15,
      })
    );
  }
  return matCache.get(color);
}

export function addBox(parent, w, h, d, color, x, y, z, castShadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), getMat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const VEHICLE_SPECS = {
  car: [1.9, 0.8, 4.2, 0xc9ced6],
  me: [1.9, 0.8, 4.2, 0xd62839],
  auto: [1.5, 1.3, 2.6, 0x2e7d32],
  bike: [0.5, 0.7, 1.8, 0x222222],
  bus: [2.6, 2.6, 9.0, 0xc0392b],
};

export function createVehicleMesh(scene, type) {
  const g = new THREE.Group();
  if (type === 'cow') {
    addBox(g, 0.8, 0.9, 1.8, 0xeeeae0, 0, 1, 0);
    addBox(g, 0.5, 0.5, 0.6, 0x8a6a50, 0, 1.5, 1.1);
    addBox(g, 0.6, 0.6, 1.4, 0x8a6a50, 0, 0.3, 0);
  } else {
    const [w, h, l, c] = VEHICLE_SPECS[type];
    addBox(g, w, h, l, c, 0, h / 2 + 0.35, 0);
    if (type === 'car' || type === 'me') {
      addBox(g, 1.7, 0.6, 2.0, 0x25333d, 0, 1.45, -0.3);
    }
    if (type === 'auto') {
      addBox(g, 1.6, 0.25, 2.2, 0xf4c20d, 0, 1.8, -0.1);
    }
    if (type === 'bike') {
      addBox(g, 0.5, 0.9, 0.4, 0x3367a8, 0, 1.5, -0.1);
    }
    for (const z of [-l / 3, l / 3]) {
      addBox(g, w + 0.1, 0.6, 0.6, 0x111111, 0, 0.3, z);
    }
  }
  scene.add(g);
  return g;
}
