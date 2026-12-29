import * as THREE from 'three';
import { createPlayerVehicleModel } from './vehicleModels.js';
import { createVehiclePhysics } from '../physics/vehiclePhysics.js';

/**
 * Coordinates the player's 3D vehicle model, physics state,
 * wheel rotation/steering, brake/reverse lights, suspension, and drift tire smoke.
 */
export function createPlayerCar(scene, paths, profileId = 'hatchback', paintColor = 0xc92a35) {
  const main = paths.filter((p) => p.w === 15);
  const pool = main.length ? main : paths;

  const start = pool
    .flatMap((p) => p.q.slice(0, -1).map((v, i) => [v, p.q[i + 1]]))
    .sort((a, b) => a[0].length() - b[0].length())[0];

  const startPos = { x: start[0].x, z: start[0].y };
  const startAngle = Math.atan2(start[1].x - start[0].x, start[1].y - start[0].y);

  let model = createPlayerVehicleModel(profileId, paintColor);
  model.root.position.set(startPos.x, 0, startPos.z);
  model.root.rotation.y = startAngle;
  scene.add(model.root);

  let physics = createVehiclePhysics(profileId, startPos, startAngle, paths);

  // Pooled tire smoke particles for Drift Mode / Handbrake
  const smokeGeo = new THREE.SphereGeometry(0.28, 6, 6);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xd8dce0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const smokePool = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(smokeGeo, smokeMat);
    m.visible = false;
    scene.add(m);
    smokePool.push({ m, life: 0 });
  }
  let smokeIdx = 0;
  let smokeTimer = 0;

  function setVehicle(nextProfileId, nextColor) {
    const curX = physics.state.x;
    const curZ = physics.state.z;
    const curAng = physics.state.angle;
    scene.remove(model.root);
    model = createPlayerVehicleModel(nextProfileId, nextColor);
    model.root.position.set(curX, 0, curZ);
    model.root.rotation.y = curAng;
    scene.add(model.root);
    physics = createVehiclePhysics(nextProfileId, { x: curX, z: curZ }, curAng, paths);
  }

  function update(dt, input, solid, trafficList) {
    const s = physics.step(dt, input, solid, trafficList);

    // Sync root transform (including multi-level bridge elevation y)
    model.root.position.set(s.x, s.y || 0, s.z);
    model.root.rotation.y = s.angle;

    // Suspension pitch/roll/heave on bodyGroup
    model.bodyGroup.rotation.x = s.pitch;
    model.bodyGroup.rotation.z = s.roll;
    model.bodyGroup.position.y = s.heave;

    // Front wheel steering & 4-wheel rotation
    for (const pivot of model.frontSteerPivots) {
      pivot.rotation.y = s.steerAngle;
    }
    for (const wheel of model.wheels) {
      wheel.rotation.x = s.wheelSpin;
    }

    // Interior steering wheel rotation (amplified for realism)
    if (model.steeringWheel) {
      model.steeringWheel.rotation.z = -s.steerAngle * 3.2;
    }

    // Dynamic brake & reverse light emissive intensity
    model.brakeLightMat.emissiveIntensity = s.braking ? 2.2 : 0.35;
    model.reverseLightMat.emissiveIntensity = s.reversing ? 1.8 : 0.0;

    // Update drift tire smoke puffs
    smokeTimer += dt;
    if (s.drifting && smokeTimer > 0.06) {
      smokeTimer = 0;
      const sinA = Math.sin(s.angle);
      const cosA = Math.cos(s.angle);
      for (const side of [-0.72, 0.72]) {
        const puff = smokePool[smokeIdx % smokePool.length];
        smokeIdx++;
        puff.m.position.set(
          s.x + side * cosA - sinA * 1.25,
          (s.y || 0) + 0.22,
          s.z - side * sinA - cosA * 1.25
        );
        puff.m.scale.setScalar(0.8);
        puff.m.visible = true;
        puff.life = 0.55;
      }
    }
    for (const puff of smokePool) {
      if (puff.life > 0) {
        puff.life -= dt;
        puff.m.position.y += dt * 0.9;
        puff.m.scale.addScalar(dt * 1.8);
        if (puff.life <= 0) puff.m.visible = false;
      }
    }

    return {
      ...s,
      position: model.root.position,
      anchors: model.cameraAnchors,
    };
  }

  let headlightMode = 'auto'; // 'off' | 'low' | 'high' | 'auto'

  function setHeadlightMode(mode) {
    headlightMode = mode;
  }

  function setNightLights(isNight, allowBeam = true) {
    const lowOn = headlightMode === 'low' || headlightMode === 'high' || (headlightMode === 'auto' && isNight);
    const highOn = headlightMode === 'high';
    if (model.headlightMat) {
      model.headlightMat.emissiveIntensity = highOn ? 3.2 : lowOn ? 2.4 : 0.45;
    }
    if (model.headlightBeam) {
      model.headlightBeam.intensity = highOn && allowBeam ? 7.5 : lowOn && allowBeam ? 4.5 : 0;
    }
  }

  function setIndicators(mode, nowMs) {
    const blinkOn = Math.floor(nowMs / 400) % 2 === 0;
    const leftOn = (mode === 'left' || mode === 'hazard') && blinkOn;
    const rightOn = (mode === 'right' || mode === 'hazard') && blinkOn;
    if (model.leftIndicatorMat) model.leftIndicatorMat.emissiveIntensity = leftOn ? 2.5 : 0;
    if (model.rightIndicatorMat) model.rightIndicatorMat.emissiveIntensity = rightOn ? 2.5 : 0;
  }

  function setBodyColor(hex) {
    model.applyPaintColor?.(hex);
  }

  return {
    get mesh() {
      return model.root;
    },
    get anchors() {
      return model.cameraAnchors;
    },
    get profile() {
      return physics.profile;
    },
    pool,
    update,
    setVehicle,
    setBodyColor,
    setNightLights,
    setHeadlightMode,
    getHeadlightMode: () => headlightMode,
    setIndicators,
    setTransmissionMode: (m) => physics.setTransmissionMode(m),
    setAutoGear: (g) => physics.setAutoGear(g),
    getAutoGear: () => physics.getAutoGear(),
    setReverseGear: () => physics.setReverseGear(),
    setDriftMode: (d) => physics.setDriftMode(d),
    shiftUp: () => physics.shiftUp(),
    shiftDown: () => physics.shiftDown(),
    setElevation: (y) => physics.setElevation(y),
    bounceBack: () => physics.bounceBack(),
    reset: () => physics.resetToRoad(),
    teleport: (x, z) => {
      physics.teleportTo(x, z);
      model.root.position.set(physics.state.x, 0, physics.state.z);
      model.root.rotation.y = physics.state.angle;
    },
  };
}
