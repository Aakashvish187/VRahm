import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addBox } from '../entities/vehicles.js';

const DEMO_ROOMS = [
  { id: 'entrance', label: 'Entrance', x: -1, z: 1, yaw: 2.4 },
  { id: 'living', label: 'Living Room', x: -2.8, z: 2.4, yaw: 3.0 },
  { id: 'dining', label: 'Dining', x: -1.5, z: -0.6, yaw: 2.2 },
  { id: 'kitchen', label: 'Kitchen', x: -3.2, z: -2.5, yaw: 3.1 },
  { id: 'bedroom1', label: 'Master Bedroom', x: 3.2, z: -2.2, yaw: 1.5 },
  { id: 'bedroom2', label: 'Bedroom 2', x: 3.2, z: 2.2, yaw: 1.5 },
  { id: 'balcony', label: 'Balcony', x: 0.2, z: 3.2, yaw: 0.0 },
];

/**
 * First-person Property Interior Walkthrough.
 * Supports builder-uploaded interior GLB models when supplied, or clearly labeled
 * SAMPLE DEMONSTRATION INTERIOR with room quick-jumps and collision walls.
 */
export function createFlatTour() {
  const flatScene = new THREE.Scene();
  flatScene.background = new THREE.Color(0xbfd8ea);
  flatScene.add(new THREE.HemisphereLight(0xffffff, 0x667066, 0.9));
  const dir = new THREE.DirectionalLight(0xffffff, 0.65);
  dir.position.set(4, 8, 3);
  flatScene.add(dir);

  const demoGroup = new THREE.Group();
  flatScene.add(demoGroup);

  const walls = [];
  function solidBox(w, h, d, c, x, z, y) {
    addBox(demoGroup, w, h, d, c, x, y || h / 2, z, false);
    walls.push([x, z, w / 2 + 0.25, d / 2 + 0.25]);
  }

  // Sample Demo Floor & Walls
  addBox(demoGroup, 11, 0.1, 8, 0xd8c3a0, 0, -0.05, 0, false);
  [
    [11, 0.2, 0, -4],
    [11, 0.2, 0, 4],
    [0.2, 8, -5.5, 0],
    [0.2, 8, 5.5, 0],
    [0.2, 1.2, 0.5, -3.4],
    [0.2, 3, 0.5, 0],
    [0.2, 1.2, 0.5, 3.4],
    [2, 0.2, 1.5, 0],
    [2, 0.2, 4.5, 0],
  ].forEach(([w, d, x, z]) => solidBox(w, 2.8, d, 0xf3efe6, x, z));

  // Sample Demo Furniture
  solidBox(2.6, 0.8, 0.9, 0x3d6b8c, -3, 3.3);
  solidBox(1.2, 0.4, 0.7, 0x7a5536, -3, 1.8);
  solidBox(2, 1, 0.1, 0x111111, -3, -0.2, 1.2);
  solidBox(3, 0.9, 0.6, 0x9aa5a0, -3.8, -3.6);
  solidBox(1.4, 0.75, 0.9, 0x7a5536, -1.5, -2);
  solidBox(1.8, 0.55, 2.1, 0xb5533c, 4.3, -2.6);
  solidBox(0.6, 2, 1.8, 0x8a6a50, 1, -2);
  solidBox(1.8, 0.55, 2.1, 0x4f7d5c, 4.3, 2.6);
  solidBox(1.4, 0.75, 0.6, 0x8a6a50, 1.6, 3.5);

  let fx = -1;
  let fz = 1;
  let yaw = 2.4;
  let pitch = 0;
  let customInterior = null;
  let isSampleDemo = true;
  let walkthroughMeta = null;
  let activeRooms = DEMO_ROOMS;
  let pathQueue = [];
  let onArrivalCb = null;

  function clearCustomInterior() {
    if (customInterior) {
      flatScene.remove(customInterior);
      customInterior.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            m.map?.dispose?.();
            m.dispose?.();
          });
        }
      });
      customInterior = null;
    }
    walkthroughMeta = null;
    activeRooms = DEMO_ROOMS;
    pathQueue = [];
    onArrivalCb = null;
  }

  function yawToward(fromPos, toPos) {
    const dx = toPos[0] - fromPos[0];
    const dz = toPos[1] - fromPos[1];
    if (Math.hypot(dx, dz) < 1e-4) return yaw;
    return Math.atan2(dx, dz);
  }

  function startWalkthroughMeta(meta) {
    walkthroughMeta = meta;
    const roomsList = meta?.rooms;
    if (!roomsList?.length) return;
    activeRooms = roomsList.map((r) => ({
      id: r.id,
      label: r.label,
      pos: r.pos,
      yawDeg: r.yaw ?? 0,
      via: r.via || [],
      x: r.pos[0],
      z: r.pos[1],
      yaw: ((r.yaw ?? 0) * Math.PI) / 180,
    }));
    const first = activeRooms[0];
    fx = first.pos[0];
    fz = first.pos[1];
    yaw = first.yaw;
    pitch = 0;
    pathQueue = [];
  }

  function loadPropertyInterior(proj, onMetaLoaded) {
    clearCustomInterior();
    if (proj?.interiorModelUrl) {
      demoGroup.visible = false;
      isSampleDemo = false;
      const loader = new GLTFLoader();
      loader.load(
        proj.interiorModelUrl,
        (gltf) => {
          customInterior = gltf.scene;
          customInterior.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          flatScene.add(customInterior);
        },
        undefined,
        () => {
          demoGroup.visible = true;
          isSampleDemo = true;
        }
      );

      if (proj.walkthroughMetaUrl) {
        fetch(proj.walkthroughMetaUrl)
          .then((r) => (r.ok ? r.json() : null))
          .then((meta) => {
            if (meta?.rooms?.length) {
              startWalkthroughMeta(meta);
              if (onMetaLoaded) onMetaLoaded(activeRooms);
            }
          })
          .catch(() => {});
      }
    } else {
      demoGroup.visible = true;
      isSampleDemo = true;
    }
    fx = -1;
    fz = 1;
    yaw = 2.4;
    pitch = 0;
    pathQueue = [];
  }

  const isFree = (x, z) =>
    !isSampleDemo || !walls.some((w) => Math.abs(x - w[0]) < w[2] && Math.abs(z - w[1]) < w[3]);

  function goToRoom(roomId, onArrive) {
    const r = activeRooms.find((rm) => rm.id === roomId);
    if (!r) return;
    if (walkthroughMeta?.rooms?.length && r.pos) {
      pathQueue = [...(r.via || []).map((p) => [...p]), [...r.pos]];
      onArrivalCb = () => {
        yaw = r.yaw ?? 0;
        pitch = 0;
        if (onArrive) onArrive(r);
      };
    } else {
      fx = r.x;
      fz = r.z;
      yaw = r.yaw;
      pitch = 0;
      if (onArrive) onArrive(r);
    }
  }

  return {
    scene: flatScene,
    get rooms() {
      return activeRooms;
    },
    getRooms: () => activeRooms,
    loadPropertyInterior,
    unloadInterior: clearCustomInterior,
    isUsingSampleDemo: () => isSampleDemo,
    isWalkthroughMode: () => Boolean(walkthroughMeta?.rooms?.length),
    goToRoom,
    jumpToRoom(roomId) {
      goToRoom(roomId);
    },
    resetPose() {
      if (walkthroughMeta?.rooms?.length && activeRooms.length) {
        const first = activeRooms[0];
        fx = first.pos[0];
        fz = first.pos[1];
        yaw = first.yaw ?? 0;
      } else {
        fx = -1;
        fz = 1;
        yaw = 2.4;
      }
      pitch = 0;
      pathQueue = [];
    },
    look(dx, dy) {
      yaw -= dx * 0.0045;
      pitch = Math.max(-0.85, Math.min(0.85, pitch - dy * 0.0045));
    },
    addYaw(delta) {
      yaw += delta;
    },
    update(dt, go, turn, camera) {
      const eyeY = walkthroughMeta?.walkthrough?.eyeHeight || 1.6;
      if (pathQueue.length > 0 && Math.abs(go) < 0.05 && Math.abs(turn) < 0.05) {
        const target = pathQueue[0];
        const dx = target[0] - fx;
        const dz = target[1] - fz;
        const dist = Math.hypot(dx, dz);
        const step = 3.2 * dt;
        if (dist <= step + 0.05) {
          fx = target[0];
          fz = target[1];
          pathQueue.shift();
          if (pathQueue.length === 0 && onArrivalCb) {
            const cb = onArrivalCb;
            onArrivalCb = null;
            cb();
          }
        } else {
          fx += (dx / dist) * step;
          fz += (dz / dist) * step;
          yaw = Math.atan2(dx, dz);
        }
      } else {
        if (Math.abs(go) > 0.05 || Math.abs(turn) > 0.05) pathQueue = [];
        yaw += turn * 2 * dt;
        const nx = fx + Math.sin(yaw) * go * 2.5 * dt;
        const nz = fz + Math.cos(yaw) * go * 2.5 * dt;
        if (isFree(nx, fz)) fx = nx;
        if (isFree(fx, nz)) fz = nz;
      }
      camera.position.set(fx, eyeY, fz);
      const lookDist = Math.cos(pitch);
      camera.lookAt(
        fx + Math.sin(yaw) * lookDist,
        eyeY + Math.sin(pitch),
        fz + Math.cos(yaw) * lookDist
      );
    },
  };
}
