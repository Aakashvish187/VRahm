import {
  TRAFFIC_TYPES,
  createTrafficVehicleMesh,
  createCowMesh,
  setTrafficNightLights,
  updateEmergencyLights,
  updateTurnIndicators,
} from './trafficModels.js';

export const DENSITY_PRESETS = {
  low: 45,
  medium: 90,
  normal: 90,
  high: 140,
  heavy: 160,
  ultra: 180,
};

const TYPE_DISTRIBUTION = [
  'scorpio_n',
  'fortuner',
  'maruti_800',
  'tata_safari',
  'ford_endeavour',
  'skyline_r34',
  'skyline_v38',
  'pontiac_gto',
  'shelby_patrol',
  'luxury_bus',
  'chennai_auto',
  'scooter',
  'motorcycle',
  'auto',
  'erickshaw',
  'cargo_auto',
  'police_bike',
  'hatchback',
  'sedan',
  'suv',
  'van',
  'delivery',
  'bus',
  'truck',
  'ambulance',
];

const GRID_CELL = 36;
const MAX_POOL = DENSITY_PRESETS.ultra;

export function createTrafficSystem(scene, paths, nodes, pool, signals, solid, flyover) {
  const flyoverY = (o) =>
    (o.p.layer === 1 && flyover?.surfaceAt(o.x, o.z)) || (0.02 + (o.p?.w || 10) * 0.004);
  let densityMode = 'normal';
  try {
    const saved = localStorage.getItem('va_traffic_density');
    if (saved && DENSITY_PRESETS[saved]) densityMode = saved;
  } catch {
    // Ignore storage errors
  }

  function spawnOn(list, nearPos = null) {
    let p = list[(Math.random() * list.length) | 0];
    if (nearPos && list.length > 10) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const cand = list[(Math.random() * list.length) | 0];
        const pt = cand.q[0];
        const dSq = (pt.x - nearPos.x) ** 2 + (pt.y - nearPos.z) ** 2;
        if (dSq > 140 * 140 && dSq < 520 * 520) {
          p = cand;
          break;
        }
      }
    }
    const i = (Math.random() * (p.q.length - 1)) | 0;
    return { p, i, n: i + 1, t: Math.random() };
  }

  const traffic = [];
  for (let k = 0; k < MAX_POOL; k++) {
    const type = TYPE_DISTRIBUTION[k % TYPE_DISTRIBUTION.length];
    const spec = TRAFFIC_TYPES[type];
    const o = spawnOn(k < 120 ? pool : paths);
    o.type = type;
    o.spec = spec;
    o.m = createTrafficVehicleMesh(type, k);
    o.targetSpeed = spec.maxSpeed * (0.82 + Math.random() * 0.25);
    o.speed = o.targetSpeed * 0.5;
    o.laneShift = 0;
    o.x = 0;
    o.z = 0;
    o.dx = 0;
    o.dz = 1;
    o.yaw = 0;
    scene.add(o.m);
    traffic.push(o);
  }

  for (let k = 0; k < 20; k++) {
    const o = spawnOn(paths);
    const a = o.p.q[o.i];
    const cx = a.x + o.p.w * 0.58;
    const cz = a.y + 1.5;
    if (solid && solid(cx, cz)) continue;
    const cow = createCowMesh();
    cow.position.set(cx, 0, cz);
    cow.rotation.y = Math.random() * Math.PI * 2;
    scene.add(cow);
  }

  const spatialGrid = new Map();
  let visibleCount = 0;
  let emergencyNearby = false;

  function setDensity(mode) {
    if (!DENSITY_PRESETS[mode]) return;
    densityMode = mode;
    try {
      localStorage.setItem('va_traffic_density', mode);
    } catch {
      // Ignore storage errors
    }
  }

  function advanceAlongGraph(o, distStep, len) {
    o.t += distStep / len;
    if (o.t < 1) return;
    o.t = 0;
    o.laneShift *= 0.3;
    const b = o.p.q[o.n];
    const at = o.n;
    const dir = o.n - o.i;
    const opts = (nodes[`${b.x},${b.y}`] || []).filter(([np, ni]) => {
      if (np === o.p) return false;
      // Prevent jumping between elevated flyover (layer=1) and ground road (layer=0) mid-span
      if (np.layer !== o.p.layer) {
        const atRampEnd = (at === 0 || at === o.p.q.length - 1) && (ni === 0 || ni === np.q.length - 1);
        if (!atRampEnd) return false;
      }
      // Respect one-way paths: only enter if not at the end of a oneway segment
      if (np.oneway && ni >= np.q.length - 1) return false;
      // Avoid sudden unrealistic U-turns at intersections
      const nextIdx = np.oneway ? ni + 1 : np.q[ni + 1] ? ni + 1 : ni - 1;
      const nb = np.q[nextIdx];
      if (nb) {
        const ndx = nb.x - b.x;
        const ndz = nb.y - b.y;
        const nLen = Math.hypot(ndx, ndz) || 1;
        const dot = (ndx / nLen) * o.dx + (ndz / nLen) * o.dz;
        if (dot < -0.35) return false;
      }
      return true;
    });
    if (opts.length && (Math.random() < 0.32 || !o.p.q[at + dir])) {
      const [p, i] = opts[(Math.random() * opts.length) | 0];
      o.p = p;
      o.i = i;
      if (p.oneway) {
        o.n = p.q[i + 1] ? i + 1 : i - 1;
      } else {
        o.n = !p.q[i + 1] ? i - 1 : !p.q[i - 1] || Math.random() < 0.5 ? i + 1 : i - 1;
      }
    } else if (o.p.q[at + dir]) {
      o.i = at;
      o.n = at + dir;
    } else if (!o.p.oneway && o.p.q[at - dir]) {
      o.i = at;
      o.n = at - dir;
    } else {
      // Respawn at start of a road near end
      o.i = 0;
      o.n = Math.min(1, o.p.q.length - 1);
    }
  }

  function update(dt, playerPos, hornActive = false, nowMs = performance.now(), pedPositions = null) {
    const activeCount = DENSITY_PRESETS[densityMode];
    const blink = Math.floor(nowMs / 220) % 2 === 0;
    spatialGrid.clear();
    visibleCount = 0;
    emergencyNearby = false;

    for (let idx = 0; idx < traffic.length; idx++) {
      const o = traffic[idx];
      if (idx >= activeCount) {
        o.m.visible = false;
        continue;
      }

      const a = o.p.q[o.i];
      const b = o.p.q[o.n];
      const len = a.distanceTo(b) || 0.1;
      const dx = (b.x - a.x) / len;
      const dz = (b.y - a.y) / len;

      const baseOffset = o.p.w * o.spec.laneBias + o.laneShift;
      const x = a.x + (b.x - a.x) * o.t + dz * baseOffset;
      const z = a.y + (b.y - a.y) * o.t - dx * baseOffset;

      o.x = x;
      o.z = z;
      o.dx = dx;
      o.dz = dz;
      o.segLen = len;

      const distSq = (x - playerPos.x) ** 2 + (z - playerPos.z) ** 2;
      o.distSq = distSq;

      // Player-centric respawn if vehicle drifted > 480m away
      if (distSq > 480 * 480) {
        const sp = spawnOn(idx < 120 ? pool : paths, playerPos);
        o.p = sp.p;
        o.i = sp.i;
        o.n = sp.n;
        o.t = sp.t;
        o.m.visible = false;
        continue;
      }

      o.m.visible = true;
      visibleCount++;

      if (o.spec.isEmergency) {
        updateEmergencyLights(o.m, blink);
        if (distSq < 55 * 55) emergencyNearby = true;
      }

      if (distSq < 190 * 190) {
        const key = `${Math.floor(x / GRID_CELL)},${Math.floor(z / GRID_CELL)}`;
        if (!spatialGrid.has(key)) spatialGrid.set(key, []);
        spatialGrid.get(key).push(o);
      }
    }

    for (let idx = 0; idx < activeCount; idx++) {
      const o = traffic[idx];
      if (!o.m.visible) continue;

      if (o.distSq >= 190 * 190) {
        o.m.position.set(o.x, flyoverY(o), o.z);
        o.m.rotation.y = Math.atan2(o.dx, o.dz);
        advanceAlongGraph(o, o.targetSpeed * 0.85 * dt, o.segLen);
        continue;
      }

      // Road-class speed limit (SG Highway faster, residential streets slower)
      const roadSpeedScale = o.p.w >= 16 ? 1.15 : o.p.w >= 11 ? 1.0 : o.p.w >= 9 ? 0.78 : 0.58;
      let desiredSpeed = o.targetSpeed * roadSpeedScale;
      let wantOvertake = false;
      let yieldForEmergency = false;

      // Smooth intersection cornering slowdown & turn-signal activation near road segment end
      const distToNode = (1 - o.t) * o.segLen;
      const stepDir = o.n - o.i;
      const nextPt = o.p.q[o.n + stepDir];
      o.turnSignal = null;
      if (distToNode < 22 && nextPt) {
        const nb = o.p.q[o.n];
        const ndx = nextPt.x - nb.x;
        const ndz = nextPt.y - nb.y;
        const nLen = Math.hypot(ndx, ndz) || 1;
        const ux = ndx / nLen;
        const uz = ndz / nLen;
        const turnDot = ux * o.dx + uz * o.dz;
        const cross = o.dx * uz - o.dz * ux;
        if (Math.abs(cross) > 0.25) {
          o.turnSignal = cross > 0 ? 'left' : 'right';
        }
        if (distToNode < 16) {
          if (turnDot < 0.78) {
            desiredSpeed = Math.min(desiredSpeed, 5.5);
          } else if (o.p.w < 16) {
            desiredSpeed = Math.min(desiredSpeed, 7.2);
          }
        }
      }
      // Auto-rickshaw pickup/drop-off brief stop near commercial road edges
      if (o.type === 'auto' || o.type === 'erickshaw' || o.type === 'chennai_auto') {
        if (o.pickupTimer > 0) {
          o.pickupTimer -= dt;
          desiredSpeed = 0;
          o.turnSignal = 'left';
          o.laneShift = Math.min(1.1, o.laneShift + 1.2 * dt);
        } else if (o.p.w >= 11 && o.p.w <= 16 && o.t > 0.35 && o.t < 0.65 && o.speed < 6.5 && Math.random() < dt * 0.025) {
          o.pickupTimer = 2.8 + Math.random() * 1.8;
        }
      }
      updateTurnIndicators(o.m, o.turnSignal, blink);

      // Slow down near pedestrians crossing or walking close to the lane
      if (pedPositions && pedPositions.length && o.distSq < 160 * 160) {
        for (let pi = 0; pi < pedPositions.length; pi++) {
          const pp = pedPositions[pi];
          const pdx = pp.x - o.x;
          const pdz = pp.z - o.z;
          const pFwd = pdx * o.dx + pdz * o.dz;
          if (pFwd > 0 && pFwd < 10.5 && Math.abs(pdx * o.dz - pdz * o.dx) < 2.2) {
            desiredSpeed = Math.min(desiredSpeed, 4.0);
            break;
          }
        }
      }

      // Distance left to the stop line of a red/yellow signal ahead (looks past short segments)
      let stopGap = Infinity;
      if (signals && !o.spec.isEmergency) {
        const step = o.n - o.i;
        let dist = (1 - o.t) * o.segLen;
        for (let j = o.n; dist < 60 && o.p.q[j]; j += step) {
          const node = o.p.q[j];
          const sig = signals.getSignalForApproach(`${node.x},${node.y}`, o.dx, o.dz);
          const gap = dist - 12 - o.spec.length * 0.5;
          const canStop = sig === 'red' ? gap > -1.5 : gap > (o.speed * o.speed) / (2 * o.spec.decel);
          if (sig !== 'green' && canStop) {
            stopGap = Math.max(0, gap);
            desiredSpeed = Math.min(desiredSpeed, Math.sqrt(1.2 * o.spec.decel * stopGap));
            break;
          }
          const next = o.p.q[j + step];
          if (!next) break;
          dist += node.distanceTo(next);
        }
      }

      const px = playerPos.x - o.x;
      const pz = playerPos.z - o.z;
      const pFwd = px * o.dx + pz * o.dz;
      const pLat = Math.abs(px * o.dz - pz * o.dx);
      const minPlayerGap = o.spec.length * 0.5 + 4.5;
      if (pFwd > 0 && pFwd < minPlayerGap + 9 && pLat < o.spec.width * 0.5 + 1.4) {
        desiredSpeed = pFwd < minPlayerGap ? 0 : Math.min(desiredSpeed, 4.0);
      }

      if (hornActive && o.distSq < 32 * 32 && o.p.w >= 10) {
        o.laneShift = Math.min(1.6, o.laneShift + 1.8 * dt);
      } else {
        o.laneShift *= Math.exp(-0.8 * dt);
      }

      const gx = Math.floor(o.x / GRID_CELL);
      const gz = Math.floor(o.z / GRID_CELL);
      for (let ix = -1; ix <= 1; ix++) {
        for (let iz = -1; iz <= 1; iz++) {
          const cell = spatialGrid.get(`${gx + ix},${gz + iz}`);
          if (!cell) continue;
          for (const other of cell) {
            if (other === o) continue;
            if (other.p.layer !== o.p.layer) continue;
            if (other.dx * o.dx + other.dz * o.dz < 0.65) continue;
            const vx = other.x - o.x;
            const vz = other.z - o.z;
            const fwd = vx * o.dx + vz * o.dz;

            // Yield if an emergency vehicle is approaching from behind
            if (other.spec.isEmergency && fwd < 0 && fwd > -28 && Math.abs(vx * o.dz - vz * o.dx) < 3.0) {
              yieldForEmergency = true;
            }

            if (fwd <= 0) continue;
            const lat = Math.abs(vx * o.dz - vz * o.dx);
            const isTwoWheeler = o.type === 'scooter' || o.type === 'motorcycle';
            const latGap = isTwoWheeler ? 0.25 : 0.5;
            const latThresh = (o.spec.width + other.spec.width) * 0.5 + latGap;
            if (lat > latThresh) continue;

            const safeGap = (o.spec.length + other.spec.length) * 0.5 + (isTwoWheeler ? 2.2 : 3.2);
            if (fwd < safeGap) {
              desiredSpeed = 0;
              if (isTwoWheeler && o.p.w >= 12 && other.speed < 2.5) {
                o.laneShift = Math.min(1.1, o.laneShift + 1.4 * dt);
              } else if (o.spec.canOvertake && o.p.w >= 14 && other.speed < o.targetSpeed * 0.75) {
                wantOvertake = true;
              }
            } else if (fwd < safeGap + 10) {
              desiredSpeed = Math.min(desiredSpeed, other.speed * 0.95);
            }
          }
        }
      }

      if (yieldForEmergency && o.p.w >= 10) {
        o.laneShift = Math.min(1.8, o.laneShift + 2.5 * dt);
      } else if (wantOvertake) {
        o.laneShift = Math.max(-2.2, o.laneShift - 2.0 * dt);
      }

      if (o.speed < desiredSpeed) {
        o.speed = Math.min(desiredSpeed, o.speed + o.spec.accel * dt);
      } else {
        o.speed = Math.max(desiredSpeed, o.speed - o.spec.decel * dt);
      }

      if (stopGap === 0) o.speed = 0;
      const nextStep = Math.min(o.speed * dt, stopGap);
      if (!solid || !solid(o.x + o.dx * 0.5, o.z + o.dz * 0.5)) {
        o.m.position.set(o.x, flyoverY(o), o.z);
        const targetYaw = Math.atan2(o.dx, o.dz);
        let diff = targetYaw - (o.yaw || 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = o.spec.turnRate || 7.5;
        o.yaw = (o.yaw || 0) + diff * (1 - Math.exp(-turnRate * dt));
        o.m.rotation.y = o.yaw;
        if (o.m.userData?.frontWheelPivot) {
          o.m.userData.frontWheelPivot.rotation.y = Math.max(-0.48, Math.min(0.48, diff * 1.25));
        }
        if (o.type === 'motorcycle' || o.type === 'scooter' || o.type === 'police_bike') {
          const speedRatio = Math.min(1, o.speed / 10);
          const targetLean = Math.max(-0.26, Math.min(0.26, -diff * 0.55 * speedRatio));
          o.lean = (o.lean || 0) + (targetLean - (o.lean || 0)) * (1 - Math.exp(-8 * dt));
          o.m.rotation.z = o.lean;
        }
        const wheels = o.m.userData?.wheels;
        if (wheels?.length && o.speed > 0.05) {
          const spinDelta = (o.speed * dt) / (o.m.userData.wheelRadius || 0.32);
          for (const w of wheels) w.rotation.x += spinDelta;
        }
      }
      advanceAlongGraph(o, nextStep, o.segLen);
    }
  }

  return {
    list: traffic,
    setDensity,
    getDensity: () => densityMode,
    setNightMode: (isNight) => setTrafficNightLights(isNight),
    getStats: () => ({ activeCount: DENSITY_PRESETS[densityMode], visibleCount, emergencyNearby }),
    update,
  };
}
