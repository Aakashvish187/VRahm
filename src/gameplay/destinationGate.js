import * as THREE from 'three';

export const GATE_STATES = {
  CLOSED: 'CLOSED',
  APPROACHING: 'APPROACHING',
  ARRIVAL_VALIDATION: 'ARRIVAL_VALIDATION',
  AUTHORIZED: 'AUTHORIZED',
  CROSSING: 'CROSSING',
};

/**
 * Detailed 3D Destination Barrier Gate with 6-state machine:
 * CLOSED -> APPROACHING -> ARRIVAL_VALIDATION -> AUTHORIZED -> CROSSING -> RESET
 */
export function createDestinationGate(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2c3137, roughness: 0.6 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf5f1e8, roughness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1f4d3a, roughness: 0.7 });
  const armMat = new THREE.MeshStandardMaterial({ color: 0xd9383a, roughness: 0.45 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf5f1e8, roughness: 0.45 });
  const signMat = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.5 });

  const redLightMat = new THREE.MeshBasicMaterial({ color: 0xff2e2e });
  const greenLightMat = new THREE.MeshBasicMaterial({ color: 0x263228 });

  // Two gate pillars (spanning 9m road width)
  for (const sx of [-4.6, 4.6]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 4.2, 0.65), pillarMat);
    pillar.position.set(sx, 2.1, 0);
    pillar.castShadow = true;
    group.add(pillar);
  }

  // Overhead Destination Arch Sign
  const arch = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.9, 0.5), signMat);
  arch.position.set(0, 4.35, 0);
  arch.castShadow = true;
  group.add(arch);

  // Red & Green signal bulbs on arch
  const redBulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), redLightMat);
  redBulb.position.set(-1.2, 4.35, 0.3);
  const greenBulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), greenLightMat);
  greenBulb.position.set(1.2, 4.35, 0.3);
  group.add(redBulb, greenBulb);

  // Security Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 2.4), cabinMat);
  cabin.position.set(-6.4, 1.2, -0.8);
  cabin.castShadow = true;
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.25, 2.7), roofMat);
  cabinRoof.position.set(-6.4, 2.5, -0.8);
  group.add(cabin, cabinRoof);

  // Pivoting Barrier Arm
  const armPivot = new THREE.Group();
  armPivot.position.set(-4.2, 1.15, 0);
  const armBar = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.16, 0.14), armMat);
  armBar.position.set(4.2, 0, 0);
  armPivot.add(armBar);
  for (let i = 0; i < 4; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.17, 0.15), stripeMat);
    stripe.position.set(1.2 + i * 2.0, 0, 0);
    armPivot.add(stripe);
  }
  group.add(armPivot);

  // Road Stop Line & Finish Line
  const stopLine = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 0.45),
    new THREE.MeshBasicMaterial({ color: 0xf5f1e8 })
  );
  stopLine.rotation.x = -Math.PI / 2;
  stopLine.position.set(0, 0.12, -3.5);
  group.add(stopLine);

  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 0.8),
    new THREE.MeshBasicMaterial({ color: 0xc9a24d })
  );
  finishLine.rotation.x = -Math.PI / 2;
  finishLine.position.set(0, 0.12, 2.5);
  group.add(finishLine);

  let state = GATE_STATES.CLOSED;
  let armAngle = 0;
  let gatePos = new THREE.Vector3();
  let gateRotY = 0;

  function place(x, z, rotY = 0) {
    gatePos.set(x, 0, z);
    gateRotY = rotY;
    group.position.copy(gatePos);
    group.rotation.y = rotY;
    group.visible = true;
    reset();
  }

  function hide() {
    group.visible = false;
    reset();
  }

  function reset() {
    state = GATE_STATES.CLOSED;
    armAngle = 0;
    armPivot.rotation.z = 0;
    redLightMat.color.setHex(0xff2e2e);
    greenLightMat.color.setHex(0x263228);
  }

  function update(dt, playerPos, canAuthorize, callbacks = {}) {
    if (!group.visible) return { state, blocked: false };

    // Transform player position into gate local space
    const dx = playerPos.x - gatePos.x;
    const dz = playerPos.z - gatePos.z;
    const cos = Math.cos(-gateRotY);
    const sin = Math.sin(-gateRotY);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    const dist = Math.hypot(dx, dz);

    if (state === GATE_STATES.CLOSED && dist < 42) {
      state = GATE_STATES.APPROACHING;
      callbacks.onApproaching?.();
    }

    if (
      (state === GATE_STATES.APPROACHING || state === GATE_STATES.ARRIVAL_VALIDATION) &&
      dist < 22
    ) {
      state = GATE_STATES.ARRIVAL_VALIDATION;
      if (canAuthorize()) {
        state = GATE_STATES.AUTHORIZED;
        redLightMat.color.setHex(0x3a1c1c);
        greenLightMat.color.setHex(0x2ee66b);
        callbacks.onAuthorized?.();
      } else {
        callbacks.onLocked?.();
      }
    }

    if (state === GATE_STATES.AUTHORIZED) {
      armAngle = Math.min(Math.PI * 0.46, armAngle + 2.2 * dt);
      armPivot.rotation.z = armAngle;
      // Detect vehicle crossing finish line (localZ > 1.8 within gate width)
      if (Math.abs(localX) < 5.5 && localZ > 1.8 && localZ < 8.0) {
        state = GATE_STATES.CROSSING;
        callbacks.onCrossed?.();
      }
    }

    // Physical barrier blocking when gate is not yet authorized
    const blocked =
      state !== GATE_STATES.AUTHORIZED &&
      state !== GATE_STATES.CROSSING &&
      Math.abs(localX) < 4.5 &&
      Math.abs(localZ) < 1.3;

    return { state, blocked };
  }

  return {
    place,
    hide,
    reset,
    update,
    getState: () => state,
  };
}
