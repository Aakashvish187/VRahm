import * as THREE from 'three';
import { loadGlbOnce, normalizeVehicleClone } from './vehicleModelLoader.js';

export const POLICE_STATES = {
  PATROLLING: 'PATROLLING',
  OBSERVING: 'OBSERVING',
  DETECTING_VIOLATION: 'DETECTING_VIOLATION',
  ISSUING_WARNING: 'ISSUING_WARNING',
  ISSUING_CHALLAN: 'ISSUING_CHALLAN',
  RESUMING_PATROL: 'RESUMING_PATROL',
};

/**
 * Ahmedabad Traffic Police AI:
 * Patrols mapped arterial roads with flashing red/blue lightbars
 * and enforces rules when enabled in City Drive / Career modes.
 */
export function createPoliceAI(scene, pool, nodes) {
  const units = [];
  if (!pool?.length) return { update: () => ({ state: POLICE_STATES.PATROLLING, nearby: false }) };

  function buildPoliceCarMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.72, 4.4),
      new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.45 })
    );
    body.position.y = 0.65;
    body.castShadow = true;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.58, 0.54, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x1e2c3a, roughness: 0.2 })
    );
    cabin.position.set(0, 1.26, -0.2);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.88, 0.16, 4.42),
      new THREE.MeshStandardMaterial({ color: 0x184899, roughness: 0.5 })
    );
    stripe.position.y = 0.68;
    const redBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.26),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b })
    );
    redBar.position.set(0.28, 1.6, -0.2);
    const blueBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.26),
      new THREE.MeshBasicMaterial({ color: 0x2b7bff })
    );
    blueBar.position.set(-0.28, 1.6, -0.2);

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.88 });
    for (const [wx, wz] of [
      [-0.86, 1.35],
      [0.86, 1.35],
      [-0.86, -1.35],
      [0.86, -1.35],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.32, wz);
      g.add(w);
    }

    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), hlMat);
      hl.position.set(sx, 0.62, 2.2);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), tlMat);
      tl.position.set(sx, 0.62, -2.2);
      g.add(hl, tl);
    }

    g.add(body, cabin, stripe, redBar, blueBar);

    if (typeof window !== 'undefined') {
      loadGlbOnce('/models/vehicles/traffic/emergency/2013_ford_shelby_gt500_-_patrol.glb')
        .then((glbScene) => {
          const clone = normalizeVehicleClone(glbScene, 4.78, false);
          g.children.forEach((c) => {
            if (c !== redBar && c !== blueBar) c.visible = false;
          });
          redBar.scale.setScalar(0.55);
          blueBar.scale.setScalar(0.55);
          redBar.position.set(0.2, 1.48, -0.15);
          blueBar.position.set(-0.2, 1.48, -0.15);
          g.add(clone);
        })
        .catch(() => {});
    }

    return { g, redBar, blueBar };
  }

  const unitCount = Math.min(4, pool.length);
  for (let k = 0; k < unitCount; k++) {
    const p = pool[Math.floor((k * pool.length) / unitCount)];
    const { g, redBar, blueBar } = buildPoliceCarMesh();
    scene.add(g);
    units.push({
      p,
      i: 0,
      n: 1,
      t: Math.random(),
      speed: 11.5,
      m: g,
      redBar,
      blueBar,
      aiState: POLICE_STATES.PATROLLING,
      stateTimer: 0,
      warningsIssued: 0,
    });
  }

  function update(dt, nowMs, playerState, { enforcementEnabled = true, onChallan, onWarning } = {}) {
    const blink = Math.floor(nowMs / 220) % 2 === 0;
    let closestDist = Infinity;
    let activeUnitState = POLICE_STATES.PATROLLING;

    for (const u of units) {
      u.redBar.visible = blink;
      u.blueBar.visible = !blink;

      const a = u.p.q[u.i];
      const b = u.p.q[u.n];
      const len = a.distanceTo(b) || 0.1;
      const dx = (b.x - a.x) / len;
      const dz = (b.y - a.y) / len;
      const off = u.p.w * 0.22;
      const x = a.x + (b.x - a.x) * u.t + dz * off;
      const z = a.y + (b.y - a.y) * u.t - dx * off;

      u.m.position.set(x, 0, z);
      u.m.rotation.y = Math.atan2(dx, dz);

      const dist = Math.hypot(x - playerState.position.x, z - playerState.position.z);
      if (dist < closestDist) closestDist = dist;

      // Police AI state machine
      if (enforcementEnabled && dist < 85) {
        if (u.aiState === POLICE_STATES.PATROLLING) {
          u.aiState = POLICE_STATES.OBSERVING;
        } else if (u.aiState === POLICE_STATES.OBSERVING && playerState.speedKmh > 65) {
          u.aiState = POLICE_STATES.DETECTING_VIOLATION;
          u.stateTimer = 1.0;
        } else if (u.aiState === POLICE_STATES.DETECTING_VIOLATION) {
          u.stateTimer -= dt;
          if (u.stateTimer <= 0) {
            if (u.warningsIssued === 0) {
              u.warningsIssued += 1;
              u.aiState = POLICE_STATES.ISSUING_WARNING;
              u.stateTimer = 4.0;
              onWarning?.('Traffic Police: Slow down! Speeding observed.');
            } else {
              u.aiState = POLICE_STATES.ISSUING_CHALLAN;
              u.stateTimer = 6.0;
              onChallan?.('Traffic Police Challan: Repeated Speeding (-75)');
            }
          }
        } else if (
          u.aiState === POLICE_STATES.ISSUING_WARNING ||
          u.aiState === POLICE_STATES.ISSUING_CHALLAN
        ) {
          u.stateTimer -= dt;
          if (u.stateTimer <= 0) u.aiState = POLICE_STATES.RESUMING_PATROL;
        } else if (u.aiState === POLICE_STATES.RESUMING_PATROL) {
          u.aiState = POLICE_STATES.PATROLLING;
        }
      } else {
        u.aiState = POLICE_STATES.PATROLLING;
      }

      if (dist < 85) activeUnitState = u.aiState;

      u.t += (u.speed * dt) / len;
      if (u.t >= 1) {
        u.t = 0;
        const at = u.n;
        const dir = u.n - u.i;
        const opts = (nodes[`${b.x},${b.y}`] || []).filter((e) => e[0] !== u.p);
        if (opts.length && (Math.random() < 0.3 || !u.p.q[at + dir])) {
          const [np, ni] = opts[(Math.random() * opts.length) | 0];
          u.p = np;
          u.i = ni;
          u.n = !np.q[ni + 1] ? ni - 1 : !np.q[ni - 1] || Math.random() < 0.5 ? ni + 1 : ni - 1;
        } else {
          u.i = at;
          u.n = u.p.q[at + dir] ? at + dir : at - dir;
        }
      }
    }

    return {
      state: activeUnitState,
      nearby: closestDist < 85,
    };
  }

  return {
    update,
  };
}
