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
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xd946ef,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });

  // Parking bay outline (3.2m x 5.6m)
  const w = 3.2;
  const l = 5.6;
  const t = 0.18;
  const borders = [
    [w, t, 0, l / 2],
    [w, t, 0, -l / 2],
    [t, l, -w / 2, 0],
    [t, l, w / 2, 0],
  ];
  for (const [bw, bl, bx, bz] of borders) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(bw, bl), bayMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(bx, 0.15, bz);
    group.add(line);
  }

  // Ground directional parking chevrons inside bay
  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, 0.55);
  chevShape.lineTo(0.55, -0.2);
  chevShape.lineTo(0.25, -0.2);
  chevShape.lineTo(0, 0.16);
  chevShape.lineTo(-0.25, -0.2);
  chevShape.lineTo(-0.55, -0.2);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  chevGeo.rotateX(-Math.PI / 2);
  const floorArrows = [];
  for (const zOff of [-1.4, 0, 1.4]) {
    const arr = new THREE.Mesh(chevGeo, arrowMat);
    arr.position.set(0, 0.16, zOff);
    group.add(arr);
    floorArrows.push(arr);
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

    const distMeters = Math.round(Math.hypot(dx, dz));
    const inside = Math.abs(localX) < 0.9 && Math.abs(localZ) < 1.1;
    const aligned = alignedDiff < 0.24; // ~14 deg
    const slow = playerState.speedKmh <= 2;
    const reverseSuggested = Math.abs(angleDiff - Math.PI) < 0.65 && localZ > 0.7;

    // Dynamic bay color feedback (gold -> purple approach -> emerald aligned)
    if (inside && aligned && slow) {
      bayMat.color.setHex(0x22c55e);
      arrowMat.color.setHex(0x22c55e);
    } else if (distMeters <= 20) {
      bayMat.color.setHex(0xd946ef);
      arrowMat.color.setHex(0xe879f9);
    } else {
      bayMat.color.setHex(0xc9a24d);
      arrowMat.color.setHex(0xd946ef);
    }

    // Pulse floor directional arrows
    const nowSec = performance.now() * 0.004;
    for (let i = 0; i < floorArrows.length; i++) {
      const pulse = 0.55 + 0.45 * Math.sin(nowSec - i * 1.1);
      floorArrows[i].scale.setScalar(0.9 + pulse * 0.22);
    }

    let hint = '';
    if (distMeters > 25) {
      hint = `Drive to Parking Zone (${distMeters}m)`;
    } else if (!slow) {
      hint = `Slow down to park (${distMeters}m)`;
    } else if (localZ < -0.7) {
      hint = 'Move forward slightly';
    } else if (localZ > 0.7) {
      hint = reverseSuggested ? 'Reverse gently into bay' : 'Reverse slightly';
    } else if (localX < -0.5) {
      hint = 'Steer right to align';
    } else if (localX > 0.5) {
      hint = 'Steer left to align';
    } else if (!aligned) {
      hint = `Straighten vehicle (${Math.round((alignedDiff * 180) / Math.PI)}°)`;
    } else {
      hint = 'Hold steady to confirm parking...';
    }

    if (inside && aligned && slow) {
      holdTimer += dt;
      if (holdTimer >= 1.0) {
        completed = true;
        const posScore = Math.max(0, 1 - Math.hypot(localX, localZ) / 1.4);
        const angScore = Math.max(0, 1 - alignedDiff / 0.3);
        accuracy = Math.round((posScore * 0.6 + angScore * 0.4) * 100);
        hint = `Parking Confirmed! (${accuracy}% accuracy)`;
      }
    } else {
      holdTimer = Math.max(0, holdTimer - dt * 0.5);
    }

    return {
      active,
      completed,
      accuracy,
      hint,
      distanceMeters: distMeters,
      lateralOffset: Number(localX.toFixed(2)),
      longitudinalOffset: Number(localZ.toFixed(2)),
      angleDeg: Math.round((alignedDiff * 180) / Math.PI),
      reverseSuggested,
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
