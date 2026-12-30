import * as THREE from 'three';

/**
 * Deterministic, clearly labeled SIMULATED roadside construction/work-zone cones.
 * Placed only on outer shoulders of wide roads (w >= 14) so GPS routes are never blocked.
 */
export function createSimulatedRoadEvents(scene, paths = [], solid = null) {
  const group = new THREE.Group();
  group.name = 'vrahm-simulated-road-events';
  scene.add(group);

  const wide = paths.filter((p) => p.w >= 14 && p.q.length >= 2 && p.layer === 0);
  const events = [];

  const coneGeo = new THREE.ConeGeometry(0.24, 0.65, 6);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 });
  const barGeo = new THREE.BoxGeometry(1.8, 0.28, 0.14);
  const barMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });

  for (let i = 0; i < wide.length && events.length < 4; i += Math.max(1, Math.floor(wide.length / 4))) {
    const p = wide[i];
    const a = p.q[0];
    const b = p.q[1];
    const len = a.distanceTo(b) || 1;
    if (len < 32) continue;
    const dx = (b.x - a.x) / len;
    const dz = (b.y - a.y) / len;
    const ang = Math.atan2(dx, dz);

    // Outer shoulder offset (keeps inner lanes open for traffic & GPS route)
    const sx = a.x + dx * 18 + dz * (p.w * 0.44);
    const sz = a.y + dz * 18 - dx * (p.w * 0.44);
    if (solid && solid(sx, sz)) continue;

    const eg = new THREE.Group();
    for (let c = -2; c <= 2; c += 2) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(0, 0.32, c * 1.4);
      eg.add(cone);
    }
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(0, 0.6, 0);
    eg.add(bar);
    eg.position.set(sx, 0.06, sz);
    eg.rotation.y = ang;
    group.add(eg);

    events.push({
      id: `sim-roadwork-${events.length + 1}`,
      label: 'Simulated Shoulder Roadwork (Right/Outer Lane)',
      simulated: true,
      x: sx,
      z: sz,
    });
  }

  let enabled = true;
  function setEnabled(flag) {
    enabled = Boolean(flag);
    group.visible = enabled;
  }

  return {
    events,
    setEnabled,
    isEnabled: () => enabled,
  };
}
