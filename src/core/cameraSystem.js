import * as THREE from 'three';

export const CAMERA_MODES = [
  { id: 'chase', label: 'Chase' },
  { id: 'close', label: 'Close' },
  { id: 'dashboard', label: 'Cockpit' },
];

/**
 * Consistent third-person rear chase camera (with Close & Cockpit options),
 * smooth damping, centered vehicle tracking, and building collision pull-in.
 */
export function createCameraSystem(camera) {
  let modeIndex = 0;
  let shakeMag = 0;
  const currentPos = new THREE.Vector3();
  const currentLook = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  let initialized = false;

  function addShake(amount) {
    shakeMag = Math.min(0.45, Math.max(shakeMag, amount));
  }

  function cycleMode() {
    modeIndex = (modeIndex + 1) % CAMERA_MODES.length;
    return CAMERA_MODES[modeIndex];
  }

  function setMode(modeId) {
    const idx = CAMERA_MODES.findIndex((m) => m.id === modeId);
    if (idx >= 0) modeIndex = idx;
    return CAMERA_MODES[modeIndex];
  }

  function getMode() {
    return CAMERA_MODES[modeIndex];
  }

  function snapToCar(carMesh, anchors, profile = null) {
    carMesh.updateMatrixWorld(true);
    const mode = CAMERA_MODES[modeIndex].id;
    computeDesired(mode, carMesh, anchors, 0, profile);
    currentPos.copy(desiredPos);
    currentLook.copy(desiredLook);
    camera.position.copy(currentPos);
    camera.lookAt(currentLook);
    shakeMag = 0;
    initialized = true;
  }

  function computeDesired(modeId, carMesh, anchors, speedKmh, profile = null) {
    const pos = carMesh.position;
    const ang = carMesh.rotation.y;
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);

    if (modeId === 'dashboard' && anchors) {
      desiredPos.copy(anchors.dashboardPos).applyMatrix4(carMesh.matrixWorld);
      desiredLook.copy(anchors.dashboardLook).applyMatrix4(carMesh.matrixWorld);
      return;
    }

    const len = profile?.length || 3.9;
    const isTall = (profile?.category === 'SUV');
    const dist = (modeId === 'close' ? 3.2 : 6.1) + len * 0.85;
    const height = (modeId === 'close' ? 2.1 : 3.0) + (isTall ? 0.55 : 0);
    const lookAhead = modeId === 'close' ? 3.8 : 4.8;

    desiredPos.set(pos.x - sinA * dist, pos.y + height, pos.z - cosA * dist);
    desiredLook.set(
      pos.x + sinA * lookAhead,
      pos.y + (isTall ? 1.35 : 1.15),
      pos.z + cosA * lookAhead
    );

    // Subtle speed-based FOV expansion in exterior views
    const targetFov = modeId === 'close' ? 62 : 58 + Math.min(10, speedKmh * 0.1);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * 0.08;
      camera.updateProjectionMatrix();
    }
  }

  function update(dt, carMesh, anchors, speedKmh = 0, solid = null, profile = null) {
    carMesh.updateMatrixWorld();
    const modeId = CAMERA_MODES[modeIndex].id;
    computeDesired(modeId, carMesh, anchors, speedKmh, profile);

    // Camera collision handling: pull camera forward if a building is between car & desiredPos
    if (solid && modeId !== 'dashboard') {
      const origin = carMesh.position;
      for (let t = 0.25; t <= 1.0; t += 0.15) {
        const sx = origin.x + (desiredPos.x - origin.x) * t;
        const sz = origin.z + (desiredPos.z - origin.z) * t;
        if (solid(sx, sz)) {
          const safeT = Math.max(0.22, t - 0.16);
          desiredPos.x = origin.x + (desiredPos.x - origin.x) * safeT;
          desiredPos.z = origin.z + (desiredPos.z - origin.z) * safeT;
          desiredPos.y = origin.y + (desiredPos.y - origin.y) * Math.max(0.55, safeT);
          break;
        }
      }
    }

    if (!initialized) {
      currentPos.copy(desiredPos);
      currentLook.copy(desiredLook);
      initialized = true;
    } else if (modeId === 'dashboard') {
      // Tight tracking inside cabin so dashboard doesn't clip
      const k = Math.min(1, 28 * dt);
      currentPos.lerp(desiredPos, k);
      currentLook.lerp(desiredLook, k);
      if (Math.abs(camera.fov - 65) > 0.1) {
        camera.fov += (65 - camera.fov) * 0.15;
        camera.updateProjectionMatrix();
      }
    } else {
      const posDamp = 1 - Math.exp(-8.5 * dt);
      const lookDamp = 1 - Math.exp(-12.0 * dt);
      currentPos.lerp(desiredPos, posDamp);
      currentLook.lerp(desiredLook, lookDamp);
    }

    camera.position.copy(currentPos);
    if (shakeMag > 0.004) {
      camera.position.x += (Math.random() - 0.5) * shakeMag;
      camera.position.y += (Math.random() - 0.5) * shakeMag * 0.7;
      shakeMag *= Math.exp(-12 * dt);
    } else {
      shakeMag = 0;
    }
    camera.lookAt(currentLook);
  }

  return {
    cycleMode,
    setMode,
    getMode,
    snapToCar,
    addShake,
    update,
  };
}
