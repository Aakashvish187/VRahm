import * as THREE from 'three';

/**
 * Deterministic 2D value noise + FBM for seamless terrain displacement & normal maps.
 */
function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function layeredTerrainNoise(x, z) {
  const large = (valueNoise2D(x * 0.012, z * 0.012) - 0.5) * 0.24;
  const medium = (valueNoise2D(x * 0.045 + 17.3, z * 0.045 - 9.1) - 0.5) * 0.11;
  const fine = (valueNoise2D(x * 0.18 - 4.7, z * 0.18 + 23.5) - 0.5) * 0.04;
  return large + medium + fine;
}

function makeNormalAndRoughnessMaps(size = 256, repeat = 18, strength = 2.0, baseRough = 232) {
  if (typeof document === 'undefined') {
    return { normalMap: null, roughnessMap: null };
  }
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const macro = Math.sin(nx * 2 + Math.cos(ny * 2)) * 0.22 + Math.cos(ny * 3 - nx * 2) * 0.16;
      const med = Math.sin(nx * 7 - ny * 5) * 0.12;
      const fine = (hash2(x * 1.3, y * 1.7) - 0.5) * 0.5;
      h[y * size + x] = 0.5 + macro + med + fine;
    }
  }

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;

      const rv = Math.max(150, Math.min(250, Math.round(baseRough + (h[y * size + x] - 0.5) * 34)));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeat, repeat);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);

  return { normalMap, roughnessMap };
}

/**
 * Generates PBR normal & roughness maps for natural ground, gardens,
 * dirt shoulders, and stone/rooftop surfaces.
 */
export function createTerrainSurfaceMaps() {
  const ground = makeNormalAndRoughnessMaps(256, 120, 2.2, 232);
  const greenery = makeNormalAndRoughnessMaps(256, 0.08, 2.6, 224);
  const dirt = makeNormalAndRoughnessMaps(256, 8, 2.4, 238);
  const stone = makeNormalAndRoughnessMaps(256, 0.12, 1.9, 228);
  return { ground, greenery, dirt, stone };
}

/**
 * Creates a distance-based LOD terrain rig:
 * - LOD0 (0..650m): Subdivided 1600x1600m terrain with layered noise displacement
 *   strictly clamped below road/sidewalk/landmark elevations (y <= -0.22).
 * - LOD1 (650m+): Lightweight 9000x9000m outer ground with normal map only.
 */
export function createDisplacedTerrainLOD(groundMat) {
  const lod = new THREE.LOD();
  lod.name = 'ahmedabad-terrain-lod';

  const nearGeo = new THREE.PlaneGeometry(1800, 1800, 64, 64);
  nearGeo.rotateX(-Math.PI / 2);
  const pos = nearGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const disp = layeredTerrainNoise(x, z);
    // Keep strictly below road asphalt (y >= 0.03) and sidewalks (y >= 0.06)
    pos.setY(i, Math.max(-0.56, Math.min(-0.22, -0.35 + disp)));
  }
  pos.needsUpdate = true;
  nearGeo.computeVertexNormals();

  const nearMesh = new THREE.Mesh(nearGeo, groundMat);
  nearMesh.receiveShadow = true;

  const farGeo = new THREE.PlaneGeometry(9000, 9000, 16, 16);
  farGeo.rotateX(-Math.PI / 2);
  const farMesh = new THREE.Mesh(farGeo, groundMat);
  farMesh.position.y = -0.37;
  farMesh.receiveShadow = true;

  lod.addLevel(nearMesh, 0);
  lod.addLevel(farMesh, 650);

  return lod;
}

/**
 * Creates a displaced stone boulder BufferGeometry with recalculated normals
 * for landscaped park & compound edges.
 */
export function createDisplacedStoneGeometry(radius = 0.65) {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 1 + layeredTerrainNoise(vx * 6, vz * 6) * 1.1;
    pos.setXYZ(i, vx * n, vy * (0.72 + Math.abs(n - 1) * 0.6), vz * n);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
