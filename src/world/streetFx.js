import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function instanced(scene, geo, mat, list, place) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const d = new THREE.Object3D();
  list.forEach((item, i) => {
    d.position.set(item.x, 0, item.z);
    place(d, item, i);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return mesh;
}

// Clumps of leaves merged into one crown
function crown(blobs) {
  return mergeGeometries(
    blobs.map(([r, x, y, z]) =>
      new THREE.IcosahedronGeometry(r, 1).scale(1, 0.75, 1).translate(x, y, z)
    )
  );
}

export function createTrees(scene, trees) {
  if (!trees.length) return;
  const bark = new THREE.MeshLambertMaterial({ color: 0x5b4030 });
  const trunk = mergeGeometries([
    new THREE.CylinderGeometry(0.14, 0.24, 2.6, 6).translate(0, 1.3, 0),
    new THREE.CylinderGeometry(0.07, 0.11, 1.4, 5).rotateZ(0.6).translate(-0.35, 2.8, 0),
    new THREE.CylinderGeometry(0.07, 0.11, 1.4, 5).rotateZ(-0.6).translate(0.35, 2.8, 0),
  ]);
  const place = (d, t, i) => {
    d.rotation.y = i * 2.4;
    d.scale.setScalar((t.scale || 0.8) * (0.9 + (i % 5) * 0.08));
  };
  const trunkMesh = instanced(scene, trunk, bark, trees, place);
  trunkMesh.castShadow = false;
  const neem = crown([
    [1.2, 0, 3.9, 0],
    [0.9, -1, 3.4, 0.3],
    [0.9, 1, 3.5, -0.2],
    [0.8, 0.2, 3.4, 0.9],
    [0.8, -0.2, 3.5, -0.9],
  ]);
  const gulmohar = crown([
    [1.1, 0, 3.7, 0],
    [1, -1.3, 3.5, 0],
    [1, 1.3, 3.5, 0.2],
    [0.9, 0, 3.6, 1.1],
    [0.9, 0, 3.6, -1.1],
  ]);
  [
    [neem, 0x4f7f3a, (i) => i % 6 !== 0 && i % 2 === 0],
    [neem, 0x6a9442, (i) => i % 6 !== 0 && i % 2 === 1],
    [gulmohar, 0xc9532f, (i) => i % 6 === 0],
  ].forEach(([geo, color, pick]) => {
    const list = trees.filter((_, i) => pick(i));
    const mat = new THREE.MeshLambertMaterial({ color, flatShading: true });
    if (list.length) {
      const m = instanced(scene, geo, mat, list, place);
      m.castShadow = false;
    }
  });
}

// Soft round glow used for the pool of light and the lamp halo
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Arm reaches along local +z, over the road. No real lights, so it stays fast on phones.
export function createStreetLamps(scene, lamps) {
  if (!lamps.length) return () => {};
  const steel = new THREE.MeshLambertMaterial({ color: 0x555d64 });
  const head = new THREE.MeshBasicMaterial({ color: 0x8b8f92 });
  const map = glowTexture();
  const glow = (opacity) => ({
    map,
    color: 0xffc56b,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const turn = (d, l) => {
    d.rotation.y = l.angle;
  };
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.08, 0.14, 7, 6).translate(0, 3.5, 0),
    new THREE.BoxGeometry(0.09, 0.09, 2).translate(0, 7, 1),
  ]);
  instanced(scene, pole, steel, lamps, turn);
  instanced(
    scene,
    new THREE.BoxGeometry(0.4, 0.16, 0.75).translate(0, 6.95, 2.1),
    head,
    lamps,
    turn
  );
  const pool = instanced(
    scene,
    new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(0, 0.2, 2.6),
    new THREE.MeshBasicMaterial(glow(0.5)),
    lamps,
    turn
  );
  const points = new THREE.BufferGeometry().setFromPoints(
    lamps.map(
      (l) =>
        new THREE.Vector3(
          l.x + Math.sin(l.angle) * 2.1,
          6.85,
          l.z + Math.cos(l.angle) * 2.1
        )
    )
  );
  const halo = new THREE.Points(
    points,
    new THREE.PointsMaterial({ ...glow(0.9), size: 3 })
  );
  scene.add(halo);
  let night = null;
  return (isNight) => {
    if (isNight === night) return;
    night = isNight;
    pool.visible = halo.visible = isNight;
    head.color.setHex(isNight ? 0xfff0c2 : 0x8b8f92);
  };
}
