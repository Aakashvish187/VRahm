import * as THREE from 'three';
import { createTrafficVehicleMesh } from '../entities/trafficModels.js';

function makeShopSignTex(title, sub, bg) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#f5f1e8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 128, 42);
  ctx.fillStyle = '#f2d06b';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(sub, 128, 72);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SHOWCASE_SHOPS = [
  ['AMDAVAD CHAI TAPRI', 'TEA & SNACKS (DEMO)', '#b9770e', true],
  ['SHREEJI BAKERY', 'FRESH BREADS (DEMO)', '#a93226', false],
  ['SATELLITE CAFE', 'COFFEE & BITES (DEMO)', '#1f4d3a', true],
  ['PATEL MEDICAL', 'PHARMACY (DEMO)', '#1f618d', false],
  ['NAVRANG CLOTHING', 'APPAREL (DEMO)', '#7d3c98', false],
  ['CITY MOBILE', 'ELECTRONICS (DEMO)', '#2e4053', false],
  ['GUJARAT FURNITURE', 'INTERIORS (DEMO)', '#6e473b', false],
  ['APEX AUTO SHOWROOM', 'MOTORS (DEMO)', '#21618c', false],
];

/**
 * Phase 28: ISKCON Cross Roads Showcase Area (~380m around (-550, 1082)).
 * Adds chai tapris, commercial shopfronts with seating/shutters/lights,
 * parked two-wheelers, roadside benches, bins, and underpass lighting.
 * Never spawns inside buildings or on active roads.
 */
export function createIskconShowcase(scene, paths, solid) {
  const centerX = -550;
  const centerZ = 1082;
  const radiusSq = 380 * 380;

  const group = new THREE.Group();
  scene.add(group);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.85 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x7a828a, roughness: 0.6, metalness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x7ab0c9, roughness: 0.2, metalness: 0.35 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.85 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.5, metalness: 0.6 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  const binMat = new THREE.MeshStandardMaterial({ color: 0x1f6e43, roughness: 0.7 });

  // Underpass warm ceiling lights along the ISKCON Flyover span
  const underpassLights = [];
  for (let offset = -110; offset <= 110; offset += 28) {
    const ux = centerX - offset * 0.295;
    const uz = centerZ + offset * 0.955;
    const fixture = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.35), lampGlowMat);
    fixture.position.set(ux, 5.55, uz);
    group.add(fixture);
    underpassLights.push(fixture);
  }

  let shopsCount = 0;
  let parkedCount = 0;
  let furnitureCount = 0;

  const nearPaths = paths.filter((p) => {
    if (!p.q?.length || p.layer === 1) return false;
    const a = p.q[0];
    return (a.x - centerX) ** 2 + (a.y - centerZ) ** 2 <= radiusSq;
  });

  for (let i = 0; i < nearPaths.length; i++) {
    const p = nearPaths[i];
    if (p.q.length < 2) continue;
    const a = p.q[0];
    const b = p.q[1];
    const len = a.distanceTo(b) || 1;
    if (len < 24) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.y - a.y) / len;
    const ang = Math.atan2(dx, dz);

    // Sidewalk offset safely outside road width
    const sx = a.x + dx * (len * 0.45) + dz * (p.w / 2 + 4.4);
    const sz = a.y + dz * (len * 0.45) - dx * (p.w / 2 + 4.4);
    if (solid && solid(sx, sz)) continue;

    if (shopsCount < 14) {
      const [label, sub, hex, isTapriOrCafe] = SHOWCASE_SHOPS[shopsCount % SHOWCASE_SHOPS.length];
      const sg = new THREE.Group();
      if (isTapriOrCafe) {
        // Chai Tapri / Street Cafe with corrugated roof, counter & outdoor stools
        const stall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.5, 3.6), wallMat);
        stall.position.y = 1.25;
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.14, 4.2),
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7 })
        );
        roof.position.set(-0.2, 2.6, 0);
        roof.rotation.z = 0.08;
        const counter = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 2.8), woodMat);
        counter.position.set(-1.6, 0.48, 0);
        sg.add(stall, roof, counter);
        for (const szOff of [-0.9, 0.9]) {
          const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.48, 8), metalMat);
          stool.position.set(-2.35, 0.24, szOff);
          sg.add(stool);
        }
      } else {
        // Commercial Shopfront with glass entrance, shutter & awning
        const body = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.4, 5.4), wallMat);
        body.position.y = 1.7;
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 3.2), glassMat);
        glass.position.set(-1.82, 1.1, -0.6);
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 1.6), shutterMat);
        shutter.position.set(-1.82, 1.05, 1.5);
        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.12, 5.0),
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 })
        );
        awning.position.set(-2.25, 2.45, 0);
        awning.rotation.z = 0.2;
        sg.add(body, glass, shutter, awning);
      }

      const signTex = makeShopSignTex(label, sub, hex);
      if (signTex) {
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(3.6, 0.8),
          new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
        );
        sign.position.set(-1.86, 2.95, 0);
        sign.rotation.y = -Math.PI / 2;
        sg.add(sign);
      }
      const shopLamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.8), lampGlowMat);
      shopLamp.position.set(-2.0, 2.55, 0);
      sg.add(shopLamp);

      sg.position.set(sx, 0, sz);
      sg.rotation.y = ang;
      group.add(sg);
      shopsCount++;
    } else if (furnitureCount < 16) {
      // Public bench + waste bin + electric pole
      const fg = new THREE.Group();
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.48, 1.8), woodMat);
      bench.position.y = 0.28;
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.75, 8), binMat);
      bin.position.set(0, 0.38, 1.35);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5.2, 6), metalMat);
      pole.position.set(0.3, 2.6, -1.3);
      fg.add(bench, bin, pole);
      fg.position.set(sx, 0, sz);
      fg.rotation.y = ang;
      group.add(fg);
      furnitureCount++;
    }

    // Parked Activas / Motorcycles / Autos safely on kerbside shoulder
    if (parkedCount < 18 && i % 2 === 0) {
      const px = a.x + dx * (len * 0.22) + dz * (p.w / 2 + 1.6);
      const pz = a.y + dz * (len * 0.22) - dx * (p.w / 2 + 1.6);
      if (!solid || !solid(px, pz)) {
        const kind = parkedCount % 3 === 0 ? 'auto' : parkedCount % 2 === 0 ? 'scooter' : 'motorcycle';
        const pv = createTrafficVehicleMesh(kind, parkedCount);
        pv.position.set(px, 0, pz);
        pv.rotation.y = ang + (Math.random() - 0.5) * 0.15;
        group.add(pv);
        parkedCount++;
      }
    }
  }

  return {
    shopsCount,
    parkedCount,
    furnitureCount,
    underpassLights: underpassLights.length,
  };
}
