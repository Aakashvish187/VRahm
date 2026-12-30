import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const cache = new Map();
const cached = (key, make) => cache.get(key) || cache.set(key, make()).get(key);

export const std = (color, roughness, metalness) =>
  cached(`m_${color}_${roughness}_${metalness}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness }));
export const paint = (color) => std(color, 0.28, 0.45);
export const glassMat = () => std(0x1b2a36, 0.06, 0.85);
export const darkMat = () => std(0x15161a, 0.75, 0.1);
export const chromeMat = () => std(0xc9ced4, 0.22, 0.9);
export const plateMat = () => std(0xf4f4ee, 0.5, 0.1);

function add(group, geo, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

// Side silhouette [[z, y], ...] extruded across the width, with rounded edges
export function profile(group, points, width, mat, bevel = 0.07, x = 0) {
  const geo = cached(`p_${width}_${bevel}_${points.join()}`, () => {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      curveSegments: 4,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2);
    return g;
  });
  return add(group, geo, mat, x);
}

export function box(group, w, h, d, mat, x, y, z) {
  return add(group, cached(`b_${w}_${h}_${d}`, () => new THREE.BoxGeometry(w, h, d)), mat, x, y, z);
}

export function cyl(group, rTop, rBottom, len, mat, x, y, z, seg = 12) {
  return add(group, cached(`c_${rTop}_${rBottom}_${len}_${seg}`, () => new THREE.CylinderGeometry(rTop, rBottom, len, seg)), mat, x, y, z);
}

export function sphere(group, r, mat, x, y, z) {
  return add(group, cached(`s_${r}`, () => new THREE.SphereGeometry(r, 12, 9)), mat, x, y, z);
}

// Tyre with rim; registered in userData.wheels so the traffic system can spin it
export function wheel(group, r, width, x, y, z) {
  const tyreGeo = cached(`t_${r}_${width}`, () => {
    const g = new THREE.CylinderGeometry(r, r, width, 16);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const rimGeo = cached(`r_${r}_${width}`, () => {
    const parts = [new THREE.CylinderGeometry(r * 0.6, r * 0.6, width + 0.012, 14, 1, true)];
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.BoxGeometry(r * 0.13, width + 0.02, r * 1.18);
      spoke.rotateY((i / 3) * Math.PI);
      parts.push(spoke);
    }
    const g = mergeGeometries(parts.map((p) => p.toNonIndexed()), false);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const tyre = new THREE.Mesh(tyreGeo, darkMat());
  tyre.position.set(x, y, z);
  tyre.add(new THREE.Mesh(rimGeo, chromeMat()));
  group.add(tyre);
  const u = group.userData;
  (u.wheels = u.wheels || []).push(tyre);
  (u.wheelPositions = u.wheelPositions || []).push([x, z]);
  u.wheelRadius = r;
}

// One mesh per material for everything that never moves or changes colour: far fewer draw calls
export function mergeStatic(group, key) {
  const keep = new Set([
    ...(group.userData.wheels || []),
    ...(group.userData.leftIndicators || []),
    ...(group.userData.rightIndicators || []),
    ...(group.userData.emergencyBars || []),
  ]);
  const byMat = new Map();
  for (const child of [...group.children]) {
    if (!child.isMesh || keep.has(child)) continue;
    if (!byMat.has(child.material)) byMat.set(child.material, []);
    byMat.get(child.material).push(child);
    group.remove(child);
  }
  let i = 0;
  for (const [mat, meshes] of byMat) {
    const geo = cached(`merged_${key}_${i++}`, () =>
      mergeGeometries(
        meshes.map((m) => {
          m.updateMatrix();
          const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          return g.applyMatrix4(m.matrix);
        }),
        false
      )
    );
    add(group, geo, mat);
  }
}
