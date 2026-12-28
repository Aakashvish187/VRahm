import * as THREE from 'three';

/**
 * Multi-level Flyover Bridge & Underpass System aligned to the real
 * ISKCON Flyover coordinates recovered from map.osm (way/168264445 & way/168264452):
 * North approach ~(-402, 602) -> South approach ~(-698, 1563).
 */
export function createIskconBridge(scene) {
  const centerX = -550;
  const centerZ = 1082;
  const rotY = Math.atan2(-698 - -402, 1563 - 602);
  const deckHalfLen = 140; // 280m elevated span
  const rampLen = 80;
  const deckHeight = 6.2;
  const bridgeWidth = 11.5;

  const group = new THREE.Group();
  group.position.set(centerX, 0, centerZ);
  group.rotation.y = rotY;
  scene.add(group);

  const deckMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.85 });
  const underpassMat = new THREE.MeshStandardMaterial({ color: 0x34393f, roughness: 0.9 });
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c5, roughness: 0.8 });
  const dividerMat = new THREE.MeshStandardMaterial({ color: 0xe3b94d, roughness: 0.75 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x99958c, roughness: 0.88 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4e555b, roughness: 0.5, metalness: 0.6 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf4f1e8 });

  // Underpass ground road & lane markings underneath the elevated span
  const underpassRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(bridgeWidth * 1.05, deckHalfLen * 2),
    underpassMat
  );
  underpassRoad.rotation.x = -Math.PI / 2;
  underpassRoad.position.set(0, 0.04, 0);
  underpassRoad.receiveShadow = true;
  group.add(underpassRoad);

  for (let z = -deckHalfLen + 10; z < deckHalfLen; z += 14) {
    const uDash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 5.5), lineMat);
    uDash.rotation.x = -Math.PI / 2;
    uDash.position.set(0, 0.055, z);
    group.add(uDash);
  }

  // Flat elevated bridge deck
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(bridgeWidth, 0.7, deckHalfLen * 2),
    deckMat
  );
  deck.position.set(0, deckHeight - 0.35, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Side barriers & center divider on elevated deck
  for (const sx of [-bridgeWidth / 2 + 0.25, bridgeWidth / 2 - 0.25]) {
    const barrier = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.95, deckHalfLen * 2),
      barrierMat
    );
    barrier.position.set(sx, deckHeight + 0.45, 0);
    barrier.castShadow = true;
    group.add(barrier);
  }
  const centerDivider = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.45, deckHalfLen * 2),
    dividerMat
  );
  centerDivider.position.set(0, deckHeight + 0.22, 0);
  group.add(centerDivider);

  // Dashed lane markings on both carriageways of elevated deck
  for (let z = -deckHalfLen + 8; z < deckHalfLen; z += 12) {
    for (const lx of [-2.8, 2.8]) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 4.8), lineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(lx, deckHeight + 0.03, z);
      group.add(dash);
    }
  }

  // Dual-arm streetlights along the flyover center divider
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 4.6, 6);
  const armGeo = new THREE.BoxGeometry(2.6, 0.08, 0.08);
  const headGeo = new THREE.BoxGeometry(0.45, 0.12, 0.22);
  for (let z = -deckHalfLen + 25; z <= deckHalfLen - 25; z += 36) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(0, deckHeight + 2.3, z);
    group.add(pole);
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(0, deckHeight + 4.55, z);
    group.add(arm);
    for (const hx of [-1.2, 1.2]) {
      const lamp = new THREE.Mesh(headGeo, lampMat);
      lamp.position.set(hx, deckHeight + 4.48, z);
      group.add(lamp);
    }
  }

  // Support piers with pier caps
  const pierGeo = new THREE.CylinderGeometry(0.65, 0.8, deckHeight - 0.5, 10);
  const capGeo = new THREE.BoxGeometry(bridgeWidth * 0.9, 0.6, 1.5);
  for (const z of [-100, -50, 0, 50, 100]) {
    for (const sx of [-3.8, 3.8]) {
      const pier = new THREE.Mesh(pierGeo, pierMat);
      pier.position.set(sx, (deckHeight - 0.5) / 2, z);
      pier.castShadow = true;
      group.add(pier);
    }
    const cap = new THREE.Mesh(capGeo, pierMat);
    cap.position.set(0, deckHeight - 0.7, z);
    group.add(cap);
  }

  // North & South approach ramps with guardrails & ground transition aprons
  const rampHyp = Math.hypot(rampLen, deckHeight);
  const rampSlope = Math.atan2(deckHeight, rampLen);
  for (const dir of [-1, 1]) {
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(bridgeWidth, 0.6, rampHyp),
      deckMat
    );
    ramp.position.set(0, deckHeight / 2 - 0.3, dir * (deckHalfLen + rampLen / 2));
    ramp.rotation.x = dir * rampSlope;
    ramp.receiveShadow = true;
    group.add(ramp);

    // Ramp side safety barriers
    for (const sx of [-bridgeWidth / 2 + 0.25, bridgeWidth / 2 - 0.25]) {
      const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.85, rampHyp), barrierMat);
      rBar.position.set(sx, deckHeight / 2 + 0.4, dir * (deckHalfLen + rampLen / 2));
      rBar.rotation.x = dir * rampSlope;
      group.add(rBar);
    }

    // Smooth ground apron at ramp foot so there is no gap
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(bridgeWidth, 8), deckMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, 0.05, dir * (deckHalfLen + rampLen + 3.5));
    apron.receiveShadow = true;
    group.add(apron);
  }

  /**
   * Computes vehicle elevation Y based on world (x, z) and current elevation
   * so vehicles approaching along the ramp climb onto the upper deck,
   * while vehicles crossing underneath remain at ground level (y = 0).
   */
  function getElevationAt(worldX, worldZ, currentY = 0) {
    const dx = worldX - centerX;
    const dz = worldZ - centerZ;
    const cos = Math.cos(-rotY);
    const sin = Math.sin(-rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) > bridgeWidth * 0.58) return 0;

    const absZ = Math.abs(lz);
    if (absZ <= deckHalfLen) {
      return currentY > 2.0 ? deckHeight : 0;
    }
    if (absZ <= deckHalfLen + rampLen) {
      const t = 1 - (absZ - deckHalfLen) / rampLen;
      return Math.max(0, Math.min(deckHeight, t * deckHeight));
    }
    return 0;
  }

  return {
    centerX,
    centerZ,
    getElevationAt,
  };
}
