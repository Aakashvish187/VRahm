import * as THREE from 'three';

/**
 * ISKCON Flyover: both carriageways follow the real OSM polylines
 * (bridge ways already in city.paths). Heights, piers, lamps and signs are procedural.
 */
const DECK_H = 6.5;
const RAMP = 90;
const WIDTH = 11.5;
const NAMES = ['ISKCON Flyover', 'Pakwan Flyover'];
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
function ribbon(pts, o0, o1, bottom, top, mat, tile = 8) {
  const pos = [], uv = [], idx = [];
  for (const p of pts) {
    for (const [o, dy] of [[o0, top], [o1, top], [o1, bottom], [o0, bottom]]) {
      pos.push(p.x + p.nx * o, Math.max(0.03, p.h + dy), p.z + p.nz * o);
      uv.push(p.s / tile, dy === top ? 1 : 0);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  const mesh = new THREE.Mesh(flat, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

// Our own Warli-style figures: white folk art on deep red
function warli(g) {
  g.fillStyle = '#8e2a26'; g.fillRect(0, 0, 512, 64);
  g.strokeStyle = g.fillStyle = '#f6eee2';
  g.lineWidth = 3;
  g.fillRect(0, 3, 512, 3); g.fillRect(0, 58, 512, 3);
  const tri = (a, b, c, d, e, f) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.lineTo(e, f); g.fill(); };
  const line = (a, b, c, d) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
  for (let x = 32, i = 0; x < 512; x += 64, i++) {
    g.beginPath(); g.arc(x, 17, 5, 0, Math.PI * 2); g.fill();
    tri(x - 10, 23, x + 10, 23, x, 35);
    tri(x, 35, x - 11, 46, x + 11, 46);
    line(x - 5, 46, x - 9, 55); line(x + 5, 46, x + 9, 55);
    line(x - 8, 25, x - 20, i % 2 ? 14 : 37); line(x + 8, 25, x + 20, i % 2 ? 37 : 14);
  }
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

export function createIskconBridge(scene, paths, opts = {}) {
  const skipMeshes = Boolean(opts.skipMeshes);
  const DECK_H_NEW = 6;
  const RAMP_NEW = 110;
  const decks = paths.filter((p) => p.layer === 1 && NAMES.includes(p.name));
  const lines = decks.map((p) => {
    const pts = sample(p.q);
    if (skipMeshes && pts.length) {
      const totalS = pts.at(-1).s || 1;
      for (const pt of pts) {
        const t = Math.max(0, Math.min(1, pt.s / RAMP_NEW, (totalS - pt.s) / RAMP_NEW));
        pt.h = DECK_H_NEW * smooth(t);
      }
    }
    return pts;
  });
  if (skipMeshes) {
    function surfaceAt(x, z) {
      let best = null, bestD = (WIDTH / 2) ** 2;
      for (const pts of lines) {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const dx = b.x - a.x, dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          const d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
          if (d < bestD) { bestD = d; best = a.h + (b.h - a.h) * t; }
        }
      }
      return best;
    }
    function getElevationAt(x, z, currentY = 0) {
      const h = surfaceAt(x, z);
      return h !== null && Math.abs(h - currentY) < 1.8 ? h : 0;
    }
    return { getElevationAt, surfaceAt };
  }
  const std = (color, roughness = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide });
  const asphalt = std(0x3b4046), concrete = std(0xb9b4a8), barrier = std(0xe6e0d0);
  const white = std(0xf4f1e8, 0.6), yellow = std(0xe3b94d, 0.6), steel = std(0x4e555b, 0.5);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });
  const tex = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.DoubleSide });
  const art = tex(paint(512, 64, warli));
  // Black and white kerb-style parapet
  const stripes = tex(paint(64, 8, (g) => {
    g.fillStyle = '#f1efe8'; g.fillRect(0, 0, 64, 8);
    g.fillStyle = '#1d1e20'; g.fillRect(0, 0, 32, 8);
  }));
  // Cream ribbed retaining-wall panels with staggered joints
  const panels = tex(paint(256, 128, (g) => {
    g.fillStyle = '#d9ceac'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#c3b78f';
    for (let x = 0; x < 256; x += 8) g.fillRect(x, 0, 3, 128);
    g.fillStyle = '#6f674f';
    for (let row = 0; row < 4; row++) {
      g.fillRect(0, row * 32, 256, 2);
      for (let x = (row % 2) * 32; x < 256; x += 64) g.fillRect(x, row * 32, 2, 32);
    }
  }));
  const dash = tex(paint(64, 8, (g) => { g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 30, 8); }));
  dash.alphaTest = 0.5;
  const half = WIDTH / 2;
  const piers = [], lamps = [];

  lines.forEach((pts, n) => {
    scene.add(ribbon(pts, -half, half, -0.8, 0.1, concrete));
    scene.add(ribbon(pts, -half + 0.45, half - 0.45, 0.08, 0.14, asphalt));
    for (const sx of [-1, 1]) {
      scene.add(ribbon(pts, sx * half - 0.2, sx * half + 0.2, 0.1, 0.9, stripes, 3));
      scene.add(ribbon(pts, sx * half - 0.06, sx * half + 0.06, -0.9, 0.1, art, 12));
      // Solid panel walls on the low part of each ramp
      for (const end of [pts.filter((p) => p.s < 65), pts.filter((p) => pts.at(-1).s - p.s < 65)]) {
        const wall = end.length > 1 && ribbon(end, sx * (half - 0.35), sx * (half - 0.05), -20, -0.8, panels, 10);
        if (wall) scene.add(wall);
      }
      // Girders under the deck
      scene.add(ribbon(pts, sx * 1.6 - 0.25, sx * 1.6 + 0.25, -1.3, -0.8, barrier));
      scene.add(ribbon(pts, sx * 3.9 - 0.25, sx * 3.9 + 0.25, -1.3, -0.8, barrier));
      scene.add(ribbon(pts, sx * 4.1 - 0.08, sx * 4.1 + 0.08, 0.14, 0.16, yellow));
    }
    for (const o of [-1.4, 1.4]) scene.add(ribbon(pts, o - 0.08, o + 0.08, 0.14, 0.17, dash, 6));
    pts.forEach((p, i) => {
      if (i % 5 === 0 && p.h > 5 && p.s > 62 && pts.at(-1).s - p.s > 62) piers.push(p);
      if (i % 6 === 3) lamps.push(p);
    });
    const start = pts[0], next = pts[1];
    const board = signBoard(decks[n].name.toUpperCase() + ' ↑');
    board.material.side = THREE.FrontSide;
    board.position.set(start.x + start.nx * (half + 3.5), 4, start.z + start.nz * (half + 3.5));
    board.rotation.y = Math.atan2(start.x - next.x, start.z - next.z);
    scene.add(board);
  });

  const m = new THREE.Object3D();
  const instance = (geo, mat, list, place) => {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
      place(p);
      m.updateMatrix();
      inst.setMatrixAt(i, m.matrix);
    });
    inst.castShadow = false;
    inst.computeBoundingSphere();
    scene.add(inst);
  };
  instance(new THREE.BoxGeometry(1.5, 1, 1.5), art, piers, (p) => {
    m.position.set(p.x, (p.h - 1.3) / 2, p.z);
    m.scale.y = p.h - 1.3;
    m.rotation.y = Math.atan2(-p.nz, p.nx);
  });
  instance(new THREE.BoxGeometry(WIDTH * 0.9, 0.8, 1.8), art, piers, (p) => {
    m.position.set(p.x, p.h - 1.7, p.z);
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

  // Height of the nearest carriageway at (x,z), or null when outside every deck
  function surfaceAt(x, z) {
    let best = null, bestD = half * half;
    for (const pts of lines) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        const d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
        if (d < bestD) { bestD = d; best = a.h + (b.h - a.h) * t; }
      }
    }
    return best;
  }

  // Climb only if the surface is within reach; otherwise stay on the road below
  function getElevationAt(x, z, currentY = 0) {
    const h = surfaceAt(x, z);
    return h !== null && Math.abs(h - currentY) < 1.5 ? h : 0;
  }

  return { getElevationAt, surfaceAt };
}
