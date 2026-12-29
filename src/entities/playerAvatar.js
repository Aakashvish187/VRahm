import * as THREE from 'three';
import { loadCharacterClone, getSelectedCharacterId } from './characterCatalog.js';

/**
 * Manages the player's selected character avatar:
 * - Seated inside the Swift driver's seat when inVehicle = true
 * - Walking on foot beside the car (WASD/Arrows + Jump) when inVehicle = false
 * - Static upright display (no fake limb animations on unrigged GLBs)
 */
export function createPlayerAvatar(scene, playerCar) {
  const walkGroup = new THREE.Group();
  walkGroup.visible = false;
  scene.add(walkGroup);

  const seatGroup = new THREE.Group();
  // Right-hand drive Swift driver's seat anchor
  seatGroup.position.set(-0.34, 0.42, -0.06);
  seatGroup.scale.setScalar(0.68);
  playerCar.mesh.add(seatGroup);

  let inVehicle = true;
  let yaw = 0;
  let jumpVy = 0;
  let posY = 0;
  let currentCharId = getSelectedCharacterId();

  async function applyCharacter(charId) {
    currentCharId = charId;
    walkGroup.clear();
    seatGroup.clear();

    // Ensure seatGroup is attached to the current playerCar.mesh
    if (seatGroup.parent !== playerCar.mesh) {
      playerCar.mesh.add(seatGroup);
    }

    try {
      const walkClone = await loadCharacterClone(charId, 1.68);
      const seatClone = await loadCharacterClone(charId, 1.5);
      walkGroup.add(walkClone);
      seatGroup.add(seatClone);
    } catch {
      // Fallback simple static minifigure capsule if GLB fails
      const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xf4c20d });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 1.3, 8), fallbackMat);
      body.position.y = 0.65;
      walkGroup.add(body);
      seatGroup.add(body.clone());
    }
    syncVisibility();
  }

  function syncVisibility() {
    walkGroup.visible = !inVehicle;
    seatGroup.visible = inVehicle;
    if (seatGroup.parent !== playerCar.mesh) {
      playerCar.mesh.add(seatGroup);
    }
  }

  function exitVehicle(solid = null) {
    if (!inVehicle) return;
    inVehicle = false;
    const carPos = playerCar.mesh.position;
    const ang = playerCar.mesh.rotation.y;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    // Test safe non-colliding exit offsets (driver side, passenger side, rear, front)
    const candidates = [
      [carPos.x - cos * 1.6, carPos.z + sin * 1.6],
      [carPos.x + cos * 1.6, carPos.z - sin * 1.6],
      [carPos.x - sin * 2.6, carPos.z - cos * 2.6],
      [carPos.x + sin * 2.6, carPos.z + cos * 2.6],
    ];
    let spawn = candidates[0];
    if (typeof solid === 'function') {
      const safe = candidates.find(([cx, cz]) => !solid(cx, cz));
      if (safe) spawn = safe;
    }
    walkGroup.position.set(spawn[0], carPos.y || 0, spawn[1]);
    yaw = ang;
    posY = 0;
    jumpVy = 0;
    syncVisibility();
  }

  function enterVehicle(forceSnap = false) {
    if (inVehicle) return false;
    const dist = Math.hypot(
      walkGroup.position.x - playerCar.mesh.position.x,
      walkGroup.position.z - playerCar.mesh.position.z
    );
    if (!forceSnap && dist > 9.5) return false;
    inVehicle = true;
    syncVisibility();
    return true;
  }

  function updateOnFoot(dt, input, solid, camera) {
    if (inVehicle) return;

    yaw += input.turn * 2.4 * dt;
    const speed = input.handbrake ? 5.8 : 3.2; // Space or Run
    const dx = Math.sin(yaw) * input.go * speed * dt;
    const dz = Math.cos(yaw) * input.go * speed * dt;

    const nx = walkGroup.position.x + dx;
    const nz = walkGroup.position.z + dz;
    if (!solid(nx, walkGroup.position.z)) walkGroup.position.x = nx;
    if (!solid(walkGroup.position.x, nz)) walkGroup.position.z = nz;

    // Simple vertical jump (Space when not moving fast or handbrake)
    if (input.handbrake && posY === 0) {
      jumpVy = 4.2;
    }
    if (posY > 0 || jumpVy > 0) {
      posY += jumpVy * dt;
      jumpVy -= 12.5 * dt;
      if (posY <= 0) {
        posY = 0;
        jumpVy = 0;
      }
    }

    walkGroup.position.y = posY;
    walkGroup.rotation.y = yaw;

    // Third-person camera following the character
    const camX = walkGroup.position.x - Math.sin(yaw) * 4.5;
    const camZ = walkGroup.position.z - Math.cos(yaw) * 4.5;
    camera.position.lerp(new THREE.Vector3(camX, 2.3 + posY * 0.5, camZ), Math.min(1, 10 * dt));
    camera.lookAt(walkGroup.position.x, 1.2 + posY, walkGroup.position.z);
  }

  applyCharacter(currentCharId);

  return {
    isInVehicle: () => inVehicle,
    getPosition: () => walkGroup.position,
    applyCharacter,
    exitVehicle,
    enterVehicle,
    updateOnFoot,
    syncSeat: syncVisibility,
  };
}
