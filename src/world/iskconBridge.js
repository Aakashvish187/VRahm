import * as THREE from 'three';

/**
 * ISKCON Flyover: both carriageways follow the real OSM polylines
 * (bridge ways already in city.paths). Heights, piers, lamps and signs are procedural.
 */
const DECK_H = 6.5;
const RAMP = 90;
const WIDTH = 10;
const STEP = 6;
const smooth = (t) => t * t * (3 - 2 * t);

function sample(q) {
  const pts = [];
  let s = 0;
  for (let i = 1; i < q.length; i++) {
    const a = q[i - 1], b = q[i];
    const len = a.distanceTo(b);
    if (len < 0.2) continue;
    const n = Math.ceil(len / STEP);
    for (let k = pts.length ? 1 : 0; k <= n; k++) {
      pts.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.y + ((b.y - a.y) * k) / n, s: s + (len * k) / n });
    }
    s += len;
  }
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.nx = -(b.z - a.z) / l;
    p.nz = (b.x - a.x) / l;
    p.h = DECK_H * smooth(Math.min(1, p.s / RAMP, (s - p.s) / RAMP));
  });
  return pts;
}

// Continuous box-section ribbon: lateral offset range [o0,o1], vertical range relative to deck height
function ribbon(pts, o0, o1, bottom, top, mat) {
  const pos = [], uvs = [], idx = [];
  const uvScale = 0.085;
  for (const p of pts) {
    for (const [o, dy] of [[o0, top], [o1, top], [o1, bottom], [o0, bottom]]) {
      pos.push(p.x + p.nx * o, Math.max(0.03, p.h + dy), p.z + p.nz * o);
      uvs.push(p.s * uvScale, (o - o0) * uvScale);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    for (let f = 0; f < 4; f++) {
      const a = i * 4 + f, b = i * 4 + ((f + 1) % 4);
      idx.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  const mesh = new THREE.Mesh(flat, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function signBoard(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0b6b3a'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#fff'; g.font = 'bold 52px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 64);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map }));
}

export function createIskconBridge(scene, paths = [], sharedAsphaltMat = null) {
  const lines = paths.filter((p) => p.layer === 1 && p.name === 'ISKCON Flyover').map((p) => sample(p.q));
  const std = (color, roughness = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide });
  const asphalt = sharedAsphaltMat || std(0x3b4046);
  const concrete = std(0xb9b4a8), barrier = std(0xe6e0d0);
  const white = std(0xf4f1e8, 0.6), yellow = std(0xe3b94d, 0.6), steel = std(0x4e555b, 0.5);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });
  const half = WIDTH / 2;
  const piers = [], lamps = [];

  for (const pts of lines) {
    if (pts.length < 2) continue;
    scene.add(ribbon(pts, -half, half, -0.8, 0.1, concrete));
    scene.add(ribbon(pts, -half + 0.45, half - 0.45, 0.08, 0.14, asphalt));
    for (const sx of [-1, 1]) {
      scene.add(ribbon(pts, sx * half - 0.2, sx * half + 0.2, 0, 1.0, barrier));
      scene.add(ribbon(pts, sx * 4.1 - 0.08, sx * 4.1 + 0.08, 0.14, 0.16, yellow));
    }
    for (let i = 0; i < pts.length - 1; i += 2) {
      scene.add(ribbon(pts.slice(i, i + 2), -0.1, 0.1, 0.14, 0.17, white));
    }
    pts.forEach((p, i) => {
      if (i % 5 === 0 && p.h > 2.5) piers.push(p);
      if (i % 6 === 3) lamps.push(p);
    });
    if (typeof document !== 'undefined') {
      const start = pts[0], next = pts[1];
      const board = signBoard('ISKCON FLYOVER ↑');
      board.material.side = THREE.FrontSide;
      board.position.set(start.x + start.nx * (half + 3.5), 4, start.z + start.nz * (half + 3.5));
      board.rotation.y = Math.atan2(start.x - next.x, start.z - next.z);
      scene.add(board);
    }
  }

  const m = new THREE.Object3D();
  const instance = (geo, mat, list, place) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
      place(p);
      m.updateMatrix();
      inst.setMatrixAt(i, m.matrix);
    });
    inst.castShadow = true;
    inst.computeBoundingSphere();
    scene.add(inst);
  };
  instance(new THREE.CylinderGeometry(0.7, 0.85, 1, 10), concrete, piers, (p) => {
    m.position.set(p.x, (p.h - 0.8) / 2, p.z);
    m.scale.y = p.h - 0.8;
  });
  instance(new THREE.BoxGeometry(WIDTH * 0.85, 0.5, 1.6), concrete, piers, (p) => {
    m.position.set(p.x, p.h - 1.0, p.z);
    m.rotation.y = Math.atan2(-p.nz, p.nx);
  });
  const side = (p, o) => [p.x + p.nx * o, p.z + p.nz * o];
  instance(new THREE.CylinderGeometry(0.08, 0.11, 4.5, 6), steel, lamps, (p) => {
    const [x, z] = side(p, half - 0.1);
    m.position.set(x, p.h + 2.25, z);
  });
  instance(new THREE.BoxGeometry(1.4, 0.15, 0.3), lampMat, lamps, (p) => {
    const [x, z] = side(p, half - 0.7);
    m.position.set(x, p.h + 4.5, z);
    m.rotation.y = Math.atan2(-p.nz, p.nx);
  });

  // Height of the nearest carriageway asphalt top at (x,z), or null when outside deck
  function surfaceAt(x, z) {
    let best = null;
    let bestD = (half + 0.8) * (half + 0.8);
    for (const pts of lines) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        const d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
        if (d < bestD) { bestD = d; best = a.h + (b.h - a.h) * t; }
      }
    }
    return best !== null ? best + 0.14 : null;
  }

  // Climb smoothly along ramps and stay locked onto deck even at high speeds
  function getElevationAt(x, z, currentY = 0) {
    const h = surfaceAt(x, z);
    if (h === null) return 0;
    return Math.abs(h - currentY) < 2.8 ? h : 0;
  }

  return { getElevationAt, surfaceAt };
}
