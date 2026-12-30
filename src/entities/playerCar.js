import * as THREE from 'three';
import { createPlayerVehicleModel } from './vehicleModels.js';
import { createVehiclePhysics } from '../physics/vehiclePhysics.js';
import { attachVehicleContactShadow, updateBodyShadowHeight } from './contactShadow.js';
import { createVehicleParticles } from '../graphics/particles/VehicleParticles.js';

/**
 * Coordinates the player's 3D vehicle model, physics state,
 * wheel rotation/steering, brake/reverse lights, suspension, and drift tire smoke.
 */
export function createPlayerCar(scene, paths, profileId = 'hatchback', paintColor = 0xc92a35) {
  const flyoverPts = paths
    .filter((p) => p.layer === 1 || /flyover|bridge/i.test(p.name || ''))
    .flatMap((p) => p.q);
  const farFromFlyover = (v) =>
    flyoverPts.every((fp) => (v.x - fp.x) ** 2 + (v.y - fp.y) ** 2 > 45 * 45);
  const groundMain = paths.filter(
    (p) => p.w >= 12 && (p.layer || 0) === 0 && !/flyover|bridge/i.test(p.name || '')
  );
  const openMain = groundMain
    .flatMap((p) => p.q.slice(0, -1).map((v, i) => [v, p.q[i + 1]]))
    .filter(([v]) => farFromFlyover(v));
  const fallbackPool = groundMain.length ? groundMain : paths;
  const candidates = openMain.length
    ? openMain
    : fallbackPool.flatMap((p) => p.q.slice(0, -1).map((v, i) => [v, p.q[i + 1]]));

  const start = candidates.sort((a, b) => a[0].length() - b[0].length())[0];

  const startPos = { x: start[0].x, z: start[0].y };
  const startAngle = Math.atan2(start[1].x - start[0].x, start[1].y - start[0].y);

  let model = createPlayerVehicleModel(profileId, paintColor);
  model.root.position.set(startPos.x, 0, startPos.z);
  model.root.rotation.y = startAngle;
  scene.add(model.root);

  let physics = createVehiclePhysics(profileId, startPos, startAngle, paths);

  function attachPlayerShadow(m, prof) {
    const halfTrack = (prof.width || 1.75) * 0.43;
    const halfWb = (prof.wheelbase || 2.5) * 0.5;
    attachVehicleContactShadow(m.root, {
      width: prof.width || 1.75,
      length: prof.length || 3.9,
      tireRadius: prof.wheelRadius || 0.32,
      wheelOffsets: [
        [-halfTrack, halfWb],
        [halfTrack, halfWb],
        [-halfTrack, -halfWb],
        [halfTrack, -halfWb],
      ],
    });
  }
  attachPlayerShadow(model, physics.profile);

  const particles = createVehicleParticles(scene);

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
    attachPlayerShadow(model, physics.profile);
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
    updateBodyShadowHeight(model.root, s.heave);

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

    const wetness = globalThis?.window?.__vrahmRoadWeather?.getWetness?.() ?? 0;
    particles.update(dt, s, physics.profile, wetness);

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
      model.headlightMat.emissiveIntensity = highOn ? 6.0 : lowOn ? 4.2 : 0.45;
    }
    if (model.headlightBeam) {
      model.headlightBeam.intensity = highOn && allowBeam ? 26.0 : lowOn && allowBeam ? 16.0 : 0;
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
    (model.setBodyColor || model.applyPaintColor)?.(hex);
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
    pool: fallbackPool,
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
    refuel: (amount = 100) => physics.refuel(amount),
    setParticleQuality: (mode) => particles.setQualityMode(mode),
    getDebugState: () => physics.getDebugState(),
    bounceBack: () => physics.bounceBack(),
    reset: () => physics.resetToRoad(),
    teleport: (x, z) => {
      physics.teleportTo(x, z);
      model.root.position.set(physics.state.x, 0, physics.state.z);
      model.root.rotation.y = physics.state.angle;
    },
  };
}
