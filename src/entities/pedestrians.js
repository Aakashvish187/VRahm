import * as THREE from 'three';

const PED_COUNTS = {
  low: 25,
  normal: 55,
  heavy: 95,
};

const SHIRT_COLORS = [0x3d6b8c, 0xc95b3c, 0xf2e6d0, 0x3f7a58, 0xc9a24d, 0x7a4e6d];

/**
 * Low-cost animated 3D pedestrians walking along major road sidewalks.
 */
export function createPedestrianSystem(scene, paths, solid) {
  const sidewalkPaths = paths.filter((p) => p.w >= 10 && p.q.length >= 2);
  if (!sidewalkPaths.length) {
    return { setDensity: () => {}, getVisibleCount: () => 0, update: () => {} };
  }

  const headGeo = new THREE.SphereGeometry(0.14, 6, 6);
  const torsoGeo = new THREE.BoxGeometry(0.36, 0.56, 0.2);
  const legGeo = new THREE.BoxGeometry(0.13, 0.52, 0.14);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb88662, roughness: 0.8 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x242a32, roughness: 0.85 });
  const shirtMats = SHIRT_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));

  const peds = [];
  const MAX_PEDS = PED_COUNTS.heavy;

  for (let k = 0; k < MAX_PEDS; k++) {
    const p = sidewalkPaths[(Math.random() * sidewalkPaths.length) | 0];
    const i = (Math.random() * (p.q.length - 1)) | 0;
    const g = new THREE.Group();

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.48;
    const torso = new THREE.Mesh(torsoGeo, shirtMats[k % shirtMats.length]);
    torso.position.y = 1.05;
    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(0.09, 0.5, 0);
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(-0.09, 0.5, 0);
    g.add(head, torso, legL, legR);
    scene.add(g);

    peds.push({
      m: g,
      legL,
      legR,
      p,
      i,
      dir: Math.random() < 0.5 ? 1 : -1,
      side: Math.random() < 0.5 ? 1 : -1,
      t: Math.random(),
      speed: 1.15 + Math.random() * 0.45,
      phase: Math.random() * 6.28,
    });
  }

  let densityMode = 'normal';
  let visibleCount = 0;
  let timeOfDayScale = 1.0;

  function setDensity(mode) {
    if (PED_COUNTS[mode]) densityMode = mode;
  }

  function setTimeOfDayScale(scale) {
    timeOfDayScale = Math.max(0.25, Math.min(1.25, Number(scale) || 1.0));
  }

  function update(dt, playerPos) {
    const isMobPed = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
    const rawMax = Math.max(10, Math.round(PED_COUNTS[densityMode] * timeOfDayScale));
    const activeMax = isMobPed ? Math.min(18, rawMax) : rawMax;
    visibleCount = 0;

    for (let idx = 0; idx < peds.length; idx++) {
      const ped = peds[idx];
      if (idx >= activeMax) {
        ped.m.visible = false;
        continue;
      }

      const a = ped.p.q[ped.i];
      const nextIdx = ped.i + ped.dir;
      const b = ped.p.q[nextIdx];
      if (!a || !b) {
        ped.dir *= -1;
        continue;
      }

      const len = a.distanceTo(b) || 1;
      const dx = (b.x - a.x) / len;
      const dz = (b.y - a.y) / len;
      const swOff = (ped.p.w * 0.5 + 1.05) * ped.side;
      const x = a.x + (b.x - a.x) * ped.t + dz * swOff;
      const z = a.y + (b.y - a.y) * ped.t - dx * swOff;

      const dSq = (x - playerPos.x) ** 2 + (z - playerPos.z) ** 2;
      if (dSq > 240 * 240 || (solid && solid(x, z))) {
        ped.m.visible = false;
        // Still progress slowly
        ped.t += (ped.speed * dt) / len;
        if (ped.t >= 1) {
          ped.t = 0;
          ped.i = nextIdx;
          if (!ped.p.q[ped.i + ped.dir]) ped.dir *= -1;
        }
        continue;
      }

      ped.m.visible = true;
      visibleCount++;
      ped.m.position.set(x, 0.08, z);
      ped.m.rotation.y = Math.atan2(dx, dz);

      // Pause if player car is very close or waiting briefly at street corners
      const waitingAtCorner = ped.t > 0.94 && ((ped.phase + idx) % 14) < 3.5;
      const stopped = dSq < 6.5 * 6.5 || waitingAtCorner;
      if (!stopped) {
        ped.phase += dt * 7.5;
        ped.legL.rotation.x = Math.sin(ped.phase) * 0.45;
        ped.legR.rotation.x = -Math.sin(ped.phase) * 0.45;
        ped.t += (ped.speed * dt) / len;
        if (ped.t >= 1) {
          ped.t = 0;
          ped.i = nextIdx;
          if (!ped.p.q[ped.i + ped.dir]) ped.dir *= -1;
        }
      } else {
        ped.legL.rotation.x = 0;
        ped.legR.rotation.x = 0;
      }
    }
  }

  return {
    setDensity,
    setTimeOfDayScale,
    getVisibleCount: () => visibleCount,
    getVisiblePositions: () =>
      peds.filter((p) => p.m.visible).map((p) => p.m.position),
    update,
  };
}
