import * as THREE from 'three';
import { loadGlbOnce, normalizeVehicleClone } from './vehicleModelLoader.js';

const matCache = new Map();
const geoCache = new Map();

// Shared traffic headlight & taillight materials controlled by TimeOfDay
const trafficHeadlightMat = new THREE.MeshStandardMaterial({
  color: 0xfff8e2,
  emissive: 0xffe8a3,
  emissiveIntensity: 0.25,
  roughness: 0.2,
});
const trafficTaillightMat = new THREE.MeshStandardMaterial({
  color: 0x99111a,
  emissive: 0xff2222,
  emissiveIntensity: 0.2,
  roughness: 0.3,
});
const emergencyRedMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
const emergencyBlueMat = new THREE.MeshBasicMaterial({ color: 0x2b7bff });
const emergencyOffMat = new THREE.MeshBasicMaterial({ color: 0x22262b });

export function setTrafficNightLights(isNight) {
  trafficHeadlightMat.emissiveIntensity = isNight ? 2.2 : 0.25;
  trafficTaillightMat.emissiveIntensity = isNight ? 1.8 : 0.2;
}

function getMat(color, opts = {}) {
  const key = `${color}_${opts.roughness ?? 0.55}_${opts.metalness ?? 0.2}`;
  if (!matCache.has(key)) {
    matCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts.roughness ?? 0.55,
        metalness: opts.metalness ?? 0.2,
      })
    );
  }
  return matCache.get(key);
}

