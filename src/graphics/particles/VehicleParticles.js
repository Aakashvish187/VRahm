import * as THREE from 'three';

const MAX_POOL = 320;
const GRAVITY = 9.8;

/**
 * GPU-friendly pooled InstancedMesh particle system for player vehicles:
 * - Wheel water spray (sharp droplets + soft mist) on wet asphalt
 * - Light road dust / gravel puffs on dirt & rough surfaces
 * - Drift / handbrake tire smoke
 * - Subtle exhaust vapor
 * Zero per-frame mesh allocations and zero duplicate audio.
 */
export function createVehicleParticles(scene) {
  const geo = new THREE.IcosahedronGeometry(0.18, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_POOL);
  mesh.name = 'vehicle-instanced-particles';
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);

  // Pre-allocated SOA particle pool
  const px = new Float32Array(MAX_POOL);
  const py = new Float32Array(MAX_POOL);
  const pz = new Float32Array(MAX_POOL);
  const vx = new Float32Array(MAX_POOL);
  const vy = new Float32Array(MAX_POOL);
  const vz = new Float32Array(MAX_POOL);
  const life = new Float32Array(MAX_POOL);
  const maxLife = new Float32Array(MAX_POOL);
  const baseScale = new Float32Array(MAX_POOL);
  const growRate = new Float32Array(MAX_POOL);
  const gravMult = new Float32Array(MAX_POOL);
  const colR = new Float32Array(MAX_POOL);
  const colG = new Float32Array(MAX_POOL);
  const colB = new Float32Array(MAX_POOL);

  // Initialize instanceColor buffer
  const tmpColor = new THREE.Color(0xffffff);
  for (let i = 0; i < MAX_POOL; i++) {
    mesh.setColorAt(i, tmpColor);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  let cursor = 0;
  let emitAccum = 0;
  let exhaustAccum = 0;
  let qualityBudget = 240;

  const dummy = new THREE.Object3D();

  function setQualityMode(mode) {
    if (mode === 'ultra') qualityBudget = 320;
    else if (mode === 'high') qualityBudget = 260;
    else if (mode === 'low') qualityBudget = 80;
    else qualityBudget = 180;
  }

  function spawn(x, y, z, svx, svy, svz, ttl, scale, grow, grav, r, g, b) {
    const i = cursor % qualityBudget;
    cursor = (cursor + 1) % qualityBudget;
    px[i] = x;
    py[i] = y;
    pz[i] = z;
    vx[i] = svx;
    vy[i] = svy;
    vz[i] = svz;
    life[i] = ttl;
    maxLife[i] = ttl;
    baseScale[i] = scale;
    growRate[i] = grow;
    gravMult[i] = grav;
    colR[i] = r;
    colG[i] = g;
    colB[i] = b;
  }

  function getWheelOffsets(profile) {
    const id = profile?.id || 'hatchback';
    const halfWb = (profile?.wheelbase || 2.5) * 0.5;
    const halfTrack = (profile?.trackWidth || (profile?.width || 1.75) * 0.85) * 0.5;
    if (id === 'motorcycle') {
      return [
        [0, halfWb],
        [0, -halfWb],
      ];
    }
    if (id === 'auto') {
      return [
        [0, halfWb],
        [-halfTrack, -halfWb],
        [halfTrack, -halfWb],
      ];
    }
    return [
      [-halfTrack, halfWb],
      [halfTrack, halfWb],
      [-halfTrack, -halfWb],
      [halfTrack, -halfWb],
    ];
  }

  function update(dt, state, profile, wetness = 0) {
    const sinA = Math.sin(state.angle);
    const cosA = Math.cos(state.angle);
    const speed = state.forwardSpeed || 0;
    const speedAbs = Math.abs(speed);
    const travelSign = speed >= 0 ? 1 : -1;
    const groundY = state.y || 0;
    const wheels = getWheelOffsets(profile);

    // 1. Wheel water spray, road dust/gravel, and drift smoke (stops when stationary)
    emitAccum += dt;
    if (speedAbs > 1.2 && emitAccum > 0.03) {
      emitAccum = 0;
      const speedNorm = Math.min(1, speedAbs / 28);
      const isWet = state.surfaceType === 'wet_asphalt' || wetness > 0.15;
      const isDusty = state.surfaceType === 'dirt' || state.surfaceType === 'rough';

      for (let wi = 0; wi < wheels.length; wi++) {
        const [lx, lz] = wheels[wi];
        const wx = state.x + lx * cosA + lz * sinA;
        const wz = state.z - lx * sinA + lz * cosA;
        const wy = groundY + 0.12;

        // Backward relative to wheel travel direction
        const backX = -sinA * travelSign;
        const backZ = -cosA * travelSign;

        if (isWet && (Math.random() < 0.35 + speedNorm * 0.65)) {
          const sprayV = 2.2 + speedAbs * 0.32;
          // Sharp water droplet
          spawn(
            wx + (Math.random() - 0.5) * 0.12,
            wy,
            wz + (Math.random() - 0.5) * 0.12,
            backX * sprayV + (Math.random() - 0.5) * 0.9,
            1.4 + speedNorm * 1.8 + Math.random() * 0.8,
            backZ * sprayV + (Math.random() - 0.5) * 0.9,
            0.42,
            0.32,
            0.3,
            0.95,
            0.78,
            0.88,
            0.96
          );
          // Larger soft mist behind rear wheels at moderate/high speed
          if (lz < 0 && speedNorm > 0.25) {
            spawn(
              wx,
              wy + 0.08,
              wz,
              backX * (sprayV * 0.65) + (Math.random() - 0.5) * 0.6,
              0.7 + speedNorm * 1.1,
              backZ * (sprayV * 0.65) + (Math.random() - 0.5) * 0.6,
              0.58,
              0.95,
              2.2,
              0.15,
              0.84,
              0.9,
              0.95
            );
          }
        } else if (isDusty && speedAbs > 1.8) {
          spawn(
            wx,
            wy,
            wz,
            backX * (1.2 + speedAbs * 0.18) + (Math.random() - 0.5) * 0.8,
            0.55 + speedNorm * 0.9,
            backZ * (1.2 + speedAbs * 0.18) + (Math.random() - 0.5) * 0.8,
            0.65,
            0.85,
            2.1,
            0.08,
            0.72,
            0.62,
            0.48
          );
        } else if (state.drifting && lz < 0) {
          spawn(
            wx,
            wy + 0.08,
            wz,
            backX * 1.1 + (Math.random() - 0.5) * 0.7,
            0.85,
            backZ * 1.1 + (Math.random() - 0.5) * 0.7,
            0.6,
            1.1,
            2.5,
            -0.05,
            0.85,
            0.87,
            0.9
          );
        }
      }
    }

    // 2. Subtle exhaust vapor at rear tailpipe
    exhaustAccum += dt;
    if (exhaustAccum > 0.12 && state.gear !== 'P') {
      exhaustAccum = 0;
      const exX = -(profile?.trackWidth || 1.5) * 0.28;
      const exZ = -(profile?.length || 3.9) * 0.49;
      const wx = state.x + exX * cosA + exZ * sinA;
      const wz = state.z - exX * sinA + exZ * cosA;
      spawn(
        wx,
        groundY + 0.26,
        wz,
        -sinA * 1.4 + (Math.random() - 0.5) * 0.3,
        0.35,
        -cosA * 1.4 + (Math.random() - 0.5) * 0.3,
        0.48,
        0.42,
        1.5,
        -0.04,
        0.8,
        0.83,
        0.87
      );
    }

    // 3. Step active particles & pack into InstancedMesh
    let activeCount = 0;
    for (let i = 0; i < qualityBudget; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) continue;

      vy[i] -= GRAVITY * gravMult[i] * dt;
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;
      if (py[i] < groundY + 0.03) {
        py[i] = groundY + 0.03;
        vy[i] *= -0.15;
        vx[i] *= 0.6;
        vz[i] *= 0.6;
      }

      const age = 1 - life[i] / Math.max(0.01, maxLife[i]);
      const sc = baseScale[i] * (1 + age * growRate[i]) * (1 - age * 0.35);
      dummy.position.set(px[i], py[i], pz[i]);
      dummy.scale.setScalar(Math.max(0.02, sc));
      dummy.updateMatrix();
      mesh.setMatrixAt(activeCount, dummy.matrix);

      const fade = 1 - age * 0.75;
      tmpColor.setRGB(colR[i] * fade, colG[i] * fade, colB[i] * fade);
      mesh.setColorAt(activeCount, tmpColor);
      activeCount++;
    }

    mesh.count = activeCount;
    mesh.visible = activeCount > 0;
    if (activeCount > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return activeCount;
  }

  function dispose() {
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
  }

  return {
    mesh,
    setQualityMode,
    getActiveCount: () => mesh.count,
    update,
    dispose,
  };
}
