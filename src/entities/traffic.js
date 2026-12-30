import {
  TRAFFIC_TYPES,
  createTrafficVehicleMesh,
  createCowMesh,
  setTrafficNightLights,
  updateEmergencyLights,
} from './trafficModels.js';

export const DENSITY_PRESETS = {
  low: 32,
  normal: 65,
  medium: 65,
  high: 110,
  heavy: 120,
  rush_hour: 150,
  ultra: 150,
};

const TYPE_DISTRIBUTION = [
  'scorpio_n',
  'fortuner',
  'tata_safari',
  'ford_endeavour',
  'maruti_800',
  'skyline_r34',
  'skyline_v38',
  'pontiac_gto',
  'shelby_patrol',
  'luxury_bus',
  'chennai_auto',
  'scooter',
  'motorcycle',
  'auto',
  'sedan',
  'fortuner',
  'skyline_r34',
  'chennai_auto',
  'maruti_800',
  'ambulance',
];

const GRID_CELL = 36;
const MAX_POOL = DENSITY_PRESETS.ultra;

export function createTrafficSystem(scene, paths, nodes, pool, signals, solid, flyover, initialPos = null) {
  const flyoverY = (o) => (o.p.layer === 1 && flyover?.surfaceAt(o.x, o.z)) || 0;
  const isMobInit =
    typeof window !== 'undefined' &&
    (Math.min(window.innerWidth, window.innerHeight) < 600 ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || ''));
  const allocPool = isMobInit ? Math.min(36, MAX_POOL) : MAX_POOL;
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
      // Strongly prefer roads 25m–260m from the player so streets feel immediately alive
      let foundClose = false;
      for (let attempt = 0; attempt < 24; attempt++) {
        const cand = list[(Math.random() * list.length) | 0];
        const pt = cand.q[Math.floor(Math.random() * cand.q.length)];
        const dSq = (pt.x - nearPos.x) ** 2 + (pt.y - nearPos.z) ** 2;
        if (dSq > 25 * 25 && dSq < 260 * 260) {
          p = cand;
          foundClose = true;
          break;
        }
      }
      if (!foundClose) {
        for (let attempt = 0; attempt < 12; attempt++) {
          const cand = list[(Math.random() * list.length) | 0];
          const pt = cand.q[0];
          const dSq = (pt.x - nearPos.x) ** 2 + (pt.y - nearPos.z) ** 2;
          if (dSq > 20 * 20 && dSq < 480 * 480) {
            p = cand;
            break;
          }
        }
      }
    }
    const i = (Math.random() * (p.q.length - 1)) | 0;
    return { p, i, n: i + 1, t: Math.random() };
  }

  const traffic = [];
  for (let k = 0; k < allocPool; k++) {
    const type = TYPE_DISTRIBUTION[k % TYPE_DISTRIBUTION.length];
    const spec = TRAFFIC_TYPES[type];
    const o = spawnOn(k < allocPool * 0.75 ? pool : paths, initialPos);
    o.type = type;
    o.spec = spec;
    o.m = createTrafficVehicleMesh(type, k);
    const minC = spec.minCruise ?? spec.maxSpeed * 0.72;
    o.targetSpeed = minC + Math.random() * (spec.maxSpeed - minC);
    o.speed = o.targetSpeed * 0.65;
    o.headingYaw = 0;
    o.laneShift = 0;
    const sa = o.p.q[o.i];
    const sb = o.p.q[o.n];
    o.x = sa.x + (sb.x - sa.x) * o.t;
    o.z = sa.y + (sb.y - sa.y) * o.t;
    o.dx = (sb.x - sa.x) / (sa.distanceTo(sb) || 1);
    o.dz = (sb.y - sa.y) / (sa.distanceTo(sb) || 1);
    o.m.position.set(o.x, flyoverY(o), o.z);
    o.m.rotation.y = Math.atan2(o.dx, o.dz);
    o.m.visible = true;
    scene.add(o.m);
    traffic.push(o);
  }

  for (let k = 0; k < 20; k++) {
    const o = spawnOn(paths);
    const a = o.p.q[o.i];
    const cx = a.x + o.p.w * 0.45;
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
      // Respect one-way paths: only enter if not at the end of a oneway segment
      if (np.oneway && ni >= np.q.length - 1) return false;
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

  function update(dt, playerPos, hornActive = false, nowMs = performance.now()) {
    const isMobile =
      typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
    const presetCount = DENSITY_PRESETS[densityMode] ?? DENSITY_PRESETS.normal;
    const activeCount = Math.min(
      traffic.length,
      isMobile ? Math.min(presetCount, 36) : presetCount
    );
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

      // Player-centric respawn if vehicle drifted > 300m away so roads stay lively
      if (distSq > 300 * 300) {
        const sp = spawnOn(idx < 120 ? pool : paths, playerPos);
        o.p = sp.p;
        o.i = sp.i;
        o.n = sp.n;
        o.t = sp.t;
        const na = o.p.q[o.i];
        const nb = o.p.q[o.n];
        const nx = na.x + (nb.x - na.x) * o.t;
        const nz = na.y + (nb.y - na.y) * o.t;
        o.x = nx;
        o.z = nz;
        o.m.position.set(nx, flyoverY(o), nz);
        o.m.visible = (nx - playerPos.x) ** 2 + (nz - playerPos.z) ** 2 < 320 * 320;
        if (o.m.visible) visibleCount++;
        continue;
      }

      o.m.visible = true;
      visibleCount++;

      if (o.spec.isEmergency) {
        updateEmergencyLights(o.m, blink);
        if (distSq < 55 * 55) emergencyNearby = true;
      }

      if (distSq < 280 * 280) {
        const key = `${Math.floor(x / GRID_CELL)},${Math.floor(z / GRID_CELL)}`;
        if (!spatialGrid.has(key)) spatialGrid.set(key, []);
        spatialGrid.get(key).push(o);
      }
    }

    for (let idx = 0; idx < activeCount; idx++) {
      const o = traffic[idx];
      if (!o || !o.m || !o.m.visible) continue;

      if (o.distSq >= 280 * 280) {
        o.m.position.set(o.x, flyoverY(o), o.z);
        o.m.rotation.y = Math.atan2(o.dx, o.dz);
        advanceAlongGraph(o, o.targetSpeed * 0.85 * dt, o.segLen);
        continue;
      }

      // Road-width speed limit + per-vehicle cruising range
      const roadLimit = o.p.w >= 14 ? 20.8 : o.p.w >= 10 ? 14.5 : 9.0;
      let desiredSpeed = Math.min(o.targetSpeed, roadLimit);
      // Cornering slowdown when approaching a sharp bend on the next segment
      const nextPt = o.p.q[o.n + (o.n - o.i)];
      if (nextPt) {
        const ndx = nextPt.x - o.p.q[o.n].x;
        const ndz = nextPt.y - o.p.q[o.n].y;
        const nLen = Math.hypot(ndx, ndz) || 1;
        const cosTurn = o.dx * (ndx / nLen) + o.dz * (ndz / nLen);
        if (cosTurn < 0.92 && (1 - o.t) * o.segLen < 22) {
          const factor = Math.max(0.45, o.spec.cornerSpeedFactor ?? 0.75);
          desiredSpeed = Math.min(desiredSpeed, o.targetSpeed * factor);
        }
      }
      let wantOvertake = false;
      let yieldForEmergency = false;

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
            const latThresh = (o.spec.width + other.spec.width) * 0.5 + 0.5;
            if (lat > latThresh) continue;

            // Predictive braking distance + vehicle-specific following gap
            const relSpeed = Math.max(0, o.speed - other.speed);
            const brakeDist = (relSpeed * relSpeed) / (2 * Math.max(3.5, o.spec.decel));
            const baseGap = (o.spec.length + other.spec.length) * 0.5 + (o.spec.followingGap ?? 3.2);
            const safeGap = baseGap + brakeDist * 0.65;
            if (fwd < baseGap) {
              desiredSpeed = 0;
              if (o.spec.canOvertake && o.p.w >= 14 && other.speed < o.targetSpeed * 0.75) {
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
        // Crash knock-back: slide and spin, then drift back to the lane
        o.ox = (o.ox || 0) + (o.kx || 0) * dt;
        o.oz = (o.oz || 0) + (o.kz || 0) * dt;
        o.yaw = (o.yaw || 0) + (o.spin || 0) * dt;
        const drag = Math.exp(-3 * dt);
        o.kx = (o.kx || 0) * drag;
        o.kz = (o.kz || 0) * drag;
        o.spin = (o.spin || 0) * drag;
        if (Math.hypot(o.kx, o.kz) > 0.4) {
          o.speed = 0;
        } else {
          const back = Math.exp(-0.6 * dt);
          o.ox *= back;
          o.oz *= back;
          o.yaw *= back;
        }
        o.m.position.set(o.x + o.ox, flyoverY(o), o.z + o.oz);
        const targetYaw = Math.atan2(o.dx, o.dz);
        const prevYaw = o.headingYaw || targetYaw;
        let diff = targetYaw - prevYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = (o.spec.turnRate ?? 4.5) * dt;
        o.headingYaw = prevYaw + Math.max(-maxTurn, Math.min(maxTurn, diff));
        o.m.rotation.y = o.headingYaw + o.yaw;
        // Spin separate GLB wheel nodes proportional to road speed
        const wheels = o.m.userData?.wheelNodes;
        if (wheels && wheels.length && o.speed > 0.05) {
          const dSpin = (o.speed * dt) / (o.spec.wheelRadius || 0.34);
          for (let wi = 0; wi < wheels.length; wi++) wheels[wi].rotation.x += dSpin;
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