function getBoxGeo(w, h, d) {
  const key = `b_${w}_${h}_${d}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}

function getWheelGeo(r, w) {
  const key = `w_${r}_${w}`;
  if (!geoCache.has(key)) {
    const g = new THREE.CylinderGeometry(r, r, w, 12);
    g.rotateZ(Math.PI / 2);
    geoCache.set(key, g);
  }
  return geoCache.get(key);
}

function addBox(group, w, h, d, color, x, y, z, opts) {
  const mesh = new THREE.Mesh(getBoxGeo(w, h, d), getMat(color, opts));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function addWheel(group, r, w, x, y, z) {
  const mesh = new THREE.Mesh(getWheelGeo(r, w), getMat(0x16181b, { roughness: 0.85, metalness: 0.05 }));
  mesh.position.set(x, y, z);
  group.add(mesh);
}

function addLights(group, halfW, frontZ, rearZ, y = 0.55) {
  for (const sx of [-halfW, halfW]) {
    const hl = new THREE.Mesh(getBoxGeo(0.22, 0.12, 0.08), trafficHeadlightMat);
    hl.position.set(sx, y, frontZ);
    const tl = new THREE.Mesh(getBoxGeo(0.22, 0.12, 0.08), trafficTaillightMat);
    tl.position.set(sx, y, rearZ);
    group.add(hl, tl);
  }
}

export const TRAFFIC_TYPES = {
  hatchback: {
    length: 3.8, width: 1.7, maxSpeed: 13.5, accel: 4.5, decel: 9.0,
    canOvertake: true, laneBias: 0.25, colors: [0xd9dfe6, 0x3b6998, 0xb83b3b, 0x6f7780],
  },
  sedan: {
    length: 4.4, width: 1.76, maxSpeed: 15.0, accel: 4.8, decel: 9.5,
    canOvertake: true, laneBias: 0.22, colors: [0xe8ecf0, 0x2c3844, 0x8e99a4],
  },
  suv: {
    length: 4.5, width: 1.88, maxSpeed: 14.5, accel: 4.2, decel: 8.5,
    canOvertake: true, laneBias: 0.2, colors: [0x222629, 0xf2f0ea, 0x4b5848],
  },
  motorcycle: {
    length: 1.95, width: 0.7, maxSpeed: 14.0, accel: 6.0, decel: 10.5,
    canOvertake: true, laneBias: 0.36, colors: [0x1c1e22, 0x9b2226, 0x1d4e89],
  },
  scooter: {
    length: 1.8, width: 0.68, maxSpeed: 11.5, accel: 4.8, decel: 9.5,
    canOvertake: true, laneBias: 0.38, colors: [0xe5e5e5, 0x3b6e8c, 0x6e473b],
  },
  auto: {
    length: 2.6, width: 1.38, maxSpeed: 10.0, accel: 3.6, decel: 8.0,
    canOvertake: true, laneBias: 0.34, colors: [0x246a35],
  },
  bus: {
    length: 9.2, width: 2.45, maxSpeed: 9.5, accel: 2.2, decel: 6.0,
    canOvertake: false, laneBias: 0.24, colors: [0xc0392b, 0x1d5b9b],
  },
  truck: {
    length: 7.4, width: 2.35, maxSpeed: 9.0, accel: 2.0, decel: 5.5,
    canOvertake: false, laneBias: 0.24, colors: [0xd48c2a, 0x3c5a75],
  },
  van: {
    length: 4.6, width: 1.82, maxSpeed: 12.0, accel: 3.4, decel: 7.8,
    canOvertake: false, laneBias: 0.26, colors: [0xf4f2ec, 0xd99b26],
  },
  police: {
    length: 4.4, width: 1.85, maxSpeed: 16.5, accel: 5.5, decel: 10.5,
    canOvertake: true, laneBias: 0.2, isEmergency: true, colors: [0xf4f6f8],
  },
  ambulance: {
    length: 4.8, width: 1.9, maxSpeed: 16.0, accel: 5.0, decel: 9.5,
    canOvertake: true, laneBias: 0.2, isEmergency: true, colors: [0xf7f8fa],
  },
};

export function createTrafficVehicleMesh(type, variantIdx = 0) {
  const spec = TRAFFIC_TYPES[type];
  const color = spec.colors[variantIdx % spec.colors.length];
  const g = new THREE.Group();

  if (type === 'hatchback' || type === 'sedan' || type === 'suv' || type === 'police') {
    const isSedan = type === 'sedan';
    const isSuv = type === 'suv' || type === 'police';
    const bodyLen = isSedan ? 4.3 : isSuv ? 4.4 : 3.7;
    const h = isSuv ? 0.62 : 0.5;
    addBox(g, 1.68, h, bodyLen, color, 0, 0.5, 0);
    addBox(g, 1.44, 0.46, isSuv ? 2.4 : 1.95, 0x22303c, 0, isSuv ? 1.06 : 0.96, -0.2);
    addBox(g, 1.46, 0.08, isSuv ? 2.2 : 1.55, color, 0, isSuv ? 1.32 : 1.22, -0.24);
    for (const sx of [-0.76, 0.76]) {
      addWheel(g, 0.3, 0.2, sx, 0.3, bodyLen * 0.31);
      addWheel(g, 0.3, 0.2, sx, 0.3, -bodyLen * 0.31);
    }
    addLights(g, 0.62, bodyLen / 2 + 0.02, -bodyLen / 2 - 0.02, 0.56);
    if (type === 'police') {
      addBox(g, 1.7, 0.16, bodyLen + 0.02, 0x184899, 0, 0.55, 0);
      const rBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyRedMat);
      rBar.position.set(0.26, 1.44, -0.2);
      const bBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyBlueMat);
      bBar.position.set(-0.26, 1.44, -0.2);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
  } else if (type === 'motorcycle' || type === 'scooter') {
    const isScoot = type === 'scooter';
    addBox(g, isScoot ? 0.4 : 0.3, 0.46, 1.45, color, 0, 0.56, 0);
    addBox(g, 0.52, 0.12, 0.12, 0x33383d, 0, 0.92, 0.48);
    addBox(g, 0.42, 0.6, 0.36, isScoot ? 0x3f6e58 : 0x2a4d7a, 0, 1.2, -0.12);
    addBox(g, 0.25, 0.25, 0.26, isScoot ? 0xeeeeee : 0x1c1e22, 0, 1.62, -0.08);
    addWheel(g, isScoot ? 0.2 : 0.26, 0.12, 0, 0.24, 0.6);
    addWheel(g, isScoot ? 0.2 : 0.26, 0.12, 0, 0.24, -0.6);
    addLights(g, 0, 0.74, -0.74, 0.72);
  } else if (type === 'auto') {
    addBox(g, 1.3, 0.7, 2.35, color, 0, 0.58, 0);
    addBox(g, 1.24, 0.68, 1.75, 0x1c2529, 0, 1.26, -0.15);
    addBox(g, 1.36, 0.18, 2.1, 0xf2c21a, 0, 1.7, -0.1);
    addWheel(g, 0.22, 0.16, 0, 0.22, 0.95);
    addWheel(g, 0.22, 0.16, -0.65, 0.22, -0.85);
    addWheel(g, 0.22, 0.16, 0.65, 0.22, -0.85);
    addLights(g, 0.45, 1.2, -1.2, 0.58);
  } else if (type === 'bus') {
    addBox(g, 2.42, 2.35, 9.1, color, 0, 1.55, 0);
    addBox(g, 2.45, 0.68, 8.2, 0x243442, 0, 1.95, 0.1);
    addBox(g, 2.44, 0.25, 9.12, 0xf4f1e8, 0, 2.75, 0);
    for (const sx of [-1.15, 1.15]) {
      addWheel(g, 0.45, 0.28, sx, 0.45, 2.9);
      addWheel(g, 0.45, 0.28, sx, 0.45, -3.0);
    }
    addLights(g, 0.92, 4.56, -4.56, 0.8);
  } else if (type === 'truck') {
    addBox(g, 2.25, 1.65, 2.1, color, 0, 1.25, 2.45);
    addBox(g, 2.05, 0.65, 0.15, 0x243442, 0, 1.62, 3.48);
    addBox(g, 2.34, 2.1, 4.9, 0x8d6e4c, 0, 1.55, -1.15);
    for (const sx of [-1.1, 1.1]) {
      addWheel(g, 0.44, 0.28, sx, 0.44, 2.5);
      addWheel(g, 0.44, 0.28, sx, 0.44, 0.2);
      addWheel(g, 0.44, 0.28, sx, 0.44, -2.4);
    }
    addLights(g, 0.85, 3.52, -3.62, 0.78);
  } else if (type === 'van' || type === 'ambulance') {
    addBox(g, 1.78, 1.48, 4.4, color, 0, 1.04, 0);
    addBox(g, 1.65, 0.54, 1.1, 0x263440, 0, 1.38, 1.55);
    for (const sx of [-0.84, 0.84]) {
      addWheel(g, 0.32, 0.22, sx, 0.32, 1.45);
      addWheel(g, 0.32, 0.22, sx, 0.32, -1.45);
    }
    addLights(g, 0.66, 2.22, -2.22, 0.62);
    if (type === 'ambulance') {
      addBox(g, 1.82, 0.16, 4.42, 0xd9383a, 0, 0.9, 0);
      const rBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyRedMat);
      rBar.position.set(0.28, 1.86, 1.2);
      const bBar = new THREE.Mesh(getBoxGeo(0.42, 0.14, 0.24), emergencyBlueMat);
      bBar.position.set(-0.28, 1.86, 1.2);
      g.add(rBar, bBar);
      g.userData.emergencyBars = [rBar, bBar];
    }
  }

  if (type === 'sedan' && typeof window !== 'undefined') {
    loadGlbOnce('/models/vehicles/traffic/honda_city_2017.glb')
      .then((scene) => {
        const clone = normalizeVehicleClone(scene, 4.35, false);
        g.children.forEach((c) => (c.visible = false));
        g.add(clone);
      })
      .catch(() => {});
  } else if ((type === 'hatchback' || type === 'suv' || type === 'van') && typeof window !== 'undefined') {
    const packNames = {
      hatchback: ['The Unicorn', 'The Pantheress'],
      suv: ['The Icebreaker', 'The Pacific'],
      van: ['The Hollow'],
    }[type];
    const targetLen = type === 'van' ? 4.5 : type === 'suv' ? 4.4 : 3.75;
    const pickName = packNames[variantIdx % packNames.length];
    loadGlbOnce('/models/vehicles/packs/ultimate_low-poly_car_pack_3.glb')
      .then((packScene) => {
        const sub = packScene.getObjectByName(pickName);
        if (!sub) return;
        const clone = normalizeVehicleClone(sub, targetLen, false);
        g.children.forEach((c) => (c.visible = false));
        g.add(clone);
      })
      .catch(() => {});
  }

  return g;
}

export function updateEmergencyLights(group, blink) {
  const bars = group?.userData?.emergencyBars;
  if (!bars) return;
  bars[0].material = blink ? emergencyRedMat : emergencyOffMat;
  bars[1].material = !blink ? emergencyBlueMat : emergencyOffMat;
}

export function createCowMesh() {
  const g = new THREE.Group();
  addBox(g, 0.78, 0.88, 1.75, 0xeeeae0, 0, 0.98, 0);
  addBox(g, 0.46, 0.46, 0.56, 0x8a6a50, 0, 1.46, 1.05);
  addBox(g, 0.56, 0.56, 1.35, 0x8a6a50, 0, 0.28, 0);
  return g;
}
