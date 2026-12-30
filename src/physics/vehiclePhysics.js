import { VEHICLE_PROFILES } from '../entities/vehicleProfiles.js';

/**
 * Arcade-simulation hybrid 2.5D vehicle physics:
 * - Local forward + lateral velocity decomposition (real inertia & tire grip)
 * - Speed-dependent steering & handbrake drift
 * - 5-speed automatic gear progression + reverse + simulated RPM & fuel
 * - Weight transfer (pitch/roll) & suspension heave
 * - Multi-point OBB collision against buildings & traffic
 * - Road boundary detection & nearest-road reset
 */
export function createVehiclePhysics(profileId, startPos, startAngle, paths) {
  const profile = VEHICLE_PROFILES[profileId] || VEHICLE_PROFILES.hatchback;

  // Build spatial hash of road segments for fast road-boundary & reset queries
  const roadGrid = new Map();
  const CELL = 80;
  for (const p of paths) {
    for (let i = 0; i < p.q.length - 1; i++) {
      const a = p.q[i];
      const b = p.q[i + 1];
      const seg = { ax: a.x, az: a.y, bx: b.x, bz: b.y, halfW: p.w * 0.5 + 2.2, roadW: p.w };
      const minI = Math.floor(Math.min(a.x, b.x) / CELL);
      const maxI = Math.floor(Math.max(a.x, b.x) / CELL);
      const minJ = Math.floor(Math.min(a.y, b.y) / CELL);
      const maxJ = Math.floor(Math.max(a.y, b.y) / CELL);
      for (let ix = minI; ix <= maxI; ix++) {
        for (let iz = minJ; iz <= maxJ; iz++) {
          const key = `${ix},${iz}`;
          if (!roadGrid.has(key)) roadGrid.set(key, []);
          roadGrid.get(key).push(seg);
        }
      }
    }
  }

  function nearestRoadInfo(x, z) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let bestDistSq = Infinity;
    let bestSeg = null;
    let bestProjX = x;
    let bestProjZ = z;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const segs = roadGrid.get(`${cx + dx},${cz + dz}`);
        if (!segs) continue;
        for (const s of segs) {
          const abx = s.bx - s.ax;
          const abz = s.bz - s.az;
          const lenSq = abx * abx + abz * abz || 1;
          const t = Math.max(0, Math.min(1, ((x - s.ax) * abx + (z - s.az) * abz) / lenSq));
          const px = s.ax + abx * t;
          const pz = s.az + abz * t;
          const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestSeg = s;
            bestProjX = px;
            bestProjZ = pz;
          }
        }
      }
    }

    const onRoad = bestSeg ? bestDistSq <= bestSeg.halfW * bestSeg.halfW : false;
    return { onRoad, bestSeg, bestProjX, bestProjZ };
  }

  let transmissionMode = 'MANUAL'; // 'MANUAL' (6-speed + R) | 'AUTO'
  let autoGearLock = 'D';
  let manualGearIndex = 1; // 1..6 forward, -1=R
  let driftMode = false;
  let currentElevationY = 0;
  let prevElevationY = 0;
  let heaveVel = 0;
  let smoothThrottle = 0;
  let collisionCooldown = 0;
  const FIXED_DT = 1 / 60;
  let physicsAccum = 0;

  const state = {
    x: startPos.x,
    y: 0,
    z: startPos.z,
    angle: startAngle,
    vx: 0,
    vz: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    heave: 0,
    surfaceType: 'asphalt',
    gear: '1',
    gearIndex: 1,
    transmissionMode: 'MANUAL',
    driftMode: false,
    drifting: false,
    rpm: profile.idleRpm || 850,
    redlineWarning: false,
    fuel: 100,
    engineTempC: 84,
    braking: false,
    reversing: false,
    offRoad: false,
    collided: false,
    forwardSpeed: 0,
  };

  function setTransmissionMode(mode) {
    transmissionMode = mode === 'MANUAL' ? 'MANUAL' : 'AUTO';
    state.transmissionMode = transmissionMode;
    if (transmissionMode === 'MANUAL' && manualGearIndex === 0) {
      manualGearIndex = 1;
    }
  }

  function setDriftMode(enabled) {
    driftMode = Boolean(enabled);
    state.driftMode = driftMode;
  }

  function setAutoGear(prnd) {
    const next = String(prnd || 'D').toUpperCase();
    if (!['P', 'R', 'N', 'D'].includes(next)) return false;
    // Prevent unsafe transition into Reverse or Park only at higher forward speed (> 12 km/h)
    if ((next === 'R' || next === 'P') && state.forwardSpeed > 3.3) return false;
    if ((next === 'R' || next === 'P') && state.forwardSpeed > 0) {
      state.vx *= 0.1;
      state.vz *= 0.1;
      state.forwardSpeed = 0;
    }
    if (next === 'D' && state.forwardSpeed < 0 && Math.abs(state.forwardSpeed) < 3.3) {
      state.vx *= 0.1;
      state.vz *= 0.1;
      state.forwardSpeed = 0;
    }
    autoGearLock = next;
    return true;
  }

  function shiftUp() {
    if (transmissionMode !== 'MANUAL') return false;
    if (manualGearIndex === -1) {
      if (state.forwardSpeed < -1.2) return false; // Slow down before leaving R
      manualGearIndex = 1;
      return true;
    }
    if (manualGearIndex >= profile.gearRatios.length) return false;
    manualGearIndex += 1;
    return true;
  }

  function shiftDown() {
    if (transmissionMode !== 'MANUAL') return false;
    if (manualGearIndex <= 1) return false; // Reverse only via R
    const nextIdx = manualGearIndex - 1;
    const speedAbs = Math.abs(state.forwardSpeed);
    const wheelRpm = (speedAbs / (2 * Math.PI * profile.wheelRadius)) * 60;
    const estRpm = wheelRpm * profile.gearRatios[nextIdx - 1] * profile.finalDrive;
    if (estRpm > (profile.maxRpm || 6800) * 1.45) return false; // Protect against extreme over-rev
    manualGearIndex = nextIdx;
    return true;
  }

  function setReverseGear() {
    if (state.forwardSpeed > 3.2) return false; // Block R while moving forward > 11.5 km/h
    if (state.forwardSpeed > 0) {
      state.vx *= 0.15;
      state.vz *= 0.15;
      state.forwardSpeed = 0;
    }
    if (transmissionMode !== 'MANUAL') {
      autoGearLock = autoGearLock === 'R' ? 'D' : 'R';
      return true;
    }
    manualGearIndex = manualGearIndex === -1 ? 1 : -1;
    return true;
  }

  function resetToRoad() {
    const info = nearestRoadInfo(state.x, state.z);
    if (info.bestSeg) {
      state.x = info.bestProjX;
      state.z = info.bestProjZ;
      state.angle = Math.atan2(
        info.bestSeg.bx - info.bestSeg.ax,
        info.bestSeg.bz - info.bestSeg.az
      );
    } else {
      state.x = startPos.x;
      state.z = startPos.z;
      state.angle = startAngle;
    }
    state.vx = 0;
    state.vz = 0;
    state.steerAngle = 0;
    state.pitch = 0;
    state.roll = 0;
    state.forwardSpeed = 0;
  }

  function checkCarCollision(nx, nz, nAngle, solid, trafficList) {
    const sinA = Math.sin(nAngle);
    const cosA = Math.cos(nAngle);
    const hw = profile.width * 0.48;
    const hl = profile.length * 0.48;

    // 8-point OBB perimeter against building footprints (with corner localX/localZ & normal)
    const sampleOffsets = [
      [0, hl],
      [-hw, hl * 0.88],
      [hw, hl * 0.88],
      [-hw, 0],
      [hw, 0],
      [-hw, -hl * 0.88],
      [hw, -hl * 0.88],
      [0, -hl],
    ];
    for (const [lx, lz] of sampleOffsets) {
      const wx = nx + lx * cosA + lz * sinA;
      const wz = nz - lx * sinA + lz * cosA;
      if (solid(wx, wz)) {
        const dx = nx - wx;
        const dz = nz - wz;
        const len = Math.hypot(dx, dz) || 1;
        return {
          type: 'building',
          nx: dx / len,
          nz: dz / len,
          localX: lx,
          localZ: lz,
          hitObj: null,
        };
      }
    }

    // Traffic bounding box/radius check with corner-aware normal
    for (const o of trafficList) {
      if (!o.m.visible) continue;
      const q = o.m.position;
      const dx = nx - q.x;
      const dz = nz - q.z;
      const minSep = (profile.width + (o.spec?.width || 1.8)) * 0.5 + 0.65;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSep * minSep) {
        const dist = Math.sqrt(dSq) || 0.01;
        const worldNx = dx / dist;
        const worldNz = dz / dist;
        // Contact point relative to player car local frame (+Z forward, +X left)
        const relX = q.x - nx;
        const relZ = q.z - nz;
        const localX = relX * cosA - relZ * sinA;
        const localZ = relX * sinA + relZ * cosA;
        return {
          type: 'traffic',
          nx: worldNx,
          nz: worldNz,
          localX,
          localZ,
          penetration: Math.max(0.05, minSep - dist),
          hitObj: o,
        };
      }
    }
    return null;
  }

  function step(rawDt, input, solid, trafficList) {
    const clampedDt = Math.max(0, Math.min(0.05, rawDt || FIXED_DT));
    physicsAccum += clampedDt;
    let steps = 0;
    let lastOut = null;
    while (physicsAccum >= FIXED_DT && steps < 4) {
      lastOut = stepFixed(FIXED_DT, input, solid, trafficList);
      physicsAccum -= FIXED_DT;
      steps++;
    }
    if (!lastOut) {
      lastOut = stepFixed(clampedDt, input, solid, trafficList);
      physicsAccum = 0;
    }
    return lastOut;
  }

  function stepFixed(dt, input, solid, trafficList) {
    const rawThrottle = Math.max(0, input.go);
    smoothThrottle += (rawThrottle - smoothThrottle) * Math.min(1, 11.5 * dt);
    const throttle = rawThrottle > 0 ? smoothThrottle : 0;
    const brakeInput = Math.max(0, -input.go);
    const steerInput = input.turn; // +1 left, -1 right
    const handbrake = Boolean(input.handbrake);
    const clutchHeld = transmissionMode === 'MANUAL' && Boolean(input.clutch);

    const sinA = Math.sin(state.angle);
    const cosA = Math.cos(state.angle);

    // Project world velocity into car local frame (+Z forward, +X left)
    let vForward = state.vx * sinA + state.vz * cosA;
    let vLateral = state.vx * cosA - state.vz * sinA;

    const speedAbs = Math.abs(vForward);

    // Road boundary & surface type detection
    const roadInfo = nearestRoadInfo(state.x, state.z);
    state.offRoad = !roadInfo.onRoad;
    const rawWet =
      input.wetFactor ??
      (input.wetRoads ? 1 : undefined) ??
      globalThis?.window?.__vrahmRoadWeather?.getWetness?.() ??
      0;
    const wetFactor = Math.max(0, Math.min(1, Number(rawWet) || 0));
    if (state.offRoad) {
      state.surfaceType = 'rough';
    } else if (roadInfo.bestSeg && roadInfo.bestSeg.roadW <= 3) {
      state.surfaceType = 'dirt';
    } else if (wetFactor > 0.15) {
      state.surfaceType = 'wet_asphalt';
    } else {
      state.surfaceType = 'asphalt';
    }
    const surfaceParams = {
      asphalt: { grip: 1.0, drag: 1.0, brake: 1.0 },
      wet_asphalt: {
        grip: 1.0 - wetFactor * 0.28,
        drag: 1.0 + wetFactor * 0.06,
        brake: 1.0 - wetFactor * 0.16,
      },
      dirt: { grip: 0.62, drag: 1.85, brake: 0.76 },
      rough: { grip: 0.55, drag: 2.4, brake: 0.72 },
    }[state.surfaceType];

    // Longitudinal forces using realistic gear ratios
    let accel = 0;
    state.braking = false;
    state.reversing = false;
    const ratios = profile.gearRatios || [3.5, 2.0, 1.35, 1.0, 0.78];

    if (transmissionMode === 'AUTO') {
      if (autoGearLock === 'P') {
        state.gearIndex = 0;
        vForward = 0;
      } else if (autoGearLock === 'N') {
        state.gearIndex = 0;
      } else if (autoGearLock === 'R') {
        state.gearIndex = -1;
      } else if (vForward < -0.25) {
        state.gearIndex = -1;
      } else if (speedAbs < 0.25 && throttle === 0) {
        state.gearIndex = 0;
      } else {
        if (state.gearIndex <= 0) state.gearIndex = 1;
        // Shift based on current RPM vs redline
        if (state.rpm > profile.redlineRpm * 0.88 && state.gearIndex < ratios.length) {
          state.gearIndex += 1;
        } else if (state.rpm < profile.idleRpm * 2.1 && state.gearIndex > 1) {
          state.gearIndex -= 1;
        }
      }
    } else {
      state.gearIndex = manualGearIndex;
    }

    const effectiveHandbrake = handbrake || (transmissionMode === 'AUTO' && autoGearLock === 'P');
    state.parkedGear = transmissionMode === 'AUTO' && autoGearLock === 'P';

    const activeRatio =
      state.gearIndex > 0
        ? ratios[state.gearIndex - 1]
        : state.gearIndex === -1
          ? ratios[0]
          : 0;

    // Brake-first priority: Brake ALWAYS slows the vehicle; Reverse only accelerates via Accelerator in R
    if (effectiveHandbrake) {
      state.braking = true;
      accel = -Math.sign(vForward) * profile.handbrakeDecel * surfaceParams.brake;
      if (speedAbs < 0.45) vForward = 0;
    } else if (brakeInput > 0) {
      state.braking = true;
      if (speedAbs > 0.35) {
        accel = -Math.sign(vForward) * profile.brakeForce * brakeInput * surfaceParams.brake;
      } else {
        vForward = 0;
        accel = 0;
      }
    } else if (throttle > 0) {
      if (state.gearIndex === -1) {
        state.reversing = true;
        accel = -profile.engineForce * 0.72 * throttle * surfaceParams.grip;
      } else if (state.gearIndex === 0 || clutchHeld) {
        accel = 0; // Neutral / Park / Clutch held: zero propulsion
      } else {
        const gearFactor = Math.min(1.65, activeRatio / 1.45);
        const revLimiter = state.rpm >= profile.maxRpm * 0.97 ? 0.05 : 1.0;
        accel = throttle * profile.engineForce * gearFactor * revLimiter * Math.min(1.0, surfaceParams.grip + 0.15);
      }
    } else if (state.gearIndex > 0 && !clutchHeld && speedAbs > 0.5) {
      // Natural engine braking off-throttle
      accel = -Math.sign(vForward) * activeRatio * 0.42;
    }
    if (state.gearIndex === -1 && vForward < -0.1) {
      state.reversing = true;
    }

    // Rolling + aero + surface drag
    const drag =
      profile.rollingDrag * surfaceParams.drag * Math.sign(vForward) +
      profile.aeroDrag * vForward * speedAbs;

    const prevVForward = vForward;
    vForward += (accel - (speedAbs > 0.05 ? drag : 0)) * dt;
    if (Math.abs(throttle) === 0 && Math.abs(brakeInput) === 0 && Math.abs(vForward) < 0.12) {
      vForward = 0;
    }
    vForward = Math.max(-profile.maxSpeedReverse, Math.min(profile.maxSpeedForward, vForward));

    // Speed-dependent steering with smooth turn-in and natural caster self-centering
    const maxSteerAtSpeed =
      profile.maxSteerAngle / (1 + speedAbs * profile.steerSpeedFactor);
    const targetSteer = steerInput * maxSteerAtSpeed;
    const selfCenterRate = 5.8 + Math.min(5.0, speedAbs * 0.24);
    const steerRate = steerInput !== 0 ? 4.8 : selfCenterRate;
    state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, steerRate * dt);

    // Bicycle-model yaw rate
    let yawRate = 0;
    if (speedAbs > 0.15) {
      const turnDir = vForward >= 0 ? 1 : -1;
      yawRate = (speedAbs / profile.wheelbase) * Math.tan(state.steerAngle) * turnDir;
      if (handbrake && speedAbs > 4) yawRate *= 1.35;
      else if (driftMode && speedAbs > 5) yawRate *= 1.28;
    }
    const nextAngle = state.angle + yawRate * dt;

    // Lateral tire grip damping (lower during handbrake, Drift Mode, or wet/dirt surfaces)
    const baseGrip = handbrake
      ? profile.handbrakeLateralGrip
      : driftMode
        ? profile.lateralGrip * 0.16
        : profile.lateralGrip;
    const grip = baseGrip * surfaceParams.grip;
    vLateral *= Math.exp(-grip * dt);
    state.drifting = (driftMode || handbrake) && Math.abs(vLateral) > 0.8 && speedAbs > 4.5;

    // Reconstruct world velocity: in Drift/Handbrake mode, momentum resists instant heading change
    const velAngle =
      driftMode || handbrake
        ? state.angle + (nextAngle - state.angle) * 0.35
        : nextAngle;
    const nSin = Math.sin(velAngle);
    const nCos = Math.cos(velAngle);
    const nextVx = vForward * nSin + vLateral * nCos;
    const nextVz = vForward * nCos - vLateral * nSin;

    const nextX = state.x + nextVx * dt;
    const nextZ = state.z + nextVz * dt;

    // Anti-tunneling sub-stepped OBB collision check & physical impulse response
    collisionCooldown = Math.max(0, collisionCooldown - dt);
    state.collided = false;
    state.collidedType = null;
    state.impactStrength = 0;

    const stepDist = Math.hypot(nextVx * dt, nextVz * dt);
    const subSteps = stepDist > 0.9 ? Math.min(4, Math.ceil(stepDist / 0.9)) : 1;
    let resolvedX = state.x;
    let resolvedZ = state.z;
    let hit = null;
    for (let sIdx = 1; sIdx <= subSteps; sIdx++) {
      const tx = state.x + (nextVx * dt * sIdx) / subSteps;
      const tz = state.z + (nextVz * dt * sIdx) / subSteps;
      const cand = checkCarCollision(tx, tz, nextAngle, solid, trafficList);
      if (cand) {
        hit = cand;
        break;
      }
      resolvedX = tx;
      resolvedZ = tz;
    }

    if (hit) {
      state.collided = true;
      state.collidedType = hit.type;
      const vn = nextVx * hit.nx + nextVz * hit.nz; // negative when moving into obstacle
      const impactSpeed = Math.max(0, -vn);
      const severity = Math.min(1, impactSpeed / 22);
      state.impactStrength = collisionCooldown <= 0 ? severity : 0;

      // Restitution: light contact (<4.5 m/s) minimal rebound, medium/heavy controlled bounce
      const restitution = impactSpeed < 4.5 ? 0.14 : impactSpeed < 13 ? 0.28 : 0.36;
      let outVx = nextVx;
      let outVz = nextVz;
      if (vn < 0) {
        outVx -= (1 + restitution) * vn * hit.nx;
        outVz -= (1 + restitution) * vn * hit.nz;
      }
      // Tangential friction & speed reduction proportional to impact
      const damp = impactSpeed < 4.5 ? 0.85 : impactSpeed < 13 ? 0.58 : 0.38;
      outVx *= damp;
      outVz *= damp;

      // Separate vehicle out of obstacle to prevent embedding (with anti-stuck fallback)
      const pushOut = hit.penetration ? hit.penetration + 0.08 : 0.18;
      let sepX = resolvedX + hit.nx * pushOut;
      let sepZ = resolvedZ + hit.nz * pushOut;
      if (hit.type === 'building' && solid(sepX, sepZ)) {
        sepX += hit.nx * 0.35;
        sepZ += hit.nz * 0.35;
      }
      // Bounce cleanly off solid buildings/trees, and knock struck vehicles by speed & size
      const impact = Math.hypot(nextVx, nextVz);
      if (hit.type === 'building' && impact > 3) {
        outVx = -nextVx * 0.45;
        outVz = -nextVz * 0.45;
      }
      const struck = hit.hitObj;
      if (hit.type === 'traffic' && struck) {
        const sdx = struck.m.position.x - state.x;
        const sdz = struck.m.position.z - state.z;
        const sd = Math.hypot(sdx, sdz) || 1;
        const closing = (nextVx * sdx + nextVz * sdz) / sd;
        if (closing > 0.5) {
          // Heavier/longer vehicles move less
          const share = 1.6 / (1 + (struck.spec?.length || 4) / 4);
          struck.kx = (sdx / sd) * closing * share + nextVx * 0.25;
          struck.kz = (sdz / sd) * closing * share + nextVz * 0.25;
          struck.spin = (Math.random() < 0.5 ? -1 : 1) * Math.min(5, closing * 0.35);
          outVx = nextVx - (sdx / sd) * closing * 1.35;
          outVz = nextVz - (sdz / sd) * closing * 1.35;
        }
      }
      state.x = sepX;
      state.z = sepZ;
      state.vx = outVx;
      state.vz = outVz;

      // Corner-to-corner yaw disturbance based on local contact offset (FL vs FR opposite kick)
      const cornerFactor = Math.max(-1, Math.min(1, hit.localX / Math.max(0.4, profile.width * 0.5)));
      const yawKick = -cornerFactor * severity * 0.16 * (hit.localZ >= 0 ? 1 : -1);
      state.angle = nextAngle + (collisionCooldown <= 0 ? yawKick : 0);

      // Re-sync forwardSpeed after impulse
      const rSin = Math.sin(state.angle);
      const rCos = Math.cos(state.angle);
      vForward = state.vx * rSin + state.vz * rCos;

      if (collisionCooldown <= 0) collisionCooldown = 0.12;
    } else {
      state.x = nextX;
      state.z = nextZ;
      state.angle = nextAngle;
      state.vx = nextVx;
      state.vz = nextVz;
    }

    // Wheel spin & vehicle-specific spring-damper suspension weight transfer
    state.forwardSpeed = vForward;
    state.wheelSpin += (vForward * dt) / profile.wheelRadius;

    const susp = profile.suspension || { stiffness: 1.0, damping: 0.85, pitchScale: 1.0, rollScale: 1.0 };
    const longG = (vForward - prevVForward) / Math.max(dt, 0.001);
    const targetPitch = Math.max(-0.075, Math.min(0.075, -longG * 0.0026 * susp.pitchScale));
    const targetRoll = Math.max(-0.095, Math.min(0.095, yawRate * speedAbs * 0.0036 * susp.rollScale));
    const bodyRate = Math.min(1, 10 * susp.stiffness * dt);
    state.pitch += (targetPitch - state.pitch) * bodyRate;
    state.roll += (targetRoll - state.roll) * bodyRate;

    // Elevation landing reaction + rough/dirt road surface bump excitation
    const elevDelta = currentElevationY - prevElevationY;
    prevElevationY = currentElevationY;
    if (elevDelta < -0.025) {
      heaveVel -= Math.min(0.55, Math.abs(elevDelta) * 1.8);
    }
    const surfaceBump =
      state.surfaceType === 'rough' || state.surfaceType === 'dirt'
        ? Math.sin(state.wheelSpin * 2.4) * 0.024 * Math.min(1, speedAbs / 6)
        : 0;
    const heaveAcc = -28 * susp.stiffness * state.heave - 9.2 * susp.damping * heaveVel;
    heaveVel += heaveAcc * dt;
    state.heave = Math.max(-0.08, Math.min(0.08, state.heave + heaveVel * dt + surfaceBump * 0.35));

    // Gear label & physical RPM from wheel speed + gear ratio + final drive
    if (state.parkedGear) {
      state.gear = 'P';
      state.rpm = (profile.idleRpm || 850) + throttle * 1600;
    } else if (state.gearIndex === -1) {
      state.gear = 'R';
      const wheelRpm = (speedAbs / (2 * Math.PI * profile.wheelRadius)) * 60;
      state.rpm = Math.min(profile.maxRpm, (profile.idleRpm || 850) + wheelRpm * ratios[0] * profile.finalDrive * 0.65);
    } else if (state.gearIndex === 0 || clutchHeld) {
      state.gear = clutchHeld ? `${state.gearIndex} (C)` : 'N';
      state.rpm = (profile.idleRpm || 850) + throttle * 3800;
    } else {
      state.gear = String(state.gearIndex);
      const wheelRpm = (speedAbs / (2 * Math.PI * profile.wheelRadius)) * 60;
      const calcRpm = wheelRpm * activeRatio * profile.finalDrive;
      state.rpm = Math.max(
        profile.idleRpm || 850,
        Math.min(profile.maxRpm, calcRpm + throttle * 450)
      );
    }
    state.redlineWarning = state.rpm >= (profile.redlineRpm || 6200);

    // Gentle simulated fuel usage & engine thermal dynamics
    state.fuel = Math.max(5, state.fuel - (0.002 + throttle * 0.008) * dt);
    const targetTemp = 86 + (state.rpm / (profile.maxRpm || 6800)) * 16 + (state.redlineWarning ? 6 : 0);
    state.engineTempC += (targetTemp - state.engineTempC) * Math.min(1, 0.25 * dt);

    return {
      ...state,
      speedKmh: Math.round(speedAbs * 3.6),
      rpmNormalized: Math.min(1, state.rpm / (profile.maxRpm || 6800)),
    };
  }

  function teleportTo(x, z) {
    state.x = x;
    state.z = z;
    resetToRoad();
  }

  function bounceBack() {
    state.vx = -state.vx * 0.45;
    state.vz = -state.vz * 0.45;
    state.x += state.vx * 0.04;
    state.z += state.vz * 0.04;
  }

  function setElevation(y) {
    currentElevationY = y;
    state.y = y;
  }

  function refuel(amount = 100) {
    state.fuel = Math.max(0, Math.min(100, state.fuel + amount));
    return state.fuel;
  }

  function getDebugState() {
    return {
      vx: Number(state.vx.toFixed(3)),
      vz: Number(state.vz.toFixed(3)),
      forwardSpeed: Number(state.forwardSpeed.toFixed(3)),
      speedKmh: Math.round(Math.abs(state.forwardSpeed) * 3.6),
      gear: state.gear,
      transmissionMode,
      steerAngle: Number(state.steerAngle.toFixed(4)),
      collided: state.collided,
      collidedType: state.collidedType,
      surfaceType: state.surfaceType,
      groundElevation: Number((state.y || 0).toFixed(3)),
      heave: Number(state.heave.toFixed(4)),
      pitch: Number(state.pitch.toFixed(4)),
      roll: Number(state.roll.toFixed(4)),
      fixedDt: FIXED_DT,
    };
  }

  return {
    profile,
    state,
    step,
    resetToRoad,
    teleportTo,
    bounceBack,
    setTransmissionMode,
    setAutoGear,
    getAutoGear: () => autoGearLock,
    setReverseGear,
    setDriftMode,
    shiftUp,
    shiftDown,
    setElevation,
    refuel,
    getDebugState,
  };
}
