import * as THREE from 'three';

/**
 * Reusable procedural building architecture modules for Ahmedabad Zone 1:
 * - Residential (balconies, railings, parapets, AC units, entrance canopies, water tanks)
 * - Commercial (retail podiums, display windows, entrance awnings, fascia lighting)
 * - High-Rise (curtain-wall aluminum floor bands, rooftop crowns)
 * - Institutional (campus porticos, brick/stone facades)
 */
export function appendBuildingArchitecture({
  idx,
  h,
  bm,
  cx,
  cz,
  minX,
  maxX,
  minZ,
  maxZ,
  pushToChunk,
}) {
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  if (spanX < 4.5 || spanZ < 4.5) return;

  const isOffice = Boolean(bm?.office);
  const isCommercial = Boolean(bm?.shop || bm?.amenity);
  const isInstitutional = Boolean(
    bm?.school ||
      bm?.university ||
      bm?.college ||
      bm?.hospital ||
      bm?.building === 'school' ||
      bm?.building === 'university' ||
      bm?.building === 'hospital'
  );
  const isHighRise = h > 18 || isOffice;

  // 1. Rooftop structure + perimeter terrace parapet
  if (h >= 6) {
    const rw = Math.min(18, spanX * 0.42);
    const rd = Math.min(18, spanZ * 0.42);
    const roofGeo = new THREE.BoxGeometry(rw, 0.75, rd);
    roofGeo.translate(cx, -cz, h + 0.38);
    pushToChunk(roofGeo, 'rooftop', 0, cx, cz);

    // Terrace parapet bands (front/back) on residential & institutional roofs
    if (!isHighRise && spanX > 6 && spanZ > 6) {
      const pw = Math.min(26, spanX * 0.85);
      const pd = Math.min(26, spanZ * 0.85);
      for (const s of [-1, 1]) {
        const parGeo = new THREE.BoxGeometry(pw, 0.25, 0.55);
        parGeo.translate(cx, -(cz + s * (pd * 0.48)), h + 0.28);
        pushToChunk(parGeo, 'rooftop', 0, cx, cz);
      }
    }

    // Overhead water tank on residential apartments >= 9m
    if (h >= 9 && !isOffice && idx % 2 === 0) {
      const tankGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.35, 8);
      tankGeo.rotateX(Math.PI / 2);
      tankGeo.translate(cx + rw * 0.28, -(cz - rd * 0.22), h + 1.35);
      pushToChunk(tankGeo, 'waterTank', 0, cx, cz);
    }

    // Rooftop solar panel array / shade pergola on modern apartments
    if (h >= 12 && idx % 3 === 1 && spanX > 8 && spanZ > 8) {
      const solarGeo = new THREE.BoxGeometry(Math.min(4.8, rw * 0.7), Math.min(2.6, rd * 0.55), 0.14);
      solarGeo.rotateX(0.28);
      solarGeo.translate(cx - rw * 0.15, -(cz + rd * 0.12), h + 1.05);
      pushToChunk(solarGeo, 'podium', 0, cx, cz);
    }
  }

  // 2. High-Rise: aluminum floor separation bands & mechanical crown
  if (isHighRise && spanX > 7 && spanZ > 7) {
    const bandW = Math.min(28, spanX * 0.88);
    const bandD = Math.min(28, spanZ * 0.88);
    const floors = Math.min(8, Math.floor(h / 4.2));
    for (let f = 1; f <= floors; f++) {
      const bandGeo = new THREE.BoxGeometry(bandW, bandD, 0.22);
      bandGeo.translate(cx, -cz, f * 4.2);
      pushToChunk(bandGeo, 'aluminum', 0, cx, cz);
    }
    const crownGeo = new THREE.BoxGeometry(bandW * 0.55, bandD * 0.55, 1.6);
    crownGeo.translate(cx, -cz, h + 0.8);
    pushToChunk(crownGeo, 'aluminum', 0, cx, cz);
  }

  // 3. Residential: projecting balconies, aluminum railings, AC units & entrance canopy
  if (!isHighRise && !isCommercial && !isInstitutional && h >= 8.5 && spanX > 6 && spanZ > 6) {
    const bw = Math.min(10, spanX * 0.52);
    const bd = spanZ * 0.5 + 0.55;
    const levels = Math.min(4, Math.floor((h - 3.5) / 3.4));
    for (let lv = 1; lv <= levels; lv++) {
      const zElev = lv * 3.4;
      const balGeo = new THREE.BoxGeometry(bw, 1.15, 0.22);
      balGeo.translate(cx, -(cz + bd), zElev);
      pushToChunk(balGeo, 'rooftop', 0, cx, cz);

      // Aluminum balcony railing
      const railGeo = new THREE.BoxGeometry(bw, 0.1, 0.72);
      railGeo.translate(cx, -(cz + bd + 0.52), zElev + 0.45);
      pushToChunk(railGeo, 'aluminum', 0, cx, cz);

      // Exterior AC condenser box on alternate floors
      if (lv % 2 === 1 && idx % 3 !== 0) {
        const acGeo = new THREE.BoxGeometry(0.75, 0.38, 0.52);
        acGeo.translate(cx + bw * 0.42, -(cz + bd - 0.15), zElev + 1.2);
        pushToChunk(acGeo, 'aluminum', 0, cx, cz);
      }
    }

    // Residential entrance canopy
    const entGeo = new THREE.BoxGeometry(Math.min(4.2, spanX * 0.35), 1.6, 0.22);
    entGeo.translate(cx, -(cz + spanZ * 0.5 + 0.75), 3.1);
    pushToChunk(entGeo, 'podium', 0, cx, cz);
  }

  // 4. Commercial / Retail: ground-floor podium, display window & illuminated fascia
  if ((isCommercial || (h >= 14 && idx % 3 === 0)) && spanX > 5 && spanZ > 5) {
    const pw = Math.min(26, spanX * 0.88);
    const pd = Math.min(26, spanZ * 0.88);
    const podGeo = new THREE.BoxGeometry(pw, pd, 3.2);
    podGeo.translate(cx, -cz, 1.6);
    pushToChunk(podGeo, 'podium', 0, cx, cz);

    if (isCommercial) {
      const dispGeo = new THREE.BoxGeometry(pw * 0.78, 0.22, 2.2);
      dispGeo.translate(cx, -(cz + pd * 0.5 + 0.08), 1.3);
      pushToChunk(dispGeo, 'shopGlow', 0, cx, cz);
    }
  }

  // 5. Institutional: campus entrance portico
  if (isInstitutional && spanX > 7 && spanZ > 7) {
    const portGeo = new THREE.BoxGeometry(Math.min(8, spanX * 0.42), 2.8, 0.45);
    portGeo.translate(cx, -(cz + spanZ * 0.5 + 1.2), 4.2);
    pushToChunk(portGeo, 'brick', 0, cx, cz);
  }

  // 6. Compound walls around selected residential & institutional plots
  if (!isCommercial && h >= 4 && spanX > 8 && spanZ > 8 && idx % 4 === 0) {
    const cw = Math.min(28, spanX + 1.6);
    const cd = Math.min(28, spanZ + 1.6);
    for (const s of [-1, 1]) {
      const wallGeo = new THREE.BoxGeometry(cw, 0.22, 1.05);
      wallGeo.translate(cx, -(cz + s * cd * 0.5), 0.52);
      pushToChunk(wallGeo, 'sidewalk', 0, cx, cz);
    }
  }
}
