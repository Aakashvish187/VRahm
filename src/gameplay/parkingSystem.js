import * as THREE from 'three';

/**
 * 3D Parking Bay & Alignment Evaluator:
 * - Ground markings + corner bollards + target arrow
 * - Computes position error, angle error, speed, and hold duration
 * - Provides live Dr. Driving-style parking guidance
 */
export function createParkingSystem(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const bayMat = new THREE.MeshBasicMaterial({ color: 0xc9a24d, side: THREE.DoubleSide });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xe6a11a, roughness: 0.5 });

  // Parking bay outline (3.2m x 5.6m)
  const w = 3.2;
  const l = 5.6;
  const t = 0.16;
  const borders = [
    [w, t, 0, l / 2],
    [w, t, 0, -l / 2],
    [t, l, -w / 2, 0],
    [t, l, w / 2, 0],
  ];
  for (const [bw, bl, bx, bz] of borders) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(bw, bl), bayMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(bx, 0.14, bz);
    group.add(line);
  }

  // Corner bollards
  const bGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.85, 8);
  for (const sx of [-w / 2 - 0.15, w / 2 + 0.15]) {
    for (const sz of [-l / 2 - 0.15, l / 2 + 0.15]) {
      const b = new THREE.Mesh(bGeo, bollardMat);
      b.position.set(sx, 0.42, sz);
      group.add(b);
    }
  }

  let active = false;
  let targetX = 0;
  let targetZ = 0;
  let targetAngle = 0;
  let holdTimer = 0;
  let completed = false;
  let accuracy = 0;

  function activate(x, z, angle = 0) {
    active = true;
    completed = false;
    holdTimer = 0;
    accuracy = 0;
    targetX = x;
    targetZ = z;
    targetAngle = angle;
    group.position.set(x, 0, z);
    group.rotation.y = angle;
    group.visible = true;
  }

  function deactivate() {
    active = false;
    completed = false;
    group.visible = false;
  }

  function update(dt, playerState) {
    if (!active || completed) {
      return { active, completed, accuracy, hint: '' };
    }

    const dx = playerState.position.x - targetX;
    const dz = playerState.position.z - targetZ;
    const cos = Math.cos(-targetAngle);
    const sin = Math.sin(-targetAngle);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    let angleDiff = Math.abs((playerState.angle - targetAngle) % (Math.PI * 2));
    if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;
    // Allow forward or reverse alignment
    const alignedDiff = Math.min(angleDiff, Math.abs(Math.PI - angleDiff));

    const inside = Math.abs(localX) < 0.9 && Math.abs(localZ) < 1.1;
    const aligned = alignedDiff < 0.24; // ~14 deg
    const slow = playerState.speedKmh <= 2;

    let hint = '';
    if (Math.hypot(dx, dz) > 25) {
      hint = `Drive to Parking Zone (${Math.round(Math.hypot(dx, dz))}m)`;
    } else if (!slow) {
      hint = 'Reduce speed to park';
    } else if (localZ < -0.7) {
      hint = 'Move forward slightly';
    } else if (localZ > 0.7) {
      hint = 'Reverse slightly';
    } else if (localX < -0.5) {
      hint = 'Adjust right';
    } else if (localX > 0.5) {
      hint = 'Adjust left';
    } else if (!aligned) {
      hint = 'Straighten vehicle';
    } else {
      hint = 'Hold steady...';
    }

    if (inside && aligned && slow) {
      holdTimer += dt;
      if (holdTimer >= 1.0) {
        completed = true;
        const posScore = Math.max(0, 1 - Math.hypot(localX, localZ) / 1.4);
        const angScore = Math.max(0, 1 - alignedDiff / 0.3);
        accuracy = Math.round((posScore * 0.6 + angScore * 0.4) * 100);
        hint = `Perfect Parking! (${accuracy}%)`;
      }
    } else {
      holdTimer = Math.max(0, holdTimer - dt * 0.5);
    }

    return {
      active,
      completed,
      accuracy,
      hint,
      progress: Math.min(1, holdTimer / 1.0),
    };
  }

  return {
    activate,
    deactivate,
    update,
    isCompleted: () => completed,
  };
}
