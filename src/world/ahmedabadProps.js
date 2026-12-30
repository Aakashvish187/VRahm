import * as THREE from 'three';

function makeGujaratiSignTexture(line1, line2, bgColor = '#1f4d3a') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#f5f1e8';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#f5f1e8';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(line1, 128, 52);
  ctx.fillStyle = '#c9a24d';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(line2, 128, 90);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DECORATIVE_SIGNS = [
  ['બોડકદેવ • અમદાવાદ', 'BODAKDEV (DECORATIVE)'],
  ['એસ.જી. હાઈવે', 'SG HIGHWAY (DECORATIVE)'],
  ['ઈસ્કોન ક્રોસ રોડ', 'ISKCON CROSS ROADS'],
  ['થલતેજ રોડ', 'THALTEJ ROAD'],
];

/**
 * Places recognizable Ahmedabad urban details along major roads:
 * - AMTS/BRTS-inspired bus stops
 * - Auto-rickshaw stands
 * - Decorative Gujarati street signboards
 */
export function createAhmedabadProps(scene, paths, solid, areaClear) {
  const onRoad = (x, z, size) => Boolean(areaClear) && !areaClear(x, z, size, size);
  const major = paths.filter((p) => p.w >= 14 && p.q.length >= 2);
  const shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.6 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.5, metalness: 0.6 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c5, roughness: 0.8 });
  const autoStandMat = new THREE.MeshStandardMaterial({ color: 0x246a35, roughness: 0.7 });
  const autoRoofMat = new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.6 });

  const signMats = DECORATIVE_SIGNS.map(
    ([l1, l2]) =>
      new THREE.MeshBasicMaterial({
        map: makeGujaratiSignTexture(l1, l2),
        side: THREE.DoubleSide,
      })
  );

  let busStops = 0;
  let autoStands = 0;
  let signs = 0;

  for (let idx = 0; idx < major.length; idx++) {
    const p = major[idx];
    const a = p.q[0];
    const b = p.q[1];
    const len = a.distanceTo(b) || 1;
    if (len < 30) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.y - a.y) / len;
    const ang = Math.atan2(dx, dz);

    const sx = a.x + dx * 16 + dz * (p.w / 2 + 2.2);
    const sz = a.y + dz * 16 - dx * (p.w / 2 + 2.2);
    if ((solid && solid(sx, sz)) || onRoad(sx, sz, 2)) continue;

    if (idx % 3 === 0 && busStops < 14) {
      busStops++;
      const g = new THREE.Group();
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 4.4), shelterRoofMat);
      roof.position.y = 2.55;
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 6), poleMat);
      p1.position.set(-0.5, 1.25, 1.8);
      const p2 = p1.clone();
      p2.position.set(-0.5, 1.25, -1.8);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 2.8), benchMat);
      bench.position.set(-0.2, 0.25, 0);
      g.add(roof, p1, p2, bench);
      g.position.set(sx, 0, sz);
      g.rotation.y = ang;
      scene.add(g);
    } else if (idx % 3 === 1 && autoStands < 12) {
      autoStands++;
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 6), autoStandMat);
      post.position.y = 1.3;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 0.15), autoRoofMat);
      cap.position.y = 2.6;
      g.add(post, cap);
      g.position.set(sx, 0, sz);
      g.rotation.y = ang;
      scene.add(g);
    } else if (signs < 16) {
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 6), poleMat);
      post.position.y = 1.6;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), signMats[signs % signMats.length]);
      board.position.y = 3.2;
      g.add(post, board);
      g.position.set(sx, 0, sz);
      g.rotation.y = ang;
      scene.add(g);
      signs++;
    }
  }

  // Instanced Zebra Crossings along major road approaches (single draw call)
  const zebraMat = new THREE.MeshBasicMaterial({ color: 0xf4f1e8 });
  const stripeGeo = new THREE.PlaneGeometry(0.65, 2.8);
  stripeGeo.rotateX(-Math.PI / 2);
  const zebraSpots = [];
  for (let i = 0; i < major.length && zebraSpots.length < 18 * 6; i += 2) {
    const p = major[i];
    const a = p.q[0];
    const b = p.q[1];
    const len = a.distanceTo(b) || 1;
    if (len < 28) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.y - a.y) / len;
    const ang = Math.atan2(dx, dz);
    const cx = a.x + dx * 10;
    const cz = a.y + dz * 10;
    for (let s = -2.5; s <= 2.5; s += 1.25) {
      zebraSpots.push({ x: cx + dz * s, z: cz - dx * s, ang });
    }
  }
  if (zebraSpots.length) {
    const zebraMesh = new THREE.InstancedMesh(stripeGeo, zebraMat, zebraSpots.length);
    const dummy = new THREE.Object3D();
    zebraSpots.forEach((sp, i) => {
      dummy.position.set(sp.x, 0.055, sp.z);
      dummy.rotation.set(0, sp.ang, 0);
      dummy.updateMatrix();
      zebraMesh.setMatrixAt(i, dummy.matrix);
    });
    zebraMesh.instanceMatrix.needsUpdate = true;
    scene.add(zebraMesh);
  }

  // Generic decorative Indian shopfronts (awnings, glass fronts & signboards — never real business claims)
  const SHOP_LABELS = [
    ['KIRANA STORE', '#c0392b'],
    ['CHAI & CAFE', '#1f4d3a'],
    ['SHREEJI BAKERY', '#b9770e'],
    ['MEDICAL STORE', '#1f618d'],
    ['TEXTILES & SILK', '#7d3c98'],
    ['MOBILE POINT', '#2e4053'],
  ];
  let shops = 0;
  let vendors = 0;
  const shopWallMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.85 });
  const shopGlassMat = new THREE.MeshStandardMaterial({
    color: 0x6ea0b8,
    emissive: 0xffd28a,
    emissiveIntensity: 0.05,
    roughness: 0.25,
    metalness: 0.35,
  });
  const signMatsNight = [];
  for (let i = 0; i < major.length && shops < 14; i += 2) {
    const p = major[i];
    const a = p.q[0];
    const b = p.q[1];
    const len = a.distanceTo(b) || 1;
    if (len < 34) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.y - a.y) / len;
    const ang = Math.atan2(dx, dz);
    const sx = a.x + dx * 24 + dz * (p.w / 2 + 4.2);
    const sz = a.y + dz * 24 - dx * (p.w / 2 + 4.2);
    if ((solid && solid(sx, sz)) || onRoad(sx, sz, 2)) continue;

    const [label, awningHex] = SHOP_LABELS[shops % SHOP_LABELS.length];
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 5.2), shopWallMat);
    body.position.y = 1.6;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 4.2), shopGlassMat);
    glass.position.set(-1.72, 1.1, 0);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.14, 4.8),
      new THREE.MeshStandardMaterial({ color: awningHex, roughness: 0.65 })
    );
    awning.position.set(-2.1, 2.35, 0);
    awning.rotation.z = 0.22;
    const signTex = makeGujaratiSignTexture(label, 'GENERIC SHOP (DEMO)', awningHex);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.08,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    signMatsNight.push(signMat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.75), signMat);
    sign.position.set(-1.76, 2.85, 0);
    sign.rotation.y = -Math.PI / 2;
    g.add(body, glass, awning, sign);
    g.position.set(sx, 0, sz);
    g.rotation.y = ang;
    scene.add(g);
    shops++;

    // Street vendor stall on opposite sidewalk shoulder
    const vx = a.x + dx * 20 - dz * (p.w / 2 + 1.4);
    const vz = a.y + dz * 20 + dx * (p.w / 2 + 1.4);
    if (vendors < 12 && (!solid || !solid(vx, vz)) && !onRoad(vx, vz, 1.6)) {
      const vg = new THREE.Group();
      const cart = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.7), benchMat);
      cart.position.y = 0.55;
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.1, 2.0),
        new THREE.MeshStandardMaterial({ color: vendors % 2 === 0 ? 0xe67e22 : 0x2980b9, roughness: 0.7 })
      );
      canopy.position.y = 2.05;
      const vp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5), poleMat);
      vp1.position.set(0.45, 1.3, 0.75);
      const vp2 = vp1.clone();
      vp2.position.set(-0.45, 1.3, -0.75);
      vg.add(cart, canopy, vp1, vp2);
      vg.position.set(vx, 0, vz);
      vg.rotation.y = ang;
      scene.add(vg);
      vendors++;
    }
  }

  return {
    busStops,
    autoStands,
    signs,
    zebraCrossings: Math.floor(zebraSpots.length / 5),
    shops,
    vendors,
    setNightMode(isNight) {
      shopGlassMat.emissiveIntensity = isNight ? 0.85 : 0.05;
      for (const sm of signMatsNight) {
        sm.emissiveIntensity = isNight ? 0.72 : 0.08;
      }
    },
  };
}
