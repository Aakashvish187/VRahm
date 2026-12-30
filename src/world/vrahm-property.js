// VRAHM property kit: showcase model, parking detection, flat walkthrough.
// Usage: const kit = createPropertyKit(THREE);   (works with any recent three.js)
export function createPropertyKit(THREE) {
  function prepare(root) {               // no env map in most mobile scenes, so keep metalness low
    root.traverse(o => { if (o.isMesh) { o.material.metalness = Math.min(o.material.metalness, 0.1); o.material.side = THREE.DoubleSide; } });
    return root;
  }

  // group = loaded exterior placed in your world; meta = satellite_greens.json
  function createProperty(group, meta) {
    const inv = new THREE.Matrix4(), v = new THREE.Vector3();
    function toLocal(world) { group.updateMatrixWorld(); inv.copy(group.matrixWorld).invert(); return v.copy(world).applyMatrix4(inv); }
    return {
      // returns the slot when the car is inside it and (almost) stopped, else null
      parkedSlot(carWorldPos, speed) {
        if (Math.abs(speed) > 0.5) return null;
        const p = toLocal(carWorldPos);
        return meta.slots.find(s => Math.abs(p.x - s.x) < 1.0 && Math.abs(p.z - s.z) < 2.0) || null;
      },
      // circle vs boxes; call with the car's next position and block the move if true
      hits(carWorldPos, radius = 1.1) {
        const p = toLocal(carWorldPos);
        return meta.colliders.some(([x0, x1, z0, z1]) => {
          const dx = p.x - Math.max(x0, Math.min(p.x, x1)), dz = p.z - Math.max(z0, Math.min(p.z, z1));
          return dx * dx + dz * dz < radius * radius;
        });
      }
    };
  }

  // flat = loaded sample_flat_3bhk.glb added to its own THREE.Scene
  function createWalkthrough(camera, meta) {
    const EYE = 1.6, SPEED = 3.2;
    let room = meta.rooms[0], path = [], yaw = 0, pitch = 0, wantYaw = null;
    camera.rotation.order = 'YXZ';
    function place(p) { camera.position.set(p[0], EYE, p[1]); }
    return {
      get room() { return room; },
      start() { room = meta.rooms[0]; path = []; place(room.pos); yaw = room.yaw * Math.PI / 180; pitch = -0.14; wantYaw = null; },
      goTo(id) {
        const next = meta.rooms.find(r => r.id === id);
        if (!next || (next === room && !path.length)) return;
        const here = [camera.position.x, camera.position.z];
        // go back to the passage along the current room's route (never through a wall), then in
        const back = room.via.slice(0, -1).reverse();
        path = path.length ? [...path, ...back, ...next.via] : [here, ...back, ...next.via].slice(1);
        room = next;
      },
      look(dx, dy) { wantYaw = null; yaw += dx * 0.005; pitch = Math.max(-1, Math.min(1, pitch + dy * 0.004)); },
      update(dt) {
        let step = SPEED * dt;
        while (path.length && step > 0) {
          const [tx, tz] = path[0], dx = tx - camera.position.x, dz = tz - camera.position.z, d = Math.hypot(dx, dz);
          if (d <= step) { place(path.shift()); step -= d; if (!path.length) wantYaw = room.yaw * Math.PI / 180; }
          else { camera.position.x += dx / d * step; camera.position.z += dz / d * step; wantYaw = Math.atan2(-dx, -dz); step = 0; }
        }
        if (wantYaw !== null) {
          const diff = Math.atan2(Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw));
          yaw += diff * Math.min(1, dt * 6);
        }
        camera.rotation.set(pitch, yaw, 0);
      }
    };
  }
  return { prepare, createProperty, createWalkthrough };
}
