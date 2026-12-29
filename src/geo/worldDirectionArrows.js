import * as THREE from 'three';

/**
 * Phase 32: Floating 3D GTA-Style Directional Arrows along the calculated route.
 * - Cyan chevrons along straight segments
 * - Larger gold/amber turn chevrons at upcoming left/right junctions
 * - Gently bobbing above the road surface (respecting flyover elevation)
 */
export function createWorldDirectionArrows(scene, flyover = null) {
  const MAX_ARROWS = 16;
  const arrowGroup = new THREE.Group();
  scene.add(arrowGroup);

  // Build crisp 3D chevron shape pointing +Z
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.9);
  shape.lineTo(0.75, -0.35);
  shape.lineTo(0.35, -0.35);
  shape.lineTo(0, 0.28);
  shape.lineTo(-0.35, -0.35);
  shape.lineTo(-0.75, -0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);

  const straightMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.85,
  });
  const turnMat = new THREE.MeshBasicMaterial({
    color: 0xffc425,
    transparent: true,
    opacity: 0.95,
  });

  const pool = [];
  for (let i = 0; i < MAX_ARROWS; i++) {
    const m = new THREE.Mesh(geo, straightMat);
    m.visible = false;
    arrowGroup.add(m);
    pool.push(m);
  }

  function update(activePoints, closestIdx, timeSec) {
    for (const m of pool) m.visible = false;
    if (!activePoints || activePoints.length < 2) return;

    let arrowIdx = 0;
    let accumDist = 0;
    let nextArrowAt = 12; // start 12m ahead of player

    for (let i = Math.max(0, closestIdx); i < activePoints.length - 1 && arrowIdx < MAX_ARROWS; i++) {
      const a = activePoints[i];
      const b = activePoints[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 1) continue;

      const ang = Math.atan2(b.x - a.x, b.z - a.z);

      // Check if next segment is a turn
      let isTurn = false;
      if (i + 2 < activePoints.length) {
        const c = activePoints[i + 2];
        const ang2 = Math.atan2(c.x - b.x, c.z - b.z);
        let diff = ang2 - ang;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.38) isTurn = true;
      }

      while (accumDist + segLen >= nextArrowAt && arrowIdx < MAX_ARROWS) {
        const t = Math.max(0, Math.min(1, (nextArrowAt - accumDist) / segLen));
        const wx = a.x + (b.x - a.x) * t;
        const wz = a.z + (b.z - a.z) * t;
        const baseY = (flyover?.surfaceAt?.(wx, wz)) || 0;
        const bob = Math.sin(timeSec * 3.5 - arrowIdx * 0.5) * 0.14;

        const m = pool[arrowIdx++];
        m.visible = true;
        m.material = isTurn && t > 0.6 ? turnMat : straightMat;
        m.scale.setScalar(isTurn && t > 0.6 ? 1.45 : 1.0);
        m.position.set(wx, baseY + 1.25 + bob, wz);
        m.rotation.set(0, ang, 0);

        nextArrowAt += 24;
      }
      accumDist += segLen;
    }
  }

  return { update };
}
