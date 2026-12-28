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
  let customInterior = null;
  let isSampleDemo = true;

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
  }

  function loadPropertyInterior(proj) {
    clearCustomInterior();
    if (proj?.interiorModelUrl) {
      demoGroup.visible = false;
      isSampleDemo = false;
      const loader = new GLTFLoader();
      loader.load(
        proj.interiorModelUrl,
        (gltf) => {
          customInterior = gltf.scene;
          flatScene.add(customInterior);
        },
        undefined,
        () => {
          demoGroup.visible = true;
          isSampleDemo = true;
        }
      );
    } else {
      demoGroup.visible = true;
      isSampleDemo = true;
    }
    fx = -1;
    fz = 1;
    yaw = 2.4;
  }

  const isFree = (x, z) =>
    !isSampleDemo || !walls.some((w) => Math.abs(x - w[0]) < w[2] && Math.abs(z - w[1]) < w[3]);

  return {
    scene: flatScene,
    rooms: DEMO_ROOMS,
    loadPropertyInterior,
    isUsingSampleDemo: () => isSampleDemo,
    jumpToRoom(roomId) {
      const r = DEMO_ROOMS.find((rm) => rm.id === roomId);
      if (!r) return;
      fx = r.x;
      fz = r.z;
      yaw = r.yaw;
    },
    resetPose() {
      fx = -1;
      fz = 1;
      yaw = 2.4;
    },
    addYaw(delta) {
      yaw += delta;
    },
    update(dt, go, turn, camera) {
      yaw += turn * 2 * dt;
      const nx = fx + Math.sin(yaw) * go * 2.5 * dt;
      const nz = fz + Math.cos(yaw) * go * 2.5 * dt;
      if (isFree(nx, fz)) fx = nx;
      if (isFree(fx, nz)) fz = nz;
      camera.position.set(fx, 1.6, fz);
      camera.lookAt(fx + Math.sin(yaw), 1.5, fz + Math.cos(yaw));
    },
  };
}
