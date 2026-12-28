import * as THREE from 'three';

/**
 * Sequential 3D Checkpoint Engine:
 * - Shows active checkpoint ring + floating diamond
 * - Enforces sequence (no skipping) and duplicate/cooldown protection
 * - Validates stop/speed checkpoint conditions
 */
export function createCheckpointManager(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x2ee66b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.78,
  });
  const diamondMat = new THREE.MeshStandardMaterial({
    color: 0xc9a24d,
    emissive: 0x6b5218,
    roughness: 0.3,
  });

  const ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 5.4, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.22;

  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), diamondMat);
  diamond.position.y = 4.2;
  group.add(ring, diamond);

  let sequence = [];
  let currentIndex = 0;
  let lastTriggerAt = 0;
  let stopHoldTimer = 0;

  function load(checkpoints = []) {
    sequence = checkpoints;
    currentIndex = 0;
    lastTriggerAt = 0;
    stopHoldTimer = 0;
    syncVisual();
  }

  function clear() {
    sequence = [];
    currentIndex = 0;
    group.visible = false;
  }

  function syncVisual() {
    const cp = sequence[currentIndex];
    if (!cp) {
      group.visible = false;
      return;
    }
    group.position.set(cp.x, 0, cp.z);
    const scale = (cp.radius || 14) / 14;
    ring.scale.setScalar(scale);
    group.visible = true;
  }

  function update(dt, nowMs, playerState, callbacks = {}) {
    const cp = sequence[currentIndex];
    if (!cp) return { allDone: true, current: null, distance: 0 };

    diamond.rotation.y += dt * 2.2;
    diamond.position.y = 4.2 + Math.sin(nowMs * 0.004) * 0.45;

    const dx = cp.x - playerState.position.x;
    const dz = cp.z - playerState.position.z;
    const dist = Math.hypot(dx, dz);
    const radius = cp.radius || 14;

    if (dist <= radius && nowMs - lastTriggerAt > 600) {
      if (cp.type === 'speed' && cp.maxSpeedKmh && playerState.speedKmh > cp.maxSpeedKmh) {
        callbacks.onConditionFail?.(`Slow below ${cp.maxSpeedKmh} km/h!`);
        return { allDone: false, current: cp, distance: Math.round(dist) };
      }

      if (cp.type === 'stop') {
        if (playerState.speedKmh > 3) {
          callbacks.onConditionFail?.('Come to a stop at checkpoint!');
          return { allDone: false, current: cp, distance: Math.round(dist) };
        }
        stopHoldTimer += dt;
        if (stopHoldTimer < 0.6) {
          return { allDone: false, current: cp, distance: Math.round(dist) };
        }
      }

      // Parking & Property checkpoints are completed by their specialized systems
      if (cp.type === 'parking' && !callbacks.isParkingDone?.()) {
        return { allDone: false, current: cp, distance: Math.round(dist) };
      }
      if (cp.type === 'property' && !callbacks.isPropertyDone?.()) {
        return { allDone: false, current: cp, distance: Math.round(dist) };
      }

      lastTriggerAt = nowMs;
      stopHoldTimer = 0;
      currentIndex += 1;
      syncVisual();
      callbacks.onReached?.(cp, currentIndex, sequence.length);
    }

    return {
      allDone: currentIndex >= sequence.length,
      current: sequence[currentIndex] || null,
      distance: Math.round(dist),
      completedCount: currentIndex,
      totalCount: sequence.length,
    };
  }

  return {
    load,
    clear,
    update,
    isAllDone: () => currentIndex >= sequence.length,
    getProgress: () => ({
      completed: currentIndex,
      total: sequence.length,
      current: sequence[currentIndex] || null,
    }),
  };
}
